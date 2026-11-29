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

  var W = 1.5, H = 1.1, DEPTH = 0.03;
  var COLORS = { paper: 0xfff4d6, edge: 0x6b6f78, ink: 0x3a3f47, tape: 0xe9d27a, lock: 0xe0a82e, shackle: 0x8d939c, hole: 0x3a2a12 };

  function box(THREE, mat, w, h, d, x, y, z) {
    var mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    return mesh;
  }

  SA.render.createStationGrownup = function (THREE) {
    var spot = SA.station.grownupSpot ? SA.station.grownupSpot() : null;
    var m = {};
    Object.keys(COLORS).forEach(function (k) { m[k] = new THREE.MeshPhongMaterial({ color: COLORS[k], flatShading: true, specular: 0x000000 }); });
    var group = new THREE.Group(), face = new THREE.Group();
    group.name = 'grownupPoster';
    group.add(face);
    var z = -DEPTH / 2;   // the paper's front face; details sit just in front of it (more negative)

    face.add(box(THREE, m.edge, W + 0.08, H + 0.08, DEPTH * 0.6, 0, 0, 0.004));    // a grey card behind the paper
    face.add(box(THREE, m.paper, W, H, DEPTH, 0, 0, 0));
    face.add(box(THREE, m.tape, 0.2, 0.07, 0.01, -0.55, H / 2, z - 0.004), box(THREE, m.tape, 0.2, 0.07, 0.01, 0.55, H / 2, z - 0.004));

    var word = SA.render.blockText(THREE, m.ink, 'Para grandes', 0.036);
    word.group.position.set(0, 0.4, z - 0.012);
    face.add(word.group);

    // The padlock (🔒): a body, a half-ring shackle on top and a keyhole.
    var ly = -0.12;
    face.add(box(THREE, m.lock, 0.42, 0.34, 0.05, 0, ly, z - 0.03));
    var shackle = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.03, 6, 10, Math.PI), m.shackle);
    shackle.position.set(0, ly + 0.17, z - 0.03);
    face.add(shackle);
    face.add(box(THREE, m.hole, 0.06, 0.1, 0.02, 0, ly + 0.02, z - 0.06), box(THREE, m.hole, 0.03, 0.08, 0.02, 0, ly - 0.07, z - 0.06));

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
    return { group: group };
  };
})(typeof window !== 'undefined' ? window : globalThis);
