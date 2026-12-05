/* SA.missionBaby: the lost baby of a story mission (AS-0234, slice 3 of AS-0173). Pure (no THREE, no DOM; node:vm tested).
 * Using the crying baby ('find' step, `at: 'baby'`) completes the step (SA.missionRuntime 'found'): it hops happily, squeaks, its
 * tear goes away and it follows the player through SA.follow (stepAll) while the 'follow' step is current. Near mamá it gets
 * excited: it bounces and squeaks, more and faster the closer it is, so the walk is a warmer / colder hint. Nothing here names an
 * animal id: the baby and mamá are the mission's spawned animals (SA.missionSpawn), the rules come from the step rows.
 *
 *   SA.missionBaby.EXCITE_DIST (12)        distance to mamá inside which the baby gets excited
 *   SA.missionBaby.excitement(dist)        0 at EXCITE_DIST or farther, rising to 1 right beside mamá
 *   SA.missionBaby.isExcited(baby, mama)   true when the two are closer than EXCITE_DIST (positions { x, z })
 *   SA.missionBaby.create({ missions?, runtime?, spawn?, follow?, track? })   an instance (the default one is SA.missionBaby.*):
 *     useTarget()      -> { id: 'baby', kind: 'npc', x, z, reach } while it waits to be found (the E / Enter chooser takes it), else null
 *     canTap(player)   a tap on it is in reach
 *     use()            using it: reports 'found'; true when the step moved on (the follow starts in update)
 *     update(dt, player, solids) -> view | null, once per frame. solids is the walk list or a function returning it (the same
 *                      form SA.missionSpawn.sync takes). view = { following, x, z, heading, lift, moving, excited (0..1),
 *                      hop (true once: the happy hop), squeak (true when it should squeak now) }; null with no mission spawn
 *     voice(who?)      says the spawned baby's ('baby', default) or mamá's ('mama') animal.voice vocab key through audio.say (AS-0271:
 *                      use() does it for the baby, the renderer on each cry); returns the key, or null when that animal has no voice
 *     view()           the last view
 * opts.audio overrides SA.audio (tests).
 * While following it heels at SA.heel.leader (beside-and-behind the player, left side), not on the raw footprints (AS-0472).
 * Mamá answers (AS-0495): MAMA_REPLY_DELAY (2.0 s of update time) after the baby is found she says her own animal.voice once. The baby's
 * call is cut short at once by the spoken follow-step line ('Llévalo con mamá', SA.audio.say replaces what is playing), so the reply waits
 * longer than that line takes (at least SA.missionReunion.START_DELAY_MS, pinned in a test) and never talks over the instruction. It is
 * dropped if the reunion has already begun, so it never overlaps the family words (SA.missionReunion.WORDS); a quick reunion
 * therefore simply skips the reply (nothing punishes, nothing overlaps).
 * view.reunion is true on the one frame the baby reaches mamá (SA.missionReunion.check, AS-0235; opts.reunion overrides it).
 * A reload on a step after the follow step (the photo step) puts the baby beside mamá (AS-0273), where it was left.
 * Following runs only while the 'follow' step is current; a reload on that step resumes it quietly (no hop, no tracking).
 * Telemetry: mission.babyFound { id }, mission.babyExcited { id } (first time per run it gets excited).
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  var EXCITE_DIST = 12, USE_REACH = 2.8, TAP_REACH = 3.5, SQUEAK_FAR = 2.4, SQUEAK_NEAR = 0.9, BESIDE_MAMA = 1.6, MAMA_REPLY_DELAY = 2.0;

  function dist(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }

  /** 0 when mamá is EXCITE_DIST or farther, rising linearly to 1 beside her. */
  function excitement(d) {
    if (typeof d !== 'number' || !isFinite(d) || d >= EXCITE_DIST) return 0;
    return Math.max(0, Math.min(1, 1 - d / EXCITE_DIST));
  }
  function isExcited(baby, mama) { return !!baby && !!mama && dist(baby, mama) < EXCITE_DIST; }

  function create(opts) {
    opts = opts || {};
    var f = null, key = null, sawWaiting = false, excitedOnce = false, pendingHop = false, squeakIn = 0, last = null;
    var mamaIn = -1;                                      // seconds until mamá answers (-1 = none pending)
    function missions() { return opts.missions || SA.missions; }
    function spawn() { return opts.spawn || SA.missionSpawn; }
    function runtime() { return opts.runtime || SA.missionRuntime; }
    function follower() { return opts.follow || SA.follow; }
    function reunionMod() { return opts.reunion === undefined ? SA.missionReunion : opts.reunion; }
    function track(type, fields) {
      try {
        if (opts.track) opts.track(type, fields);
        else if (root.SAT && root.SAT.track) root.SAT.track(type, fields);
      } catch (e) { /* telemetry never breaks play */ }
    }
    function stepData() {
      var a;
      try { a = missions().active(); } catch (e) { return null; }
      return a && a.stepData ? a.stepData : null;
    }
    // True once the mission is past its baby 'follow' step (a reload on the photo step, AS-0273): the baby already reached mamá.
    function pastFollow(cur) {
      var a;
      try { a = missions().active(); } catch (e) { return false; }
      var steps = a && a.mission && a.mission.steps;
      if (!steps) return false;
      for (var i = 0; i < steps.length && i < a.step; i++) if (steps[i].kind === 'follow' && steps[i].animal === cur.baby.id) return true;
      return false;
    }
    var heelSide = -1;                                    // the baby heels on the player's left; the Mis amigos friend takes the right
    function reset() { heelSide = -1; f = null; key = null; sawWaiting = false; excitedOnce = false; pendingHop = false; squeakIn = 0; last = null; mamaIn = -1; }

    function waitingSpawn() {
      var cur = spawn().current(), s = stepData();
      return cur && spawn().waiting(s) ? cur : null;
    }

    function useTarget() {
      var cur = waitingSpawn();
      return cur ? { id: 'baby', kind: 'npc', x: cur.baby.x, z: cur.baby.z, reach: USE_REACH } : null;
    }

    function canTap(player) {
      var cur = waitingSpawn();
      return !!cur && !!player && dist(player, cur.baby) <= TAP_REACH;
    }

    // AS-0271: the baby's (or mamá's) own voice, the vocab key in animal.voice ('phrase:oincbebe'), through SA.audio.say. Returns the key or null.
    function voice(who) {
      var cur = spawn().current();
      var row = cur && (who === 'mama' ? cur.mama : cur.baby);
      var a = row ? SA.data.get('animals', row.id) : null;
      if (!a || !a.voice) return null;
      try {
        var audio = opts.audio || SA.audio;
        if (audio && audio.say) audio.say(a.voice);
      } catch (e) { /* sound is best effort */ }
      return a.voice;
    }

    function use() {
      var cur = waitingSpawn();
      if (!cur) return false;
      voice('baby');
      sawWaiting = true;
      var r = runtime().report({ type: 'found', target: cur.baby.id });
      return r.status === 'step' || r.status === 'complete';
    }

    // AS-0747: the baby's body capsule (tail tip to head tip, SA.footprint.of(row)) keeps out of SA.solids while it follows (SA.follow reads f.fp).
    function withFootprint(fl, id) {
      try {
        var row = SA.data && SA.data.get('animals', id);
        fl.fp = row && SA.footprint && SA.animalPlan ? SA.footprint.of(row) : null;
      } catch (e) { fl.fp = null; }
      return fl;
    }

    function begin(cur, announce) {
      f = withFootprint(follower().create({ x: cur.baby.x, z: cur.baby.z, heading: cur.baby.rotY }), cur.baby.id);
      key = cur.key;
      if (announce) {
        pendingHop = true;
        squeakIn = 0;
        mamaIn = MAMA_REPLY_DELAY;
        track('mission.babyFound', { id: cur.id });
      }
    }

    function update(dt, player, solids) {
      var cur = spawn().current(), s = stepData();
      if (!cur) { reset(); return null; }
      if (key && key !== cur.key) reset();
      if (spawn().waiting(s)) { sawWaiting = true; return (last = { following: false, x: cur.baby.x, z: cur.baby.z, heading: cur.baby.rotY,
        lift: 0, moving: false, excited: 0, hop: false, squeak: false }); }
      var follow = !!s && s.kind === 'follow' && s.animal === cur.baby.id;
      if (!f && follow) begin(cur, sawWaiting);
      // A reload after the follow step: the baby was never built as a follower, so stand it beside mamá (not at its spawn spot).
      if (!f && !follow && pastFollow(cur)) {
        f = withFootprint(follower().create({ x: cur.mama.x + BESIDE_MAMA, z: cur.mama.z, heading: -Math.PI / 2 }), cur.baby.id);
        key = cur.key;
      }
      if (!f) return (last = null);
      if (follow && player) {
        if (typeof solids === 'function') solids = solids();
        var walk = Array.isArray(solids) ? solids : [], H = SA.heel;
        var lead = H ? H.leader(player, walk, heelSide) : player;       // AS-0472: heel beside-and-behind, never between the camera and you
        if (H && lead.side) heelSide = lead.side;
        follower().stepAll([f], lead, walk, dt);
      }
      // Reached mamá (AS-0235): SA.missionReunion reports 'followed', logs the rescue and speaks; the view says `reunion` once
      // so the renderer bursts hearts and nuzzles. The step moves on, so the baby stops following and stays beside her.
      var reunion = false;
      if (follow && reunionMod()) { try { reunion = reunionMod().check(f, cur.mama); } catch (e) { reunion = false; } }
      // Mamá answers once, a moment after the baby is found. The reunion (its family words) cancels a reply that is still waiting.
      if (reunion) mamaIn = -1;
      else if (mamaIn >= 0 && follow) { mamaIn -= dt || 0; if (mamaIn < 0) { mamaIn = -1; voice('mama'); } }
      var near = excitement(dist(f, cur.mama));
      var squeak = false;
      if (pendingHop) squeak = true;
      squeakIn -= dt || 0;
      if (near > 0) {
        if (!excitedOnce) { excitedOnce = true; track('mission.babyExcited', { id: cur.id }); }
        if (squeakIn <= 0) { squeak = true; squeakIn = SQUEAK_NEAR + (SQUEAK_FAR - SQUEAK_NEAR) * (1 - near); }
      } else if (squeakIn < 0) squeakIn = 0;
      if (pendingHop) squeakIn = SQUEAK_FAR;
      last = { following: true, x: f.x, z: f.z, heading: f.heading, lift: f.lift || 0, moving: !!f.moving, swim: !!f.swim, excited: near,
        hop: pendingHop, squeak: squeak, pop: f.pop || null, reunion: reunion };
      pendingHop = false;
      return last;
    }

    return { useTarget: useTarget, canTap: canTap, use: use, voice: voice, update: update, view: function () { return last; }, create: create };
  }

  var api = create();
  api.EXCITE_DIST = EXCITE_DIST;
  api.MAMA_REPLY_DELAY = MAMA_REPLY_DELAY;
  api.excitement = excitement;
  api.isExcited = isExcited;
  SA.missionBaby = api;
})(typeof window !== 'undefined' ? window : globalThis);
