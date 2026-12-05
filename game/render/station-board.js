/* SA.render.createStationBoard(THREE, opts?) -> { group, update(), setEnglish(on), english }: the "Insignias" board on the inside of the
 * station's front wall (AS-0239), from SA.station.layout().badgesBoard. A framed slab with a big block-letter title and three medal doodles.
 * Pure geometry and flat materials, no textures. It is a Use target (game/station-board.js), with an invisible tap volume
 * (userData.stationBoardPick) in the group. (The "Lista de misiones" board was removed in AS-0716: the scientist opens the mission list.)
 * The title is Spanish by default and "Badges" while the English scaffold is on: update() (called every frame by the scene) reads
 * SA.save settings.english and rebuilds only the title group when it changes. Needs SA.render.blockText (render/block-text.js).
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  SA.render = SA.render || {};

  var COLORS = { frame: 0x8a6a4a, panel: 0xf3e6c4, ink: 0x2f4f6f, scribble: 0x6b5848, gold: 0xffd24a, red: 0xc4553f, green: 0x4f9a5a, blue: 0x4a90b8 };

  function mats(THREE) {
    var m = {};
    Object.keys(COLORS).forEach(function (k) { m[k] = new THREE.MeshPhongMaterial({ color: COLORS[k], flatShading: true, specular: 0x000000 }); });
    return m;
  }

  function bar(THREE, mat, w, h, x, y, z, rot) {
    var mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.02), mat);
    mesh.position.set(x, y, z);
    if (rot) mesh.rotation.z = rot;
    return mesh;
  }

  /** The title: block-letter lines placed by SA.posterLayout (AS-0521), so they never overlap the doodle band in either language. Local coordinates
   *  (the board's centre is the origin, front is -z). `lay` is SA.posterLayout.forPoster(key, english). */
  function buildTitle(THREE, m, B, lay, lines, px) {
    var g = new THREE.Group(), z = -B.depth / 2 - px * 0.3;
    lines.forEach(function (line, i) {
      var word = SA.render.blockText(THREE, m.ink, line, px);
      word.group.position.set(lay.parts.anchors[i].x, lay.parts.anchors[i].y, z);
      g.add(word.group);
    });
    return g;
  }

  /** Badge doodles for the Insignias board: three round medals (bronze, silver, gold) with a star below, centred on the origin (about 1.22 x 0.74 m). */
  function buildBadgeDoodles(THREE, m, B) {
    var g = new THREE.Group(), z = -B.depth / 2 - 0.02, y = 0.21;
    [[-0.45, 0xc98a4b], [0, 0xbfc5cc], [0.45, 0xffd24a]].forEach(function (c) {
      var medal = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.04, 10), new THREE.MeshPhongMaterial({ color: c[1], flatShading: true, specular: 0x000000 }));
      medal.rotation.x = Math.PI / 2; medal.position.set(c[0], y, z);
      var ribbon = bar(THREE, m.red, 0.1, 0.22, c[0], y - 0.26, z, 0);
      g.add(ribbon, medal);
    });
    g.add(bar(THREE, m.gold, 0.16, 0.16, 0, -0.3, z - 0.004, 0), bar(THREE, m.gold, 0.16, 0.16, 0, -0.3, z - 0.004, Math.PI / 4));
    return g;
  }

  /** createStationBoard(THREE, opts?): the Insignias board (layout key 'badgesBoard'; opts.id names it). It draws the medal doodles and lays out as the
   *  'insignias' poster (SA.posterLayout). Sizes and positions come from the layout (AS-0521). A board facing +z (layout facing.z > 0) is turned half a circle so its front reads from the room. */
  SA.render.createStationBoard = function (THREE, opts) {
    opts = opts || {};
    var B = SA.station.layout().badgesBoard, m = mats(THREE), group = new THREE.Group();
    var key = 'insignias';
    group.position.set(B.x, B.y, B.z);
    if (B.facing && B.facing.z > 0) group.rotation.y = Math.PI;
    group.userData.stationBoard = true;
    if (opts.id) group.userData.boardId = opts.id;
    // Frame (back) and panel (front): the panel sits a hair proud of the frame's face inside it.
    var f = 0.1;
    group.add(new THREE.Mesh(new THREE.BoxGeometry(B.width, B.height, B.depth), m.frame));
    var panel = new THREE.Mesh(new THREE.BoxGeometry(B.width - 2 * f, B.height - 2 * f, 0.02), m.panel);
    panel.position.set(0, 0, -B.depth / 2 - 0.005);
    group.add(panel);
    var LAY = SA.posterLayout.forPoster(key, false), doodle = buildBadgeDoodles(THREE, m, B);
    var ib = LAY.parts.icon, k = Math.min(ib.w / 1.22, ib.h / 0.79);   // scale the doodle into its own band
    doodle.position.set(ib.x, ib.y, 0);
    doodle.scale.set(k, k, 1);
    group.add(doodle);
    // A generous invisible pick volume in front of the board (AS-0211): a tap or click near it opens the missions
    // (render/station-board-tap.js). Never drawn and never outlined (the outline skips invisible meshes), but still raycast.
    var pick = new THREE.Mesh(new THREE.BoxGeometry(B.width + 0.8, B.height + 0.8, 0.8), m.frame);
    pick.position.set(0, 0, -0.4);
    pick.visible = false;
    pick.userData = { stationBoardPick: true, pick: true };
    group.add(pick);
    var api = { group: group, english: false, title: null, setEnglish: null, update: null };
    function setEnglish(on) {
      on = !!on;
      if (api.title && api.english === on) return;
      if (api.title) {
        group.remove(api.title);
        api.title.traverse(function (o) { if (o.geometry) o.geometry.dispose(); });
      }
      api.english = on;
      var lay = SA.posterLayout.forPoster(key, on);
      api.title = buildTitle(THREE, m, B, lay, SA.posterLayout.linesFor(key, on), SA.posterLayout.specs[key].px);
      group.add(api.title);
    }
    function update() {
      var on = false;
      try { on = !!(SA.save && SA.save.get().settings.english); } catch (e) { on = false; }
      setEnglish(on);
    }
    api.setEnglish = setEnglish; api.update = update;
    setEnglish(false);
    update();
    return api;
  };
})(typeof window !== 'undefined' ? window : globalThis);
