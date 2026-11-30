/* SA.render.createStationGrownup(THREE) -> { group }: the "Para grandes 🔒" poster on the station wall (AS-0441), hung on SA.station.grownupSpot() (the third
 * free poster spot). A sheet of paper with block-letter "PARA GRANDES" and a big padlock built from a box and a half torus (the 🔒 icon, no texture).
 * Using it (E / Enter / tap) opens the grown-up page (ui/grownup-view.js, scene.js): the group carries an invisible, enlarged tap volume
 * (userData.stationBoardPick) like the other station boards. Pure geometry and flat materials.
 * Local space: the centre is the origin and the front is -z (so SA.render.blockText reads correctly); the group is turned to the wall's facing.
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  SA.render = SA.render || {};

  var DEPTH = 0.03;   // AS-0521: sizes and positions come from SA.posterLayout.forPoster('grownup', english)
  var COLORS = { paper: 0xfff4d6, edge: 0x6b6f78, ink: 0x3a3f47, tape: 0xe9d27a, lock: 0xe0a82e, shackle: 0x8d939c, hole: 0x3a2a12 };

  function box(THREE, mat, w, h, d, x, y, z) {
    var mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    return mesh;
  }

  SA.render.createStationGrownup = function (THREE) {
    var spot = SA.station.grownupSpot ? SA.station.grownupSpot() : null;
    var LAY = SA.posterLayout.forPoster('grownup', false), W = LAY.W, H = LAY.H, P = LAY.parts;   // the same size in both languages
    var m = {};
    Object.keys(COLORS).forEach(function (k) { m[k] = new THREE.MeshPhongMaterial({ color: COLORS[k], flatShading: true, specular: 0x000000 }); });
    var group = new THREE.Group(), face = new THREE.Group();
    group.name = 'grownupPoster';
    group.add(face);
    var z = -DEPTH / 2;   // the paper's front face; details sit just in front of it (more negative)

    face.add(box(THREE, m.edge, W + 0.08, H + 0.08, DEPTH * 0.6, 0, 0, 0.004));    // a grey card behind the paper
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
      var lay = SA.posterLayout.forPoster('grownup', en);
      word = SA.render.blockText(THREE, m.ink, SA.posterLayout.linesFor('grownup', en)[0], SA.posterLayout.specs.grownup.px);
      word.group.position.set(lay.parts.anchor.x, lay.parts.anchor.y, z - 0.012);
      face.add(word.group);
    }
    setTitle(english());

    // The padlock (🔒): a body, a half-ring shackle on top and a keyhole.
    // Drawn about 0.42 x 0.5 m (body centred on y = 0, the shackle above) and scaled into the layout's icon band.
    var ly = 0, lock = new THREE.Group(), k = Math.min(P.icon.w / 0.42, P.icon.h / 0.5);
    lock.add(box(THREE, m.lock, 0.42, 0.34, 0.05, 0, ly, -0.03));
    var shackle = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.03, 6, 10, Math.PI), m.shackle);
    shackle.position.set(0, ly + 0.17, -0.03);
    lock.add(shackle);
    lock.add(box(THREE, m.hole, 0.06, 0.1, 0.02, 0, ly + 0.02, -0.06), box(THREE, m.hole, 0.03, 0.08, 0.02, 0, ly - 0.07, -0.06));
    lock.position.set(P.icon.x, P.icon.y - 0.08 * k, z);
    lock.scale.set(k, k, 1);
    face.add(lock);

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
