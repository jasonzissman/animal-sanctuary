/* SA.heel: where a follower "heels" so it never hides the view (AS-0399). Pure (no THREE, no DOM; node:vm tested). Load after game/follow.js.
 * A follower that trails the player's footprints walks exactly behind them, i.e. between the chase camera and the player, filling the
 * lower middle of the frame. Instead it follows a point `LANE` units to one side of the player (SA.follow keeps its usual gaps from
 * that point), so it walks beside-and-behind and the lower centre stays clear. The follower is never a camera obstacle: the
 * chase camera's collision list (SA.camera.clearPath) is built from scenery and herd animals only, never from followers.
 *
 *   SA.heel.leader(player, solids?, side?) -> { x, z, heading, lift, side }   the point to follow instead of the player
 *       player { x, z, heading, lift? }; solids [[x, z, r(, h)], ...]; side +1 = the player's right, -1 = left (default +1).
 *       The preferred side is kept while its spot is free (on the map, outside every solid; wet or dry), else the other side, else the
 *       player's own spot (no lane). `side` in the result is the side actually used: pass it back next frame so it does not flip.
 *       4th arg `back` (>= 0, default 0) moves the spot that many units behind the player as well (a second row for more followers).
 *   SA.heel.slot(index, first?) -> { side, back }   the lane for follower `index` of a group: sides alternate, every pair a ROW further back (AS-0472)
 *   SA.heel.offscreen(player, spot, opts?) -> bool   true when `spot` { x, z } is outside the middle `opts.half` (default 0.3) of the
 *       horizontal view, as seen from the default chase camera behind the player (the test for "not in the lower middle").
 *   SA.heel.LANE   sideways distance (units)
 */
(function (root) {
  'use strict';
  var SA = root.SA;

  var LANE = 1.7, ROW = 1.6;

  function num(v, d) { return typeof v === 'number' && isFinite(v) ? v : d; }

  function leader(player, solids, side, back) {
    var x = num(player && player.x, 0), z = num(player && player.z, 0), h = num(player && player.heading, 0);
    var out = { x: x, z: z, heading: h, lift: num(player && player.lift, 0), side: 0 };
    var want = side === -1 ? -1 : 1, list = solids || [], free = SA.follow && (SA.follow.open || SA.follow.free);   // AS-0582: water is walkable, so a lane in the river is fine (followers swim beside you)
    var order = [want, -want], b = Math.max(0, num(back, 0));
    for (var i = 0; i < order.length; i++) {
      // The player's right is (cos h, -sin h) when forward is (sin h, cos h).
      var sx = x + Math.cos(h) * LANE * order[i] - Math.sin(h) * b, sz = z - Math.sin(h) * LANE * order[i] - Math.cos(h) * b;
      if (!free || free(sx, sz, list)) { out.x = sx; out.z = sz; out.side = order[i]; return out; }
    }
    return out;
  }

  /** AS-0472: where follower number `index` (0, 1, 2...) of a party heels, so several fan out: sides alternate (index 0 takes `first`,
   *  default -1 = left) and every second follower waits one ROW further back. -> { side, back } */
  function slot(index, first) {
    var i = Math.max(0, Math.floor(num(index, 0))), s = first === 1 ? 1 : -1;
    return { side: i % 2 === 0 ? s : -s, back: Math.floor(i / 2) * ROW };
  }

  /** Is `spot` outside the middle `half` (0..1) of the horizontal view of a chase camera CAM_BACK units behind the player? */
  function offscreen(player, spot, opts) {
    opts = opts || {};
    var C = SA.camera, D = C ? C.DEFAULTS : { chaseDist: 13.4, lookAhead: 7, chasePitch: 14, fovDeg: 45 };
    var h = num(player.heading, 0), fx = Math.sin(h), fz = Math.cos(h);
    var back = Math.max(D.minBack || 2, D.chaseDist * Math.cos(D.chasePitch * Math.PI / 180) - D.lookAhead);   // camera distance behind the player
    var dx = num(spot.x, 0) - num(player.x, 0), dz = num(spot.z, 0) - num(player.z, 0);
    var ahead = dx * fx + dz * fz + back, right = dx * Math.cos(h) - dz * Math.sin(h);
    if (!(ahead > 0.1)) return true;                                   // behind the camera: not in the frame at all
    var aspect = num(opts.aspect, 16 / 9), halfW = Math.tan(D.fovDeg * Math.PI / 360) * aspect;
    return Math.abs(right / ahead / halfW) >= num(opts.half, 0.3);
  }

  SA.heel = { LANE: LANE, ROW: ROW, leader: leader, slot: slot, offscreen: offscreen };
})(typeof window !== 'undefined' ? window : globalThis);
