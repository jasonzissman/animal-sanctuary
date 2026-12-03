/* SA.render.createGuidePath(THREE, { scene }) -> { mesh, update(markers) }   (AS-0684)
 * A pool of flat warm-yellow arrow markers lying on the ground, pointing along the way to the station board (or the animal the first-play
 * guide chose). `markers` is SA.guide.path()'s [{ x, z, yaw, alpha, scale }] (empty hides them all). Made once, never raycast, no text.
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  SA.render = SA.render || {};
  var POOL = 8, LIFT = 0.14;

  SA.render.createGuidePath = function (THREE, opts) {
    var group = new THREE.Group();
    var shape = new THREE.Shape();
    shape.moveTo(0, 1.0); shape.lineTo(-0.8, -0.6); shape.lineTo(0, -0.2); shape.lineTo(0.8, -0.6); shape.lineTo(0, 1.0);   // a chevron, tip +y
    var geo = new THREE.ShapeGeometry(shape);
    var slots = [];
    for (var i = 0; i < POOL; i++) {
      var mat = new THREE.MeshBasicMaterial({ color: 0xffd94a, side: THREE.DoubleSide, transparent: true, opacity: 0, depthWrite: false, fog: false });
      var mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.x = -Math.PI / 2;      // lies flat, its tip toward -z of the holder
      mesh.raycast = function () {};
      var holder = new THREE.Group();
      holder.add(mesh);
      holder.visible = false;
      group.add(holder);
      slots.push({ holder: holder, mat: mat });
    }
    group.visible = false;
    opts.scene.add(group);
    return {
      mesh: group,
      update: function (markers) {
        var n = markers ? Math.min(markers.length, POOL) : 0;
        group.visible = n > 0;
        for (var i = 0; i < POOL; i++) {
          var s = slots[i];
          if (i >= n) { s.holder.visible = false; continue; }
          var m = markers[i], y = SA.map && SA.map.groundHeight ? SA.map.groundHeight(m.x, m.z) : 0;
          s.holder.position.set(m.x, y + LIFT, m.z);
          s.holder.rotation.y = m.yaw;
          s.holder.scale.set(m.scale * 1.1, 1, m.scale * 1.1);
          s.mat.opacity = Math.max(0, Math.min(1, m.alpha));
          s.holder.visible = true;
        }
      },
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
