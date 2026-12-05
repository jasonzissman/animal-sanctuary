/* SA.render.createMountainBoulders(THREE, { scene }): draws the montaña's seeded boulder field (SA.mountainPlan, AS-0309) with THREE.InstancedMesh,
 * built once, no per-frame work. One InstancedMesh per rock kind + variant that is used (at most 12, usually fewer), each sharing the
 * flat-shaded geometry of game/render/rocks.js; the grey granite colours come per instance (setColorAt), so the whole field costs a handful
 * of draw calls. Needs SA.render.rocks (the geometry) and SA.mountainPlan.
 *   field.group  THREE.Group (already added to the scene)   field.stats() { boulders, drawCalls }
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  SA.render = SA.render || {};

  SA.render.createMountainBoulders = function (THREE, opts) {
    var list = SA.mountainPlan.get().boulders, group = new THREE.Group(), R = SA.render.rocks.create(THREE), buckets = {}, keys = [];
    group.name = 'mountain-boulders';
    list.forEach(function (b) {
      var k = b.kind + b.variant;
      if (!buckets[k]) { buckets[k] = []; keys.push(k); }
      buckets[k].push(b);
    });
    var mat = new THREE.MeshPhongMaterial({ color: 0xffffff, flatShading: true, specular: 0x000000 });
    var drawCalls = 0;
    keys.forEach(function (k) {
      // One mesh per ~32 m cell per rock kind (AS-0730) so frustum culling works.
      drawCalls += SA.render.chunkedInstances.build(THREE, { group: group, items: buckets[k], layers: [{
        name: 'mountain-boulders-' + k, geometry: R.geometry(buckets[k][0].kind, buckets[k][0].variant), material: mat, castShadow: true,
        place: function (b, i, o) {
          o.position.set(b.x, b.y, b.z);
          o.rotation.set(b.tilt[0], b.yaw, b.tilt[1]);
          o.scale.set(b.size * b.scale[0], b.size * b.scale[1], b.size * b.scale[2]);
        },
        color: function (b, i, c) { c.set(b.color); },
      }] }).meshes.length;
    });
    if (opts && opts.scene) opts.scene.add(group);
    return { group: group, stats: function () { return { boulders: list.length, drawCalls: drawCalls }; } };
  };
})(typeof window !== 'undefined' ? window : globalThis);
