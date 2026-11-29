/* SA.render.createShineFx(THREE, { animals }): the look of a freshly brushed animal (AS-0463; the only THREE code of the feature).
 *   shineFx.update(dt)   every frame: advances SA.shine by dt (play time), then for each shiny key swaps the part meshes of its animal
 *                        to CLONED materials that are a little lighter and more saturated with a soft sheen (emissive + specular),
 *                        easing back with SA.shine.intensity; when the shine ends the ORIGINAL shared materials are put back exactly.
 * Materials are shared by colour between animals, so a shiny animal gets its own clone of each material it uses (a handful, no
 * textures); decor (markings, eyes, care spots) is untouched. The pick-glow code (render/picking.js) keeps the part's real material in
 * mesh.userData.baseMaterial, so the clone is registered there too and restored there. The animal is found with SA.render.instances.get
 * the moment the shine starts and kept bound until it ends.
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  SA.render = SA.render || {};

  SA.render.createShineFx = function (THREE, opts) {
    var animals = opts.animals, bound = {}, hsl = { h: 0, s: 0, l: 0 };

    function partMeshes(g) {
      return g.children.filter(function (m) {
        return m.isMesh && !m.isInstancedMesh && m.userData && m.userData.part && !m.userData.pick && !m.userData.decor && m.material;
      });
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
      return { group: g, meshes: meshes, level: -1 };
    }

    function apply(entry, k) {
      var L = SA.shine.LOOK;
      entry.level = k;
      entry.meshes.forEach(function (p) {
        var c = p.clone, o = p.orig;
        if (!o.color) return;
        o.color.getHSL(hsl);
        c.color.setHSL(hsl.h, Math.min(1, hsl.s * (1 + L.saturate * k)), hsl.l + (1 - hsl.l) * L.lighten * k);
        if (c.emissive) { c.emissive.copy(c.color); c.emissive.multiplyScalar(L.emissive * k); }
        if (c.specular) { c.specular.setRGB(L.specular * k, L.specular * k, L.specular * k); c.shininess = L.shininess; }
      });
    }

    function release(entry) {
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
