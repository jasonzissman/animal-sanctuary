/* SA.camera.roomView (AS-0543): the chase camera's INDOOR view of the station, so the room reads as one open double-height space.
 * Pure (no THREE, no DOM); loadable in node:vm after game/camera.js.
 *
 *   SA.camera.roomView(player, room, eye, look, o?) -> null | { eyeY, lookY, fovDeg }
 *       player { x, z, y? } and room { x0, x1, z0, z1, y0, y1 } (SA.station.room()); eye / look are the camera's and the look point's
 *       { x, z } (ground positions). null when the player is not inside the room (nothing changes outside, on the roof or up a tree).
 *       eyeY  absolute camera height: ROOM.eyeAbove (4 m) over the floor, always ceilMargin under the ceiling.
 *       lookY absolute height of the look point: the view axis dips only ROOM.dipDeg below level, so with the wider fov the frame's top
 *             edge reaches the ceiling (the roof underside) well inside the room instead of staring at the floor.
 *       fovDeg the wider indoor vertical fov (ROOM.fovDeg); the avatar's head stays in frame from about 3 m away.
 *   SA.camera.ROOM  the tuning numbers.
 */
(function (root) {
  'use strict';
  var SA = root.SA, C = SA.camera, RAD = Math.PI / 180;

  var ROOM = { eyeAbove: 4.0, dipDeg: 7, fovDeg: 70 };

  function num(v, fallback) { return typeof v === 'number' && isFinite(v) ? v : fallback; }

  function roomView(player, room, eye, look, o) {
    o = o || ROOM;
    if (!room || !C.inRoom(player, room)) return null;
    var eyeY = Math.min(room.y0 + num(o.eyeAbove, ROOM.eyeAbove), room.y1 - num(C.DEFAULTS.ceilMargin, 0.5));
    var hd = Math.hypot(num(look && look.x, 0) - num(eye && eye.x, 0), num(look && look.z, 0) - num(eye && eye.z, 0));
    return { eyeY: eyeY, lookY: eyeY - Math.max(hd, 1) * Math.tan(num(o.dipDeg, ROOM.dipDeg) * RAD), fovDeg: num(o.fovDeg, ROOM.fovDeg) };
  }

  C.roomView = roomView;
  C.ROOM = ROOM;
})(typeof window !== 'undefined' ? window : globalThis);
