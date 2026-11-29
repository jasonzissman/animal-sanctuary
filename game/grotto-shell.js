/* SA.grottoShell: the rock that hides each grotto from the outside (AS-0573). Pure (no THREE, no DOM; node:vm tested). Load after game/grotto-plan.js.
 * Everything is in the site's LOCAL frame (SA.grottoPlan: origin at the waterfall sheet, +x toward the pond), y is world height.
 *
 *   SA.grottoShell.get(site) -> { floor, roofTop, hoodTop, gapHalf, dome: { x, z, r, ky, y0, open, gapHalf },
 *        pillars: [{ x, z, r, y0, y1 }]  rock columns down both sides of the tunnel (one per grottoPlan wall rock, a hair fatter),
 *        slabs: [{ x, z, yaw, hx, hz, y0, y1 }]  oriented boxes: the tunnel's roof (from the cliff's back face to well inside the dome, so it hides the dome's
 *               doorway slot, which only opens as wide as the tunnel) and a square pad at a bend,
 *        cliff: [{ x, z, yaw: 0, hx, hz, y0, y1 }]  the waterfall's three blocks (the middle one a lintel over the tunnel) }
 *   SA.grottoShell.blocked(site, a, b) -> true when the segment a -> b ({x, y, z}, local) meets rock (cliff, tunnel columns or roof, the dome's shell outside
 *        its doorway slot). A point inside rock counts as blocked. The only way to see in is through the curtain, i.e. the tunnel mouth.
 * render/grotto.js builds its meshes from this same data, so what is drawn is what is tested.
 */
(function (root) {
  'use strict';
  var SA = root.SA = root.SA || {};

  var PAD = 0.12, HEAD = 2.4, ROOF_T = 0.5, DOME_KY = 1.2, SHELL_T = 0.18, DOOR_HALF = 0.95, INTO = 1.0, BACK = 0.3;
  var cache = {};

  function ground(site, lx, lz) { var w = SA.grottoPlan.toWorld(site, lx, lz); return SA.map.groundHeight(w.x, w.z); }

  function build(site) {
    var GP = SA.grottoPlan, C = site.chamber, R = C.r, Ro = R + SHELL_T, i, a;
    var floor = ground(site, C.lx, C.lz);
    for (i = 0; i < 12; i++) { a = i / 12 * Math.PI * 2; floor = Math.min(floor, ground(site, C.lx + Math.cos(a) * R, C.lz + Math.sin(a) * R)); }
    floor -= 0.3;
    var wallLow = Infinity, wallHigh = -Infinity, pillars = [];
    site.walls.forEach(function (w) {
      var l = GP.toLocal(site, w[0], w[1]), g = ground(site, l.lx, l.lz);
      wallLow = Math.min(wallLow, g); wallHigh = Math.max(wallHigh, g);
      pillars.push({ x: l.lx, z: l.lz, r: w[2] + PAD, y0: 0, y1: 0 });
    });
    var domeTop = floor + DOME_KY * Ro, hoodTop = Math.max(site.tunnel.top, wallHigh + HEAD), roofTop = Math.max(hoodTop + ROOF_T, domeTop + 0.25);
    pillars.forEach(function (p) { p.y0 = wallLow - 0.5; p.y1 = roofTop; });

    var K = { x: -GP.TUNNEL_LEN, z: 0 }, ux = -Math.cos(C.open), uz = -Math.sin(C.open), len = Math.hypot(K.x - C.lx, K.z - C.lz), s0 = -BACK, s1 = Math.max(0.5, len - INTO);
    var halfW = GP.WALL_OFF + GP.WALL_R + PAD, slabs = [{ x: K.x + ux * (s0 + s1) / 2, z: K.z + uz * (s0 + s1) / 2, yaw: Math.atan2(uz, ux), hx: (s1 - s0) / 2, hz: halfW, y0: hoodTop, y1: roofTop }];
    if (Math.abs(Math.abs(C.open) - Math.PI) > 1e-3) slabs.push({ x: K.x, z: K.z, yaw: 0, hx: halfW, hz: halfW, y0: hoodTop, y1: roofTop });   // a bend: a pad over its corner

    var W = site.pool, ox = W.local ? 0 : W.fx, oz = W.local ? 0 : W.z, cliff = W.cliff.map(function (c, k) {
      var y0 = c.y, h = c.h;
      if (k === 1) { y0 = Math.min(site.tunnel.top, c.y + c.h - 0.3); h = c.y + c.h - y0; }   // the lintel (render/waterfall.js)
      return { x: c.x - ox, z: c.z - oz, yaw: 0, hx: c.d / 2, hz: c.w / 2, y0: y0, y1: y0 + h };
    });
    return { floor: floor, roofTop: roofTop, hoodTop: hoodTop, gapHalf: Math.asin(Math.min(0.99, DOOR_HALF / Ro)),
      dome: { x: C.lx, z: C.lz, r: Ro, ky: DOME_KY, y0: floor, open: C.open }, pillars: pillars, slabs: slabs, cliff: cliff };
  }

  function get(site) { return cache[site.id] || (cache[site.id] = build(site)); }

  // ---- segment tests: clip the parameter interval [0, 1] ----
  function clip(iv, p, d, lo, hi) {
    if (Math.abs(d) < 1e-9) { if (p < lo || p > hi) iv[1] = -1; return; }
    var t1 = (lo - p) / d, t2 = (hi - p) / d;
    iv[0] = Math.max(iv[0], Math.min(t1, t2)); iv[1] = Math.min(iv[1], Math.max(t1, t2));
  }
  function hitBox(b, p, q) {
    var c = Math.cos(b.yaw), s = Math.sin(b.yaw), ax = p.x - b.x, az = p.z - b.z, dx = q.x - p.x, dz = q.z - p.z, iv = [0, 1];
    clip(iv, ax * c + az * s, dx * c + dz * s, -b.hx, b.hx);
    clip(iv, -ax * s + az * c, -dx * s + dz * c, -b.hz, b.hz);
    clip(iv, p.y, q.y - p.y, b.y0, b.y1);
    return iv[0] <= iv[1];
  }
  function hitPillar(c, p, q) {
    var iv = [0, 1], dx = q.x - p.x, dz = q.z - p.z, ax = p.x - c.x, az = p.z - c.z, A = dx * dx + dz * dz;
    clip(iv, p.y, q.y - p.y, c.y0, c.y1);
    if (A < 1e-12) { if (ax * ax + az * az > c.r * c.r) return false; }
    else {
      var B = ax * dx + az * dz, D = B * B - A * (ax * ax + az * az - c.r * c.r);
      if (D < 0) return false;
      var sq = Math.sqrt(D); iv[0] = Math.max(iv[0], (-B - sq) / A); iv[1] = Math.min(iv[1], (-B + sq) / A);
    }
    return iv[0] <= iv[1];
  }
  function hitDome(S, p, q) {   // the shell's surface (a half ellipsoid) except its doorway slot
    var d = S.dome, ky = d.ky * d.r, ax = (p.x - d.x) / d.r, ay = (p.y - d.y0) / ky, az = (p.z - d.z) / d.r;
    var dx = (q.x - p.x) / d.r, dy = (q.y - p.y) / ky, dz = (q.z - p.z) / d.r, A = dx * dx + dy * dy + dz * dz, B = ax * dx + ay * dy + az * dz, D = B * B - A * (ax * ax + ay * ay + az * az - 1);
    if (A < 1e-12 || D < 0) return false;
    var sq = Math.sqrt(D), ts = [(-B - sq) / A, (-B + sq) / A];
    for (var i = 0; i < 2; i++) {
      var t = ts[i];
      if (t < 0 || t > 1) continue;
      var x = p.x + t * (q.x - p.x) - d.x, z = p.z + t * (q.z - p.z) - d.z, y = p.y + t * (q.y - p.y);
      if (y < d.y0) continue;
      var da = Math.atan2(z, x) - d.open; da = Math.atan2(Math.sin(da), Math.cos(da));
      if (Math.abs(da) >= S.gapHalf) return true;
    }
    return false;
  }

  function blocked(site, p, q) {
    var S = get(site), i;
    for (i = 0; i < S.cliff.length; i++) if (hitBox(S.cliff[i], p, q)) return true;
    for (i = 0; i < S.slabs.length; i++) if (hitBox(S.slabs[i], p, q)) return true;
    for (i = 0; i < S.pillars.length; i++) if (hitPillar(S.pillars[i], p, q)) return true;
    return hitDome(S, p, q);
  }

  SA.grottoShell = { get: get, blocked: blocked };
})(typeof window !== 'undefined' ? window : globalThis);
