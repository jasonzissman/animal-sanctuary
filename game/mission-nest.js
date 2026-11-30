/* SA.missionNest: the feather, the grey peak and the eagle's nest across the rope bridge (AS-0336, slice 1 of AS-0185: El nido del águila).
 * Pure (no THREE, no DOM; unit-tested in node:vm). A mission row declares `nest: { item, summit, peak, summitPlace, nestPlace, chick, mama, say? }`
 * (game/data/missions.js). While that mission runs: the feather `item` lies beside the montaña's trail (game/mountain-trail.js), the peak
 * `summit` (an id in game/peaks.js) is the one to climb, and the peak `peak` holds the nest with the chick and mamá (animal ids from
 * game/data/animals.js), reached over the rope bridge (game/rope-bridge.js). The steps are generic kinds: 'collect' { item, n: 1 } (walk up to
 * the feather: it goes into the inventory) and two 'goTo' places (the summit's flat top, then the nest peak, which only counts once you walked
 * ACROSS the bridge). Nothing here knows a mission id or an animal id.
 *
 *   SA.missionNest.place(spec, seed, opts?) -> { feather: {id,x,z,y,taken}, summit: {x,z,y,r}, nest: {x,z,y,r}, bridge: {x,z} | null } | null
 *                                              PURE, deterministic from the seed; opts.solids [[x, z, r], ...] are kept clear
 *   SA.missionNest.sync(opts?)     the current state | null; reads SA.missions.active(): places on a new mission/seed, clears when none runs
 *   SA.missionNest.update(player)  polled each frame (SA.missionRuntime calls it, with { x, z, y? }): picks the feather up on the collect step
 *                                  (inventory add, { type: 'collected', item }, says `say.feather`); says `say.summit` once on the top of
 *                                  the summit peak and `say.bridge` once when you are out over the bridge; says `say.nest` at the nest
 *   SA.missionNest.locate(id)      -> { x, z, r } | null   the summit (summitPlace) or, once you crossed the bridge, the nest (nestPlace)
 *   SA.missionNest.target(step)    -> { x, z, role, id } | null   compass: the feather, the summit, then the bridge until you crossed, then the nest
 *   AS-0337 (slice 2): the 'give' step { item, to }. SA.missionNest.give(player?) is a tap on the chick (render/mission-nest.js) holding the feather:
 *   on the give step, near the nest and with the item in the bag it takes the item out of the inventory, speaks `say.give`, reports
 *   { type: 'gave', item, to } (the step moves on to the photo) and starts the chick's first flight (SA.flight, pure path / timing math):
 *   flap, one small loop beside mamá, land back in the nest. `say.fly` ('volar') is spoken when the loop begins. Early, far or empty-handed taps
 *   never fail: the chick just wobbles (view().nudge) and a short cue is spoken ('¡Acércate!', or la pluma when you hold none) -> { ok, reason? }.
 *   AS-0338 (slice 3): SA.missionNest.snap(player?) is the shutter's photo of the eagles (SA.photoMissions.take, AS-0420) with la cámara in hand on the 'photo' step
 *   (target 'nido-aguila'), from the summit peak or the nest peak (never from the ground): { status: 'none' | 'nocamera' | 'far' | 'complete' | 'step' }.
 *   It goes into the album (SA.photo.record), completes the mission (stars) and logs one rescue row { kind: 'nest' } -> the sticker 'aguilucho-volador'
 *   (onSticker hook for main.js). A replay is a fresh seed: sync() rebuilds the feather and chick state (and puts away a stale feather in the bag).
 *   AS-0339: SA.missionNest.useTargets() -> [{ id, kind: 'npc', source: 'nest', x, z, reach }] the chick as an E / Enter target for SA.spaceTarget (its npcs
 *   list) only while a tap would give la pluma: the give step is current, the feather is in the bag and the chick has not flown yet; else [] (stable
 *   objects). SA.missionNest.use(player?) is E / Enter on it: the same action as a tap (give) -> true when the feather was given. Near = USE_REACH (< GIVE_REACH).
 *   SA.missionNest.spots()  -> { bowl, chick, mama, face } | null   where the nest, the chick and mamá sit (render and reach share it)
 *   SA.missionNest.view()    -> { feather, crossed, flight, flown, nudge } | null   flight = seconds since the flight began (null when none), flown = the
 *                               feather was given (the chick sits in the nest again afterwards), nudge = seconds since a wobble (null when none)
 *   SA.missionNest.current() / onChange(fn) / setSolids(listOrFn) / create({ missions?, audio?, inventory?, report?, track?, solids?, now? })
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  var PICK_REACH = 1.6, EDGE = 4, SIDE = 2.0, AT_S = [9, 12, 7, 15, 5, 18], MID_REACH = 2.5, ABOVE_GROUND = 2;
  var PHOTO_SLACK = 3;                                                // the summit photo may be taken a little beyond a peak's flat top
  var USE_REACH = 4.0, NONE = [];                                     // E / Enter reach on the chick (under GIVE_REACH); the empty target list
  var GIVE_REACH = 4.5, BACK = 0.55, NUDGE_S = 0.7, SEAT = 0.15;      // the nest sits a little past the summit centre, away from the bridge
  var SEATS = { mama: [-0.18, 0.05], chick: [0.2, -0.05] };           // where mamá and the chick sit in the bowl (world offsets)

  // Where the bowl, mamá and the chick sit: pure from the two peak tops (the renderer draws exactly here).
  function spotsOf(cur) {
    if (!cur) return null;
    var n = cur.nest, s = cur.summit, dx = n.x - s.x, dz = n.z - s.z, len = Math.hypot(dx, dz) || 1;
    var bx = n.x + dx / len * BACK, bz = n.z + dz / len * BACK;
    function at(k) { return { x: bx + SEATS[k][0], y: n.y + SEAT, z: bz + SEATS[k][1] }; }
    return { bowl: { x: bx, y: n.y, z: bz }, mama: at('mama'), chick: at('chick'), face: Math.atan2(-dx, -dz) };
  }

  function peakById(id) {
    var list = SA.peaks ? SA.peaks.LIST : [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  function topOf(p) {
    var r = SA.peaks.targets().filter(function (t) { return t.id === p.id; })[0];
    return { x: p.x, z: p.z, y: SA.map.groundHeight(p.x, p.z), r: r ? r.top.size : 1.4 };
  }

  function dryOk(x, z, solids) {
    var M = SA.map, B = M.BOUNDS;
    if (x < B.minX + EDGE || x > B.maxX - EDGE || z < B.minZ + EDGE || z > B.maxZ - EDGE) return false;
    var h = M.groundHeight(x, z);
    if (M.isWater(x, z) || M.nearWater(x, z, 1.2) || h < M.WATER_LEVEL + 0.45) return false;
    if (Math.abs(M.groundHeight(x + 1, z) - h) > 0.8 || Math.abs(M.groundHeight(x, z + 1) - h) > 0.8) return false;
    for (var i = 0; i < solids.length; i++) if (Math.hypot(solids[i][0] - x, solids[i][1] - z) < solids[i][2] + 1) return false;
    return true;
  }

  // The feather lies a step off the trail's lower leg (on the shoulder, never on a rock or in water), on a seeded side.
  function featherSpot(seed, solids) {
    var T = SA.mountainTrail, M = SA.map;
    if (!T || !T.pointAt) return null;
    var a = {}, b = {}, side = (((seed >>> 0) % 2) ? 1 : -1);
    for (var k = 0; k < AT_S.length * 2; k++) {
      var s = AT_S[k % AT_S.length], sd = k < AT_S.length ? side : -side;
      T.pointAt(s, a); T.pointAt(s + 1, b);
      var len = Math.hypot(b.x - a.x, b.z - a.z) || 1, x = a.x - (b.z - a.z) / len * SIDE * sd, z = a.z + (b.x - a.x) / len * SIDE * sd;
      if (dryOk(x, z, solids)) return { x: x, z: z, y: M.groundHeight(x, z) };
    }
    return null;
  }

  function place(spec, seed, opts) {
    var a = spec && SA.map && SA.peaks ? peakById(spec.summit) : null, b = spec && SA.map && SA.peaks ? peakById(spec.peak) : null;
    if (!a || !b) return null;
    var f = featherSpot(typeof seed === 'number' ? seed : 1, (opts && opts.solids) || []);
    if (!f) return null;
    var br = SA.ropeBridge && SA.ropeBridge.get ? SA.ropeBridge.get() : null;
    return { feather: { id: spec.item + '-1', x: f.x, z: f.z, y: f.y, taken: false }, summit: topOf(a), nest: topOf(b), bridge: br ? { x: br.x, z: br.z, y: br.y } : null };
  }

  function create(opts) {
    opts = opts || {};
    var cur = null, listeners = [], solidsSrc = opts.solids || null, last = null;
    function missions() { return opts.missions || SA.missions; }
    function audio() { return opts.audio || SA.audio; }
    function emit() { listeners.slice().forEach(function (f) { try { f(cur); } catch (e) { /* a view never breaks the loop */ } }); }
    function say(keys) {
      [].concat(keys || []).forEach(function (k, i) {
        try { var a = audio(); if (k && a && a.say) { if (i && root.setTimeout && !opts.audio) root.setTimeout(function () { a.say(k); }, i * 1200); else a.say(k); } } catch (e) { /* sound is best effort */ }
      });
    }
    function track(type, f) {
      try { if (opts.track) opts.track(type, f); else if (root.SAT && root.SAT.track) root.SAT.track(type, f); } catch (e) { /* telemetry never breaks play */ }
    }
    function report(ev) { return opts.report ? opts.report(ev) : (SA.missionRuntime ? SA.missionRuntime.report(ev) : { status: 'none' }); }
    function stepOf() { var a = null; try { a = missions().active(); } catch (e) { a = null; } return a && a.stepData; }
    function sayOf(k) { return cur && cur.spec.say ? cur.spec.say[k] : null; }
    function inv() { return opts.inventory || SA.inventory; }
    function now() { return opts.now ? opts.now() : Date.now(); }
    function secondsSince(t) { return t == null ? null : Math.max(0, (now() - t) / 1000); }

    function sync(o) {
      var a = null;
      try { a = missions().active(); } catch (e) { a = null; }
      var spec = a && a.mission && a.mission.nest;
      var key = spec ? a.id + ':' + a.seed : null;
      if ((cur && cur.key) === key) return cur;
      var src = (o && o.solids) || solidsSrc;
      var p = spec ? place(spec, a.seed, { solids: typeof src === 'function' ? src() : src || [] }) : null;
      // A fresh run (a replay, or a restart) starts clean: a feather left in the bag by an earlier, abandoned run is put away (AS-0338).
      if (p && a.step === 0) { try { var iv0 = inv(); if (iv0 && iv0.has && iv0.has(spec.item)) iv0.remove(spec.item); } catch (e) { /* the bag never breaks the loop */ } }
      cur = p ? { snapped: false, key: key, spec: spec, feather: p.feather, summit: p.summit, nest: p.nest, bridge: p.bridge, said: {}, crossed: false, flightAt: null, nudgeAt: null } : null;
      emit();
      return cur;
    }

    function isCollect(s) { return !!(cur && s && s.kind === 'collect' && s.item === cur.spec.item); }
    function isGoTo(s, place) { return !!(s && s.kind === 'goTo' && s.place === place); }
    function once(k, keys) { if (cur.said[k]) return; cur.said[k] = true; say(keys); }
    function onTop(p, at) { return Math.hypot(p.x - at.x, p.z - at.z) <= at.r && !(isFinite(p.y) && p.y < at.y - 1.5); }

    // Out over the rope bridge: near its middle and well above the ground under it (never someone walking below it).
    function onBridge(p) {
      if (!cur.bridge) return false;
      var near = Math.hypot(p.x - cur.bridge.x, p.z - cur.bridge.z) <= MID_REACH;
      if (!near) return false;
      return !isFinite(p.y) || !SA.map || p.y >= SA.map.groundHeight(p.x, p.z) + ABOVE_GROUND;
    }

    function update(player, o) {
      sync(o);
      if (player) last = { x: player.x, z: player.z };
      if (!cur) return null;
      var s = stepOf();
      if (!isCollect(s) && !cur.feather.taken) { cur.feather.taken = true; emit(); }          // a reload past the feather: none is left lying
      if (cur.flightAt != null && !cur.said.fly && secondsSince(cur.flightAt) >= SA.flight.PHASES.flap) once('fly', sayOf('fly'));   // 'volar' as the loop begins
      if (!player) return cur;
      if (isCollect(s) && !cur.feather.taken && Math.hypot(player.x - cur.feather.x, player.z - cur.feather.z) <= PICK_REACH) {
        cur.feather.taken = true;
        try { var iv = inv(); if (iv && iv.add && !(iv.has && iv.has(cur.spec.item))) iv.add(cur.spec.item); } catch (e) { /* the bag never breaks the loop */ }
        emit();
        say(sayOf('feather'));
        track('nest.feather', { item: cur.spec.item });
        report({ type: 'collected', item: cur.spec.item });
      } else if (isGoTo(s, cur.spec.summitPlace) && onTop(player, cur.summit)) {
        once('summit', sayOf('summit'));
        track('nest.summit', { peak: cur.spec.summit });
      } else if (isGoTo(s, cur.spec.nestPlace)) {
        if (!cur.crossed && onBridge(player)) {
          cur.crossed = true;
          once('bridge', sayOf('bridge'));
          track('nest.bridge', { peak: cur.spec.peak });
          emit();
        } else if (cur.crossed && onTop(player, cur.nest)) {
          once('nest', sayOf('nest'));
          track('nest.arrived', { peak: cur.spec.peak });
        }
      }
      return cur;
    }

    function locate(id) {
      if (!cur) return null;
      if (id === cur.spec.summitPlace) return { x: cur.summit.x, z: cur.summit.z, r: cur.summit.r };
      if (id === cur.spec.nestPlace && (cur.crossed || !cur.bridge)) return { x: cur.nest.x, z: cur.nest.z, r: cur.nest.r };
      return null;
    }

    function target(step) {
      if (!cur || !step) return null;
      if (isCollect(step)) return cur.feather.taken ? null : { x: cur.feather.x, z: cur.feather.z, role: 'item', id: cur.feather.id };
      if (isGoTo(step, cur.spec.summitPlace)) return { x: cur.summit.x, z: cur.summit.z, role: 'place', id: cur.spec.summitPlace };
      if (isGoTo(step, cur.spec.nestPlace)) {
        var at = !cur.crossed && cur.bridge ? cur.bridge : cur.nest;       // the rope bridge first, then the nest across it
        return { x: at.x, z: at.z, role: 'place', id: cur.spec.nestPlace };
      }
      if (step.kind === 'give' && step.item === cur.spec.item) { var sp = spotsOf(cur); return { x: sp.chick.x, z: sp.chick.z, role: 'animal', id: step.to }; }   // the chick
      if (step.kind === 'photo') return { x: cur.nest.x, z: cur.nest.z, role: 'place', id: cur.spec.nestPlace };                                           // the family at the nest
      return null;
    }

    // A tap on the chick (AS-0337). Never punishing: the wrong moment just makes it wobble and says a short cue.
    function nudge(cue) { cur.nudgeAt = now(); emit(); if (cue) say(cue); }
    function give(player) {
      sync();
      if (!cur) return { ok: false, reason: 'none' };
      var s = stepOf(), p = player || last, sp = spotsOf(cur), item = cur.spec.item;
      if (cur.flightAt != null && secondsSince(cur.flightAt) < (SA.flight ? SA.flight.DURATION : 0)) return { ok: false, reason: 'busy' };
      if (!SA.flight || !s || s.kind !== 'give' || s.item !== item) { nudge(); return { ok: false, reason: 'step' };}     // too early (or already done): it just wobbles
      if (p && Math.hypot(p.x - sp.chick.x, p.z - sp.chick.z) > GIVE_REACH) { nudge('phrase:acercate'); return { ok: false, reason: 'far' }; }
      var iv = inv(), held = false;
      try { held = !!(iv && iv.has && iv.has(item)); } catch (e) { held = false; }
      if (!held) { nudge('item:' + item); return { ok: false, reason: 'noitem' }; }   // empty-handed: it looks for la pluma
      try { iv.remove(item); } catch (e) { /* the bag never breaks the loop */ }
      cur.flightAt = now();
      emit();
      say(sayOf('give'));
      track('nest.give', { item: item, to: s.to });
      report({ type: 'gave', item: item, to: s.to });
      return { ok: true };
    }

    // AS-0339: the chick as an E / Enter target, only while a tap on it would hand over la pluma (give step, feather carried, not flown yet).
    var useT = null, useFor = null;
    function useTargets() {
      var s = stepOf();
      if (!cur || !s || s.kind !== 'give' || s.item !== cur.spec.item || cur.flightAt != null) return NONE;
      var held = false;
      try { var iv = inv(); held = !!(iv && iv.has && iv.has(cur.spec.item)); } catch (e) { held = false; }
      if (!held) return NONE;
      if (useFor !== cur) {
        var sp = spotsOf(cur);
        useFor = cur;
        useT = [{ id: 'chick-' + cur.spec.chick, kind: 'npc', source: 'nest', x: sp.chick.x, z: sp.chick.z, reach: USE_REACH }];
      }
      return useT;
    }
    // The same action as a tap on the chick (render/mission-nest.js tapAt). True when the feather was given.
    function use(player) { return !!give(player).ok; }

    // The summit photo (AS-0338): the shutter's photo of the eagles (la cámara in hand; AS-0420: no mesh tap), from the summit peak or the nest peak (never from
    // the ground below). It goes into the album, completes the mission (stars) and logs one rescue row { kind: 'nest' } for the sticker (once).
    function framed(p) {
      return [cur.summit, cur.nest].some(function (t) { return Math.hypot(p.x - t.x, p.z - t.z) <= t.r + PHOTO_SLACK && !(isFinite(p.y) && p.y < t.y - 2.5); });
    }
    // AS-0417: the chick and mamá in the nest while the photo step is current (SA.photoMissions frames them, then calls snap()).
    function photoSubjects() {
      sync();
      var s = stepOf();
      if (!cur || !s || s.kind !== 'photo' || cur.snapped) return [];
      return [cur.spec.chick, cur.spec.mama].filter(function (id) { return typeof id === 'string'; })
        .map(function (id) { return { id: id, x: cur.nest.x, z: cur.nest.z, y: cur.nest.y }; });
    }
    function snap(player, shot) {
      sync();
      var s = stepOf();
      if (!cur || !s || s.kind !== 'photo' || cur.snapped) return { status: 'none' };
      var inv2 = inv();
      if (!inv2 || inv2.equipped() !== 'camara') return { status: 'nocamera' };
      var p = player || last;
      if (p && !framed(p)) return { status: 'far' };
      if (!(shot && shot.silent)) try { var au = audio(); if (au && au.sfx) au.sfx('shutter'); } catch (e) { /* sound is best effort */ }
      var a = null;
      try { a = missions().active(); } catch (e) { a = null; }
      var r = report({ type: 'photo', target: s.target });
      if (!r || (r.status !== 'complete' && r.status !== 'step')) return r || { status: 'none' };
      cur.snapped = true;
      track('nest.photo', { peak: cur.spec.peak });
      try { (opts.photo || SA.photo).record(cur.spec.chick); } catch (e) { /* the album never blocks play */ }
      var rec = { earned: [] };
      try { rec = (opts.rescueLog || SA.rescueLog).record({ kind: 'nest', mission: a ? a.id : '', animal: cur.spec.chick, key: a ? a.id : '' }) || rec; } catch (e) { /* the log never blocks play */ }
      try { if (SA.names) SA.names.rescuedOnce(cur.spec.chick); } catch (e) { /* naming never breaks play */ }
      if (api.onSticker) { try { api.onSticker({ mission: a ? a.id : '', badges: rec.earned || [] }); } catch (e) { /* the view never breaks play */ } }
      return r;
    }

    function view() {
      if (!cur) return null;
      var s = stepOf(), dur = SA.flight ? SA.flight.DURATION : 0, fl = secondsSince(cur.flightAt), nd = secondsSince(cur.nudgeAt);
      return { feather: cur.feather.taken ? null : cur.feather, crossed: cur.crossed, photo: !!(s && s.kind === 'photo'),
        flight: fl != null && fl < dur ? fl : null, flown: cur.flightAt != null || !!(s && s.kind === 'photo'), nudge: nd != null && nd < NUDGE_S ? nd : null };
    }

    var api = { sync: sync, update: update, locate: locate, target: target, view: view, give: give, use: use, useTargets: useTargets, snap: snap, photoSubjects: photoSubjects, onSticker: null, spots: function () { return spotsOf(cur); }, current: function () { return cur; },
      setSolids: function (s) { solidsSrc = s; },
      onChange: function (fn) { listeners.push(fn); return function () { listeners = listeners.filter(function (f) { return f !== fn; }); }; },
      create: create, PICK_REACH: PICK_REACH, GIVE_REACH: GIVE_REACH, USE_REACH: USE_REACH };
    return api;
  }

  var api = create();
  api.place = place;
  SA.missionNest = api;
})(typeof window !== 'undefined' ? window : globalThis);
