/* SA.missionStepStage: pure view state of the mission step prompt (AS-0422; no THREE, no DOM; loadable in node:vm).
 *
 * A required action must be noticed, but the screen stays decluttered: every new mission step first shows its line CENTRED at a
 * medium size for CENTRE_MS, then settles into a small pill at the TOP CENTRE for the rest of the step.
 *
 *   SA.missionStepStage.CENTRE_MS = 2500
 *   SA.missionStepStage.view({ startMs, nowMs, reducedMotion? }) ->
 *       { state: 'centre' | 'top', animate: bool, remainingMs }
 *       state       'centre' for the first CENTRE_MS after startMs, then 'top' for good
 *       animate     true only when the view should glide (CSS transition) to this state; false under reduced motion,
 *                   where the pill simply appears and then swaps
 *       remainingMs ms until the state changes (0 once it is 'top'): the view's timer
 *   SA.missionStepStage.rectKey(state) -> 'stepCentre' | 'stepTop'   the SA.hud.layout rect to use
 *   SA.missionStepStage.interactive(state) -> bool   the centred moment never blocks input (pointer-events: none); the top pill is tappable (Replay)
 * Bad inputs (non-numbers, a clock that went backwards) count as "just started".
 */
(function (root) {
  'use strict';
  var SA = root.SA = root.SA || {};
  var CENTRE_MS = 2500;

  function num(n) { return typeof n === 'number' && isFinite(n) ? n : 0; }

  function view(o) {
    o = o || {};
    var elapsed = Math.max(0, num(o.nowMs) - num(o.startMs));
    var centre = elapsed < CENTRE_MS;
    return {
      state: centre ? 'centre' : 'top',
      // The glide happens only on the move centre -> top (the first placement is an appearance); never under reduced motion.
      animate: !o.reducedMotion && !centre,
      remainingMs: centre ? Math.ceil(CENTRE_MS - elapsed) : 0,
    };
  }

  function rectKey(state) { return state === 'centre' ? 'stepCentre' : 'stepTop'; }
  function interactive(state) { return state !== 'centre'; }

  SA.missionStepStage = { CENTRE_MS: CENTRE_MS, view: view, rectKey: rectKey, interactive: interactive };
})(typeof window !== 'undefined' ? window : globalThis);
