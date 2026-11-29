/* SA.followUnstick: pure helpers for a follower that steering cannot get past (AS-0552; no THREE, no DOM; node:vm tested).
 * SA.follow (game/follow.js) uses them; they never touch an animal id.
 *
 *   SA.followUnstick.hoppable(solid)   a solid [x, z, r(, h)] can be hopped when its h <= HOP_MAX_H (2.5), or, with no h, its r <= HOP_MAX_R (1.5)
 *   SA.followUnstick.hopSpot(from, to, solids, open) -> { x, z, peak } | null
 *       Walk the straight line from `from` toward `to` (at most MAX_HOP long). null when nothing blocks it, a tall solid
 *       (not hoppable) or the map edge is in the way, or there is no open spot within reach. Otherwise the first open spot
 *       past the blocking solids and the lift `peak` the hop needs to clear them.
 *       `open(x, z, solids)` is SA.follow's "may stand here" test.
 * Timing constants (SA.follow applies them): JAM seconds without progress before it hops or ghosts, GHOST_MAX seconds it
 * may slip straight through solids, LOST_POP seconds of being stuck before the last-resort pop behind the leader.
 */
(function (root) {
  'use strict';
  var SA = root.SA;

  var HOP_MAX_H = 2.5, HOP_MAX_R = 1.5, NO_H_LIFT = 1.5;   // a solid without an h counts as 1.5 high when sizing the hop
  var JAM = 0.5, GHOST_MAX = 1.5, LOST_POP = 2, GHOST_SPEED = 6;
  var MAX_HOP = 6, SAMPLE = 0.2, BODY = 0.4, CLEAR = 0.4;

  function hoppable(s) {
    if (typeof s[3] === 'number') return s[3] <= HOP_MAX_H;
    return s[2] <= HOP_MAX_R;
  }

  function hopSpot(from, to, solids, open) {
    var dx = to.x - from.x, dz = to.z - from.z, len = Math.hypot(dx, dz);
    if (len < 0.01) return null;
    var ux = dx / len, uz = dz / len, reach = Math.min(len, MAX_HOP), seen = false, lift = 0;
    for (var t = SAMPLE; t <= reach + 1e-6; t += SAMPLE) {
      var x = from.x + ux * t, z = from.z + uz * t;
      if (open(x, z, solids)) {
        if (!seen) continue;
        var x2 = x + ux * CLEAR, z2 = z + uz * CLEAR;       // land a little clear of the far edge
        if (t + CLEAR <= len && open(x2, z2, solids)) { x = x2; z = z2; }
        return { x: x, z: z, peak: lift + 0.4 };
      }
      var any = false;
      for (var i = 0; i < solids.length; i++) {
        var s = solids[i];
        if (Math.hypot(x - s[0], z - s[1]) >= s[2] + BODY - 1e-6) continue;
        any = true;
        if (!hoppable(s)) return null;
        lift = Math.max(lift, typeof s[3] === 'number' ? s[3] : NO_H_LIFT);
      }
      if (!any) return null;                                // off the map: nothing to hop
      seen = true;
    }
    return null;
  }

  SA.followUnstick = { HOP_MAX_H: HOP_MAX_H, HOP_MAX_R: HOP_MAX_R, JAM: JAM, GHOST_MAX: GHOST_MAX, LOST_POP: LOST_POP, GHOST_SPEED: GHOST_SPEED,
    MAX_HOP: MAX_HOP, hoppable: hoppable, hopSpot: hopSpot };
})(typeof window !== 'undefined' ? window : globalThis);
