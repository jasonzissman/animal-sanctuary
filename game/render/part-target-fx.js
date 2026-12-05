/* SA.render.createPartTargetFx(THREE, { picking? }) -> { show(group, meshes), hide(), update(dt), anchor(), active() }   (AS-0702)
 * "This is the part": while a care task runs, the target part(s) of the animal (SA.partTarget.pick, chosen by care-fx) get
 *   - a big bright-yellow arrow bobbing just above the part and pointing down at it (a child of the animal group, so it follows the animal,
 *     drawn on top of the fur and the paw rings: never raycast, no text), and
 *   - a soft pulsing warm glow on the part itself (a private emissive clone of its material, put back by hide()).
 * The arrow points at the part on the ANIMAL, not at the prompt card. Data-driven: it only gets meshes, never an animal id.
 * show() is called by game/render/care-fx.js on every task start and hide() when the task ends.
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  SA.render = SA.render || {};

  var MIN = 0.2, MAX = 0.8;       // emissive range of the glow pulse
  var BOB = 0.12, BOB_HZ = 2.2;   // arrow bob (group-local units, hertz)

  SA.render.createPartTargetFx = function (THREE, opts) {
    var picking = (opts && opts.picking) || null;
    var arrow = new THREE.Group();
    arrow.name = 'partTargetArrow';
    arrow.visible = false;
    var mat = new THREE.MeshBasicMaterial({ color: 0xffe14a, depthTest: false, depthWrite: false, fog: false, transparent: true, opacity: 0.95 });
    var edge = new THREE.MeshBasicMaterial({ color: 0xd98a00, depthTest: false, depthWrite: false, fog: false, side: THREE.BackSide });
    function inert(m) { m.raycast = function () {}; m.renderOrder = 6; return m; }
    var head = inert(new THREE.Mesh(new THREE.ConeGeometry(0.5, 0.8, 12), mat));     // tip down (rotated), sits at the arrow's foot
    head.rotation.x = Math.PI;
    head.position.y = 0.4;
    var rim = inert(new THREE.Mesh(new THREE.ConeGeometry(0.5, 0.8, 12), edge));
    rim.rotation.x = Math.PI; rim.position.y = 0.4; rim.scale.set(1.18, 1.12, 1.18);
    var stem = inert(new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.7, 10), mat));
    stem.position.y = 1.15;
    arrow.add(rim); arrow.add(head); arrow.add(stem);

    var lit = [], baseY = 0, clock = 0, shown = false;
    var anchorPos = null;

    function hide() {
      lit.forEach(function (l) {
        if (l.mesh.material === l.mat) {
          if (picking && picking.restGlow) picking.restGlow(l.mesh);
          if (l.mesh.material === l.mat) l.mesh.material = l.base;
        }
        if (l.mat.dispose) l.mat.dispose();
      });
      lit = [];
      if (arrow.parent) arrow.parent.remove(arrow);
      arrow.visible = false;
      shown = false; anchorPos = null;
    }

    function show(group, meshes) {
      hide();
      if (!group || !meshes || !meshes.length) return false;
      var m = meshes[0];
      var size = Math.max(m.scale.x, m.scale.y, m.scale.z);
      var k = Math.max(0.6, Math.min(1.1, size * 1.2));        // arrow scale follows the part, so it is big on a big animal and not silly on a small one
      arrow.scale.set(k, k, k);
      baseY = m.position.y + m.scale.y / 2 + 0.1 * k;
      arrow.position.set(m.position.x, baseY, m.position.z);
      group.add(arrow);
      arrow.visible = true;
      shown = true; clock = 0;
      anchorPos = m.position;
      meshes.forEach(function (mesh) {
        if (!mesh.material || !mesh.material.clone) return;
        if (!mesh.userData.baseMaterial) mesh.userData.baseMaterial = mesh.material;
        var c = mesh.userData.baseMaterial.clone();
        if (c.emissive) { c.emissive = new THREE.Color(0xffd84a); c.emissiveIntensity = MIN; }
        lit.push({ mesh: mesh, mat: c, base: mesh.userData.baseMaterial });
      });
      return true;
    }

    function update(dt) {
      if (!shown) return;
      clock += dt > 0 ? dt : 0;
      var s = 0.5 + 0.5 * Math.sin(clock * BOB_HZ * Math.PI * 2);
      arrow.position.y = baseY + BOB * 2 * arrow.scale.y * s;
      var v = MIN + (MAX - MIN) * s;
      lit.forEach(function (l) {
        l.mat.emissiveIntensity = v;
        if (l.mesh.material !== l.mat) l.mesh.material = l.mat;   // picking's hover swap does not hide the glow
      });
    }

    return {
      show: show, hide: hide, update: update, arrow: arrow,
      active: function () { return shown; },
      anchor: function () { return anchorPos; },
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
