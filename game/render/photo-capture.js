/* SA.render.createPhotoCapture(THREE, o) -> capture(animalId) -> 'data:image/jpeg;base64,...' | null  (AS-0236)
 * Thin render glue for the photobook: when a photo of an animal is taken (SA.photo.record -> SA.albumPics.shot), this renders one frame
 * and copies the part of the canvas around that animal into a 960 px wide JPEG (AS-0553). Rendering right before reading the canvas means
 * the drawing buffer is still valid, so the renderer does not need preserveDrawingBuffer. Any failure returns null (the photo still counts).
 *   o = { renderer, scene, camera, animals (Group; children are named by animal id), doc?, width? (960), quality? (0.75),
 *         groups? () => [Group] the mission render groups to search BEFORE the stage animals (AS-0349),
 *         extras? () => [Object3D] visible things whose box is added to the animal's before cropping (AS-0363: the race medal),
 *         special? { id: () => dataURL | null } pictures that are not animals (AS-0371: 'cielo', the night-sky view's frame) }
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  SA.render = SA.render || {};

  SA.render.createPhotoCapture = function (THREE, o) {
    var WIDTH = o.width || 960, ASPECT = 4 / 3, QUALITY = o.quality || 0.75;   // AS-0553: sharp when opened big (old 240 px pictures still open, scaled up)
    var doc = o.doc || root.document;
    var box = new THREE.Box3();
    var v = new THREE.Vector3();
    var canvas = null;

    // AS-0349: a mission photo is OF the mission's animal, so the mission render groups (the mouse family, the eagle chick...) are searched FIRST:
    // 'aguila' is also a wild herd animal, and a visible wild one must not win over the chick in the nest. Inside a group an instance marked
    // userData.photoSubject (the chick, not mamá, who shares its animal id) is preferred. Then the stage's animals (AS-0255: the tapped /
    // nearest instance). Matches by name / userData.animalId only, so no animal id is special.
    function find(animalId) {
      var inst = SA.render.instances;
      var list = typeof o.groups === 'function' ? o.groups() : [];
      for (var i = 0; list && i < list.length; i++) {
        var m = null;
        try {
          var all = inst.of(list[i], animalId);
          for (var j = 0; j < all.length && !m; j++) if (all[j].userData.photoSubject && all[j].visible !== false) m = all[j];
          if (!m) m = inst.get(list[i], animalId);
        } catch (e) { m = null; }   // one odd group never hides the rest
        if (m && m.visible !== false) return m;
      }
      return inst.get(o.animals, animalId);
    }

    return function capture(animalId) {
      try {
        if (o.special && typeof o.special[animalId] === 'function') return o.special[animalId]();   // AS-0371: 'cielo' (the telescope view) is no animal
        var g = find(animalId);
        if (!g || g.visible === false || !doc) return null;
        o.scene.updateMatrixWorld(true);
        o.renderer.render(o.scene, o.camera);
        var src = o.renderer.domElement;
        var cw = src.width, ch = src.height;
        if (!cw || !ch) return null;
        box.setFromObject(g);
        // AS-0363: pieces of the moment that belong in the picture too (Mission 10's medal over the player): the crop covers them as well.
        var extra = typeof o.extras === 'function' ? o.extras() : [];
        for (var k = 0; extra && k < extra.length; k++) if (extra[k] && extra[k].visible !== false) box.expandByObject(extra[k]);
        var b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }, front = 0;
        for (var i = 0; i < 8; i++) {   // the 8 corners of the animal's box, in canvas pixels
          v.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(o.camera);
          if (v.z > -1 && v.z < 1) front++;
          var px = (v.x + 1) / 2 * cw, py = (1 - v.y) / 2 * ch;
          b.x0 = Math.min(b.x0, px); b.x1 = Math.max(b.x1, px); b.y0 = Math.min(b.y0, py); b.y1 = Math.max(b.y1, py);
        }
        if (!front || b.x1 < 0 || b.y1 < 0 || b.x0 > cw || b.y0 > ch) return null;   // the animal is not on screen
        var r = SA.albumPics.cropRect(b, cw, ch, ASPECT);
        if (!canvas) { canvas = doc.createElement('canvas'); canvas.width = WIDTH; canvas.height = Math.round(WIDTH / ASPECT); }
        var c2 = canvas.getContext('2d');
        if (!c2) return null;
        c2.drawImage(src, r.sx, r.sy, r.sw, r.sh, 0, 0, canvas.width, canvas.height);
        return canvas.toDataURL('image/jpeg', QUALITY);
      } catch (e) {
        return null;
      }
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
