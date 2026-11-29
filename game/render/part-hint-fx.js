/* SA.render.createPartHintFx(THREE, { animals, picking? }) -> { update(dt), active() }   (AS-0492)
 * The 3D side of SA.partHint: while SA.partHint.current() is fresh (~1.5 s after a wrong part was tapped in a care task), every visible
 * mesh of the asked-for part on that animal pulses a warm yellow emissive glow, then goes back to its own material. No text, no DOM,
 * never moves or scales anything. Data-driven: only the hint's part key is read, never an animal id.
 * Each lit mesh gets its OWN private material clone (never shared, never cached), and the pulse only ever writes to that clone, so the
 * picking hover/tap glow materials and the shared base materials are never touched. While the hint is fresh the clone is re-applied every
 * frame (the hint wins over a hover swap). When it ends, picking.restGlow(mesh) puts the mesh back to whatever hover/tap glow picking
 * expects right now (falling back to userData.baseMaterial). Call update(dt) every frame (the pulse comes from partHint.current().phase).
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  SA.render = SA.render || {};

  var MIN = 0.25, MAX = 0.95;   // emissive strength range of the pulse

  SA.render.createPartHintFx = function (THREE, opts) {
    var animals = opts.animals, picking = opts.picking || null;
    var lit = [];                 // { mesh, mat } currently showing the hint (mat = this hint's private clone)
    var bound = null;             // 'animalId|part' the lit set was built for

    function restoreAll() {
      lit.forEach(function (l) {
        if (l.mesh.material !== l.mat) return;   // something else already took the mesh over: leave it be
        if (picking && picking.restGlow) picking.restGlow(l.mesh);
        else if (l.mesh.userData.baseMaterial) l.mesh.material = l.mesh.userData.baseMaterial;
        if (l.mesh.material === l.mat && l.base) l.mesh.material = l.base;
      });
      lit.forEach(function (l) { if (l.mat.dispose) l.mat.dispose(); });
      lit = [];
      bound = null;
    }

    function light(h) {
      var g = SA.render.instances.get(animals, h.animalId);   // the tapped / nearest instance, like SA.render.createCareFx
      bound = h.animalId + '|' + h.part;
      if (!g) return;
      g.children.forEach(function (m) {
        if (m.userData.pick || m.userData.part !== h.part || m.visible === false || !m.material) return;
        if (!m.userData.baseMaterial) m.userData.baseMaterial = m.material;
        var mat = m.userData.baseMaterial.clone();
        mat.emissive = new THREE.Color(0xffd84a);
        mat.emissiveIntensity = MIN;
        lit.push({ mesh: m, mat: mat, base: m.userData.baseMaterial });
      });
    }

    return {
      active: function () { return lit.length > 0; },
      update: function () {
        var h = SA.partHint ? SA.partHint.current() : null;
        if (!h) { if (lit.length || bound) restoreAll(); return; }
        if (bound !== h.animalId + '|' + h.part) { restoreAll(); light(h); }   // a new target replaces the old one
        var v = MIN + (MAX - MIN) * h.phase;
        lit.forEach(function (l) {
          l.mat.emissiveIntensity = v;
          if (l.mesh.material !== l.mat) l.mesh.material = l.mat;   // picking may have swapped to its hover/tap glow: the hint wins for ~1.5 s
        });
      },
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
