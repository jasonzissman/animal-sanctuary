/* SA.render.createJungleFlowers(THREE, { scene }): draws the selva's bright flowers (SA.junglePlan.flowersGet, AS-0391, slice 4/4 of AS-0137).
 * Three InstancedMeshes over the same instance list (stems, blooms, centres), each with its own small shared geometry and ONE shared material per
 * look (the bloom's colour is per instance), all written once at build time: update() does not exist, nothing is allocated per frame.
 * Flowers are soft scenery: never an obstacle.   view.group (already added to the scene)   view.stats() { flowers, colors, drawCalls }   view.meshes
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  SA.render = SA.render || {};

  SA.render.createJungleFlowers = function (THREE, opts) {
    var list = SA.junglePlan.flowersGet(), group = new THREE.Group(), meshes = [], n = list.length;
    var palette = SA.junglePlan.FLOWER_COLORS, used = {};
    group.name = 'jungle-flowers';
    function mat(hex) { return new THREE.MeshPhongMaterial({ color: hex, flatShading: true, specular: 0x000000 }); }
    if (n) {
      var QD = SA.qualityDetail, ord = QD ? QD.order(n, 11) : null;
      var items = list.map(function (_, i) { return list[ord ? ord[i] : i]; });   // shuffled once, so a prefix of each cell is an even random subset (AS-0413)
      items.forEach(function (f) { used[f.color] = true; });
      // One mesh per ~32 m cell per look (AS-0730): frustum culling works, so flowers behind the camera cost nothing.
      meshes = SA.render.chunkedInstances.build(THREE, { group: group, items: items, layers: [
        { name: 'jungle-flower-stems', geometry: new THREE.CylinderGeometry(0.025, 0.035, 1, 4), material: mat(0x3f9a45), place: function (f, i, ob) {
          ob.rotation.set(0, f.rot, 0); ob.scale.set(1, f.h, 1); ob.position.set(f.x, f.y + f.h / 2 - 0.03, f.z); } },
        { name: 'jungle-flower-blooms', geometry: new THREE.CylinderGeometry(0.2, 0.07, 0.12, 7), material: mat(0xffffff), place: function (f, i, ob) {   // a petal cup: colour per instance
          ob.rotation.set(0, f.rot, 0); ob.scale.set(1, 1, 1); ob.position.set(f.x, f.y + f.h, f.z); }, color: function (f, i, col) { col.set(palette[f.color]); } },
        { name: 'jungle-flower-hearts', geometry: new THREE.SphereGeometry(0.075, 5, 4), material: mat(0xffc531), place: function (f, i, ob) {
          ob.rotation.set(0, f.rot, 0); ob.scale.set(1, 1, 1); ob.position.set(f.x, f.y + f.h + 0.07, f.z); } },
      ] }).meshes;
      if (QD) QD.subscribe(function (q) { meshes.forEach(function (m) { m.count = QD.count(m.userData.chunk.total, q.grass); }); });   // reveal a prefix: no rebuild
    }
    if (opts && opts.scene) opts.scene.add(group);
    return { group: group, meshes: meshes, stats: function () { return { flowers: n, colors: Object.keys(used).length, drawCalls: meshes.length }; } };
  };
})(typeof window !== 'undefined' ? window : globalThis);
