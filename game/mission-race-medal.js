/* SA.raceMedal: where Mission 10's winner medal hangs and whether the chase camera sees all of it (AS-0363). Pure (no THREE, no DOM).
 * Load after game/camera.js and before game/render/mission-race.js, which reads the constants; they are data, so the framing can be tested without a renderer.
 *
 *   SA.raceMedal.LIFT      metres from the player's base (feet) to the medal's centre (before the bob)
 *   SA.raceMedal.SCALE     full size of the medal once it has popped in
 *   SA.raceMedal.BOB       metres the medal bobs up and down
 *   SA.raceMedal.BELOW     local extent under the centre (the disc's radius) / ABOVE the ribbon tips, both before SCALE
 *   SA.raceMedal.MARGIN    the whole medal must sit within this fraction of the camera's half field of view (as SA.camera.frameAbove does)
 *   SA.raceMedal.span()    -> { bottom, top } heights above the player's base covered by the medal at full size, bob included
 *   SA.raceMedal.angles(cam, player) -> { bottom, top } degrees from the view axis (up is positive) of those two heights, seen from
 *       cam { x, y, z, lookX, lookY, lookZ } (the camera and its look point) with the player at { x, y?, z }
 *   SA.raceMedal.fits(cam, fovDeg, player) -> true when both ends are inside MARGIN x half the vertical fov
 *   SA.raceMedal.chaseView(player, heading?) -> the default chase camera ({ x, y, z, lookX, lookY, lookZ }) behind a player on flat ground
 */
(function (root) {
  'use strict';
  var SA = root.SA = root.SA || {};
  var RAD = Math.PI / 180;
  // 2.45 / 1.3 (not 3.0 / 1.5): the chase view looks lower (AS-0546), so a taller medal puts the ribbon tips past 85% of the half fov (AS-0363); the disc still clears the head (1.55).
  var LIFT = 2.45, SCALE = 1.3, BOB = 0.12, BELOW = 0.42, ABOVE = 0.93, MARGIN = 0.85;

  function span() { return { bottom: LIFT - BOB - BELOW * SCALE, top: LIFT + BOB + ABOVE * SCALE }; }

  function angles(cam, player) {
    var base = typeof player.y === 'number' ? player.y : 0;
    var dx = player.x - cam.x, dz = player.z - cam.z;
    var lx = cam.lookX - cam.x, lz = cam.lookZ - cam.z;
    var fl = Math.sqrt(lx * lx + lz * lz) || 1;
    var depth = Math.max(0.01, (dx * lx + dz * lz) / fl);               // horizontal distance along the view direction
    var axis = Math.atan2(cam.lookY - cam.y, fl);                        // the view axis, above the horizon
    var s = span();
    return { bottom: (Math.atan2(base + s.bottom - cam.y, depth) - axis) / RAD, top: (Math.atan2(base + s.top - cam.y, depth) - axis) / RAD };
  }

  function fits(cam, fovDeg, player) {
    var a = angles(cam, player), lim = fovDeg / 2 * MARGIN;
    return a.top <= lim && a.bottom >= -lim;
  }

  function chaseView(player, heading) {
    var C = SA.camera, D = C.DEFAULTS, h = typeof heading === 'number' ? heading : 0, by = player.y || 0;
    var st = C.chaseStart({ x: player.x, z: player.z, heading: h }, { minX: -1e4, maxX: 1e4, minZ: -1e4, maxZ: 1e4 });
    var p = C.chasePosition(st, player);
    return { x: p.x, y: by + p.y, z: p.z, lookX: st.x, lookY: by + D.lookY, lookZ: st.z };
  }

  SA.raceMedal = { LIFT: LIFT, SCALE: SCALE, BOB: BOB, BELOW: BELOW, ABOVE: ABOVE, MARGIN: MARGIN, span: span, angles: angles, fits: fits, chaseView: chaseView };
})(typeof window !== 'undefined' ? window : globalThis);
