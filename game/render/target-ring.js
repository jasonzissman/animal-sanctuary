/* SA.render.createTargetRing(THREE, { scene }) -> { mesh, update(state, dt) }   (AS-0626)
 * A soft flat warm-yellow ground ring (a faint disc under a thin ring) at the current mission target while the compass arrow
 * is hidden. `state` is SA.targetRing's { opacity, x, z, visible }; it breathes gently. Made once, never raycast, no text.
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  SA.render = SA.render || {};
  var INNER = 1.1, OUTER = 1.5, DISC = 1.5, LIFT = 0.1, SEGMENTS = 40;

  SA.render.createTargetRing = function (THREE, opts) {
    var group = new THREE.Group();
    function flat(geo, color, k) {
      var m = new THREE.MeshBasicMaterial({ color: color, side: THREE.DoubleSide, transparent: true, opacity: 0, depthWrite: false, fog: false });
      var mesh = new THREE.Mesh(geo, m);
      mesh.rotation.x = -Math.PI / 2;
      mesh.raycast = function () {};
      mesh.userData.k = k;
      group.add(mesh);
      return mesh;
    }
    var parts = [flat(new THREE.RingGeometry(INNER, OUTER, SEGMENTS), 0xffe27a, 1), flat(new THREE.CircleGeometry(DISC, SEGMENTS), 0xfff3b0, 0.35)];
    group.visible = false;
    opts.scene.add(group);
    var clock = 0;
    return {
      mesh: group,
      update: function (st, dt) {
        clock += Math.max(0, dt || 0);
        if (!st || !st.visible) { group.visible = false; return; }
        var y = SA.map && SA.map.groundHeight ? SA.map.groundHeight(st.x, st.z) : 0;
        group.position.set(st.x, y + LIFT, st.z);
        var s = 1 + 0.06 * Math.sin(clock * 3);
        group.scale.set(s, 1, s);
        parts.forEach(function (p) { p.material.opacity = st.opacity * p.userData.k; });
        group.visible = true;
      },
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
