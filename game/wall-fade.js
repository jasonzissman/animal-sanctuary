/* SA.wallFade (AS-0669): the station wall must never fill the chase view. Pure (no THREE, no DOM): how much of the view the wall boxes
 * cover (a coarse ray / box slab test), and the opacity the walls should have: see-through (FADED) while the avatar is outside and within
 * NEAR metres of the station and the wall would cover more than MAX_COVER of the view; fully opaque otherwise. Inside the room the walls
 * are the room (no fade). render/station.js eases the real wall material toward target(); test/station-wall-fade.test.js pins it.
 *   SA.wallFade.cover(eye, look, fovDeg, aspect, boxes, cols?, rows?) -> 0..1   share of the screen whose ray hits a box ({x0..z1})
 *   SA.wallFade.target(player, eye, look, fovDeg, aspect, layout) -> 1 (opaque) | FADED
 */
(function (root) {
  'use strict';
  var SA = root.SA = root.SA || {};
  var NEAR = 7, FADED = 0.25;
  var MAX_COVER = 0.2;   // the budget is 25% of the view; the coarse sampling grid gets a 5% margin

  function norm(v) { var l = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }

  function hits(e, d, b) {
    var lo = [b.x0, b.y0, b.z0], hi = [b.x1, b.y1, b.z1], t0 = 0, t1 = 1e9;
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

  function target(p, eye, look, fovDeg, aspect, L) {
    if (!p || !L || inside(p, L) || dist(p, L) > NEAR) return 1;
    return cover(eye, look, fovDeg, aspect, L.walls) > MAX_COVER ? FADED : 1;
  }

  /** AS-0670: the avatar is inside and the camera sits outside the front wall (a player just inside the door is framed from out the door):
   * the FRONT wall (its own material) is see-through so the room, the missions board and the bed show. Otherwise 1. */
  function frontTarget(p, eye, L) {
    if (!p || !eye || !L || !inside(p, L)) return 1;
    return eye.z < L.cz - L.halfD + L.wallT / 2 ? FADED : 1;
  }

  SA.wallFade = { frontTarget: frontTarget, NEAR: NEAR, MAX_COVER: MAX_COVER, FADED: FADED, cover: cover, target: target, inside: inside, dist: dist };
})(typeof window !== 'undefined' ? window : globalThis);
