/* SA.stuckFlow: wires the pure SA.stuckNudge to the live round (AS-0513). Pure wiring with injectable collaborators (unit-tested in node:vm).
 *
 *   var flow = SA.stuckFlow.create({ game, care?, replay, paused?, track?, tracker? })
 *     game     round-like adapter: current() -> { id, step?, done, answerIds, answerId } | null, nudge() (counts one hint)
 *     care     SA.careFlow: active(), current() -> task, nudge() (counts one hint on the task)
 *     replay   () -> void   speaks the current prompt again (the controller's replay: the clue, or the care task's phrase)
 *     paused   () -> boolean   the world is paused (a menu or card is open): the clock waits
 *   flow.update(dt)   once per frame. Watches the care task on screen, else the clue round while it is still in its find step
 *                     (a plain round has no step). Level 1 (data: ~12 s): replays the prompt once, counts one hint and publishes
 *                     the glow target (SA.stuckNudge.setActive). Level 2 (~20 s): counts one hint and widens the glow.
 *                     A new round/task, or none, clears the glow. Nothing here ends a round, says text or penalises.
 */
(function (root) {
  'use strict';
  var SA = root.SA;

  function create(o) {
    var tracker = o.tracker || SA.stuckNudge.create();
    var lastKey = '';

    function watch() {
      var care = o.care;
      if (care && care.active && care.active()) {
        var t = care.current && care.current();
        if (t && !t.done) return { key: 'care:' + t.id, kind: 'care', animalIds: [t.animalId], part: typeof t.part === 'string' ? t.part : null };
      }
      var r = o.game && o.game.current && o.game.current();
      if (r && !r.done && (r.step === undefined || r.step === 'find')) {
        return { key: 'clue:' + r.id, kind: 'clue', animalIds: r.answerIds && r.answerIds.length ? r.answerIds : [r.answerId], part: null };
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
      if (key !== lastKey) { lastKey = key; SA.stuckNudge.setActive(null); }
      var level = tracker.update(dt, key);
      if (!level || !w) return 0;
      try { if (w.kind === 'care') o.care.nudge(); else o.game.nudge(); } catch (e) { /* a count never breaks play */ }
      if (level === 1) { try { o.replay(); } catch (e) { /* audio never breaks play */ } }
      SA.stuckNudge.setActive({ kind: w.kind, level: level, animalIds: w.animalIds, part: w.part });
      track(w.kind, level);
      return level;
    }

    return { update: update, tracker: tracker };
  }

  SA.stuckFlow = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
