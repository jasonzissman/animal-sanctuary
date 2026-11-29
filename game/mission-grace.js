/* SA.missionGrace: the short mission-end grace period (AS-0330). Pure (no THREE, no DOM; unit-tested in node:vm). When the last step of a
 * mission with a finale (the Mission 4 party photo) completes, the mission is no longer active, so its world pieces would vanish at once.
 * A grace window keeps the finale scene (confetti, dancing, balloons) for SECONDS more, then lets the owner clean up. Visual only: it never
 * blocks play (the player walks away freely); nothing here reads input or text.
 *
 *   SA.missionGrace.SECONDS            the window length (data constant, about 4 s)
 *   SA.missionGrace.create(seconds?)   -> { start(), tick(dt), active(), left(), reset() }   one per owner (SA.missionFriends keeps one)
 *     start()   opens the window (restarts it if already open);  tick(dt)  counts it down, returns active();
 *     active()  true during the window, false before it and after it ran out;  reset()  closes it at once (a new mission begins).
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  var SECONDS = 4;

  function create(seconds) {
    var total = typeof seconds === 'number' && seconds > 0 ? seconds : SECONDS, left = 0;
    return {
      start: function () { left = total; },
      tick: function (dt) { if (left > 0) left = Math.max(0, left - (dt > 0 ? dt : 0)); return left > 0; },
      active: function () { return left > 0; },
      left: function () { return left; },
      reset: function () { left = 0; }
    };
  }

  SA.missionGrace = { SECONDS: SECONDS, create: create };
})(typeof window !== 'undefined' ? window : globalThis);
