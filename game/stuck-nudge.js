/* SA.stuckNudge: pure "gentle stuck nudge" logic (no THREE, no DOM; unit-tested in node:vm). AS-0513.
 * A clue round or care task that runs long without a correct answer gets a quiet nudge. Never a fail state, never text.
 *
 *   SA.stuckNudge.thresholds() -> { level1Seconds (8), level2Seconds (15), replayMaxWaitSeconds, reachMeters }   from SA.data kind 'stuckNudge' (game/data/stuck-nudge.js)
 *   SA.stuckNudge.isReachable(player, target, meters?) -> boolean   target {x, z} within reachMeters of the player (AS-0676: starts the clocks)
 *   SA.stuckNudge.levelFor(seconds, th?) -> 0 | 1 | 2     0 before the first threshold, 1 from it, 2 from the second
 *   SA.stuckNudge.create({ thresholds? }) -> tracker
 *       tracker.update(dt, key) -> 0 | 1 | 2   dt seconds; key identifies the round/task being waited on ('' / null = none: resets).
 *           A new key restarts the clock. Returns a level only on the frame it is first reached (1, then 2), else 0.
 *       tracker.level()   level reached for the current key      tracker.reset()
 *   SA.stuckNudge.pickDimmed(answerIds, candidates) -> id | null   the nearest candidate ({ id, dist }) that is NOT an answer
 *       (clue round level 2 dims it); null when every candidate fits. Data-driven: never reads an animal id.
 *   SA.stuckNudge.setActive(info | null) / active()   what the renderer (SA.render.createStuckNudgeFx) glows:
 *       { kind: 'clue' | 'care', level, animalIds: [ids that are right], part: string | null }
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  var FALLBACK = { level1Seconds: 8, level2Seconds: 15, replayMaxWaitSeconds: 4, reachMeters: 16 };
  var current = null;

  function thresholds() {
    try {
      var d = SA.data.get('stuckNudge', 'default');
      if (d) return { level1Seconds: d.level1Seconds, level2Seconds: d.level2Seconds, replayMaxWaitSeconds: typeof d.replayMaxWaitSeconds === 'number' ? d.replayMaxWaitSeconds : FALLBACK.replayMaxWaitSeconds,
        reachMeters: typeof d.reachMeters === 'number' ? d.reachMeters : FALLBACK.reachMeters };
    } catch (e) { /* no data loaded: fall back */ }
    return { level1Seconds: FALLBACK.level1Seconds, level2Seconds: FALLBACK.level2Seconds, replayMaxWaitSeconds: FALLBACK.replayMaxWaitSeconds, reachMeters: FALLBACK.reachMeters };
  }

  /** AS-0676: the target is "reachable" when it is within `reachMeters` (data) of the player on the ground plane. Both {x, z}; false when either is missing. */
  function isReachable(player, target, meters) {
    if (!player || !target || typeof player.x !== 'number' || typeof target.x !== 'number') return false;
    var r = typeof meters === 'number' ? meters : thresholds().reachMeters;
    return Math.hypot(player.x - target.x, (player.z || 0) - (target.z || 0)) <= r;
  }

  function levelFor(seconds, th) {
    th = th || thresholds();
    if (typeof seconds !== 'number' || !isFinite(seconds)) return 0;
    return seconds >= th.level2Seconds ? 2 : seconds >= th.level1Seconds ? 1 : 0;
  }

  function create(opts) {
    var key = '', elapsed = 0, reached = 0;
    function reset() { key = ''; elapsed = 0; reached = 0; }
    return {
      reset: reset,
      level: function () { return reached; },
      update: function (dt, k) {
        if (!k) { if (key) reset(); return 0; }
        if (k !== key) { key = k; elapsed = 0; reached = 0; }
        elapsed += typeof dt === 'number' && dt > 0 && isFinite(dt) ? dt : 0;
        var lvl = levelFor(elapsed, opts && opts.thresholds);
        if (lvl > reached) { reached = lvl; return lvl; }
        return 0;
      },
    };
  }

  function pickDimmed(answerIds, candidates) {
    var ans = Array.isArray(answerIds) ? answerIds : [];
    var best = null, bd = Infinity;
    (candidates || []).forEach(function (c) {
      if (!c || typeof c.id !== 'string' || ans.indexOf(c.id) >= 0) return;
      var d = typeof c.dist === 'number' && isFinite(c.dist) ? c.dist : 0;
      if (d < bd) { bd = d; best = c.id; }
    });
    return best;
  }

  SA.stuckNudge = { thresholds: thresholds, isReachable: isReachable, levelFor: levelFor, create: create, pickDimmed: pickDimmed,
    setActive: function (info) { current = info || null; }, active: function () { return current; } };
})(typeof window !== 'undefined' ? window : globalThis);
