/* SA.render.createForestStreams(THREE, { scene, world }): the small forest streams and their stepping stones (AS-0301).
 *   - Water: ONE merged ribbon mesh for every stream (3 vertices across, a vertex per metre along), laid on the terrain (each vertex sits a hand
 *     above SA.map.groundHeight, so it follows the slopes) and ending inside the river. It uses the same shader wave as the river and pond
 *     (SA.render.applyWaterWave, game/render/world.js) on the world's shared clock, so the surface moves with no per-frame allocation.
 *   - Stones: flat-topped stones, one InstancedMesh per 64 m ground cell (SA.render.chunkedInstances, AS-0731). A stone's top is `h` above the ground, exactly what SA.forestStreams.stoneSolids()
 *     tells SA.player (a low solid: hop onto it and stand on top, AS-0176).
 * The layout is the pure, seeded SA.forestStreams (game/forest-streams.js). The ground is not carved, so wading is the existing shallows rule (AS-0109).
 *
 *   fs.group  THREE.Group (already added to the scene)     fs.meshes  [water, ...stone cells, foam]; names 'forest-stream-water', 'forest-stream-stones@ix,iz'
 *   fs.stoneMeshes  the stone cell meshes only
 *   fs.stats() { streams, stones, waterTriangles }
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  SA.render = SA.render || {};

  var LIFT_MID = 0.13, LIFT_EDGE = 0.08;   // water above the ground (the wave is +-0.045): a shallow film that hugs the bed

  function waterGeometry(THREE, list) {
    var M = SA.map, F = SA.forestStreams, pos = [], idx = [];
    list.forEach(function (st) {
      var pts = st.points, base = pos.length / 3;
      pts.forEach(function (p, i) {
        var a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
        var nx = -dz / l, nz = dx / l, hw = F.halfAt(i), lx = p[0] + nx * hw, lz = p[1] + nz * hw, rx = p[0] - nx * hw, rz = p[1] - nz * hw;
        pos.push(lx, M.groundHeight(lx, lz) + LIFT_EDGE, lz, p[0], M.groundHeight(p[0], p[1]) + LIFT_MID, p[1], rx, M.groundHeight(rx, rz) + LIFT_EDGE, rz);
        if (i > 0) {
          var q = base + (i - 1) * 3, c = base + i * 3;
          idx.push(q, q + 1, c, q + 1, c + 1, c, q + 1, q + 2, c + 1, q + 2, c + 2, c + 1);
        }
      });
    });
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    return geo;
  }

  // Foam edge (AS-0304): a thin white strip on each bank, centred on the water's edge (FOAM_IN inside the water, FOAM_OUT on the bank).
  var FOAM_IN = 0.06, FOAM_OUT = 0.12, FOAM_LIFT = 0.1;

  function foamGeometry(THREE, list) {
    var M = SA.map, F = SA.forestStreams, pos = [], idx = [];
    list.forEach(function (st) {
      var pts = st.points;
      [1, -1].forEach(function (side) {   // one strip per bank: vertices (inner, outer) per stream point
        var base = pos.length / 3;
        pts.forEach(function (p, i) {
          var a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
          var nx = -dz / l * side, nz = dx / l * side, hw = F.halfAt(i);
          var ix = p[0] + nx * (hw - FOAM_IN), iz = p[1] + nz * (hw - FOAM_IN), ox = p[0] + nx * (hw + FOAM_OUT), oz = p[1] + nz * (hw + FOAM_OUT);
          pos.push(ix, M.groundHeight(ix, iz) + FOAM_LIFT, iz, ox, M.groundHeight(ox, oz) + FOAM_LIFT, oz);
          if (i > 0) { var q = base + (i - 1) * 2, c = base + i * 2; idx.push(q, q + 1, c, q + 1, c + 1, c); }
        });
      });
    });
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    return geo;
  }

  function stoneGeometry(THREE) {
    var g = new THREE.CylinderGeometry(0.85, 1, 1, 7, 1);   // flat top at y = 0.5, a slightly wider foot
    g.translate(0, 0.5, 0);                                  // y 0..1, scaled by the stone's top height
    return g;
  }

  /** The stepping stones, one InstancedMesh per ground cell (AS-0731: chunked, so each is culled by a real bounding sphere). */
  function stoneMeshes(THREE, stones, group) {
    var lo = new THREE.Color('#8a8d86'), hi = new THREE.Color('#bdb59c');
    return SA.render.chunkedInstances.build(THREE, { group: group, items: stones, layers: [{
      name: 'forest-stream-stones', geometry: stoneGeometry(THREE), material: new THREE.MeshPhongMaterial({ color: 0xffffff, flatShading: true, specular: 0x000000 }),
      place: function (s, i, o) {
        o.position.set(s.x, SA.map.groundHeight(s.x, s.z) - 0.06, s.z);   // sunk a little so the foot never floats on a slope
        o.rotation.set(0, s.rot, 0);
        o.scale.set(s.r, s.h + 0.06, s.r);
      },
      color: function (s, i, c) { c.copy(lo).lerp(hi, s.tone); },
    }] }).meshes;
  }

  SA.render.createForestStreams = function (THREE, opts) {
    var list = SA.forestStreams.streams(), group = new THREE.Group(), uTime = opts.world && opts.world.userData.uTime ? opts.world.userData.uTime : { value: 0 };
    group.name = 'forest-streams';
    var mat = new THREE.MeshPhongMaterial({ color: '#5bb4cf', transparent: true, opacity: 0.8, flatShading: true, specular: 0x000000, side: THREE.DoubleSide, depthWrite: false });
    if (SA.render.applyWaterWave) SA.render.applyWaterWave(mat, uTime, 'stream');
    var water = new THREE.Mesh(waterGeometry(THREE, list), mat);
    water.name = 'forest-stream-water';
    water.renderOrder = 1;
    var stones = [];   // (the ribbons are plain meshes: three.js computes their bounding sphere from the vertices, so they stay frustum culled)
    list.forEach(function (st) { stones = stones.concat(st.stones); });
    var foam = new THREE.Mesh(foamGeometry(THREE, list), new THREE.MeshBasicMaterial({ color: '#f4fbff', transparent: true, opacity: 0.85, side: THREE.DoubleSide,
      depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    foam.name = 'forest-stream-foam';
    foam.renderOrder = 2;
    group.add(water, foam);
    var stoneM = stoneMeshes(THREE, stones, group);
    opts.scene.add(group);
    return {
      group: group, meshes: [water].concat(stoneM, [foam]), stoneMeshes: stoneM,
      stats: function () { return { streams: list.length, stones: stones.length, waterTriangles: water.geometry.index.count / 3, foamTriangles: foam.geometry.index.count / 3 }; },
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
