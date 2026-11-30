/* SA.render.createStationAmigos(THREE) -> { group }: the "Mis amigos 🐾" board on the station wall (AS-0468), hung on the 'amigos' anchor of
 * SA.station.spots() (SA.station.amigosSpot()). A sheet of paper with block-letter "MIS AMIGOS", a big paw (a cylinder pad and four toes, the 🐾
 * icon, no texture) and two small hearts. Using it (E / Enter / tap) opens the friends board (ui/friends-board-view.js, scene.js): the group
 * carries an invisible, enlarged tap volume (userData.stationBoardPick) like the other station boards. Pure geometry and flat materials.
 * AS-0521: every size and position (sheet, title, the paw + hearts doodle band) comes from SA.posterLayout.forPoster('amigos', english), the sheet is ~1.5x
 * the old 1.6 x 1.2 and its bottom edge sits on the spot's bottom edge (so Use from the floor is unchanged).
 * Local space: the centre is the origin and the front is -z (so SA.render.blockText reads correctly); the group is turned to the wall's facing.
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  SA.render = SA.render || {};

  var COLORS = { paper: 0xfff4d6, edge: 0xd9577a, ink: 0x8a2f4a, tape: 0xe9d27a, paw: 0x7a5236, heart: 0xe0507a };

  function box(THREE, mat, w, h, d, x, y, z, rot) {
    var mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    if (rot) mesh.rotation.z = rot;
    return mesh;
  }

  /** A heart from two tilted squares and a diamond point: flat, readable from the front. */
  function heart(THREE, mat, x, y, z, s) {
    var g = new THREE.Group();
    g.add(box(THREE, mat, s, s, 0.01, -s * 0.28, s * 0.22, 0), box(THREE, mat, s, s, 0.01, s * 0.28, s * 0.22, 0, 0), box(THREE, mat, s, s, 0.01, 0, 0, 0, Math.PI / 4));
    g.position.set(x, y, z);
    return g;
  }

  SA.render.createStationAmigos = function (THREE) {
    var spot = SA.station.amigosSpot ? SA.station.amigosSpot() : null, DEPTH = 0.03;
    var LAY = SA.posterLayout.forPoster('amigos', false), W = LAY.W, H = LAY.H, P = LAY.parts;   // the same size in both languages
    var m = {};
    Object.keys(COLORS).forEach(function (k) { m[k] = new THREE.MeshPhongMaterial({ color: COLORS[k], flatShading: true, specular: 0x000000 }); });
    var group = new THREE.Group(), face = new THREE.Group();
    group.name = 'amigosBoard';
    group.add(face);
    var z = -DEPTH / 2;   // the paper's front face; details sit just in front of it (more negative)

    face.add(box(THREE, m.edge, W + 0.08, H + 0.08, DEPTH * 0.6, 0, 0, 0.004));    // a coloured card behind the paper
    face.add(box(THREE, m.paper, W, H, DEPTH, 0, 0, 0));
    face.add(box(THREE, m.tape, 0.2, 0.07, 0.01, -W * 0.37, H / 2, z - 0.004), box(THREE, m.tape, 0.2, 0.07, 0.01, W * 0.37, H / 2, z - 0.004));

    // The title: Spanish by default, English with settings.english (like "Mis fotos", AS-0443/AS-0532); update() swaps just this group.
    var word = null, titleEnglish = null;
    function english() {
      if (SA.photoPoster) return SA.photoPoster.english();
      try { return !!(SA.save && SA.save.get().settings.english); } catch (e) { return false; }
    }
    function setTitle(en) {
      en = !!en;
      if (word && titleEnglish === en) return;
      if (word) { face.remove(word.group); word.group.traverse(function (o) { if (o.geometry && o.geometry.dispose) o.geometry.dispose(); }); }
      titleEnglish = en;
      var lay = SA.posterLayout.forPoster('amigos', en);
      word = SA.render.blockText(THREE, m.ink, SA.posterLayout.linesFor('amigos', en)[0], SA.posterLayout.specs.amigos.px);
      word.group.position.set(lay.parts.anchor.x, lay.parts.anchor.y, z - 0.012);
      face.add(word.group);
    }
    setTitle(english());

    // The big paw (🐾): one cylinder pad and four toes, turned to face the viewer.
    var paw = new THREE.Group();
    var pad = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.04, 10), m.paw);
    pad.position.set(0, -0.08, 0);
    paw.add(pad);
    [[-0.27, 0.12], [-0.09, 0.26], [0.09, 0.26], [0.27, 0.12]].forEach(function (p) {
      var toe = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.04, 8), m.paw);
      toe.position.set(p[0], p[1], 0);
      paw.add(toe);
    });
    paw.children.forEach(function (c) { c.rotation.x = Math.PI / 2; });
    paw.position.set(0, -0.01, -0.03);
    // The paw and the two hearts are one doodle (about 1.44 x 0.66 m), scaled into the layout's icon band.
    var doodle = new THREE.Group(), k = Math.min(P.icon.w / 1.44, P.icon.h / 0.66);
    doodle.add(paw, heart(THREE, m.heart, -0.62, 0, -0.02, 0.1), heart(THREE, m.heart, 0.62, 0, -0.02, 0.1));
    doodle.position.set(P.icon.x, P.icon.y, z);
    doodle.scale.set(k, k, 1);
    face.add(doodle);

    // An enlarged invisible tap volume in front of the paper: still raycast, never drawn or outlined.
    var pick = box(THREE, m.paper, W + 0.5, H + 0.5, 0.5, 0, 0, z - 0.2);
    pick.visible = false;
    pick.userData = { stationBoardPick: true, pick: true };
    face.add(pick);

    // Turn the front (-z) toward the wall's facing, and hang it on the spot (world coordinates, like the rest of the station).
    if (spot) {
      group.position.set(spot.x, spot.y - spot.height / 2 + H / 2 + 0.04, spot.z);
      group.rotation.y = Math.atan2(-spot.facing.x, -spot.facing.z);
    }
    function update() { setTitle(english()); }
    return { group: group, update: update, setTitle: setTitle, title: function () { return titleEnglish ? 'en' : 'es'; } };
  };
})(typeof window !== 'undefined' ? window : globalThis);
