/* SA.render.createFarCue(THREE, { scene, animals, getPlayer, targets, obstacles }) -> { update(dt), active() }   (AS-0685)
 * The "¡Acércate!" follow-up for a tap on an animal that is out of reach: the animal gets a soft pulsing warm halo and flat yellow
 * ground arrows (the same chevrons as the first-play guide) lead from the kid to a spot they can stand near it (the foot of the tree /
 * ramp for a treetop animal). Both fade after a few seconds. The rule lives in SA.farPath; this is the thin view. No text, never raycast.
 *   targets()   -> climb targets (SA.climb)       obstacles() -> [[x, z, r], ...]
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  SA.render = SA.render || {};

  SA.render.createFarCue = function (THREE, opts) {
    var fp = SA.farPath.create();
    var path = SA.render.createGuidePath ? SA.render.createGuidePath(THREE, { scene: opts.scene }) : null;
    var halo = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0xfff0a0, transparent: true, opacity: 0, depthWrite: false, fog: false }));
    halo.raycast = function () {};
    halo.visible = false;
    var haloOn = null;   // the animal group it is parented to

    function groupFor(info) {
      return info && SA.render.instances ? SA.render.instances.get(opts.animals, info.instanceId || info.animalId) : null;
    }

    function attach(g) {
      if (halo.parent) halo.parent.remove(halo);
      haloOn = g;
      if (!g) { halo.visible = false; return; }
      var box = new THREE.Box3().setFromObject(g), size = new THREE.Vector3(), c = new THREE.Vector3();
      box.getSize(size); box.getCenter(c);
      var k = Math.max(0.2, (g.scale && g.scale.x) || 1);
      var r = Math.max(0.6, Math.max(size.x, size.y, size.z) * 0.6);
      g.add(halo);
      halo.position.copy(g.worldToLocal(c));
      halo.scale.setScalar(r / k);
    }

    SA.reach.onFar(function (info) {
      var player = opts.getPlayer && opts.getPlayer(), g = groupFor(info);
      if (!player || !g || !info) return;
      var animal = { x: g.position.x, y: g.position.y, z: g.position.z, animalId: info.animalId, instanceId: info.instanceId };
      fp.trigger(animal, player, { targets: opts.targets ? opts.targets() : [], obstacles: opts.obstacles ? opts.obstacles() : [] });
      attach(g);
    });

    return {
      active: function () { return fp.active(); },
      update: function (dt) {
        var st = fp.update(dt);
        if (!st) {
          if (halo.visible) { halo.visible = false; attach(null); }
          if (path && path.mesh.visible) path.update([]);
          return;
        }
        halo.visible = !!haloOn;
        halo.material.opacity = 0.12 + 0.28 * Math.max(0, st.glow);
        var player = opts.getPlayer && opts.getPlayer();
        if (path && player) path.update(SA.farPath.markers(player, st));
      },
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
