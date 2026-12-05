/* SA.missionRace: Mission 10's race course: the rabbit at the start, a path of small flags and the big tree at the end (AS-0354, slice 1 of AS-0189: La carrera).
 * Pure (no THREE, no DOM; unit-tested in node:vm). A mission row declares
 *   race: { place, rabbit, biome?, flags?, say?: { talk?, flag?, arrive?, photo? } }                    (game/data/missions.js)
 * `place` is the id a 'goTo' step names (the big tree), `rabbit` the animal id (game/data/animals.js) that waits at the start, `biome` where the start is
 * (default 'bosque'), `flags` how many small flags mark the way (3..10, default 6), `say` vocab keys spoken once. While that mission runs a start point
 * (with the rabbit beside it), a path of flags and the big tree exist (game/render/mission-race.js draws them); nothing exists while another mission, or none, runs.
 * The steps are the generic kinds: 'talk' { who: rabbit id } (tap the rabbit), 'goTo' { place } (walk into the goal circle; the flags are a guide, not a rail:
 * any shortcut over rocks or round the pond counts) and 'photo' { target: place } (the shutter's photo of the big tree; a place, so a wild rabbit photo never
 * completes it). AS-0355: on the goTo step it is a real race (game/mission-race-pace.js, pure): "¡Tres, dos, uno, ya!" is spoken, nobody can win before "ya", the
 * rabbit runs the flag path fast but stops for a carrot halfway, and if it still gets to the tree first it says "¡Otra vez!" and the countdown starts again at once
 * (nothing is lost). Reaching the tree while the race runs says "¡Ganaste!". Nothing here knows a mission id or an animal id.
 *
 *   SA.missionRace.place(spec, seed, opts?) -> { start: { x, y, z, r, face }, goal: { x, y, z, r }, flags: [{ x, y, z, rotY }], rabbit: { animal, x, y, z, rotY, scale } } | null
 *                                              PURE, deterministic from the seed; opts.solids [[x, z, r], ...] are kept clear by the start, the goal AND every flag (a flag nudges sideways round a solid; water is never allowed)
 *   SA.missionRace.reached(goal, player)   -> true when the player is inside the goal circle (the goal check; pure)
 *   SA.missionRace.passedFlags(flags, player, passed?) -> the (sorted) indexes of flags the player came within FLAG_R of, plus the ones already passed
 *   SA.missionRace.sync(opts?)     the current state | null; reads SA.missions.active(): places on a new mission/seed, clears when none runs
 *   SA.missionRace.update(player)  polled each frame (SA.missionRuntime calls it): lights the flags you pass, says `say.flag` / `say.arrive` once
 *   SA.missionRace.locate(id)      -> { x, z, r } | null   the big tree (the goTo place) once the race is WON (so the runtime reports 'arrived' only then)
 *   SA.missionRace.target(step)    -> { x, z, role, id } | null   compass: the rabbit on the talk step, the big tree on the goTo and photo steps
 *   SA.missionRace.retry()         AS-0362: the '¡Otra vez!' bubble at the tree was tapped: { status: 'retry' | 'none' }. When the rabbit wins it now cheers beside the tree (state
 *                                  'lost', game/mission-race-react.js) and waits there for a tap on the bubble or for you to walk back to the start line; then the countdown restarts.
 *                                  view().retry is true while the bubble shows; view().reaction = { kind: 'celebrate' | 'sad', x, y, z, rotY } while the rabbit reacts (a win by you: sad, through the photo step).
 *   SA.missionRace.talk(player?)   a tap on the rabbit on the 'talk' step, from near it: { status: 'none' | 'far' | 'step' | ... }; speaks `say.talk` (la carrera)
 *   SA.missionRace.snap(player?)   the shutter's photo of the big tree (SA.photoMissions.take, AS-0420) on the 'photo' step, from near it: { status: 'none' | 'nocamera' | 'far' | 'complete' | 'step' }.
 *                                  It goes into the album (SA.photo.record), completes the mission (stars) and logs one rescue row { kind: 'race' } -> the sticker
 *                                  'buen-corredor' (onSticker hook for main.js)
 *   SA.missionRace.onMedal = fn({ losses })   AS-0356 hook for main.js: called once when the race is won (fanfare + "¡Ganaste!" are already played here;
 *                                  view().medal then stays true until the mission ends, so the finish photo shows the medal the renderer hangs over the player)
 *   SA.missionRace.view()          -> { talk, photo, arrived, medal, passed: [flag indexes], race: { state, waiting, losses, mode, eat, ate, count, x, y, z, rotY, carrot } | null } | null
 *                                  current() / onChange(fn) / setSolids(listOrFn)   (race: the rabbit's pose while a goTo race is on; the renderer draws it;
 *                                  count: AS-0360 the countdown beat key the big numeral HUD shows ('number:3'..'phrase:ya') or null; race is null off the goTo step / when abandoned)
 *   SA.missionRace.create({ missions?, audio?, report?, track?, solids?, photo?, rescueLog?, inventory?, now? })   a separate instance (tests)
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  var START_R = 3, GOAL_R = 4.5, FLAG_R = 3.2, TALK_REACH = 6, PHOTO_REACH = 14, EDGE = 10, TRIES = 4000, BEARINGS = 10, MIN_FROM_START = 16, MAX_FROM_START = 60;
  var DIST_MIN = 42, DIST_MAX = 56, FLAT = 0.45, SOLID_GAP = 6, FLAG_GAP = 1.5, SIDES = [1, -1, 2.5, -2.5, 4, -4], SLOPE = 1.6;

  function startPoint() {
    try { if (SA.station && SA.station.spawn) return SA.station.spawn(); } catch (e) { /* fall through */ }
    return { x: 0, z: 0 };
  }

  function inBounds(x, z) {
    var B = SA.map.BOUNDS;
    return x >= B.minX + EDGE && x <= B.maxX - EDGE && z >= B.minZ + EDGE && z <= B.maxZ - EDGE;
  }

  // Dry, flat, clear ground for the start line and for the big tree.
  function groundOk(x, z, solids) {
    var M = SA.map;
    if (!inBounds(x, z) || M.isWater(x, z) || M.nearWater(x, z, 4)) return false;
    var h = M.groundHeight(x, z);
    if (h < M.WATER_LEVEL + 0.6) return false;
    for (var k = 0; k < 8; k++) {
      var a = k * Math.PI / 4;
      if (Math.abs(M.groundHeight(x + Math.cos(a) * 2.6, z + Math.sin(a) * 2.6) - h) > FLAT) return false;
    }
    if (SA.station && SA.station.inFootprint && SA.station.inFootprint(x, z, 8)) return false;
    if (SA.player && SA.player.inSpawnZone && SA.player.inSpawnZone(x, z)) return false;
    return clearOfSolids(x, z, solids, SOLID_GAP);
  }

  // No solid [x, z, r] (a rock, a tree, a start line...) within r + gap of the point. Shared by the start, the goal and every flag.
  function clearOfSolids(x, z, solids, gap) {
    for (var i = 0; i < solids.length; i++) if (Math.hypot(solids[i][0] - x, solids[i][1] - z) < solids[i][2] + gap) return false;
    return true;
  }

  // A flag is small: it only needs to stand on dry land (not in or at the edge of water) and outside every solid. It may sit on a gentle slope.
  function flagOk(x, z, solids) {
    var M = SA.map;
    return !M.isWater(x, z) && clearOfSolids(x, z, solids, FLAG_GAP);
  }

  // The straight line start -> goal is dry and walkable: no water and no steep step every 3 m (the player may still take any other way).
  function lineOk(a, b) {
    var M = SA.map, d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(d / 3), prev = M.groundHeight(a.x, a.z);
    for (var i = 1; i <= n; i++) {
      var x = a.x + (b.x - a.x) * i / n, z = a.z + (b.z - a.z) * i / n;
      if (M.isWater(x, z) || (SA.station && SA.station.inFootprint && SA.station.inFootprint(x, z, 3))) return false;
      var h = M.groundHeight(x, z);
      if (Math.abs(h - prev) > SLOPE) return false;
      prev = h;
    }
    return true;
  }

  function validSpec(s) { return !!(s && typeof s.place === 'string' && typeof s.rabbit === 'string' && s.rabbit); }
  function flagCount(s) { return Number.isInteger(s.flags) && s.flags >= 3 && s.flags <= 10 ? s.flags : 6; }

  function place(spec, seed, opts) {
    var M = SA.map;
    if (!M || !M.biomeRange || !validSpec(spec)) return null;
    var biome = spec.biome || 'bosque', range = M.biomeRange(biome), solids = (opts && opts.solids) || [], S = startPoint();
    var rand = M.rng(((typeof seed === 'number' ? seed : 1) >>> 0) + 4421), n = flagCount(spec);
    for (var t = 0; t < TRIES; t++) {
      var x = range.lo + EDGE + rand() * (range.hi - range.lo - 2 * EDGE), z = M.BOUNDS.minZ + EDGE + rand() * (M.BOUNDS.maxZ - M.BOUNDS.minZ - 2 * EDGE);
      var d = Math.hypot(x - S.x, z - S.z);
      if (d < MIN_FROM_START || (t < TRIES / 2 && d > MAX_FROM_START) || M.biomeAt(x) !== biome || !groundOk(x, z, solids)) continue;
      for (var b = 0; b < BEARINGS; b++) {
        var ang = rand() * Math.PI * 2, len = DIST_MIN + rand() * (DIST_MAX - DIST_MIN);
        var gx = x + Math.sin(ang) * len, gz = z + Math.cos(ang) * len;
        if (!groundOk(gx, gz, solids) || !lineOk({ x: x, z: z }, { x: gx, z: gz })) continue;
        var dx = gx - x, dz = gz - z, face = Math.atan2(dx, dz), px = Math.cos(face), pz = -Math.sin(face);   // (px, pz): to the runner's right
        var flags = [], wet = false;   // (wet: a flag could not stand there, so try another bearing)
        for (var i = 1; i <= n; i++) {
          var u = i / (n + 1), side = (i % 2 ? 1 : -1) * 1.1, fx = 0, fz = 0, ok = false;
          for (var k = 0; k < SIDES.length && !ok; k++) {   // a flag never stands in water or inside a rock/solid: nudge it sideways, else try another bearing
            fx = x + dx * u + px * side * SIDES[k]; fz = z + dz * u + pz * side * SIDES[k];
            ok = flagOk(fx, fz, solids);
          }
          if (!ok) { wet = true; break; }
          flags.push({ x: fx, y: M.groundHeight(fx, fz), z: fz, rotY: face });
        }
        if (wet) continue;
        var rx = x + px * 2.4, rz = z + pz * 2.4;
        if (SA.clearSpot && !SA.clearSpot.allClear([{ animal: spec.rabbit, x: rx, z: rz, rotY: face }])) continue;   // AS-0727: the rabbit starts clear of scenery; try another bearing
        return { start: { x: x, y: M.groundHeight(x, z), z: z, r: START_R, face: face }, goal: { x: gx, y: M.groundHeight(gx, gz), z: gz, r: GOAL_R },
          flags: flags, rabbit: { animal: spec.rabbit, x: rx, y: M.groundHeight(rx, rz), z: rz, rotY: face, scale: 1 } };
      }
    }
    return null;
  }

  function reached(goal, p) { return !!(goal && p && Math.hypot(p.x - goal.x, p.z - goal.z) <= (goal.r || GOAL_R)); }

  function passedFlags(flags, p, passed) {
    var out = (passed || []).slice();
    (flags || []).forEach(function (f, i) { if (p && out.indexOf(i) < 0 && Math.hypot(p.x - f.x, p.z - f.z) <= FLAG_R) out.push(i); });
    return out.sort(function (a, b) { return a - b; });
  }

  function create(opts) {
    opts = opts || {};
    var cur = null, listeners = [], solidsSrc = opts.solids || null, last = null;
    var clock = opts.now || function () { return Date.now(); }, lastClock = null;
    function missions() { return opts.missions || SA.missions; }
    function audio() { return opts.audio || SA.audio; }
    function emit() { listeners.slice().forEach(function (f) { try { f(cur); } catch (e) { /* a view never breaks the loop */ } }); }
    function say(key) { try { var a = audio(); if (key && a && a.say) a.say(key); } catch (e) { /* sound is best effort */ } }
    function sfx(n) { try { var a = audio(); if (a && a.sfx) a.sfx(n); } catch (e) { /* sound is best effort */ } }
    function track(type, f) {
      try { if (opts.track) opts.track(type, f); else if (root.SAT && root.SAT.track) root.SAT.track(type, f); } catch (e) { /* telemetry never breaks play */ }
    }
    function report(ev) { return opts.report ? opts.report(ev) : (SA.missionRuntime ? SA.missionRuntime.report(ev) : { status: 'none' }); }
    function active() { var a = null; try { a = missions().active(); } catch (e) { a = null; } return a; }
    function stepOf() { var a = active(); return a && a.stepData; }
    function sayOf(k) { return cur && cur.spec.say ? cur.spec.say[k] : null; }
    function isTalk(s) { return !!(cur && s && s.kind === 'talk' && s.who === cur.spec.rabbit); }
    function isGoTo(s) { return !!(cur && s && s.kind === 'goTo' && s.place === cur.spec.place); }
    function isPhoto(s) { return !!(cur && s && s.kind === 'photo' && s.target === cur.spec.place); }

    function sync(o) {
      var a = active();
      var spec = a && a.mission && a.mission.race;
      var key = spec ? a.id + ':' + a.seed : null;
      if ((cur && cur.key) === key) return cur;
      var src = (o && o.solids) || solidsSrc;
      var p = spec ? place(spec, a.seed, { solids: typeof src === 'function' ? src() : src || [] }) : null;
      cur = p ? { key: key, spec: spec, start: p.start, goal: p.goal, flags: p.flags, rabbit: p.rabbit, said: {}, passed: [], snapped: false, medal: false, race: null } : null;
      if (cur && SA.racePace) {       // the rabbit runs: its start spot, the flags in order, the tree
        cur.race = SA.racePace.create({ points: [p.rabbit].concat(p.flags, [p.goal]), pace: spec.pace, hold: true });
        cur.carrot = SA.racePace.carrotAt(cur.race.path, cur.race.pace);
      }
      lastClock = null;
      emit();
      return cur;
    }

    // The medal moment (AS-0356): a win plays the fanfare, hangs a medal over the player (view().medal; it stays through the photo step so the finish photo shows it),
    // and tells main.js (onMedal) to flash the one short line "¡Ganaste!" with its icon. The mission itself moves on to the photo step via locate() as soon as the race is won.
    function medal(losses) {
      if (cur.medal) return;
      cur.medal = true;
      sfx('fanfare');
      track('race.won', { losses: losses });
      track('race.medal', { place: cur.spec.place });
      if (api.onMedal) { try { api.onMedal({ losses: losses }); } catch (e) { /* the view never breaks play */ } }
    }

    // The race on the goTo step: the countdown, the rabbit's run and what is said at each moment (all through SA.audio, so every word has a voice).
    function race(player, dt) {
      var R = cur.race, atStart = Math.hypot(player.x - cur.start.x, player.z - cur.start.z) <= R.pace.wait, was = R.state;
      var evs = R.tick(dt, { atStart: atStart, atGoal: reached(cur.goal, player) });
      if (was === 'lost' && R.state === 'countdown') afterRetry('line');       // the player walked back to the line: the next try is on
      evs.forEach(function (e) {
        if (e.type === 'beat') { say(e.key); sfx('pop'); }
        else if (e.type === 'go') sfx('chime');
        else if (e.type === 'eat') say('phrase:lento');         // the rabbit slows right down at its carrot...
        else if (e.type === 'dash') say('phrase:rapido');       // ...and bolts again
        else if (e.type === 'won') { say('phrase:ganaste'); medal(R.losses); sfx(reactSfx('sad')); emit(); }       // you won: the rabbit droops (funny, never mean)
        else if (e.type === 'lost') {      // the rabbit got there first: it cheers, "¡Otra vez!" is spoken and its bubble shows at the tree; nothing is lost
          say(SA.raceReact ? SA.raceReact.RETRY_SAY : 'phrase:otravez');
          sfx(reactSfx('celebrate'));
          track('race.lost', { losses: R.losses });
          emit();
        }
      });
    }

    function reactSfx(kind) { return SA.raceReact ? SA.raceReact.sfx(kind) : null; }

    function afterRetry(how) {
      cur.passed = [];
      track('race.retry', { losses: cur.race.losses, how: how });
      emit();
    }

    // The '¡Otra vez!' bubble at the big tree (AS-0362): a tap starts the next try (the countdown then waits for you at the start line, as always). Never punishing.
    function retry() {
      sync();
      if (!cur || !cur.race || !cur.race.retry()) return { status: 'none' };
      sfx('pop');
      afterRetry('bubble');
      return { status: 'retry' };
    }

    function update(player, o) {
      sync(o);
      if (player) last = { x: player.x, z: player.z };
      if (!cur || !player) return cur;
      var s = stepOf();
      var tn = clock(), dt = lastClock === null ? 0 : Math.min(0.25, Math.max(0, (tn - lastClock) / 1000));
      lastClock = tn;
      if (isGoTo(s) && cur.race) race(player, dt);
      if (isGoTo(s) && (!cur.race || (cur.race.state !== 'countdown' && cur.race.state !== 'lost'))) {      // the flags you run past light up (any order: you may take a shortcut)
        var now = passedFlags(cur.flags, player, cur.passed);
        if (now.length !== cur.passed.length) {
          cur.passed = now;
          if (!cur.said.flag) { cur.said.flag = true; say(sayOf('flag')); }
          sfx('pop');
          emit();
        }
        if (reached(cur.goal, player) && !cur.said.arrive && (!cur.race || cur.race.state === 'won')) {
          cur.said.arrive = true;
          say(sayOf('arrive'));
          track('race.arrived', { place: cur.spec.place, flags: cur.passed.length });
        }
      }
      return cur;
    }

    // The tree only counts as arrived-at once the race is won: before "ya" (or after the rabbit won and the race restarted) standing at the tree does nothing.
    function locate(id) {
      if (!cur || id !== cur.spec.place || (cur.race && cur.race.state !== 'won')) return null;
      return { x: cur.goal.x, z: cur.goal.z, r: cur.goal.r };
    }

    function target(step) {
      if (!cur || !step) return null;
      if (isTalk(step)) return { x: cur.rabbit.x, z: cur.rabbit.z, role: 'animal', id: cur.spec.rabbit };
      if (isGoTo(step) && cur.race && (cur.race.waiting || cur.race.state === 'lost') && last && Math.hypot(last.x - cur.start.x, last.z - cur.start.z) > cur.race.pace.wait) return { x: cur.start.x, z: cur.start.z, role: 'place', id: cur.spec.place };       // back to the start line first
      if (isGoTo(step) || isPhoto(step)) return { x: cur.goal.x, z: cur.goal.z, role: 'place', id: cur.spec.place };
      return null;
    }

    // Talking to the rabbit at the start line (a tap on it from near): "¡La carrera!" and the first step is done. Never punishing: a far tap only says "acércate".
    function talk(player) {
      sync();
      var s = stepOf(), p = player || last;
      if (!isTalk(s)) return { status: 'none' };
      if (p && Math.hypot(p.x - cur.rabbit.x, p.z - cur.rabbit.z) > TALK_REACH) { say('phrase:acercate'); return { status: 'far' }; }
      sfx('pop');
      say(sayOf('talk'));
      track('race.talk', { rabbit: cur.spec.rabbit });
      return report({ type: 'talked', who: cur.spec.rabbit }) || { status: 'none' };
    }

    // The finish photo (the shutter's, la cámara in hand, from near it). Never punishing: a far or camera-less call just returns a status.
    // AS-0417: the big tree (a place: id 'place:<place>') while the photo step is current (SA.photoMissions frames it, then calls snap()).
    function photoSubjects() {
      sync();
      if (!isPhoto(stepOf()) || cur.snapped) return [];
      return [{ id: 'place:' + cur.spec.place, x: cur.goal.x, z: cur.goal.z, y: cur.goal.y, high: 3 }];
    }

    function snap(player, shot) {
      sync();
      var s = stepOf();
      if (!isPhoto(s) || cur.snapped) return { status: 'none' };
      var inv = opts.inventory || SA.inventory;
      if (!inv || inv.equipped() !== 'camara') return { status: 'nocamera' };
      var p = player || last;
      if (p && Math.hypot(p.x - cur.goal.x, p.z - cur.goal.z) > PHOTO_REACH) return { status: 'far' };
      if (!(shot && shot.silent)) sfx('shutter');
      var a = active();
      var r = report({ type: 'photo', target: s.target });
      if (!r || (r.status !== 'complete' && r.status !== 'step')) return r || { status: 'none' };
      cur.snapped = true;
      say(sayOf('photo'));
      track('race.photo', { place: cur.spec.place });
      try { (opts.photo || SA.photo).record(cur.spec.rabbit); } catch (e) { /* the album never blocks play */ }
      var rec = { earned: [] };
      try { rec = (opts.rescueLog || SA.rescueLog).record({ kind: 'race', mission: a ? a.id : '', animal: cur.spec.rabbit, key: a ? a.id : '' }) || rec; } catch (e) { /* the log never blocks play */ }
      if (api.onSticker) { try { api.onSticker({ mission: a ? a.id : '', badges: rec.earned || [] }); } catch (e) { /* the view never breaks play */ } }
      return r;
    }

    function view() {
      if (!cur) return null;
      var s = stepOf();
      var R = cur.race, pose = R && isGoTo(s) ? R.pose() : null, rc = null;
      if (pose) {
        rc = { state: R.state, waiting: R.waiting, losses: R.losses, mode: R.state === 'countdown' ? 'wait' : pose.mode, eat: R.eating(), ate: R.ate(), count: R.shown ? R.shown() : null, x: pose.x, z: pose.z, rotY: pose.rotY, carrot: cur.carrot };
        rc.y = SA.map && SA.map.groundHeight ? SA.map.groundHeight(pose.x, pose.z) : cur.rabbit.y;
      }
      // AS-0362: how the rabbit reacts once the race is over (stays through the photo step after a win): { kind: 'celebrate' | 'sad', x, y, z, rotY } | null
      var kind = R && SA.raceReact ? SA.raceReact.forState(R.state) : null, rp = kind ? R.pose() : null, reaction = null;
      if (rp) reaction = { kind: kind, x: rp.x, z: rp.z, rotY: rp.rotY, y: SA.map && SA.map.groundHeight ? SA.map.groundHeight(rp.x, rp.z) : cur.rabbit.y };
      return { talk: isTalk(s), photo: isPhoto(s), arrived: !!cur.said.arrive, medal: !!cur.medal, passed: cur.passed.slice(), race: rc, reaction: reaction, retry: !!(R && R.state === 'lost' && isGoTo(s)) };
    }

    var api = { sync: sync, update: update, locate: locate, target: target, talk: talk, retry: retry, snap: snap, photoSubjects: photoSubjects, view: view, onSticker: null, onMedal: null, current: function () { return cur; },
      setSolids: function (s) { solidsSrc = s; },
      onChange: function (fn) { listeners.push(fn); return function () { listeners = listeners.filter(function (f) { return f !== fn; }); }; },
      create: create, GOAL_R: GOAL_R, PHOTO_REACH: PHOTO_REACH, TALK_REACH: TALK_REACH };
    return api;
  }

  var api = create();
  api.place = place;
  api.reached = reached;
  api.passedFlags = passedFlags;
  SA.missionRace = api;
})(typeof window !== 'undefined' ? window : globalThis);
