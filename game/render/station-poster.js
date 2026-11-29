/* SA.render.createStationPoster(THREE, { doc? }) -> { group, setThumbs(thumbs), refresh(), update(player) }: the "Mis fotos 📷" poster on the station
 * wall (AS-0439), hung on SA.station.fotosSpot(). A sheet of paper with block-letter "MIS FOTOS", a big camera built from boxes and a cylinder
 * (the 📷 icon, no texture) and three small frames showing the newest album pictures (SA.photoPoster.load: JPEG data URLs from IndexedDB, drawn
 * as plain image textures). With no picture a frame stays a grey blank, never an error. Using it opens the album (game/station-board.js,
 * scene.js): the group carries an invisible, enlarged tap volume (userData.stationBoardPick) like the other station boards.
 * The title follows settings.english (AS-0443): update() swaps just the title group when the setting changes, never rebuilding the poster.
 * update(player) is called every frame: the preview reloads when the kid comes back into the station (SA.photoPoster.watcher), not in real time.
 * Local space: the centre is the origin and the front is -z (so SA.render.blockText reads correctly); the group is turned to the wall's facing.
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  SA.render = SA.render || {};

  var W = 1.5, H = 1.1, DEPTH = 0.03, SLOT_W = 0.38, SLOT_H = 0.28, SLOT_X = [-0.46, 0, 0.46], SLOT_Y = -0.32;
  var COLORS = { paper: 0xfff4d6, edge: 0x4a90b8, ink: 0x2f4f6f, body: 0x3a3f47, glass: 0x9fd8ea, lens: 0x20242b, flash: 0xffd24a, tape: 0xe9d27a, blank: 0xcfd3d6 };

  function box(THREE, mat, w, h, d, x, y, z) {
    var mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    return mesh;
  }

  SA.render.createStationPoster = function (THREE, opts) {
    opts = opts || {};
    var doc = opts.doc || (typeof root.document !== 'undefined' ? root.document : null);
    var spot = SA.station.fotosSpot(), L = SA.station.layout();
    var m = {};
    Object.keys(COLORS).forEach(function (k) { m[k] = new THREE.MeshPhongMaterial({ color: COLORS[k], flatShading: true, specular: 0x000000 }); });
    var group = new THREE.Group(), face = new THREE.Group();
    group.name = 'fotosPoster';
    group.add(face);
    var z = -DEPTH / 2;   // the paper's front face; details sit just in front of it (more negative)

    face.add(box(THREE, m.edge, W + 0.08, H + 0.08, DEPTH * 0.6, 0, 0, 0.004));    // a coloured card behind the paper
    face.add(box(THREE, m.paper, W, H, DEPTH, 0, 0, 0));
    face.add(box(THREE, m.tape, 0.2, 0.07, 0.01, -0.55, H / 2, z - 0.004), box(THREE, m.tape, 0.2, 0.07, 0.01, 0.55, H / 2, z - 0.004));

    // The title, readable from the front. Spanish by default; it follows settings.english (AS-0443) by swapping only this group in update().
    var word = null, titleEnglish = null;
    function setTitle(english) {
      english = !!english;
      if (word && titleEnglish === english) return;
      if (word) { face.remove(word.group); word.group.traverse(function (o) { if (o.geometry && o.geometry.dispose) o.geometry.dispose(); }); }
      titleEnglish = english;
      word = SA.render.blockText(THREE, m.ink, SA.photoPoster ? SA.photoPoster.titleFor(english) : 'Mis fotos', 0.036);
      word.group.position.set(0, 0.42, z - 0.012);
      face.add(word.group);
    }
    setTitle(SA.photoPoster ? SA.photoPoster.english() : false);

    // The big camera: body, top bump, flash, and a lens made of two cylinders turned to face the viewer.
    var cy = 0.12;
    face.add(box(THREE, m.body, 0.5, 0.28, 0.05, 0, cy, z - 0.03), box(THREE, m.body, 0.16, 0.07, 0.05, -0.12, cy + 0.17, z - 0.03),
      box(THREE, m.flash, 0.07, 0.05, 0.02, 0.17, cy + 0.12, z - 0.06));
    var ring = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.03, 10), m.glass), lens = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.04, 10), m.lens);
    [ring, lens].forEach(function (c, i) { c.rotation.x = Math.PI / 2; c.position.set(0, cy, z - 0.06 - i * 0.01); face.add(c); });

    // Three frames for the newest pictures: a white edge and a picture plane (grey while empty).
    var slots = SLOT_X.map(function (x) {
      face.add(box(THREE, m.paper, SLOT_W + 0.05, SLOT_H + 0.05, 0.012, x, SLOT_Y, z - 0.008));
      var mat = new THREE.MeshBasicMaterial({ color: COLORS.blank });
      var plane = new THREE.Mesh(new THREE.PlaneGeometry(SLOT_W, SLOT_H), mat);
      plane.rotation.y = Math.PI;   // a plane faces +z; the poster's front is -z
      plane.position.set(x, SLOT_Y, z - 0.016);
      face.add(plane);
      return { mat: mat, tex: null };
    });

    // An enlarged invisible tap volume in front of the paper: still raycast, never drawn or outlined.
    var pick = box(THREE, m.paper, W + 0.5, H + 0.5, 0.5, 0, 0, z - 0.2);
    pick.visible = false;
    pick.userData = { stationBoardPick: true, pick: true };
    face.add(pick);

    // Turn the front (-z) toward the wall's facing, and hang it on the spot (world coordinates, like the rest of the station).
    if (spot) {
      group.position.set(spot.x, spot.y, spot.z);
      group.rotation.y = Math.atan2(-spot.facing.x, -spot.facing.z);
    }

    var watcher = SA.photoPoster ? SA.photoPoster.watcher() : null, token = 0;

    function clearSlot(s) {
      if (s.tex) { try { s.tex.dispose(); } catch (e) { /* ignore */ } }
      s.tex = null; s.mat.map = null; s.mat.color.setHex(COLORS.blank); s.mat.needsUpdate = true;
    }

    /** Show these pictures ([{ src }], newest first) in the frames; frames without one go back to grey. */
    function setThumbs(thumbs) {
      slots.forEach(function (s, i) {
        clearSlot(s);
        var t = thumbs && thumbs[i];
        if (!t || typeof t.src !== 'string' || !doc) return;
        try {
          var img = doc.createElement('img'), tex = new THREE.Texture(img);
          img.onload = function () { tex.needsUpdate = true; };
          img.src = t.src;
          s.tex = tex; s.mat.map = tex;
          s.mat.color.setHex(0xffffff);
          s.mat.needsUpdate = true;
        } catch (e) { clearSlot(s); }
      });
    }

    function refresh() {
      if (!SA.photoPoster) return;
      var mine = ++token;
      SA.photoPoster.load(SA.photoPoster.COUNT).then(function (model) { if (mine === token) setThumbs(model.thumbs); }, function () { /* the poster stays as it was */ });
    }

    function update(player) {
      if (SA.photoPoster) setTitle(SA.photoPoster.english());
      if (watcher && watcher.update(SA.photoPoster.inside(player, L))) refresh();
    }

    return { group: group, setThumbs: setThumbs, setTitle: setTitle, title: function () { return titleEnglish ? 'en' : 'es'; }, refresh: refresh, update: update };
  };
})(typeof window !== 'undefined' ? window : globalThis);
