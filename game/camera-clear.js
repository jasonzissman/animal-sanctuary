/* SA.camera.viewCover / coverClear (AS-0638): the anti-lost chase camera. Pure (no THREE, no DOM); load after game/camera.js.
 * SA.camera.clearPath keeps the camera off the line to the avatar, but a trunk or wall right BESIDE the camera (or the minClear floor) could
 * still fill the side of the view ("a huge dark trunk covering the right side"). These measure that and pull the camera in until it is small.
 *
 *   SA.camera.viewCover(cam, aim, player, obstacles, walls, o?) -> 0..1
 *       the share of the horizontal view (o.fovDeg vertical, o.aspect) covered by obstacle circles ([x, z, r]) and wall boxes ({ x0..z1 })
 *       that sit between the camera and the avatar (nearer than `aim`, the point the camera looks at). Solids the avatar hugs (a tree it
 *       stands next to, the station it is inside) are skipped, so they never push the camera into the avatar.
 *   SA.camera.coverClear(player, want, obstacles, walls, o?) -> distance (0..full) along the player -> want line the camera may go and
 *       still cover <= o.maxCover (COVER.max) of the view; shorter only when needed (never below COVER.minKeep of the full distance, nor
 *       below min(full, o.minDist = COVER.minDist) so the avatar's head stays in frame, AS-0655).
 *   SA.camera.COVER  { max: 0.3, steps: 10, minKeep: 0.25, hug: 0.6, minDist: 2.2 }
 */
(function (root) {
  'use strict';
  var SA = root.SA, C = SA.camera, RAD = Math.PI / 180;
  var COVER = { max: 0.3, steps: 10, minKeep: 0.25, hug: 0.6, minDist: 2.2 };

  function num(v, d) { return typeof v === 'number' && isFinite(v) ? v : d; }

  function halfH(o) { return Math.atan(Math.tan(num(o && o.fovDeg, C.DEFAULTS.fovDeg) * RAD / 2) * num(o && o.aspect, 4 / 3)); }

  function circleSpan(cam, ux, uz, ob) {
    var cx = ob[0] - cam.x, cz = ob[1] - cam.z, r = ob[2], d = Math.hypot(cx, cz);
    if (d <= r) return [-Math.PI / 2, Math.PI / 2];   // the camera is inside it
    var fwd = cx * ux + cz * uz;
    if (fwd <= 0) return null;
    var a = Math.atan2(cx * uz - cz * ux, fwd), hw = Math.asin(r / d);   // signed angle off the view axis (only the sign convention matters)
    return [a - hw, a + hw];
  }

  function boxSpan(cam, ux, uz, w) {
    if (cam.x >= w.x0 && cam.x <= w.x1 && cam.z >= w.z0 && cam.z <= w.z1) return [-Math.PI / 2, Math.PI / 2];
    var lo = Infinity, hi = -Infinity, any = false;
    [[w.x0, w.z0], [w.x1, w.z0], [w.x0, w.z1], [w.x1, w.z1]].forEach(function (c) {
      var cx = c[0] - cam.x, cz = c[1] - cam.z, fwd = cx * ux + cz * uz, side = cx * uz - cz * ux;
      if (fwd > 0.05) any = true;
      var a = fwd > 0.05 ? Math.atan2(side, fwd) : (side >= 0 ? Math.PI / 2 : -Math.PI / 2);
      lo = Math.min(lo, a); hi = Math.max(hi, a);
    });
    return any ? [lo, hi] : null;
  }

  function viewCover(cam, aim, player, obstacles, walls, o) {
    var cx = num(cam && cam.x, 0), cz = num(cam && cam.z, 0), dx = num(aim && aim.x, cx) - cx, dz = num(aim && aim.z, cz) - cz;
    var dist = Math.hypot(dx, dz);
    if (!(dist > 0)) return 0;
    var ux = dx / dist, uz = dz / dist, px = num(player && player.x, 0), pz = num(player && player.z, 0), spans = [], c = { x: cx, z: cz };
    (Array.isArray(obstacles) ? obstacles : []).forEach(function (ob) {
      var x = num(ob && ob[0], NaN), z = num(ob && ob[1], NaN), r = num(ob && ob[2], 0);
      if (x !== x || z !== z || !(r > 0)) return;
      if (Math.hypot(x - px, z - pz) <= r + COVER.hug) return;                // the avatar hugs it: not "between"
      if (Math.hypot(x - cx, z - cz) - r > dist) return;                      // beyond the avatar
      var s = circleSpan(c, ux, uz, [x, z, r]);
      if (s) spans.push(s);
    });
    (Array.isArray(walls) ? walls : []).forEach(function (w) {
      if (!w || num(w.x0, NaN) !== num(w.x0, NaN) || num(w.x1, NaN) !== num(w.x1, NaN) || num(w.z0, NaN) !== num(w.z0, NaN) || num(w.z1, NaN) !== num(w.z1, NaN)) return;
      if (px >= w.x0 - COVER.hug && px <= w.x1 + COVER.hug && pz >= w.z0 - COVER.hug && pz <= w.z1 + COVER.hug) return;   // inside or against it
      var nx = Math.max(w.x0, Math.min(cx, w.x1)), nz = Math.max(w.z0, Math.min(cz, w.z1));
      if (Math.hypot(nx - cx, nz - cz) > dist) return;                        // beyond the avatar
      var s = boxSpan(c, ux, uz, w);
      if (s) spans.push(s);
    });
    if (!spans.length) return 0;
    var half = halfH(o), total = 0, edge = -half;
    spans.map(function (s) { return [Math.max(s[0], -half), Math.min(s[1], half)]; })
      .filter(function (s) { return s[1] > s[0]; }).sort(function (a, b) { return a[0] - b[0]; })
      .forEach(function (s) { var from = Math.max(s[0], edge); if (s[1] > from) { total += s[1] - from; edge = s[1]; } });
    return Math.min(1, total / (2 * half));
  }

  function coverClear(player, want, obstacles, walls, o) {
    var px = num(player && player.x, 0), pz = num(player && player.z, 0), dx = num(want && want.x, px) - px, dz = num(want && want.z, pz) - pz;
    var full = Math.hypot(dx, dz);
    if (!(full > 0)) return 0;
    var max = num(o && o.maxCover, COVER.max), near = [];
    (Array.isArray(obstacles) ? obstacles : []).forEach(function (ob) {
      if (ob && Math.hypot(num(ob[0], 1e9) - px, num(ob[1], 1e9) - pz) < full + num(ob[2], 0) + 2) near.push(ob);
    });
    // AS-0655: foliage never pulls the camera closer than minDist (SA.camera.tightView keeps head + torso above the hotbar from there);
    // a camera that close is better than one so close the head leaves the top of the screen.
    var floor = Math.min(full, Math.max(full * COVER.minKeep, num(o && o.minDist, COVER.minDist)));
    for (var i = 0; i <= COVER.steps; i++) {
      var f = 1 - i / COVER.steps * (1 - COVER.minKeep), cam = { x: px + dx * f, z: pz + dz * f };
      if (full * f <= floor) return floor;
      if (viewCover(cam, player, player, near, walls, o) <= max) return full * f;
    }
    return floor;
  }

  C.viewCover = viewCover;
  C.coverClear = coverClear;
  C.COVER = COVER;
})(typeof window !== 'undefined' ? window : globalThis);
