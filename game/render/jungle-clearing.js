/* SA.render.createJungleClearings(THREE, { scene }): soft slanted sun rays over each sunny clearing (SA.junglePlan.get().clearings, AS-0391; reshaped AS-0530).
 * Each clearing gets 3 thin ribbons (ONE mesh, ONE BufferGeometry) that lean toward the sun (the directional sun's offset, SA.render.SUN_SHADOW.offset)
 * and start just above the grass, under the giant trees' canopy. Brightness is baked into the vertex colours (the material is additive, so black = invisible):
 * it is 0 along both side edges and at the top, and low at the foot, so no ray has a hard silhouette or a visible end in mid-air.
 * ONE shared additive material; update(dt) only writes one number (its opacity) from the shared day/night clock and allocates nothing.
 *   SA.render.sunRays(cl, sun) -> { positions, colors, indices, top }   pure geometry data (no THREE), tested
 *   view.group (already added to the scene)   view.update(dt)   view.stats() { shafts, rays, drawCalls }   view.meshes
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  SA.render = SA.render || {};

  var OPACITY = 0.2, HEIGHT = 9;   // the giants stand ~15 m: the rays live under their canopy
  var RAYS = 3, HALF_W = 0.55, SPREAD = 1.5;   // ray count, half-width at the foot (metres), widening toward the top
  var ROWS = [[0, 0.25], [0.2, 1], [0.6, 0.55], [1, 0]];   // [fraction of HEIGHT, brightness]: a faint foot, a bright body, nothing at the top
  var COLS = [[-1, 0], [0, 1], [1, 0]];                     // [across the width, brightness]: soft edges
  var TINT = [1, 0.94, 0.66];                               // warm sunlight (the additive material colour is white)

  /** Pure geometry data for one clearing. sun = the sun's offset { x, y, z } (y > 0): the rays lean toward it. */
  SA.render.sunRays = function (cl, sun) {
    var s = sun && sun.y > 0 ? sun : { x: -30, y: 50, z: 20 };
    var lx = s.x / s.y, lz = s.z / s.y;   // metres of lean per metre of height
    var positions = [], colors = [], indices = [], top = 0;
    for (var i = 0; i < RAYS; i++) {
      var a = i * 2.1 + 0.4, phi = 0.5 + i * 1.05, r = cl.shaftR * (0.2 + 0.2 * i);
      var bx = cl.x + Math.cos(a) * r, bz = cl.z + Math.sin(a) * r, wx = Math.cos(phi), wz = Math.sin(phi);
      var len = HEIGHT * (1 - 0.12 * i), v0 = positions.length / 3;
      ROWS.forEach(function (row) {
        var h = row[0] * len, w = HALF_W * (1 + (SPREAD - 1) * row[0]);
        COLS.forEach(function (col) {
          positions.push(bx + lx * h + wx * w * col[0], cl.y + 0.05 + h, bz + lz * h + wz * w * col[0]);
          var k = row[1] * col[1];
          colors.push(TINT[0] * k, TINT[1] * k, TINT[2] * k);
        });
        top = Math.max(top, h);
      });
      for (var q = 0; q < ROWS.length - 1; q++) for (var c = 0; c < COLS.length - 1; c++) {
        var p = v0 + q * COLS.length + c, n = p + COLS.length;
        indices.push(p, p + 1, n, p + 1, n + 1, n);
      }
    }
    return { positions: positions, colors: colors, indices: indices, top: top };
  };

  SA.render.createJungleClearings = function (THREE, opts) {
    var list = SA.junglePlan.get().clearings, group = new THREE.Group(), meshes = [];
    var sun = SA.render.SUN_SHADOW && SA.render.SUN_SHADOW.offset;
    var mat = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, transparent: true, opacity: OPACITY, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
    group.name = 'jungle-clearings';
    list.forEach(function (cl) {
      var d = SA.render.sunRays(cl, sun), g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(d.positions), 3));
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(d.colors), 3));
      g.setIndex(d.indices);
      var m = new THREE.Mesh(g, mat);
      m.name = 'jungle-shaft-' + cl.id;
      g.computeBoundingSphere();   // AS-0730: the ribbons' own bounds (one mesh per clearing, already a cell), so frustum culling works
      m.raycast = function () {};   // never picked
      group.add(m);
      meshes.push(m);
    });
    if (opts && opts.scene) opts.scene.add(group);
    return {
      group: group, meshes: meshes,
      update: function () {
        var clock = SA.daynight && SA.daynight.instance && SA.daynight.instance();
        mat.opacity = OPACITY * (clock && clock.dark ? 1 - clock.dark() : 1);
      },
      stats: function () { return { shafts: meshes.length, rays: RAYS, drawCalls: meshes.length }; },
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
