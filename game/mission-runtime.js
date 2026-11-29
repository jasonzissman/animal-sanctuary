/* SA.missionRuntime: connects live game events to the active story mission (AS-0230, slice 2 of AS-0178). Pure wiring (no THREE,
 * no DOM; unit-tested in node:vm with stubbed events). The step rules are SA.missionRun (data-driven kinds); the saved progress and
 * the one-time reward are SA.missions (advance / complete); the pill that shows and speaks each step is SA.missionPill, which reads
 * SA.missions.active() every frame, so a step change here is all it needs. While a mission runs SA.focus pauses the small tasks.
 *
 *   SA.missionRuntime.report(event)   the one entry point: { type, ...fields } as the step kinds expect (game/data/step-kinds.js):
 *                                     'found' {target}, 'helped' {animal, careTask}, 'followed' {animal}, 'collected' {item},
 *                                     'arrived' {place}, 'talked' {who}, 'photo' {target?}, 'carried', 'delivered'.
 *                                     -> { status: 'none' | 'ignored' | 'progress' | 'step' | 'complete', ... }. Returns 'none' with
 *                                     no mission running; a replay advances exactly like the first play.
 *   SA.missionRuntime.onPick(pick)    a SA.picking pick { animalId, item? }: a plain pick is 'found'; a la cámara shot is 'found'
 *                                     and, only when that did not advance the step, 'photo' {target: animalId} (one shot never
 *                                     skips two steps).
 *   SA.missionRuntime.update(player)  polled each frame with { x, z }: a 'goTo' step finishes when the player is inside the place
 *                                     radius, a 'find' step when the player is near the target (places/targets from locate()).
 *   SA.missionRuntime.target()        -> { x, z, role, id } | null   the current step's world target (AS-0233): the piglet's spot for
 *                                     find, mamá's for follow (SA.missionSpawn); the compass (AS-0228) reads this. null on a step
 *                                     with `noArrow: true` (AS-0364: Mission 11's spoken directions have no arrow). AS-0274: when no
 *                                     world piece answers, a goTo (place) / deliver (to) / carry (item) step falls back to locate(id)
 *                                     with role 'place' / 'to' / 'item'; null when nothing can locate it (the compass then hides)
 *   SA.missionRuntime.create({ missions?, run?, spawn?, locate?, grant?, celebrate?, track?, proofs? })   a separate instance (tests).
 *       proofs   a SA.proofs instance: a mission finished by a 'photo' event is recorded as a proof sent to the station (AS-0206)
 *       thing    a SA.missionCarry instance (AS-0313): update(player) picks the carried thing up when close; its locate / target
 *                answer for carry / deliver steps after the spawned animals do. Without it, SA.missionCarry and SA.missionLog
 *                (the river rock and log, AS-0319) are both asked in turn
 *       locate(id) -> { x, z, r? } | null   where a place / find target is (default: none; mission content registers them)
 *       onGive(id)          set on the instance: called when a 'talk' step with `gives` is met (main.js toasts the crown)
 *       grant(reward)      the reward of the FIRST completion (stars; default adds to save.stars); never called on a replay
 *       celebrate(result)   the finish cheer (default: the fanfare, then the instance's `celebrateHook(result)`, which main.js sets to
 *                           the toast + confetti); the instance's `onStars(total)` refreshes the star badge after a reward
 * The run state lives in memory, keyed by mission id + seed; the step index lives in the save. AS-0506: a multi-count step's count
 * (collect) is saved too, as missions.have = { key, step, n }, so a reload resumes at the same count; SA.missions clears it on a step
 * change, completion, abandon or restart. Counts a module saves itself (ownSave: stargaze, Mission 12) are left to that module.
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  var REACH = 2.5;            // default radius of a place / find target when locate() gives none

  function create(opts) {
    opts = opts || {};
    var run = null, key = null, done = {};          // done[key]: this run already completed (a repeated event never re-completes)
    function missions() { return opts.missions || SA.missions; }
    function engine() { return opts.run || SA.missionRun; }
    function track(type, fields) {
      try {
        if (opts.track) opts.track(type, fields);
        else if (root.SAT && root.SAT.track) root.SAT.track(type, fields);
      } catch (e) { /* telemetry never breaks play */ }
    }

    // AS-0506: the count of a multi-count step (collect) is saved as missions.have = { key, step, n } and restored when the run is rebuilt after
    // a reload. Kinds that save their own count (ownSave, stargaze) are skipped. Cleared by SA.missions on every step change / end / restart.
    function store() { return opts.save || SA.save; }
    function countRow(s) {
      var r = null;
      try { r = s && SA.data && SA.data.get('stepKinds', s.kind); } catch (e) { r = null; }
      return r && r.progress && !r.ownSave ? r : null;
    }
    function restore(a, k) {
      try {
        var row = countRow(a.stepData), h = store().get().missions;
        h = h && h.have;
        if (!row || !h || h.key !== k || h.step !== a.step) return;
        var n = Math.floor(h.n);
        if (n >= 1 && n < a.stepData[row.progress.total]) run = Object.assign({}, run, { progress: n });
      } catch (e) { /* a saved count never breaks play */ }
    }
    function persist(a) {
      try {
        if (!countRow(a.stepData)) return;
        store().update({ missions: { have: { key: a.id + ':' + a.seed, step: a.step, n: run.progress } } });
      } catch (e) { /* saving never breaks play */ }
    }

    // The run state follows the saved active mission; a new mission (or replay seed) or a saved step change rebuilds it.
    function sync() {
      var a = missions().active();
      if (!a) { run = null; key = null; return null; }
      var k = a.id + ':' + a.seed;
      if (k !== key || !run || run.index !== a.step) {
        run = engine().start(a.mission.steps, a.step);
        key = k;
        restore(a, k);
      }
      return a;
    }

    function grant(reward) {
      if (!reward) return;
      if (opts.grant) { opts.grant(reward); return; }
      var stars = (SA.save.get().stars || 0) + (reward.stars || 0);
      SA.save.update({ stars: stars });
      if (api.onStars) api.onStars(stars);
    }

    function cheer(res) {
      if (opts.celebrate) { opts.celebrate(res); return; }
      try { if (SA.audio && SA.audio.sfx) SA.audio.sfx('fanfare'); } catch (e) { /* sound is best effort */ }
      if (api.celebrateHook) api.celebrateHook(res);
    }

    // A 'talk' step with `gives` hands something over (AS-0326: the flower crown): spoken and cheered once, when the step is met.
    function gave(s) {
      if (!s || typeof s.gives !== 'string') return;
      try { if (SA.audio && SA.audio.say) SA.audio.say('thing:' + s.gives); } catch (e) { /* sound is best effort */ }
      try { if (api.onGive) api.onGive(s.gives); } catch (e) { /* a cheer never breaks play */ }
      track('mission.give', { item: s.gives });
    }

    function report(event) {
      var a;
      try { a = sync(); } catch (e) { return { status: 'none' }; }
      if (!a || !run) return { status: 'none' };
      var before = engine().current(run);
      var r = engine().step(run, event);
      if (!r.advanced && !r.progressed) return { status: 'ignored' };
      if (r.advanced) gave(before);
      run = r.state;
      if (r.progressed) {
        persist(a);
        track('mission.progress', { id: a.id, step: a.step, have: run.progress });
        return { status: 'progress', have: run.progress };
      }
      if (r.done) {
        if (done[key]) return { status: 'ignored' };
        done[key] = true;
        var res = missions().complete();       // marks it done and clears active: the reward is non-null on the first time only
        run = null;
        if (res.status !== 'complete') return { status: 'ignored' };
        grant(res.reward);
        // A story mission that ends on its photo is a proof sent to the station (AS-0206): the scientist cheers once when the kid
        // walks near her and points at the mission it opened. Nothing asks the kid to go back.
        if (event && event.type === 'photo') {
          try { var pr = opts.proofs || SA.proofs; if (pr) pr.record({ kind: 'mission', missionId: res.id, pic: event.target }); } catch (e) { /* a proof never breaks play */ }
        }
        cheer(res);
        return { status: 'complete', id: res.id, firstTime: res.firstTime, reward: res.reward };
      }
      var adv = missions().advance();           // saves the new step and tracks mission.step { id, step }
      return { status: 'step', step: adv.step };
    }

    function onPick(pick) {
      if (!pick || typeof pick.animalId !== 'string') return { status: 'none' };
      var r = report({ type: 'found', target: pick.animalId });
      if (r.status === 'ignored' && SA.photo && SA.photo.isShot(pick)) return report({ type: 'photo', target: pick.animalId });
      return r;
    }

    // 'carry' is met while the item is held (a fragile one is flagged so a jump wobbles it, never fails the step); 'deliver' when
    // the held item is brought within range of its target and dropped there (SA.carry, AS-0231).
    function carrying(s, player, locate) {
      var c = opts.carry || SA.carry;
      if (!c) return { status: 'none' };
      if (s.kind === 'carry') {
        if (!c.holds(s.item)) return { status: 'none' };
        if (s.fragile) c.mark(s.item, true);
        return report({ type: 'carried', item: s.item });
      }
      var got = c.deliver(player, s, locate);
      return got ? report({ type: 'delivered', item: got.item, to: got.to }) : { status: 'none' };
    }

    function spawner() { return opts.spawn || SA.missionSpawn || null; }

    // Where the current step points in the world (AS-0233): { x, z, role, id } or null. The compass (AS-0228) points at it.
    // `at: 'baby'` is the spawned baby (find), `at: 'mama'` is mamá (follow); a step with no `at` has no target here.
    // The carried thing and its drop-off (SA.missionCarry, AS-0313) answer for carry / deliver steps; spawned animals for the rest.
    // The river log and rock (SA.missionLog, AS-0319) answer the same way: the first world piece that knows the id / step wins.
    function thing() {
      if (opts.thing) return opts.thing;
      var list = [SA.missionCarry, SA.missionLog, SA.missionBananas, SA.missionDoctor, SA.missionNest, SA.missionFriends, SA.missionParty, SA.missionCensus, SA.missionPantry, SA.missionTrail, SA.missionHome, SA.missionGather, SA.missionRace, SA.missionLetter, SA.missionSky].filter(Boolean);
      if (!list.length) return null;
      function first(fn, arg) {
        for (var i = 0; i < list.length; i++) { var r = list[i][fn] ? list[i][fn](arg) : null; if (r) return r; }
        return null;
      }
      return { update: function (p) { list.forEach(function (t) { if (t.update) t.update(p); }); }, locate: function (id) { return first('locate', id); },
        target: function (s) { return first('target', s); }, hintTarget: function (s) { return first('hintTarget', s); } };
    }

    // The place lookup shared by update() and the target fallback: opts.locate, the instance's own, or the spawned animals / world pieces.
    function locator() {
      var sp = spawner(), th = thing();
      return opts.locate || api.locate || ((sp && sp.locate) || (th && th.locate) ? function (id) {
        return (sp && sp.locate && sp.locate(id)) || (th && th.locate && th.locate(id)) || null;
      } : null);
    }

    // AS-0274: goTo (its place), deliver (its drop-off) and carry (its item) steps always resolve a world target when anything can
    // locate the id, so the compass never misses one just because a world piece has no `target()` of its own.
    var FALLBACK = { goTo: ['place', 'place'], deliver: ['to', 'to'], carry: ['item', 'item'] };
    function located(s) {
      var f = FALLBACK[s.kind], id = f && s[f[0]];
      if (typeof id !== 'string') return null;
      var loc = locator(), at = null;
      try { at = loc ? loc(id) : null; } catch (e) { at = null; }
      return at && isFinite(at.x) && isFinite(at.z) ? { x: at.x, z: at.z, role: f[1], id: id } : null;
    }

    function target() {
      var sp = spawner(), th = thing(), a;
      try { a = missions().active(); } catch (e) { return null; }
      if (!a || !a.stepData || a.stepData.noArrow === true) return null;      // AS-0364: a listen-and-find step (data flag) has no compass arrow
      var t = (sp && sp.target(a.stepData)) || (th && th.target ? th.target(a.stepData) : null) || located(a.stepData);
      if (!t && a.stepData.kind === 'talk' && a.stepData.who === 'scientist' && SA.npc) {      // AS-0326: the compass points at her post
        var p = SA.npc.scientist();
        t = { x: p.x, z: p.z, role: 'npc', id: 'scientist' };
      }
      return t;
    }

    // AS-0365: where a listen-only (noArrow) step's target is, for the faint pointer after repeated 🔊 taps (null when no world piece knows it).
    function hintTarget() {
      var th = thing(), a;
      try { a = missions().active(); } catch (e) { return null; }
      if (!a || !a.stepData || a.stepData.noArrow !== true) return null;
      return th && th.hintTarget ? th.hintTarget(a.stepData) : null;
    }

    function update(player) {
      var th = thing();
      if (th && th.update && player) { try { th.update(player); } catch (e) { /* the egg never breaks the loop */ } }   // picks the thing up when close
      var locate = locator();
      if (!player || !locate) return { status: 'none' };
      var a;
      try { a = missions().active(); } catch (e) { return { status: 'none' }; }
      var s = a && a.stepData;
      if (s && (s.kind === 'carry' || s.kind === 'deliver')) return carrying(s, player, locate);
      if (!s || (s.kind !== 'goTo' && s.kind !== 'find')) return { status: 'none' };
      var id = s.kind === 'goTo' ? s.place : s.target;
      var at = locate(id);
      if (!at || Math.hypot(player.x - at.x, player.z - at.z) > (at.r || REACH)) return { status: 'none' };
      return report(s.kind === 'goTo' ? { type: 'arrived', place: id } : { type: 'found', target: id });
    }

    var api = { report: report, onPick: onPick, update: update, target: target, hintTarget: hintTarget, create: create, celebrateHook: null, onGive: null, onStars: null, locate: null };
    return api;
  }

  SA.missionRuntime = create();
})(typeof window !== 'undefined' ? window : globalThis);
