/* SA.render.createStationBoard(THREE) -> { group, update(), setEnglish(on), english }: the "Lista de misiones" board on the inside of the
 * station's back wall (AS-0210), from SA.station.layout().board. A framed slab with a big block-letter title (two lines), hand-drawn-looking
 * scribble lines and a few doodles. Pure geometry and flat materials, no textures. It is the Use target that opens the missions (AS-0211): game/station-board.js,
 * with an invisible tap volume (userData.stationBoardPick) in the group.
 * The title is Spanish by default and "Mission list" while the English scaffold is on: update() (called every frame by the scene) reads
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

  /** Wobbly marker lines, a star, a tick, a ring and a paw, centred on the origin (about 2.9 x 0.85 m before scaling into the layout's icon box). */
  function buildDoodles(THREE, m, B) {
    var g = new THREE.Group(), z = -B.depth / 2 - 0.02, ox = -0.125, oy = -0.05;
    // Three scribble lines, each a few short tilted strokes that slightly drift (looks hand-drawn).
    [[-1.3, 0.3, 0.03], [-1.3, 0.1, -0.04], [-1.3, -0.1, 0.02]].forEach(function (ln, row) {
      var x = ln[0], y = ln[1], n = row === 2 ? 3 : 4;
      for (var i = 0; i < n; i++) {
        var len = 0.3 + ((i * 7 + row * 3) % 5) * 0.06, tilt = ln[2] * ((i % 2) ? 1 : -1.5);
        g.add(bar(THREE, m.scribble, len, 0.035, x + len / 2 + ox, y + (i % 3) * 0.012 - 0.01 + oy, z, tilt));
        x += len + 0.1;
      }
    });
    // Star (two crossed squares), top right.
    var sx = 1.3 + ox, sy = 0.3 + oy;
    g.add(bar(THREE, m.gold, 0.2, 0.2, sx, sy, z - 0.004, 0), bar(THREE, m.gold, 0.2, 0.2, sx, sy, z - 0.004, Math.PI / 4));
    // Tick mark: a short and a long stroke.
    g.add(bar(THREE, m.green, 0.12, 0.04, 1.0 + ox, -0.2 + oy, z, -0.8), bar(THREE, m.green, 0.3, 0.04, 1.12 + ox, -0.16 + oy, z, 0.8));
    // Ring (a circle doodle) and a paw (one pad, three toes).
    var ring = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.02, 4, 12), m.blue);
    ring.position.set(1.4 + ox, -0.2 + oy, z);
    g.add(ring);
    var pad = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 5), m.red);
    pad.position.set(0.55 + ox, -0.28 + oy, z); pad.scale.z = 0.2;
    g.add(pad);
    [-0.07, 0, 0.07].forEach(function (dx, i) {
      var toe = new THREE.Mesh(new THREE.SphereGeometry(0.03, 5, 4), m.red);
      toe.position.set(0.55 + dx + ox, -0.17 + (i === 1 ? 0.03 : 0) + oy, z); toe.scale.z = 0.2;
      g.add(toe);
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

  /** createStationBoard(THREE, opts?): opts.key = the layout key ('board' default, 'badgesBoard' for Insignias), opts.badges = true draws the
   *  medal doodles and lays out as the 'insignias' poster (SA.posterLayout; the default is 'misiones'). Sizes and positions come from the layout (AS-0521). A board facing +z (layout facing.z > 0) is turned half a circle so its front reads from the room. */
  SA.render.createStationBoard = function (THREE, opts) {
    opts = opts || {};
    var B = SA.station.layout()[opts.key || 'board'], m = mats(THREE), group = new THREE.Group();
    var key = opts.badges ? 'insignias' : 'misiones';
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
    var LAY = SA.posterLayout.forPoster(key, false), doodle = opts.badges ? buildBadgeDoodles(THREE, m, B) : buildDoodles(THREE, m, B);
    var ib = LAY.parts.icon, k = opts.badges ? Math.min(ib.w / 1.22, ib.h / 0.79) : Math.min(ib.w / 2.9, ib.h / 0.85);   // scale the doodle into its own band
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
    // AS-0636: the missions board only. While SA.boardCue is active (no mission running) its panel and frame glow warm, and a 📋 floats and bobs above it.
    var cueIcon = null, cueOn = false;
    function buildCueIcon() {
      if (cueIcon || typeof document === 'undefined' || !THREE.CanvasTexture || !THREE.Sprite) return;
      var c = document.createElement('canvas'); c.width = c.height = 128;
      var g = c.getContext && c.getContext('2d');
      if (!g) return;
      g.font = '96px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(SA.boardCue.ICON, 64, 70);
      cueIcon = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthTest: false }));
      cueIcon.scale.set(1.3, 1.3, 1);
      cueIcon.renderOrder = 5;
      group.add(cueIcon);
    }
    function updateCue() {
      var s = SA.boardCue ? SA.boardCue.state() : { active: false, glow: 0 };
      if (s.active) {
        buildCueIcon();
        [m.panel, m.frame].forEach(function (mat) { mat.emissive.setHex(0xffc933); mat.emissiveIntensity = 0.45 * s.glow; });
        if (cueIcon) { cueIcon.visible = true; cueIcon.position.set(0, B.height / 2 + 0.9 + 0.12 * Math.sin(Date.now() / 1000 * 3), -0.3); }
        cueOn = true;
      } else if (cueOn) {
        [m.panel, m.frame].forEach(function (mat) { mat.emissiveIntensity = 0; });
        if (cueIcon) cueIcon.visible = false;
        cueOn = false;
      }
    }
    function update() {
      var on = false;
      try { on = !!(SA.save && SA.save.get().settings.english); } catch (e) { on = false; }
      setEnglish(on);
      if (!opts.badges && !opts.key) { try { updateCue(); } catch (e) { cueOn = false; } }
    }
    api.setEnglish = setEnglish; api.update = update;
    setEnglish(false);
    update();
    return api;
  };
})(typeof window !== 'undefined' ? window : globalThis);
