/* SA.render.createShineFx(THREE, { animals }): the look of a freshly brushed animal (AS-0463; the only THREE code of the feature).
 *   shineFx.update(dt)   every frame: advances SA.shine by dt (play time), then for each shiny key swaps the part meshes of its animal
 *                        to CLONED materials that are a little lighter and more saturated with a soft sheen (emissive + specular),
 *                        easing back with SA.shine.intensity; when the shine ends the ORIGINAL shared materials are put back exactly.
 * Materials are shared by colour between animals, so a shiny animal gets its own clone of each material it uses (a handful, no
 * textures). Markings (the spots / bands InstancedMesh, userData.markings; AS-0466) get the same look on their own clone, so a spotted
 * animal's sheen is even; eyes and care spots stay untouched. The pick-glow code (render/picking.js) keeps the part's real material in
 * mesh.userData.baseMaterial, so the clone is registered there too and restored there. The animal is found with SA.render.instances.get
 * the moment the shine starts and kept bound until it ends.
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  SA.render = SA.render || {};

  // The brushed look for ONE material (SA.shine.LOOK at strength k, 0..1): `clone` gets the colour of `base` (a THREE.Color) made lighter and
  // more saturated plus a soft emissive + specular sheen. Shared by createShineFx and the Mission 3 puppy (render/mission-log.js, AS-0457)
  // so there is a single set of constants. The caller owns `clone`; k = 0 gives the plain colour with no emissive/specular added.
  var hsl = { h: 0, s: 0, l: 0 };
  SA.render.applyShineLook = function (clone, base, k) {
    var L = SA.shine.LOOK;
    base.getHSL(hsl);
    clone.color.setHSL(hsl.h, Math.min(1, hsl.s * (1 + L.saturate * k)), hsl.l + (1 - hsl.l) * L.lighten * k);
    if (clone.emissive) { clone.emissive.copy(clone.color); clone.emissive.multiplyScalar(L.emissive * k); }
    if (clone.specular) { clone.specular.setRGB(L.specular * k, L.specular * k, L.specular * k); clone.shininess = L.shininess; }
  };

  SA.render.createShineFx = function (THREE, opts) {
    var animals = opts.animals, bound = {};

    function partMeshes(g) {
      return g.children.filter(function (m) {
        return m.isMesh && !m.isInstancedMesh && m.userData && m.userData.part && !m.userData.pick && !m.userData.decor && m.material;
      });
    }

    function markingMeshes(g) {
      return g.children.filter(function (m) { return m.isMesh && m.userData && m.userData.markings && m.material; });
    }

    function bind(key) {
      var g = SA.render.instances.get(animals, key);
      if (!g) return null;
      var meshes = partMeshes(g).map(function (m) {
        var orig = m.userData.baseMaterial || m.material;   // the real material, even while the pick glow is showing
        var clone = orig.clone();
        m.userData.baseMaterial = clone;
        m.material = clone;
        return { mesh: m, orig: orig, clone: clone };
      });
      var marks = markingMeshes(g).map(function (m) {   // decor, never picked: no baseMaterial bookkeeping
        var orig = m.material, clone = orig.clone();
        m.material = clone;
        return { mesh: m, orig: orig, clone: clone };
      });
      return { group: g, meshes: meshes, marks: marks, level: -1 };
    }

    function apply(entry, k) {
      entry.level = k;
      entry.meshes.concat(entry.marks).forEach(function (p) {
        if (p.orig.color) SA.render.applyShineLook(p.clone, p.orig.color, k);
      });
    }

    function release(entry) {
      entry.marks.forEach(function (p) { p.mesh.material = p.orig; p.clone.dispose(); });
      entry.meshes.forEach(function (p) {
        p.mesh.userData.baseMaterial = p.orig;
        p.mesh.material = p.orig;      // also replaces a pick-glow clone of the shiny material; the next hover re-glows from the original
        p.clone.dispose();
      });
    }

    function update(dt) {
      SA.shine.tick(dt);
      var live = SA.shine.keys();
      Object.keys(bound).forEach(function (key) {
        if (live.indexOf(key) < 0 || !bound[key].group.parent) { release(bound[key]); delete bound[key]; }
      });
      live.forEach(function (key) {
        if (!bound[key]) { var e = bind(key); if (!e) return; bound[key] = e; }
        var k = SA.shine.intensity(key);
        if (Math.abs(k - bound[key].level) > 0.01) apply(bound[key], k);
      });
    }

    return { update: update, active: function () { return Object.keys(bound); } };
  };
})(typeof window !== 'undefined' ? window : globalThis);
