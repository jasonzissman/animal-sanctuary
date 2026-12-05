/* SA.render.createJungleGiants(THREE, { scene }): draws the selva's giant trees (SA.junglePlan, AS-0388, slice 1/4 of AS-0137), built once.
 * Each giant is a tall wide trunk with a root flare, a broad canopy of three stacked tiers (the top tier is the flat top you stand on, at
 * SA.junglePlan topY) and hanging vines. Everything is shared geometry in a few InstancedMeshes (trunks, root flares, one per canopy tier, and ONE
 * for every vine segment, each vine a chain of slightly bent cylinders), split into ~32 m ground cells (AS-0730, SA.render.chunkedInstances) so
 * frustum culling works. Static: no update(), nothing allocated per frame. Flat-shaded Phong like game/render/trees.js; no textures.
 *   view.group  THREE.Group (already added to the scene)   view.stats() { giants, drawCalls, vineSegments }
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  SA.render = SA.render || {};

  var SEG = 9;                 // radial segments of the trunk and tiers: low-poly
  var VINE_SEGS = 4, VINE_R = 0.1;
  // The canopy tiers, top to bottom: radius as a fraction of the canopy radius (the top tier is the walkable topR), thickness, and how far its top face sits below topY.
  var TIERS = [{ rf: 0, h: 0.9, drop: 0, color: '#2f9e4a' }, { rf: 0.78, h: 1.2, drop: 1, color: '#2a8a44' }, { rf: 1, h: 1.3, drop: 2.2, color: '#237a3c' }];

  SA.render.createJungleGiants = function (THREE, opts) {
    var giants = SA.junglePlan.get().giants, group = new THREE.Group(), CI = SA.render.chunkedInstances;
    var up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3();
    group.name = 'jungle-giants';

    function flat() { return new THREE.MeshPhongMaterial({ color: 0xffffff, flatShading: true, specular: 0x000000 }); }
    function layer(geo, name, shadow, place, color) { return { name: name, geometry: geo, material: flat(), castShadow: shadow, place: place, color: color }; }

    // One layer per part, over the giants; one cell mesh each per ~32 m cell.
    var layers = [
      layer(new THREE.CylinderGeometry(0.72, 1, 1, SEG), 'jungle-giant-trunks', true, function (g, i, o) {
        // Trunk: sunk a little into the ground, up to just under the top tier.
        o.rotation.set(0, g.yaw, 0);
        o.position.set(g.x, g.y - 1 + (g.height - 1) / 2, g.z);
        o.scale.set(g.trunkR, g.height - 0.5 + 1, g.trunkR);
      }, function (g, i, c) { c.set('#7a5a3a'); }),
      layer(new THREE.CylinderGeometry(0.8, 1, 1, SEG), 'jungle-giant-roots', true, function (g, i, o) {   // a wider, short base: the buttress roots
        o.rotation.set(0, g.yaw, 0);
        o.position.set(g.x, g.y + 1.2, g.z);
        o.scale.set(g.trunkR * 1.55, 3.4, g.trunkR * 1.55);
      }, function (g, i, c) { c.set('#6a4c30'); }),
    ].concat(TIERS.map(function (t, k) {
      return layer(new THREE.CylinderGeometry(0.82, 1, 1, SEG + 1), 'jungle-giant-canopy-' + k, true, function (g, i, o) {
        var r = t.rf ? g.canopyR * t.rf : g.topR;
        o.rotation.set(0, g.yaw, 0);
        o.position.set(g.x, g.topY - t.drop - t.h / 2, g.z);
        o.scale.set(r, t.h, r);
      }, function (g, i, c) { c.set(t.color).offsetHSL((g.tint - 0.5) * 0.04, 0, (g.tint - 0.5) * 0.06); });
    }));
    var made = CI.build(THREE, { group: group, items: giants, layers: layers }).meshes.length;

    // Vines: each a short chain of cylinders that bends sideways as it hangs, from the canopy rim down towards the ground. One item per segment.
    var segs = [];
    giants.forEach(function (g) {
      g.vines.forEach(function (v) {
        var sx = g.x + Math.cos(v.a) * v.r, sz = g.z + Math.sin(v.a) * v.r, px = sx, py = v.y, pz = sz, seg = v.len / VINE_SEGS;
        for (var s = 0; s < VINE_SEGS; s++) {
          var k = (s + 1) / VINE_SEGS, nx = sx + Math.cos(v.a + Math.PI / 2) * v.sway * Math.sin(k * Math.PI) * 0.7, nz = sz + Math.sin(v.a + Math.PI / 2) * v.sway * Math.sin(k * Math.PI) * 0.7;
          var ny = py - seg, dx = nx - px, dz = nz - pz, len = Math.sqrt(dx * dx + seg * seg + dz * dz);
          segs.push({ x: (px + nx) / 2, y: (py + ny) / 2, z: (pz + nz) / 2, dx: dx / len, dy: -seg / len, dz: dz / len, len: len, k: k, s: s });
          px = nx; py = ny; pz = nz;
        }
      });
    });
    made += CI.build(THREE, { group: group, items: segs, layers: [layer(new THREE.CylinderGeometry(1, 1, 1, 5), 'jungle-giant-vines', false, function (q, i, o) {
      dir.set(q.dx, q.dy, q.dz);
      o.quaternion.setFromUnitVectors(up, dir);
      o.position.set(q.x, q.y, q.z);
      o.scale.set(VINE_R * (1 - 0.25 * q.k), q.len, VINE_R * (1 - 0.25 * q.k));
    }, function (q, i, c) { c.set(q.s % 2 ? '#2e7d3a' : '#3d9447'); })] }).meshes.length;

    if (opts && opts.scene) opts.scene.add(group);
    return { group: group, stats: function () { return { giants: giants.length, drawCalls: made, vineSegments: segs.length }; } };
  };
})(typeof window !== 'undefined' ? window : globalThis);
