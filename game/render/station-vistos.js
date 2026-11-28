/* SA.render.createStationVistos(THREE, { doc? }) -> { group, refresh(), draw(model), update(player) }: the "Animales vistos 🐾" poster on the station
 * wall (AS-0440), hung on SA.station.vistosSpot(). A sheet of paper with block-letter "ANIMALES VISTOS", a big paw built from a cylinder pad and four
 * toes (the 🐾 icon, no texture) and a live preview drawn on a canvas texture: up to 8 animals (the seen ones first, each with its icon and Spanish
 * name; unseen ones as dark silhouettes) and the "N / total" count (SA.seenAnimals.model). Using it opens the seen list (game/ui/seen-view.js,
 * scene.js): the group carries an invisible, enlarged tap volume (userData.stationBoardPick) like the other station boards.
 * update(player) runs every frame: the preview redraws when the kid comes back into the station (SA.seenAnimals.watcher), not in real time.
 * Local space: the centre is the origin and the front is -z (so SA.render.blockText reads correctly); the group is turned to the wall's facing.
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  SA.render = SA.render || {};

  var W = 1.5, H = 1.1, DEPTH = 0.03, COLS = 4, MAX = 8, CW = 512, CH = 256, PW = 1.3, PH = 0.62;
  var COLORS = { paper: 0xfff4d6, edge: 0x2f9e6f, ink: 0x24543a, tape: 0xe9d27a, pad: 0x7a5236, toe: 0x7a5236 };

  function box(THREE, mat, w, h, d, x, y, z) {
    var mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    return mesh;
  }

  // Draws the model on a 2D canvas context: a grid of cells (icon + name, or a silhouette) and the count. Pure drawing, no THREE.
  function drawModel(doc, ctx, model) {
    ctx.clearRect(0, 0, CW, CH);
    var cw = CW / COLS, rows = Math.ceil(MAX / COLS), ch = (CH - 44) / rows;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    model.entries.slice(0, MAX).forEach(function (e, i) {
      var cx = (i % COLS) * cw + cw / 2, cy = Math.floor(i / COLS) * ch + ch / 2 - 6;
      ctx.font = '56px sans-serif';
      if (e.seen) {
        ctx.fillStyle = '#000'; ctx.fillText(e.icon, cx, cy);
        ctx.font = 'bold 19px sans-serif'; ctx.fillStyle = '#24543a'; ctx.fillText(e.es, cx, cy + 44);
      } else {
        var tmp = doc.createElement('canvas'), t = tmp.getContext && tmp.getContext('2d');
        if (t) {   // a dark silhouette: the emoji's shape filled flat
          tmp.width = tmp.height = 80;
          t.font = '56px sans-serif'; t.textAlign = 'center'; t.textBaseline = 'middle';
          t.fillText(e.icon, 40, 42);
          t.globalCompositeOperation = 'source-in'; t.fillStyle = 'rgba(36,84,58,0.55)'; t.fillRect(0, 0, 80, 80);
          ctx.drawImage(tmp, cx - 40, cy - 40);
        } else { ctx.fillStyle = '#9aa'; ctx.fillText('?', cx, cy); }
      }
    });
    ctx.font = 'bold 40px sans-serif'; ctx.fillStyle = '#24543a';
    ctx.fillText(model.count, CW / 2, CH - 20);
  }

  SA.render.createStationVistos = function (THREE, opts) {
    opts = opts || {};
    var doc = opts.doc || (typeof root.document !== 'undefined' ? root.document : null);
    var spot = SA.station.vistosSpot(), L = SA.station.layout();
    var m = {};
    Object.keys(COLORS).forEach(function (k) { m[k] = new THREE.MeshPhongMaterial({ color: COLORS[k], flatShading: true, specular: 0x000000 }); });
    var group = new THREE.Group(), face = new THREE.Group();
    group.name = 'vistosPoster';
    group.add(face);
    var z = -DEPTH / 2;   // the paper's front face; details sit just in front of it (more negative)

    face.add(box(THREE, m.edge, W + 0.08, H + 0.08, DEPTH * 0.6, 0, 0, 0.004));    // a coloured card behind the paper
    face.add(box(THREE, m.paper, W, H, DEPTH, 0, 0, 0));
    face.add(box(THREE, m.tape, 0.2, 0.07, 0.01, -0.55, H / 2, z - 0.004), box(THREE, m.tape, 0.2, 0.07, 0.01, 0.55, H / 2, z - 0.004));

    var word = SA.render.blockText(THREE, m.ink, 'Animales vistos', 0.022);
    word.group.position.set(0, 0.45, z - 0.012);
    face.add(word.group);

    // The big paw (🐾): one cylinder pad and four toes, turned to face the viewer, at the bottom-left beside the count.
    var paw = new THREE.Group();
    var pad = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.03, 10), m.pad);
    pad.position.set(0, -0.04, 0);
    paw.add(pad);
    [[-0.13, 0.07], [-0.045, 0.12], [0.045, 0.12], [0.13, 0.07]].forEach(function (p) {
      var toe = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.03, 8), m.toe);
      toe.position.set(p[0], p[1], 0);
      paw.add(toe);
    });
    paw.children.forEach(function (c) { c.rotation.x = Math.PI / 2; });
    paw.position.set(-0.58, -0.4, z - 0.03);
    face.add(paw);

    // The live preview: a canvas texture on a plane (blank without a document, never an error).
    var canvas = null, ctx = null, tex = null, mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true });
    if (doc) {
      try { canvas = doc.createElement('canvas'); canvas.width = CW; canvas.height = CH; ctx = canvas.getContext && canvas.getContext('2d'); } catch (e) { ctx = null; }
    }
    var plane = new THREE.Mesh(new THREE.PlaneGeometry(PW, PH), mat);
    plane.rotation.y = Math.PI;   // a plane faces +z; the poster's front is -z
    plane.position.set(0, -0.02, z - 0.016);
    face.add(plane);
    if (ctx && THREE.Texture) { tex = new THREE.Texture(canvas); mat.map = tex; }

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

    var watcher = SA.seenAnimals ? SA.seenAnimals.watcher() : null;

    /** Draw a SA.seenAnimals model on the poster. */
    function draw(model) {
      if (!ctx || !tex || !model) return;
      try { drawModel(doc, ctx, model); tex.needsUpdate = true; } catch (e) { /* the poster keeps what it showed */ }
    }
    function refresh() { if (SA.seenAnimals) draw(SA.seenAnimals.model({ max: MAX })); }
    function update(player) { if (watcher && watcher.update(SA.seenAnimals.inside(player, L))) refresh(); }

    return { group: group, draw: draw, refresh: refresh, update: update };
  };
})(typeof window !== 'undefined' ? window : globalThis);
