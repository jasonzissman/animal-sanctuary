/* SA.render.stationRail (AS-0263): a low, purely visual rail round the research station's roof edge, open on the front (the door / approach
 * side, where a player scrambles up) so the edge still reads as an edge and the way up stays clear. It adds NO collision and changes no
 * standing height (SA.station.climbTarget / SA.climb are untouched); AS-0160's lookout railing is separate (render/lookouts.js).
 *
 *   SA.render.stationRail.plan(L) -> { top, gap: { x0, x1 }, rails: [box], posts: [box] }   pure (no THREE); box = { x0, x1, y0, y1, z0, z1 }
 *   SA.render.stationRail.build(THREE, material, L) -> THREE.Group   flat-shaded boxes from the plan
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  SA.render = SA.render || {};

  var INSET = 0.12, HEIGHT = 0.42, BAR = 0.09, POST = 0.14, STEP = 1.7, GAP_W = 3.2;

  function box(x0, x1, y0, y1, z0, z1) { return { x0: x0, x1: x1, y0: y0, y1: y1, z0: z0, z1: z1 }; }

  /** Runs [a, b] along one side from lo to hi, with the gap (if any) cut out of it. */
  function runs(lo, hi, gap) {
    if (!gap) return [[lo, hi]];
    return [[lo, gap[0]], [gap[1], hi]];
  }

  function plan(L) {
    var o = L.roof.overhang, top = L.roof.y + L.roof.thickness;
    var x0 = L.cx - L.halfW - o + INSET, x1 = L.cx + L.halfW + o - INSET, z0 = L.cz - L.halfD - o + INSET, z1 = L.cz + L.halfD + o - INSET;
    var gap = { x0: L.cx - GAP_W / 2, x1: L.cx + GAP_W / 2 };   // centred on the door, in the front (-z) edge
    var rails = [], posts = [], h = BAR / 2;
    function post(x, z) { posts.push(box(x - POST / 2, x + POST / 2, top, top + HEIGHT, z - POST / 2, z + POST / 2)); }
    function alongX(z, list) {   // a front/back side: bars run along x
      list.forEach(function (r) {
        rails.push(box(r[0], r[1], top + HEIGHT - BAR, top + HEIGHT, z - h, z + h));
        var n = Math.max(1, Math.round((r[1] - r[0]) / STEP));
        for (var i = 0; i <= n; i++) post(r[0] + (r[1] - r[0]) * i / n, z);
      });
    }
    function alongZ(x, list) {
      list.forEach(function (r) {
        rails.push(box(x - h, x + h, top + HEIGHT - BAR, top + HEIGHT, r[0], r[1]));
        var n = Math.max(1, Math.round((r[1] - r[0]) / STEP));
        for (var i = 0; i <= n; i++) post(x, r[0] + (r[1] - r[0]) * i / n);
      });
    }
    alongX(z0, runs(x0, x1, [gap.x0, gap.x1]));
    alongX(z1, runs(x0, x1, null));
    alongZ(x0, runs(z0, z1, null));
    alongZ(x1, runs(z0, z1, null));
    return { top: top, height: HEIGHT, gap: gap, rails: rails, posts: posts };
  }

  function build(THREE, material, L) {
    var p = plan(L), g = new THREE.Group();
    g.name = 'station-rail';
    p.rails.concat(p.posts).forEach(function (b) {
      var mesh = new THREE.Mesh(new THREE.BoxGeometry(b.x1 - b.x0, b.y1 - b.y0, b.z1 - b.z0), material);
      mesh.position.set((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2);
      g.add(mesh);
    });
    return g;
  }

  SA.render.stationRail = { plan: plan, build: build };
})(typeof window !== 'undefined' ? window : globalThis);
