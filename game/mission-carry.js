/* SA.missionCarry: where a mission's carried thing (an egg) and its drop-off (a nest) stand, and picking it up (AS-0313, slice 1 of
 * AS-0181). Pure (no THREE, no DOM; unit-tested in node:vm). A mission row declares `carry: { item, to, near? }`: `item` is the
 * carried thing's id, `to` the drop-off id, `near` an anchor in SA.map ('pond' by default). Both sit on dry ground by the anchor, the
 * thing a short walk from the drop-off. Nothing here special-cases a mission id; the 'carry' / 'deliver' steps are the generic kinds
 * (game/data/step-kinds.js) and SA.carry holds and drops the item (the 'deliver' step drops it at `to`).
 *
 *   SA.missionCarry.place(spec, seed, opts?)  -> { item: {id,x,z,y}, to: {id,x,z,y} } | null   PURE, deterministic from the seed;
 *                                                opts.solids [[x, z, r], ...] (the player's obstacle list) are kept clear; if crowded, deterministic
 *                                                fallbacks (AS-0481) relax the margin, then widen the ring, so it is null only without dry ground
 *   SA.missionCarry.sync(opts?)   -> the current { key, spec, item, to, phase } | null; reads SA.missions.active(): places on a new
 *                                    mission/seed, clears (and lets go of a held item) when none runs. phase: 'ground' | 'held' | 'placed'
 *   SA.missionCarry.update(player) polled each frame: while the current step is the 'carry' of this item and the player is within
 *                                    PICK_REACH of it, picks it up (SA.carry.pickUp) and says "el huevo"; once the kid lets go at the
 *                                    drop-off the phase is 'placed' and "el nido" is said. -> the phase
 *   SA.missionCarry.locate(id)    -> { x, z, r } | null  the item (until picked up) or the drop-off, for SA.missionRuntime
 *   SA.missionCarry.target(step)  -> { x, z, role, id } | null  where the step's world target is (the compass): the item for 'carry',
 *                                    the drop-off for 'deliver'
 *   SA.missionCarry.current()     the state without re-reading the mission;  onChange(fn) -> unsubscribe
 *   SA.missionCarry.setSolids(listOrFn)  the walk list kept clear when placing (scene.js sets it; the default is none)
 *   SA.missionCarry.create({ missions?, carry?, audio?, track?, solids? })   a separate instance (tests)
 * A mission with `carry.hatch` continues after the delivery with a 'hatch' and a 'photo' step (SA.missionHatch, game/mission-hatch.js).
 * After the last step the egg stays in the nest (phase 'placed') until another mission with a carry spec starts. AS-0316: once placed
 * it is saved (SA.save `carried` = { mission, seed, x, z }) and sync() puts it back in the nest on a reload with no mission running.
 * create() also takes `save` (tests).
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  var PICK_REACH = 2.0, DROP_REACH = 2.5, NEST_RING = 3.6, APART = 5, EDGE = 3, TRIES = 300;

  function anchorOf(name) {
    var M = SA.map;
    if (!M) return null;
    if (name === 'pond' && M.POND) return { x: M.POND.x, z: M.POND.z, r: M.POND.radius };
    return null;
  }

  // `margin` is the clearance kept beyond a solid's radius (1 normally; 0 in the fallback); `null` ignores solids (the last resort).
  function dryOk(x, z, solids, margin) {
    var M = SA.map, B = M.BOUNDS;
    if (x < B.minX + EDGE || x > B.maxX - EDGE || z < B.minZ + EDGE || z > B.maxZ - EDGE) return false;
    if (M.isWater(x, z) || M.nearWater(x, z, 0.8) || M.groundHeight(x, z) < M.WATER_LEVEL + 0.45) return false;
    var h = M.groundHeight(x, z);
    if (Math.abs(M.groundHeight(x + 1, z) - h) > 0.6 || Math.abs(M.groundHeight(x, z + 1) - h) > 0.6) return false;
    if (SA.station && SA.station.inFootprint(x, z, 2.5)) return false;
    if (margin === null) return true;
    for (var i = 0; i < solids.length; i++) if (Math.hypot(solids[i][0] - x, solids[i][1] - z) < solids[i][2] + margin) return false;
    return true;
  }

  // AS-0481: when solids crowd the pond the normal tries can all fail, which would leave the mission with nothing to carry. After them
  // come deterministic fallback passes, each retrying with a relaxed solid margin and/or a wider ring, ending with no solid check at all
  // (terrain rules still hold), so place() only returns null when the anchor itself has no dry ground.
  var FALLBACKS = [{ margin: 0, extra: 0 }, { margin: 1, extra: 3 }, { margin: 0, extra: 3 }, { margin: 1, extra: 6 }, { margin: 0, extra: 6 },
    { margin: null, extra: 6 }, { margin: null, extra: 12 }];

  function place(spec, seed, opts) {
    var M = SA.map, a = spec && anchorOf(spec.near || 'pond');
    if (!M || !a) return null;
    var solids = (opts && opts.solids) || [];
    var rand = M.rng(((typeof seed === 'number' ? seed : 1) >>> 0) + 5003);
    function at(id, p) { return { id: id, x: p[0], z: p[1], y: M.groundHeight(p[0], p[1]) }; }
    function attempt(margin, extra) {
      for (var t = 0; t < TRIES; t++) {
        var ang = rand() * Math.PI * 2, rr = a.r + NEST_RING + rand() * (1.5 + extra);
        var n = [a.x + Math.cos(ang) * rr, a.z + Math.sin(ang) * rr];
        if (!dryOk(n[0], n[1], solids, margin)) continue;
        for (var k = 0; k < 12; k++) {
          var ea = rand() * Math.PI * 2, d = APART + rand() * 2;
          var e = [n[0] + Math.cos(ea) * d, n[1] + Math.sin(ea) * d];
          if (dryOk(e[0], e[1], solids, margin)) return { item: at(spec.item, e), to: at(spec.to, n) };
        }
      }
      return null;
    }
    var found = attempt(1, 0);   // the normal path: unchanged, so a seed that worked before places exactly as before
    for (var f = 0; !found && f < FALLBACKS.length; f++) found = attempt(FALLBACKS[f].margin, FALLBACKS[f].extra);
    return found;
  }

  function create(opts) {
    opts = opts || {};
    var cur = null, listeners = [], solidsSrc = opts.solids || null;
    function missions() { return opts.missions || SA.missions; }
    function carry() { return opts.carry || SA.carry; }
    function audio() { return opts.audio || SA.audio; }
    function emit() { listeners.slice().forEach(function (f) { try { f(cur); } catch (e) { /* a view never breaks the loop */ } }); }
    function say(key) { try { var a = audio(); if (a && a.say) a.say(key); } catch (e) { /* sound is best effort */ } }
    function track(type, f) {
      try { if (opts.track) opts.track(type, f); else if (root.SAT && root.SAT.track) root.SAT.track(type, f); } catch (e) { /* telemetry never breaks play */ }
    }

    function store() { return opts.save || SA.save; }
    // AS-0316: a finished mission leaves its thing resting at the drop-off; the save keeps { mission, seed, x, z } (SA.save `carried`) so a
    // reload draws it there again. Best effort: without a save (or a mission row with a carry spec) nothing is restored.
    function remember() {
      if (!cur || !cur.mission) return;
      try { store().update({ carried: { mission: cur.mission, seed: cur.seed, x: cur.to.x, z: cur.to.z } }); } catch (e) { /* saving never breaks play */ }
    }
    function restore() {
      try {
        var c = store().get().carried, row = null;
        if (!c) return null;
        missions().list().forEach(function (m) { if (m.id === c.mission) row = m; });
        var spec = row && row.carry;
        if (!spec || !SA.map) return null;
        var to = { id: spec.to, x: c.x, z: c.z, y: SA.map.groundHeight(c.x, c.z) };
        return { key: c.mission + ':' + c.seed, spec: spec, mission: c.mission, seed: c.seed, item: { id: spec.item, x: c.x, z: c.z, y: to.y }, to: to, phase: 'placed' };
      } catch (e) { return null; }
    }

    var restored = false;
    function sync(o) {
      var a = null;
      try { a = missions().active(); } catch (e) { a = null; }
      var spec = a && a.mission && a.mission.carry;
      var key = spec ? a.id + ':' + a.seed : null;
      if (!a && !cur && !restored) {                   // a fresh page load with no mission running: the placed egg is back in its nest
        restored = true;
        cur = restore();
        if (cur) { emit(); return cur; }
      }
      if ((cur && cur.key) === key) return cur;
      if (cur && cur.phase === 'held' && !carry().holds(cur.spec.item)) finish();   // dropped at the nest on the very step that ended the mission
      if (!a && cur && cur.phase === 'placed') return cur;                           // a finished mission leaves the egg resting in its nest
      if (cur && cur.phase === 'held') { try { carry().drop(); } catch (e) { /* nothing to drop */ } }
      var src = (o && o.solids) || solidsSrc;
      var solids = typeof src === 'function' ? src() : src || [];
      var spots = spec ? place(spec, a.seed, { solids: solids }) : null;
      cur = spots ? { key: key, spec: spec, mission: a.id, seed: a.seed, item: spots.item, to: spots.to, phase: 'ground' } : null;
      emit();
      return cur;
    }

    function setPhase(p) { cur.phase = p; if (p === 'placed') remember(); emit(); }
    function finish() {
      setPhase('placed');
      say('thing:' + cur.spec.to);
      track('carry.placed', { item: cur.spec.item, to: cur.spec.to });
    }

    function update(player, o) {
      sync(o);
      if (!cur) return null;
      var a = null;
      try { a = missions().active(); } catch (e) { a = null; }
      var s = a && a.stepData;
      if (cur.phase === 'ground' && s && s.kind === 'deliver' && s.item === cur.spec.item) {
        // Resumed (a reload) on the deliver step: the hand is not saved, so the egg is back in hand at once (never stuck, AS-0238).
        if (carry().pickUp(cur.spec.item, {})) { setPhase('held'); track('carry.resume', { item: cur.spec.item }); }
      } else if (cur.phase === 'ground' && s && cur.spec.hatch && (s.kind === 'hatch' || s.kind === 'photo')) {
        setPhase('placed');   // resumed (a reload) after the delivery: the egg is already in its nest (AS-0315)
      } else if (cur.phase === 'ground' && player && s && s.kind === 'carry' && s.item === cur.spec.item &&
          Math.hypot(player.x - cur.item.x, player.z - cur.item.z) <= PICK_REACH) {
        if (carry().pickUp(cur.spec.item, { fragile: !!s.fragile })) {
          setPhase('held');
          say('thing:' + cur.spec.item);
          track('carry.pickup', { item: cur.spec.item });
        }
      } else if (cur.phase === 'held' && !carry().holds(cur.spec.item)) {
        finish();         // let go at the drop-off (the 'deliver' step dropped it): it now rests in the nest
      }
      return cur.phase;
    }

    function locate(id) {
      if (!cur) return null;
      if (id === cur.to.id) return { x: cur.to.x, z: cur.to.z, r: DROP_REACH };
      if (id === cur.item.id && cur.phase === 'ground') return { x: cur.item.x, z: cur.item.z, r: PICK_REACH };
      return null;
    }

    function target(step) {
      if (!cur || !step) return null;
      if (step.kind === 'carry' && step.item === cur.item.id && cur.phase === 'ground') return { x: cur.item.x, z: cur.item.z, role: 'item', id: cur.item.id };
      if (step.kind === 'deliver' && step.to === cur.to.id) return { x: cur.to.x, z: cur.to.z, role: 'to', id: cur.to.id };
      if (cur.spec.hatch && (step.kind === 'hatch' || step.kind === 'photo')) return { x: cur.to.x, z: cur.to.z, role: 'to', id: cur.to.id };   // the family at the nest
      return null;
    }

    return { sync: sync, update: update, locate: locate, target: target, current: function () { return cur; },
      setSolids: function (s) { solidsSrc = s; },
      onChange: function (fn) { listeners.push(fn); return function () { listeners = listeners.filter(function (f) { return f !== fn; }); }; },
      create: create, PICK_REACH: PICK_REACH, DROP_REACH: DROP_REACH };
  }

  var api = create();
  api.place = place;
  SA.missionCarry = api;
})(typeof window !== 'undefined' ? window : globalThis);
