/* SA.stuckFlow: wires the pure SA.stuckNudge to the live round (AS-0513). Pure wiring with injectable collaborators (unit-tested in node:vm).
 *
 *   var flow = SA.stuckFlow.create({ game, care?, replay, paused?, track?, tracker? })
 *     game     round-like adapter: current() -> { id, step?, done, answerIds, answerId } | null, nudge() (counts one hint)
 *     care     SA.careFlow: active(), current() -> task, nudge() (counts one hint on the task)
 *     replay   () -> void   speaks the current prompt again (the controller's replay: the clue, or the care task's phrase)
 *     busy     () -> boolean   a voice is playing (SA.audio.speaking): the level 1 replay waits for it so it never cuts an animal's own
 *                      call, and is skipped after data replayMaxWaitSeconds (AS-0514)
 *     near     (watched) -> boolean   AS-0676: the target of a not-yet-ready round (round.ready === false, SA.round/SA.mission awaitTarget) is within
 *                      reach of the player (SA.stuckNudge.isReachable). No clock runs until then; then game.arm() starts the round's `seconds`.
 *     paused   () -> boolean   the world is paused (a menu or card is open): the clock waits
 *   flow.update(dt)   once per frame. Watches the care task on screen, else the clue round while it is still in its find step
 *                     (a plain round has no step). Level 1 (data: ~8 s): replays the prompt once, counts one hint and publishes
 *                     the glow target (SA.stuckNudge.setActive). Level 2 (~15 s): counts one hint and widens the glow.
 *                     A new round/task, or none, clears the glow. Nothing here ends a round, says text or penalises.
 */
(function (root) {
  'use strict';
  var SA = root.SA;

  function create(o) {
    var tracker = o.tracker || SA.stuckNudge.create();
    var lastKey = '', pending = false, waited = 0;

    function isBusy() { try { return !!(o.busy && o.busy()); } catch (e) { return false; } }
    function tryReplay() { pending = false; try { o.replay(); } catch (e) { /* audio never breaks play */ } }

    function watch() {
      var care = o.care;
      if (care && care.active && care.active()) {
        var t = care.current && care.current();
        if (t && !t.done) return { key: 'care:' + t.id, kind: 'care', animalIds: [t.animalId], part: typeof t.part === 'string' ? t.part : null };
      }
      var r = o.game && o.game.current && o.game.current();
      if (r && !r.done && (r.step === undefined || r.step === 'find')) {
        return { key: 'clue:' + r.id, kind: 'clue', animalIds: r.answerIds && r.answerIds.length ? r.answerIds : [r.answerId], part: null, ready: r.ready !== false };
      }
      return null;
    }

    function track(kind, level) {
      try { if (o.track) o.track('round.nudge', { kind: kind, level: level }); else if (root.SAT && root.SAT.track) root.SAT.track('round.nudge', { kind: kind, level: level }); }
      catch (e) { /* telemetry never breaks play */ }
    }

    function update(dt) {
      if (o.paused && o.paused()) return 0;
      var w = watch(), key = w ? w.key : '';
      if (key !== lastKey) { lastKey = key; pending = false; SA.stuckNudge.setActive(null); }
      if (pending) {
        if (!isBusy()) tryReplay();
        else if ((waited += dt > 0 ? dt : 0) >= SA.stuckNudge.thresholds().replayMaxWaitSeconds) pending = false;   // skip: the glow already shows
      }
      // AS-0676: a clue whose target is still out of reach (the kid is walking in) holds the clock; once near, game.arm() starts the round's `seconds` too.
      if (w && w.ready === false) {
        var near = false;
        try { near = !!(o.near && o.near(w)); } catch (e) { near = false; }
        if (near) { try { if (o.game.arm) o.game.arm(); } catch (e) { /* the clock never breaks play */ } }
        else { tracker.update(0, key); return 0; }
      }
      var level = tracker.update(dt, key);
      if (!level || !w) return 0;
      try { if (w.kind === 'care') o.care.nudge(); else o.game.nudge(); } catch (e) { /* a count never breaks play */ }
      if (level === 1) { if (isBusy()) { pending = true; waited = 0; } else tryReplay(); }   // never talk over an animal's call
      SA.stuckNudge.setActive({ kind: w.kind, level: level, animalIds: w.animalIds, part: w.part });
      track(w.kind, level);
      return level;
    }

    // AS-0625: what the idle nudge may glow right now (the target the stuck nudge would light), or null.
    function target() { try { return watch(); } catch (e) { return null; } }

    return { update: update, tracker: tracker, target: target };
  }

  SA.stuckFlow = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
