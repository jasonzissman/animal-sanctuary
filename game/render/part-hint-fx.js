/* SA.render.createPartHintFx(THREE, { animals }) -> { update(dt), active() }   (AS-0492)
 * The 3D side of SA.partHint: while SA.partHint.current() is fresh (~1.5 s after a wrong part was tapped in a care task), every visible
 * mesh of the asked-for part on that animal pulses a warm yellow emissive glow, then goes back to its own material. No text, no DOM,
 * never moves or scales anything. Data-driven: only the hint's part key is read, never an animal id.
 * The glow swaps mesh.material for a cached clone of userData.baseMaterial (the same convention as the picking hover/tap glow), so it
 * leaves nothing behind. Call update(dt) every frame (dt unused; the pulse comes from SA.partHint.current().phase).
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  SA.render = SA.render || {};

  var MIN = 0.25, MAX = 0.95;   // emissive strength range of the pulse

  SA.render.createPartHintFx = function (THREE, opts) {
    var animals = opts.animals;
    var lit = [];                 // meshes currently showing the hint
    var mats = {};                // base material uuid -> glow clone

    function restoreAll() {
      lit.forEach(function (m) { if (m.userData.baseMaterial) m.material = m.userData.baseMaterial; });
      lit = [];
    }

    function glowFor(mesh) {
      if (!mesh.userData.baseMaterial) mesh.userData.baseMaterial = mesh.material;
      var base = mesh.userData.baseMaterial, key = base.uuid;
      if (!mats[key]) {
        mats[key] = base.clone();
        mats[key].emissive = new THREE.Color(0xffd84a);
        mats[key].emissiveIntensity = MIN;
      }
      return mats[key];
    }

    function light(h) {
      var g = SA.render.instances.get(animals, h.animalId);   // the tapped / nearest instance, like SA.render.createCareFx
      if (!g) return;
      g.children.forEach(function (m) {
        if (m.userData.pick || m.userData.part !== h.part || m.visible === false || !m.material) return;
        m.material = glowFor(m);
        lit.push(m);
      });
    }

    return {
      active: function () { return lit.length > 0; },
      update: function () {
        var h = SA.partHint ? SA.partHint.current() : null;
        if (!h) { if (lit.length) restoreAll(); return; }
        if (!lit.length) light(h);
        var v = MIN + (MAX - MIN) * h.phase;
        lit.forEach(function (m) { if (m.material && m.material.emissiveIntensity !== undefined) m.material.emissiveIntensity = v; });
      },
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
