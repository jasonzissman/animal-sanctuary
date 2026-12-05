/* SA.render.createCareAvoid(THREE, { camera, animals, canvas }) -> { update() }  (AS-0703)
 * While a care task is on (SA.picking.activeTask()), projects the helped animal's drawn body (never its enlarged pick volumes) to the screen and
 * hands that box to SA.hudAvoid, so the task card, toast and "🐾 las patas" pill sit beside the animal instead of on its head. Without a task
 * (or an animal off-screen) it clears the box. Call update() every frame; SA.hudAvoid ignores moves under 24 px, so the HUD does not jitter.
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  SA.render = SA.render || {};

  SA.render.createCareAvoid = function (THREE, opts) {
    var camera = opts.camera, animals = opts.animals, canvas = opts.canvas;
    var box = new THREE.Box3(), part = new THREE.Box3(), v = new THREE.Vector3();

    // The task's animal group: its pinned herd instance, else the nearest group of that species.
    function groupOf(task) {
      var pinned = SA.picking.pinnedInstance && SA.picking.pinnedInstance(), best = null, bd = Infinity;
      animals.children.forEach(function (g) {
        if (g.visible === false || !g.userData || (g.userData.animalId || g.name) !== task.animalId) return;
        if (pinned && g.name === pinned) { best = g; bd = -1; return; }
        var d = camera.position.distanceTo(g.position);
        if (bd >= 0 && d < bd) { best = g; bd = d; }
      });
      return best;
    }

    function screenBox(g) {
      var r = canvas.getBoundingClientRect(), pts = [];
      if (!r.width || !r.height) return null;
      g.updateMatrixWorld(true); camera.updateMatrixWorld();
      box.makeEmpty();
      g.children.forEach(function (m) {
        if (!m.visible || (m.userData && m.userData.pick)) return;
        part.makeEmpty(); part.expandByObject(m);
        if (!part.isEmpty()) box.union(part);
      });
      if (box.isEmpty()) return null;
      [box.min.x, box.max.x].forEach(function (x) {
        [box.min.y, box.max.y].forEach(function (y) {
          [box.min.z, box.max.z].forEach(function (z) {
            v.set(x, y, z).project(camera);
            if (v.z > 1 || v.z < -1) return;      // behind the camera
            pts.push({ x: (v.x * 0.5 + 0.5) * r.width, y: (-v.y * 0.5 + 0.5) * r.height });
          });
        });
      });
      return SA.hudAvoid.bounds(pts, { width: r.width, height: r.height });
    }

    return {
      update: function () {
        if (!SA.hudAvoid) return;
        var task = SA.picking && SA.picking.activeTask ? SA.picking.activeTask() : null, g = task ? groupOf(task) : null;
        SA.hudAvoid.set(g ? screenBox(g) : null);
      },
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
