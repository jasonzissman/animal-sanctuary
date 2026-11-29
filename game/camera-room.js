/* SA.camera.roomView (AS-0543): the chase camera's INDOOR view of the station, so the room reads as one open double-height space.
 * Pure (no THREE, no DOM); loadable in node:vm after game/camera.js.
 *
 *   SA.camera.roomView(player, room, eye, look, o?) -> null | { eyeY, lookY, fovDeg }
 *       player { x, z, y? } and room { x0, x1, z0, z1, y0, y1 } (SA.station.room()); eye / look are the camera's and the look point's
 *       { x, z } (ground positions). null when the player is not inside the room (nothing changes outside, on the roof or up a tree).
 *       eyeY  absolute camera height: ROOM.eyeAbove (4 m) over the floor, always ceilMargin under the ceiling, lower when the camera is
 *             pinned close behind the avatar (see ROOM.kneeRise).
 *       lookY absolute height of the look point: the view axis dips only ROOM.dipDeg below level, so with the wider fov the frame's top
 *             edge reaches the ceiling (the roof underside) well inside the room instead of staring at the floor.
 *       fovDeg the wider indoor vertical fov (ROOM.fovDeg); the avatar's head stays in frame from about 3 m away.
 *   SA.camera.ROOM  the tuning numbers.
 */
(function (root) {
  'use strict';
  var SA = root.SA, C = SA.camera, RAD = Math.PI / 180;

  // AS-0453: dipDeg 10 and fovDeg 76 (were 7 / 70): from 4 m up the avatar sat low and its hips / knees hid behind the hotbar; this lifts it
  // clear of the HUD (tablet and desktop) while the frame's top edge still reaches the ceiling inside the room (test/camera-verify.test.js).
  // minEye / kneeRise: pinned against a wall the camera comes down (kneeRise m of height per metre behind the avatar, never below minEye).
  var ROOM = { eyeAbove: 4.0, dipDeg: 10, fovDeg: 76, minEye: 1.5, kneeRise: 0.85 };

  function num(v, fallback) { return typeof v === 'number' && isFinite(v) ? v : fallback; }

  function roomView(player, room, eye, look, o) {
    o = o || ROOM;
    if (!room || !C.inRoom(player, room)) return null;
    // AS-0453: pinned against a wall the camera is only a step behind the avatar; 4 m up it would look straight down past it. So the eye
    // never rises faster than `kneeRise` m per metre of distance from the avatar (its knees stay above the hotbar), but not below minEye.
    var pd = Math.hypot(num(eye && eye.x, num(player.x, 0)) - num(player.x, 0), num(eye && eye.z, num(player.z, 0)) - num(player.z, 0));
    var above = Math.min(num(o.eyeAbove, ROOM.eyeAbove), Math.max(ROOM.minEye, 0.28 + ROOM.kneeRise * pd));
    var eyeY = Math.min(room.y0 + above, room.y1 - num(C.DEFAULTS.ceilMargin, 0.5));
    var hd = Math.hypot(num(look && look.x, 0) - num(eye && eye.x, 0), num(look && look.z, 0) - num(eye && eye.z, 0));
    return { eyeY: eyeY, lookY: eyeY - Math.max(hd, 1) * Math.tan(num(o.dipDeg, ROOM.dipDeg) * RAD), fovDeg: num(o.fovDeg, ROOM.fovDeg) };
  }

  C.roomView = roomView;
  C.ROOM = ROOM;
})(typeof window !== 'undefined' ? window : globalThis);
