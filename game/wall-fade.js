/* SA.wallFade (AS-0669, AS-0683): Pure (no THREE, no DOM): how much of the view the wall boxes cover (a coarse ray / box slab test), and the
 * opacity the walls should have. AS-0683: seen from outside the walls are fully opaque (a translucent facade showed the inner boards through it);
 * they are see-through (FADED) only when the avatar is outside within NEAR metres and the camera is actually blocked (its eye touches a wall or
 * a wall lies between it and the avatar). Inside the room the walls are the room (no fade; the front wall has frontTarget). render/station.js
 * eases the real wall material toward target(); test/station-wall-fade.test.js pins it.
 *   SA.wallFade.cover(eye, look, fovDeg, aspect, boxes, cols?, rows?) -> 0..1   share of the screen whose ray hits a box ({x0..z1})
 *   SA.wallFade.target(player, eye, look, fovDeg, aspect, layout) -> 1 (opaque) | FADED
 */
(function (root) {
  'use strict';
  var SA = root.SA = root.SA || {};
  var NEAR = 7, FADED = 0.25, BLOCK = 0.5;
  var MAX_COVER = 0.2;   // the coverage budget the rig's wall clamp is tested against (test/helpers/wall-cover.js); no longer a fade trigger (AS-0683)

  function norm(v) { var l = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }

  function hits(e, d, b, tmax) {
    var lo = [b.x0, b.y0, b.z0], hi = [b.x1, b.y1, b.z1], t0 = 0, t1 = tmax || 1e9;
    for (var k = 0; k < 3; k++) {
      if (Math.abs(d[k]) < 1e-9) { if (e[k] < lo[k] || e[k] > hi[k]) return false; continue; }
      var a = (lo[k] - e[k]) / d[k], c = (hi[k] - e[k]) / d[k];
      if (a > c) { var s = a; a = c; c = s; }
      t0 = Math.max(t0, a); t1 = Math.min(t1, c);
    }
    return t1 >= t0;
  }

  function cover(eye, look, fovDeg, aspect, boxes, cols, rows) {
    cols = cols || 32; rows = rows || 20;
    var e = [eye.x, eye.y, eye.z], f = norm([look.x - eye.x, look.y - eye.y, look.z - eye.z]);
    var r = norm([f[2], 0, -f[0]]), u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];   // right = f x up
    var th = Math.tan(fovDeg * Math.PI / 360), n = 0, hit = 0;
    for (var i = 0; i < cols; i++) for (var j = 0; j < rows; j++) {
      var a = ((i + 0.5) / cols * 2 - 1) * th * aspect, v = (1 - (j + 0.5) / rows * 2) * th, d = [0, 0, 0];
      for (var k = 0; k < 3; k++) d[k] = f[k] + r[k] * a + u[k] * v;
      d = norm(d); n++;
      for (var q = 0; q < boxes.length; q++) if (hits(e, d, boxes[q])) { hit++; break; }
    }
    return hit / n;
  }

  /** Is the avatar standing inside the room (between the walls' inner faces)? Then the walls are the room, never faded. */
  function inside(p, L) {
    var t = L.wallT / 2;
    return p.x > L.cx - L.halfW + t && p.x < L.cx + L.halfW - t && p.z > L.cz - L.halfD + t && p.z < L.cz + L.halfD - t;
  }

  function dist(p, L) {   // horizontal distance from the avatar to the station's outer footprint (0 inside it)
    var dx = Math.max(Math.abs(p.x - L.cx) - L.halfW, 0), dz = Math.max(Math.abs(p.z - L.cz) - L.halfD, 0);
    return Math.sqrt(dx * dx + dz * dz);
  }

  /** AS-0683: is the camera actually blocked by a wall? Its eye is within BLOCK metres of a wall box (touching or inside it), or a wall box lies on the
   * segment from the eye to the avatar's chest. A wall seen from outside, however big, is NOT blocking: it stays opaque. */
  function blocked(p, eye, L) {
    var e = [eye.x, eye.y, eye.z], q = [p.x, (p.y != null ? p.y : L.floorY) + 1.0, p.z], d = [q[0] - e[0], q[1] - e[1], q[2] - e[2]];
    for (var i = 0; i < L.walls.length; i++) {
      var b = L.walls[i];
      if (eye.x > b.x0 - BLOCK && eye.x < b.x1 + BLOCK && eye.y > b.y0 - BLOCK && eye.y < b.y1 + BLOCK && eye.z > b.z0 - BLOCK && eye.z < b.z1 + BLOCK) return true;
      if (hits(e, d, b, 1)) return true;
    }
    return false;
  }

  function target(p, eye, look, fovDeg, aspect, L) {
    if (!p || !L || !eye || inside(p, L) || dist(p, L) > NEAR) return 1;
    return blocked(p, eye, L) ? FADED : 1;
  }

  /** AS-0670: the avatar is inside and the camera sits outside the front wall (a player just inside the door is framed from out the door):
   * the FRONT wall (its own material) is see-through so the room, the missions board and the bed show. Otherwise 1. */
  function frontTarget(p, eye, L) {
    if (!p || !eye || !L || !inside(p, L)) return 1;
    return eye.z < L.cz - L.halfD + L.wallT / 2 ? FADED : 1;
  }

  /** AS-0688: the avatar is outside but the camera eye sits inside the station's footprint (it hugs a wall, facing away from it, and the camera
   * keeps a minimum distance): the room's boards and posters would sit between the eye and the avatar, so render/station.js hides them. */
  function hideInside(p, eye, L) {
    if (!p || !eye || !L || inside(p, L)) return false;
    return eye.x > L.cx - L.halfW && eye.x < L.cx + L.halfW && eye.z > L.cz - L.halfD && eye.z < L.cz + L.halfD;
  }

  SA.wallFade = { hideInside: hideInside, frontTarget: frontTarget, NEAR: NEAR, MAX_COVER: MAX_COVER, FADED: FADED, cover: cover, target: target, inside: inside, dist: dist };
})(typeof window !== 'undefined' ? window : globalThis);
