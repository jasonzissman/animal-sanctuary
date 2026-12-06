/* SA.missionLetter: Mission 11's lost message: the scientist's letter, spoken directions and the lookout tower (AS-0364, slice 1 of AS-0190).
 * Pure (no THREE, no DOM; unit-tested in node:vm). A mission row declares
 *   letter: { item, place, box, legs: [{ place, at, side?, near? }], biome?, say?: { give?, photo? } }                 (game/data/missions.js)
 * The steps are the generic kinds: 'talk' { who: 'scientist', gives } (the letter), one 'goTo' { place } per leg, 'goTo' { place: letter.place } (the tower's
 * platform; it only counts once you stand on top), 'give' { item, to: letter.box } and 'photo' { target: letter.place }. The kid only HEARS each leg: the prompt
 * pill speaks the leg's short line when it starts and its 🔊 repeats it (SA.missionPill), and the steps carry `noArrow: true`, so the compass is hidden.
 * Nothing exists unless this mission runs; nothing here knows a mission id or an animal id.
 *
 *   SA.missionLetter.place(spec, seed, opts?) -> { tower: { id, x, z, topY, r }, legs: [{ place, x, z, r }], box: { x, y, z, r }, turnsOk, bridge } | null
 *                                         PURE, deterministic from the seed. The tower is on the far side of the river from the start, and the legs are true to
 *                                         what is said: { bridge: 'near' | 'far' } are the two ends of the REAL river bridge (SA.surfaces.bridges) that gives
 *                                         the shortest walk to the tower (so "Ve al puente" reaches a bridge and "Cruza el río" is its far bank), and
 *                                         { at, turn: 'left' | 'right' } is a point `at` of the way from the last leg to the tower (`turnsOk`: the tower really
 *                                         is on that hand of the way you were walking). With `swing` (m) the point itself is shifted that far to that hand
 *                                         (a real "a la derecha"; `turnsOk` checks the point), and `closeTo` (m) puts it that close to the tower ("cerca de
 *                                         la torre"; AS-0366). Bridge ends have a generous radius (LEG_R 4 m).
 *   SA.missionLetter.onTop(tower, p)      -> true when p stands on the tower platform (inside its half-width, feet above topY - 1.5)
 *   SA.missionLetter.sync(opts?)          the current state | null; reads SA.missions.active() and places on a new mission/seed
 *   SA.missionLetter.update(player)       polled each frame (SA.missionRuntime calls it): once the letter is handed over by the scientist it is put in the hand
 *                                         (and again after a reload, never stuck); on the 'give' step the letter goes into the mailbox when the kid is on top
 *                                         and near it ("la carta")
 *   SA.missionLetter.locate(id)           -> { x, z, r } | null   a leg waypoint, or the tower once you are on top of it
 *   SA.missionLetter.hintTarget(step)     -> { x, z, role, id } | null   a listen-only step's waypoint (or the tower), for the faint pointer (AS-0365)
 *   SA.missionLetter.snap(player?)        the tower-top photo (the shutter's photo of the mailbox, SA.photoMissions.take, AS-0420): { status: 'none' | 'nocamera' | 'far' | 'complete' | 'step' }.
 *                                         It completes the mission and logs one rescue row { kind: 'letter' } -> the sticker 'cartero-valiente' (onSticker hook)
 *   SA.missionLetter.view()               -> { box: {x,y,z}, give, photo, given } | null   what the renderer draws (the mailbox + its glow on the platform)
 *   SA.missionLetter.create({ missions?, audio?, report?, track?, carry?, inventory?, rescueLog? })   a separate instance (tests)
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  var LEG_R = 4, TURN_R = 3, BRIDGE_GAP = 6, TURN_GAP = 3.5, END_OFF = 1.5, EDGE = 6, BRIDGE_EDGE = 3, TURN_SWING = 4, GIVE_REACH = 2.4, PHOTO_REACH = 5, BOX_BACK = 1.2;
  var RINGS = [0, 2, 4, 6, 9], BRIDGE_RINGS = [0, 1.5, 3], ANGLES = 12;

  function startPoint() {
    try { if (SA.station && SA.station.spawn) return SA.station.spawn(); } catch (e) { /* fall through */ }
    return { x: 0, z: 0 };
  }

  function dryOk(x, z, margin, edge) {     // margin: how far above the water level the ground must be (a bridge's bank end is a low, wet-edged slope); edge: keep-out from the map edge
    var M = SA.map, B = M.BOUNDS, e = edge === undefined ? EDGE : edge;
    if (x < B.minX + e || x > B.maxX - e || z < B.minZ + e || z > B.maxZ - e) return false;
    if (M.isWater(x, z) || M.groundHeight(x, z) < M.WATER_LEVEL + (margin === undefined ? 0.3 : margin)) return false;
    if (SA.station && SA.station.inFootprint && SA.station.inFootprint(x, z, 3)) return false;
    return true;
  }

  function onTop(t, p) {
    if (!t || !p || !isFinite(p.y)) return false;
    return Math.abs(p.x - t.x) <= t.r && Math.abs(p.z - t.z) <= t.r && p.y >= t.topY - 1.5;
  }

  // The first free dry spot at or around `base` (searching outward by `rings`), at least `gap` from every point in `avoid`.
  function spotFor(base, rings, avoid, gap, margin, edge) {
    for (var r = 0; r < rings.length; r++) {
      for (var k = 0; k < (rings[r] ? ANGLES : 1); k++) {
        var a = k * Math.PI * 2 / ANGLES, x = base.x + Math.cos(a) * rings[r], z = base.z + Math.sin(a) * rings[r];
        if (dryOk(x, z, margin, edge) && !avoid.some(function (q) { return Math.hypot(q.x - x, q.z - z) < gap; })) return { x: x, z: z };
      }
    }
    return null;
  }

  // The real river bridges to cross on the way from s to the tower t, shortest walk first (s -> near end, far end -> t).
  // -> [{ near: { x, z }, far: { x, z }, dx, dz }] (dx, dz: the crossing direction, near -> far); empty when there is none
  function crossings(s, t) {
    var decks = (SA.surfaces && SA.surfaces.bridges && SA.surfaces.bridges()) || [], all = [];
    decks.forEach(function (d) {
      var e = d.halfLen + END_OFF;
      [1, -1].forEach(function (sg) {
        var n = { x: d.x - d.dx * e * sg, z: d.z - d.dz * e * sg }, f = { x: d.x + d.dx * e * sg, z: d.z + d.dz * e * sg };
        if (!spotFor(n, BRIDGE_RINGS, [], 0, 0, BRIDGE_EDGE) || !spotFor(f, BRIDGE_RINGS, [], 0, 0, BRIDGE_EDGE)) return;     // an end with no dry spot (past the map edge, in water) cannot hold a leg: take another bridge
        var bank = function (p) { return p.x < SA.map.riverX(p.z); };
        if (bank(n) !== bank(s) || bank(f) !== bank(t)) return;     // near end on the start's bank, far end on the tower's: the river really is crossed
        var cost = Math.hypot(n.x - s.x, n.z - s.z) + Math.hypot(t.x - f.x, t.z - f.z);
        all.push({ cost: cost, near: n, far: f, dx: d.dx * sg, dz: d.dz * sg });
      });
    });
    return all.sort(function (a, b) { return a.cost - b.cost; });
  }

  /** Is q on the left of a walker at `from` heading (hx, hz)? (heading +z: the right hand is -x, so the left is +x) */
  function leftOf(from, hx, hz, q) {
    var len = Math.hypot(hx, hz) || 1;
    return ((q.x - from.x) * (hz / len) + (q.z - from.z) * (-hx / len)) > 0;
  }

  // Legs: { place, bridge: 'near' | 'far' } is an end of the real river bridge on the way to the tower (SA.surfaces.bridges); any other leg is `at` (0..1)
  // of the way from the last point to the tower, and `turn: 'left' | 'right'` says which hand the tower is on as you walk on from the last leg (`turnsOk`).
  function place(spec, seed, opts) {
    var M = SA.map;
    if (!M || !SA.lookouts || !spec || !Array.isArray(spec.legs)) return null;
    var S = startPoint(), wantsBridge = spec.legs.some(function (g) { return g.bridge; });
    var towers = SA.lookouts.towers().filter(function (t) { return t.biome === (spec.biome || 'bosque'); });
    if (wantsBridge) {     // a tower on the other side of the river from the start, so "Cruza el río" is true
      var across = towers.filter(function (t) { return (t.x < M.riverX(t.z)) !== (S.x < M.riverX(S.z)); });
      if (across.length) towers = across;
    }
    var t = towers[(((typeof seed === 'number' ? seed : 1) >>> 0) % Math.max(1, towers.length))];
    if (!t) return null;
    if (!wantsBridge) return layout(spec, S, t, null);
    // The shortest bridge first; if its layout cannot say "left" truthfully (or has no room), the next bridge that can wins (the cheapest layout is the fallback).
    var first = null, list = crossings(S, t);
    for (var c = 0; c < list.length; c++) {
      var L = layout(spec, S, t, list[c]);
      if (L && L.turnsOk) return L;
      if (L && !first) first = L;
    }
    return first;
  }

  function layout(spec, S, t, X) {
    var avoid = [{ x: S.x, z: S.z }, { x: t.x, z: t.z }], legs = [], prev = S, heading = { x: t.x - S.x, z: t.z - S.z }, turnsOk = true;
    for (var i = 0; i < spec.legs.length; i++) {
      var g = spec.legs[i], base, p;
      if (g.bridge) {
        base = g.bridge === 'far' ? X.far : X.near;
        p = spotFor(base, BRIDGE_RINGS, avoid, BRIDGE_GAP, 0, BRIDGE_EDGE);
        heading = { x: X.dx, z: X.dz };
      } else {
        var at = typeof g.at === 'number' ? g.at : 0.5;
        var dx = t.x - prev.x, dz = t.z - prev.z, dl = Math.hypot(dx, dz) || 1;
        base = { x: prev.x + dx * at, z: prev.z + dz * at };
        if (typeof g.closeTo === 'number') base = { x: t.x - dx / dl * g.closeTo, z: t.z - dz / dl * g.closeTo };     // "cerca": this close to the tower
        // A turn leg with no `swing` is true when the tower is on that hand; when it is not (the shipped map's only tower across the river lies straight ahead of the
        // bridge), the point itself is shifted TURN_SWING m to that hand instead, like a `swing` leg, so "a la izquierda" is still said truthfully.
        var swing = g.swing || (g.turn && leftOf(prev, heading.x, heading.z, t) !== (g.turn === 'left') ? TURN_SWING : 0);
        if (g.turn && swing) {     // a real turn: the point is shifted to that hand of the way you were walking
          var hl = Math.hypot(heading.x, heading.z) || 1, sg = g.turn === 'left' ? 1 : -1;
          base = { x: base.x + sg * heading.z / hl * swing, z: base.z - sg * heading.x / hl * swing };
        }
        p = spotFor(base, RINGS, avoid, TURN_GAP);
        if (g.turn) turnsOk = turnsOk && (swing ? !!p && leftOf(prev, heading.x, heading.z, p) : leftOf(prev, heading.x, heading.z, t)) === (g.turn === 'left');
        if (p) heading = { x: p.x - prev.x, z: p.z - prev.z };
      }
      if (!p) return null;
      avoid.push(p);
      legs.push({ place: g.place, x: p.x, z: p.z, r: g.bridge ? LEG_R : TURN_R });
      prev = p;
    }
    var bx = t.x - t.face.x * BOX_BACK, bz = t.z - t.face.z * BOX_BACK;     // on the platform, away from the ladder
    return { tower: { id: t.id, x: t.x, z: t.z, topY: t.topY, r: t.platform / 2 }, legs: legs, box: { x: bx, y: t.topY, z: bz, r: GIVE_REACH }, turnsOk: turnsOk,
      bridge: X ? { near: X.near, far: X.far } : null };
  }

  function create(opts) {
    opts = opts || {};
    var cur = null, last = null;
    function missions() { return opts.missions || SA.missions; }
    function audio() { return opts.audio || SA.audio; }
    function carry() { return opts.carry || SA.carry; }
    function inv() { return opts.inventory || SA.inventory; }
    function say(key) { try { var a = audio(); if (key && a && a.say) a.say(key); } catch (e) { /* sound is best effort */ } }
    function sfx(n) { try { var a = audio(); if (a && a.sfx) a.sfx(n); } catch (e) { /* sound is best effort */ } }
    function track(type, f) {
      try { if (opts.track) opts.track(type, f); else if (root.SAT && root.SAT.track) root.SAT.track(type, f); } catch (e) { /* telemetry never breaks play */ }
    }
    function report(ev) { return opts.report ? opts.report(ev) : (SA.missionRuntime ? SA.missionRuntime.report(ev) : { status: 'none' }); }
    function active() { var a = null; try { a = missions().active(); } catch (e) { a = null; } return a; }
    function stepOf() { var a = active(); return a && a.stepData; }

    function sync() {
      var a = active(), spec = a && a.mission && a.mission.letter, key = spec ? a.id + ':' + a.seed : null;
      if ((cur && cur.key) === key) return cur;
      var p = spec ? place(spec, a.seed) : null;
      cur = p ? { key: key, spec: spec, tower: p.tower, legs: p.legs, box: p.box, given: false, snapped: false, top: false } : null;
      return cur;
    }

    function isGive(s) { return !!(cur && s && s.kind === 'give' && s.to === cur.spec.box); }
    function isPhoto(s) { return !!(cur && s && s.kind === 'photo' && s.target === cur.spec.place); }
    function isTower(s) { return !!(cur && s && s.kind === 'goTo' && s.place === cur.spec.place); }
    function isLeg(s) { return !!(cur && s && s.kind === 'goTo' && cur.legs.some(function (g) { return g.place === s.place; })); }

    // The letter rides in the hand from the scientist's handover until the mailbox (put back after a reload too, so nobody is stuck without it).
    function ensureLetter() {
      var i = inv();
      if (cur.given || !i || i.has(cur.spec.item)) return;
      try { if (carry() && carry().pickUp(cur.spec.item, {})) track('letter.carry', { item: cur.spec.item }); } catch (e) { /* the hand is best effort */ }
    }

    function update(player) {
      sync();
      if (player) last = { x: player.x, y: player.y, z: player.z };
      if (!cur || !player) return cur;
      var s = stepOf();
      cur.top = onTop(cur.tower, player);
      if (isLeg(s) || isTower(s) || isGive(s)) ensureLetter();
      if (isGive(s) && cur.top && !cur.given && Math.hypot(player.x - cur.box.x, player.z - cur.box.z) <= GIVE_REACH) {
        var r = report({ type: 'gave', item: s.item, to: s.to });
        if (r && (r.status === 'step' || r.status === 'complete')) {
          cur.given = true;
          try { var c = carry(); if (c && c.holds(cur.spec.item)) c.drop(); else if (inv() && inv().has(cur.spec.item)) inv().remove(cur.spec.item); } catch (e) { /* best effort */ }
          sfx('chime');
          say(cur.spec.say && cur.spec.say.give);
          track('letter.given', { place: cur.spec.place });
        }
      }
      return cur;
    }

    function locate(id) {
      if (!cur) return null;
      if (id === cur.spec.place) return cur.top ? { x: cur.tower.x, z: cur.tower.z, r: cur.tower.r } : null;
      for (var i = 0; i < cur.legs.length; i++) if (cur.legs[i].place === id) return { x: cur.legs[i].x, z: cur.legs[i].z, r: cur.legs[i].r };
      return null;
    }

    // AS-0365: the world point of a listen-only step (a leg's waypoint, or the tower) for the faint pointer after repeated 🔊 taps.
    function hintTarget(s) {
      sync();
      if (!cur || !s || s.kind !== 'goTo') return null;
      if (s.place === cur.spec.place) return { x: cur.tower.x, z: cur.tower.z, role: 'hint', id: s.place };
      for (var i = 0; i < cur.legs.length; i++) if (cur.legs[i].place === s.place) return { x: cur.legs[i].x, z: cur.legs[i].z, role: 'hint', id: s.place };
      return null;
    }

    // AS-0417: the mailbox on top of the lookout (a place: id 'place:<place>') while the photo step is current (SA.photoMissions frames it, then calls snap()).
    function photoSubjects() {
      sync();
      if (!isPhoto(stepOf()) || cur.snapped) return [];
      return [{ id: 'place:' + cur.spec.place, x: cur.box.x, z: cur.box.z, y: cur.box.y }];
    }

    function snap(player, shot) {
      sync();
      var s = stepOf();
      if (!isPhoto(s) || cur.snapped) return { status: 'none' };
      var i = opts.inventory || SA.inventory;
      if (!i || i.equipped() !== 'camara') return { status: 'nocamera' };
      var p = player || last;
      if (!onTop(cur.tower, p) || Math.hypot(p.x - cur.box.x, p.z - cur.box.z) > PHOTO_REACH) return { status: 'far' };
      if (!(shot && shot.silent)) sfx('shutter');
      var a = active();
      var r = report({ type: 'photo', target: s.target });
      if (!r || (r.status !== 'complete' && r.status !== 'step')) return r || { status: 'none' };
      cur.snapped = true;
      say(cur.spec.say && cur.spec.say.photo);
      track('letter.photo', { place: cur.spec.place });
      var rec = { earned: [] };
      try { rec = (opts.rescueLog || SA.rescueLog).record({ kind: 'letter', mission: a ? a.id : '', key: a ? a.id : '' }) || rec; } catch (e) { /* the log never blocks play */ }
      if (api.onSticker) { try { api.onSticker({ mission: a ? a.id : '', badges: rec.earned || [] }); } catch (e) { /* the view never breaks play */ } }
      return r;
    }

    function view() {
      if (!cur) return null;
      var s = stepOf();
      return { box: { x: cur.box.x, y: cur.box.y, z: cur.box.z }, give: isGive(s), photo: isPhoto(s), given: cur.given };
    }

    var api = { sync: sync, update: update, locate: locate, hintTarget: hintTarget, snap: snap, photoSubjects: photoSubjects, view: view, onSticker: null, current: function () { return cur; }, create: create,
      GIVE_REACH: GIVE_REACH, PHOTO_REACH: PHOTO_REACH, LEG_R: LEG_R };
    return api;
  }

  var api = create();
  api.place = place;
  api.onTop = onTop;
  SA.missionLetter = api;
})(typeof window !== 'undefined' ? window : globalThis);
