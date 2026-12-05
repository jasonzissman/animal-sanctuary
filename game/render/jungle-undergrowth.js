/* SA.render.createJungleUndergrowth(THREE, { scene }): draws the selva's dense big-leaf undergrowth (SA.junglePlan.undergrowth, AS-0390, slice 3/4 of AS-0137).
 * Two InstancedMeshes, one per shape (fern, elephant-ear 'bigleaf'), each with shared geometry from SA.render.plantShapes, written once at build time.
 * Plants are soft scenery: nothing here is ever an obstacle, the player walks straight through them. They sway with one shared time uniform in the
 * vertex shader (the same trick as game/render/ground-cover.js), so update(dt) only advances a number and allocates nothing.
 *   view.group  THREE.Group (already added to the scene)   view.update(dt)   advance the wind   view.stats() { plants, drawCalls }   view.meshes
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  SA.render = SA.render || {};

  var SWAY = 0.12;   // bend (m) at the top of a unit-height shape: a little bigger than the grass, the leaves are broad
  var TINTS = { fern: ['#2e8a3e', '#3fa04a', '#68bd55'], bigleaf: ['#237a3c', '#2f9a48', '#58b85a'] };   // dark, mid, light by `tone`

  function windMaterial(THREE, uTime) {
    var m = new THREE.MeshPhongMaterial({ color: 0xffffff, vertexColors: true, flatShading: true, specular: 0x000000 });
    m.onBeforeCompile = function (shader) {
      shader.uniforms.uTime = uTime;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n' +
          'float swayPhase = uTime * 1.3 + instanceMatrix[3].x * 0.35 + instanceMatrix[3].z * 0.5;\n' +
          'float swayBend = position.y * position.y * ' + SWAY.toFixed(3) + ';\n' +
          'transformed.x += sin(swayPhase) * swayBend;\n' +
          'transformed.z += cos(swayPhase * 0.8) * swayBend * 0.6;');
    };
    m.customProgramCacheKey = function () { return 'jungle-undergrowth-sway'; };
    return m;
  }

  SA.render.createJungleUndergrowth = function (THREE, opts) {
    var plants = SA.junglePlan.undergrowthGet().plants, S = SA.render.plantShapes, group = new THREE.Group(), meshes = [], uTime = { value: 0 };
    var mat = windMaterial(THREE, uTime), total = 0;
    group.name = 'jungle-undergrowth';
    ['fern', 'bigleaf'].forEach(function (kind) {
      var list = plants.filter(function (p) { return p.kind === kind; });
      if (!list.length || !S.SHAPES[kind]) return;
      var QD = SA.qualityDetail, ord = QD ? QD.order(list.length, 7 + kind.length) : null;
      var cols = TINTS[kind].map(function (h) { return new THREE.Color(h); });
      var items = list.map(function (_, i) { return list[ord ? ord[i] : i]; });   // shuffled once, so a prefix of each cell is an even random subset (AS-0413)
      // One mesh per ~32 m cell (AS-0730) so frustum culling works; pad covers the vertex-shader sway.
      var cells = SA.render.chunkedInstances.build(THREE, { group: group, items: items, pad: 0.6, layers: [{
        name: 'jungle-undergrowth-' + kind, geometry: S.SHAPES[kind](THREE), material: mat,
        place: function (p, i, ob) { ob.position.set(p.x, p.y - 0.05, p.z); ob.rotation.set(0, p.rot, 0); ob.scale.set(p.scale, p.scale * (0.9 + p.lean * 0.3), p.scale); },
        color: function (p, i, col) { var lo = p.tone < 0.5 ? 0 : 1; col.lerpColors(cols[lo], cols[lo + 1], (p.tone - lo * 0.5) * 2); },   // dark -> mid -> light across `tone`
      }] }).meshes;
      cells.forEach(function (m) { meshes.push(m); });
      total += list.length;
      if (QD) QD.subscribe(function (q) { cells.forEach(function (m) { m.count = QD.count(m.userData.chunk.total, q.grass); }); });   // reveal a prefix: no rebuild
    });
    if (opts && opts.scene) opts.scene.add(group);
    return {
      group: group, meshes: meshes,
      update: function (dt) { uTime.value += dt || 0; },
      stats: function () { return { plants: total, drawCalls: meshes.length }; },
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
