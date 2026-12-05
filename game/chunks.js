/* SA.chunks: pure spatial-cell maths for chunked instancing (AS-0730, slice 1/5 of AS-0698). No THREE, no DOM.
 * A world-spanning InstancedMesh cannot be frustum culled (its geometry's bounding sphere is the unit shape), so the render helper
 * (game/render/chunked-instances.js) splits the instances into square cells on the ground (CELL metres, 64) and builds one mesh per cell, each with a
 * bounding sphere that really contains its instances.
 *
 *   SA.chunks.CELL                          default cell size (m)
 *   SA.chunks.assign(points, size?)         -> [{ key, ix, iz, indices }]  every point index lands in exactly one cell, in input order within a cell;
 *                                             cells sorted by (ix, iz) so the result is deterministic. points are {x, z}.
 *   SA.chunks.boxSphere(min, max, e)        -> { x, y, z, r }  sphere containing the box [min,max] (3-arrays) after the column-major 4x4 matrix `e`
 *   SA.chunks.union(spheres, pad?)          -> { x, y, z, r }  one sphere containing every sphere ({x,y,z,r}), grown by `pad`; null when empty
 *   SA.chunks.contains(outer, inner, eps?)  true when `inner` lies wholly inside `outer`
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  // Cell size (m). AS-0730 asked for ~32; measured on today's 224 x 72 map (test/chunks-draw-budget.test.js) 32 m adds draw calls (22 -> 26-27 in the selva) because
  // each extra cell repeats every look, while 64 m keeps draw calls <= the unchunked count at every viewpoint and still culls whole biomes (montaña: 22 -> 5).
  // AS-0743: re-measured on the shipped 320 x 100 map (walks end to end, low-quality far plane): 64 m still culls well (p90 22 calls, max 36, vs 24 unchunked) and
  // 24..160 m all land in 23..42 calls, so 64 stays (test/chunks-draw-budget.test.js). Retune only if that walk gets clearly worse.
  var CELL = 64;

  function assign(points, size) {
    var s = size > 0 ? size : CELL, byKey = {}, cells = [];
    for (var i = 0; i < points.length; i++) {
      var ix = Math.floor(points[i].x / s), iz = Math.floor(points[i].z / s), key = ix + ',' + iz;
      if (!byKey[key]) { byKey[key] = { key: key, ix: ix, iz: iz, indices: [] }; cells.push(byKey[key]); }
      byKey[key].indices.push(i);
    }
    cells.sort(function (a, b) { return a.ix - b.ix || a.iz - b.iz; });
    return cells;
  }

  function boxSphere(min, max, e) {
    var lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], pts = [], k, a, b, c;
    for (a = 0; a < 2; a++) for (b = 0; b < 2; b++) for (c = 0; c < 2; c++) {
      var x = a ? max[0] : min[0], y = b ? max[1] : min[1], z = c ? max[2] : min[2];
      var p = [e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]];
      pts.push(p);
      for (k = 0; k < 3; k++) { if (p[k] < lo[k]) lo[k] = p[k]; if (p[k] > hi[k]) hi[k] = p[k]; }
    }
    var cx = (lo[0] + hi[0]) / 2, cy = (lo[1] + hi[1]) / 2, cz = (lo[2] + hi[2]) / 2, r = 0;
    pts.forEach(function (p) { r = Math.max(r, Math.hypot(p[0] - cx, p[1] - cy, p[2] - cz)); });
    return { x: cx, y: cy, z: cz, r: r };
  }

  function union(spheres, pad) {
    if (!spheres.length) return null;
    var lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    spheres.forEach(function (s) {
      var c = [s.x, s.y, s.z];
      for (var k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], c[k] - s.r); hi[k] = Math.max(hi[k], c[k] + s.r); }
    });
    var cx = (lo[0] + hi[0]) / 2, cy = (lo[1] + hi[1]) / 2, cz = (lo[2] + hi[2]) / 2, r = 0;
    spheres.forEach(function (s) { r = Math.max(r, Math.hypot(s.x - cx, s.y - cy, s.z - cz) + s.r); });
    return { x: cx, y: cy, z: cz, r: r + (pad || 0) };
  }

  function contains(outer, inner, eps) {
    return Math.hypot(inner.x - outer.x, inner.y - outer.y, inner.z - outer.z) + inner.r <= outer.r + (eps || 1e-9);
  }

  SA.chunks = { CELL: CELL, assign: assign, boxSphere: boxSphere, union: union, contains: contains };
})(typeof window !== 'undefined' ? window : globalThis);
