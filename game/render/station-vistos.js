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

  // The preview canvas is the 4 x 2 grid of animal cells (128 x 113 px each, the layout's 0.5 x 0.45 m); the "N / total" count has its own small canvas.
  var DEPTH = 0.03, COLS = 4, MAX = 8, CW = 512, CH = 226, KW = 288, KH = 128;
  var COLORS = { paper: 0xfff4d6, edge: 0x2f9e6f, ink: 0x24543a, tape: 0xe9d27a, pad: 0x7a5236, toe: 0x7a5236 };

  function english() { try { return !!(SA.save && SA.save.get().settings.english); } catch (e) { return false; } }

  function box(THREE, mat, w, h, d, x, y, z) {
    var mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    return mesh;
  }

  // Draws the model on 2D canvas contexts: a grid of cells (icon + name, or a silhouette) and, on the count canvas, "N / total". Pure drawing, no THREE.
  function drawModel(doc, ctx, model, kctx) {
    ctx.clearRect(0, 0, CW, CH);
    var cw = CW / COLS, rows = Math.ceil(MAX / COLS), ch = CH / rows;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    model.entries.slice(0, MAX).forEach(function (e, i) {
      var cx = (i % COLS) * cw + cw / 2, cy = Math.floor(i / COLS) * ch + ch / 2 - 14;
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
    if (kctx) {
      kctx.clearRect(0, 0, KW, KH);
      kctx.textAlign = 'center'; kctx.textBaseline = 'middle'; kctx.font = 'bold 60px sans-serif'; kctx.fillStyle = '#24543a';
      kctx.fillText(model.count, KW / 2, KH / 2);
    }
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

    var LAY = SA.posterLayout.forPoster('vistos', false), W = LAY.W, H = LAY.H, P = LAY.parts;   // the sheet is the same size in both languages
    face.add(box(THREE, m.edge, W + 0.08, H + 0.08, DEPTH * 0.6, 0, 0, 0.004));    // a coloured card behind the paper
    face.add(box(THREE, m.paper, W, H, DEPTH, 0, 0, 0));
    face.add(box(THREE, m.tape, 0.2, 0.07, 0.01, -W * 0.37, H / 2, z - 0.004), box(THREE, m.tape, 0.2, 0.07, 0.01, W * 0.37, H / 2, z - 0.004));

    // The title: Spanish by default, English with settings.english (like "Mis fotos", AS-0443); update() swaps just this group.
    var word = null, titleEnglish = null;
    function setTitle(en) {
      en = !!en;
      if (word && titleEnglish === en) return;
      if (word) { face.remove(word.group); word.group.traverse(function (o) { if (o.geometry && o.geometry.dispose) o.geometry.dispose(); }); }
      titleEnglish = en;
      var lay = SA.posterLayout.forPoster('vistos', en), sp = SA.posterLayout.specs.vistos;
      word = SA.render.blockText(THREE, m.ink, en ? sp.titles.en : sp.titles.es, sp.px);
      word.group.position.set(lay.parts.anchor.x, lay.parts.anchor.y, z - 0.012);
      face.add(word.group);
    }
    setTitle(english());

    // The big paw (🐾): one cylinder pad and four toes, turned to face the viewer, in the footer box beside the count (drawn ~0.34 x 0.32, scaled to fit).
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
    var pk = Math.min(P.icon.w / 0.34, P.icon.h / 0.32);
    paw.position.set(P.icon.x, P.icon.y, z - 0.03);
    paw.scale.set(pk, pk, 1);
    face.add(paw);

    // The live preview and the count: canvas textures on two planes in their own boxes (blank without a document, never an error).
    function canvasPlane(w, h, cw, ch, box0) {
      var o = { ctx: null, tex: null, mat: new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true }) }, canvas = null;
      if (doc) {
        try { canvas = doc.createElement('canvas'); canvas.width = cw; canvas.height = ch; o.ctx = canvas.getContext && canvas.getContext('2d'); } catch (e) { o.ctx = null; }
      }
      var plane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), o.mat);
      plane.rotation.y = Math.PI;   // a plane faces +z; the poster's front is -z
      plane.position.set(box0.x, box0.y, z - 0.016);
      face.add(plane);
      if (o.ctx && THREE.Texture) { o.tex = new THREE.Texture(canvas); o.mat.map = o.tex; }
      return o;
    }
    var grid = canvasPlane(P.preview.w, P.preview.h, CW, CH, P.preview), kount = canvasPlane(P.counts.w, P.counts.h, KW, KH, P.counts);
    var ctx = grid.ctx, tex = grid.tex;

    // An enlarged invisible tap volume in front of the paper: still raycast, never drawn or outlined.
    var pick = box(THREE, m.paper, W + 0.5, H + 0.5, 0.5, 0, 0, z - 0.2);
    pick.visible = false;
    pick.userData = { stationBoardPick: true, pick: true };
    face.add(pick);

    // Turn the front (-z) toward the wall's facing, and hang it on the spot (world coordinates, like the rest of the station). The sheet's bottom
    // edge sits on the spot's bottom edge, so it is as easy to reach with Use from the floor as before.
    if (spot) {
      group.position.set(spot.x, spot.y - spot.height / 2 + H / 2 + 0.04, spot.z);
      group.rotation.y = Math.atan2(-spot.facing.x, -spot.facing.z);
    }

    var watcher = SA.seenAnimals ? SA.seenAnimals.watcher() : null;

    /** Draw a SA.seenAnimals model on the poster. */
    function draw(model) {
      if (!ctx || !tex || !model) return;
      try { drawModel(doc, ctx, model, kount.ctx); tex.needsUpdate = true; if (kount.tex) kount.tex.needsUpdate = true; } catch (e) { /* the poster keeps what it showed */ }
    }
    function refresh() { if (SA.seenAnimals) draw(SA.seenAnimals.model({ max: MAX })); }
    function update(player) {
      setTitle(english());
      if (watcher && watcher.update(SA.seenAnimals.inside(player, L))) refresh();
    }

    return { group: group, draw: draw, refresh: refresh, update: update, setTitle: setTitle, title: function () { return titleEnglish ? 'en' : 'es'; } };
  };
})(typeof window !== 'undefined' ? window : globalThis);
