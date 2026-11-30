/* SA.render.createPhotoBoard(THREE) -> { group, update(), cardCount() }: the photo board on the inside of the station's west wall (AS-0207),
 * from SA.station.layout().photoBoard. A framed slab with a "Fotos" title and one small framed card per proof in SA.proofs: a cream
 * photo with a little low-poly animal (body, head, ears in the animal's own colour; a gold star for a finished mission) and its Spanish
 * name (or "Misión N") in block letters. Pure primitives and flat materials; the only textures are the real photos (AS-0563).
 * AS-0563: a card whose proof has a picId reads that picture from SA.photoStore (a JPEG data URL) and shows it as a plain image texture on a
 * plane in the card's photo band (SA.photoBoard.cardBands), the same way render/station-poster.js does; the label keeps its own band under it.
 * Until the picture loads, with no picId, or when the load fails or the store is missing, the drawn card (animal or gold star) stays. Textures
 * are disposed whenever the cards are rebuilt (page change, new proof). createPhotoBoard(THREE, { doc?, store? }) lets tests inject both.
 * Which cards go where is decided by the pure SA.photoBoard (game/photo-board.js). update() is called every frame by the scene: it
 * compares SA.photoBoard.signature() with the last one and rebuilds only the cards when it changed, so the board loads from the save on boot
 * and a new proof appears without a reload. Needs SA.render.blockText (render/block-text.js).
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  SA.render = SA.render || {};

  var COLORS = { frame: 0x8a6a4a, panel: 0xf3e6c4, ink: 0x2f4f6f, photo: 0xfff8e6, eye: 0x2f2f3a, cardFrame: 0x6b5848, gold: 0xffd24a };

  SA.render.createPhotoBoard = function (THREE, opts) {
    opts = opts || {};
    var gen = 0, pics = [], loaded = [], rings = [];  // loaded: the photoCard of each card whose picture is showing, for Use (AS-0564); rings: the selection outlines (AS-0565)
    var ringMat = new THREE.MeshPhongMaterial({ color: 0xfff176, emissive: 0xfff176, flatShading: true, specular: 0x000000 });   // flat and self-lit: bright in any light
    // gen: a load that finishes after a rebuild is ignored; pics: the textures/materials/geometries of the current cards, for dispose
    var B = SA.station.layout().photoBoard, group = new THREE.Group(), cards = null, lastSig = null, shown = 0, mats = {};
    function mat(color) {
      var k = String(color);
      if (!mats[k]) mats[k] = new THREE.MeshPhongMaterial({ color: color, flatShading: true, specular: 0x000000 });
      return mats[k];
    }
    function hex(s) { return parseInt(String(s).slice(1), 16); }
    function box(w, h, d, m, x, y, z) {
      var mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      mesh.position.set(x, y, z);
      return mesh;
    }
    function ball(r, m, x, y, z, sx, sy, sz) {
      var mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 7, 5), m);
      mesh.position.set(x, y, z); mesh.scale.set(sx || 1, sy || 1, sz || 1);
      return mesh;
    }

    group.position.set(B.x, B.y, B.z);
    group.rotation.y = -Math.PI / 2;               // local front (-z) turns to face +x, into the room; the long side then runs along world z
    group.userData.photoBoard = true;
    group.add(box(B.width, B.height, B.depth, mat(COLORS.frame), 0, 0, 0));
    var f = 0.1, fz = -B.depth / 2;
    group.add(box(B.width - 2 * f, B.height - 2 * f, 0.02, mat(COLORS.panel), 0, 0, fz - 0.005));
    // AS-0521: the title, the page arrows and the card grid are placed from SA.posterLayout ('fotosBoard'), in separate bands inside the board.
    var LAY = SA.posterLayout.forPoster('fotosBoard', false);
    var title = SA.render.blockText(THREE, mat(COLORS.ink), SA.posterLayout.linesFor('fotosBoard', false)[0], SA.posterLayout.specs.fotosBoard.px);
    title.group.position.set(LAY.parts.anchor.x, LAY.parts.anchor.y, fz - 0.03);
    group.add(title.group);

    /** One card, in card-local units (centre origin, front -z): frame, cream photo, the picture, the label. */
    function buildCard(c, idx) {
      var big = c.slot, k = Math.min(big.w / 0.75, big.h / 0.65), s = { w: big.w / k, h: big.h / k }, g = new THREE.Group(), z = fz - 0.03;
      g.position.set(-big.x, big.y, 0);            // reader's right is local -x
      g.scale.set(k, k, 1);                        // the card is drawn at its old ~0.75 x 0.65 size and scaled up into its (bigger) slot
      var ring = box(s.w + 0.1, s.h + 0.1, 0.03, ringMat, 0, 0, z + 0.012);   // AS-0565: the selection outline, a bright border behind the card; shown on the selected card only
      ring.visible = false; rings.push(ring); g.add(ring);
      g.add(box(s.w, s.h, 0.04, mat(COLORS.cardFrame), 0, 0, z));
      var pw = s.w - 0.08, ph = s.h - 0.08;
      g.add(box(pw, ph, 0.02, mat(COLORS.photo), 0, 0, z - 0.025));
      var pz = z - 0.05, body = mat(hex(c.color)), py = s.h * 0.1, art = new THREE.Group(), bands = SA.photoBoard.cardBands(s.w, s.h);
      g.add(art);                                  // the drawn card; hidden once the real picture has loaded
      if (c.kind === 'mission') {
        var star = box(0.2, 0.2, 0.03, mat(COLORS.gold), 0, py, pz);
        var star2 = box(0.2, 0.2, 0.03, mat(COLORS.gold), 0, py, pz); star2.rotation.z = Math.PI / 4;
        art.add(star, star2);
      } else {
        art.add(ball(0.15, body, -0.05, py - 0.04, pz, 1.2, 0.85, 0.5));                       // body
        art.add(ball(0.095, body, 0.13, py + 0.06, pz - 0.02, 1, 1, 0.6));                      // head
        art.add(ball(0.035, body, 0.1, py + 0.16, pz - 0.02, 0.7, 1.4, 0.5), ball(0.035, body, 0.17, py + 0.16, pz - 0.02, 0.7, 1.4, 0.5));   // ears
        art.add(ball(0.018, mat(COLORS.eye), 0.16, py + 0.08, pz - 0.07, 1, 1, 0.5));
      }
      if (c.label) {
        var blocks = SA.render.blockTextBlocks ? SA.render.blockTextBlocks(c.label) : c.label.length * 4, px = Math.min(0.026, (pw * 0.92) / Math.max(1, blocks));
        var word = SA.render.blockText(THREE, mat(COLORS.ink), c.label, px);
        word.group.position.set(0, bands.label.y, pz);     // block text is centred on its origin: the label sits in the middle of its own band
        g.add(word.group);
      }
      if (c.picId) loadPicture(c, g, art, bands.pic, z - 0.05, idx);
      return g;
    }

    /** Read the picture from the store and, once the image has loaded, show it on a plane in the photo band and hide the drawn art. Any failure
     *  (no store, no picture, no document, a throwing store, an image error) leaves the drawn card. Never throws. */
    function loadPicture(c, g, art, band, pz, idx) {
      var picId = c.picId, mine = gen, st = opts.store || SA.photoStore, doc = opts.doc || (typeof root.document !== 'undefined' ? root.document : null);
      if (!st || typeof st.get !== 'function' || !doc) return;
      function show(src) {
        if (mine !== gen || typeof src !== 'string' || !src) return;
        try {
          var img = doc.createElement('img'), tex = new THREE.Texture(img), m = new THREE.MeshBasicMaterial({ map: tex }), geo = new THREE.PlaneGeometry(band.w, band.h);
          var plane = new THREE.Mesh(geo, m);
          pics.push({ tex: tex, mat: m, geo: geo });
          plane.rotation.y = Math.PI;                 // a plane faces +z; the board's front is -z
          plane.position.set(band.x, band.y, pz);
          plane.userData.photo = picId;
          // AS-0564: only a card whose picture has loaded can be opened big: the plane carries what the viewer needs (the data URL, the label, the vocab key).
          plane.userData.photoCard = { picId: picId, src: src, label: c.label || '', key: c.animalId ? 'animal:' + c.animalId : (c.label || ''), index: idx };
          img.onload = function () {
            if (mine !== gen) return;
            tex.needsUpdate = true; g.add(plane); art.visible = false; loaded.push(plane.userData.photoCard);
          };
          img.onerror = function () { /* keep the drawn card */ };
          img.src = src;
        } catch (e) { /* keep the drawn card */ }
      }
      try { Promise.resolve(st.get(picId)).then(show).catch(function () { /* keep the drawn card */ }); } catch (e) { /* keep the drawn card */ }
    }

    /** One big icon-only page arrow (AS-0278), in the title strip: a gold tile with a chevron, dimmed grey at the end of the pages, plus an
     *  invisible enlarged pick volume (userData.photoArrow = dir). Board-local: the reader's right is local -x. */
    function buildArrow(a, enabled) {
      var g = new THREE.Group(), z = fz - 0.04, s = a.size, d = a.dir, m = mat(enabled ? COLORS.gold : 0xc9c2b2), ink = mat(enabled ? COLORS.ink : 0x9a9488);
      g.position.set(-a.x, a.y, 0);
      g.add(box(s, s, 0.03, mat(COLORS.cardFrame), 0, 0, z));
      g.add(box(s - 0.06, s - 0.06, 0.02, m, 0, 0, z - 0.02));
      var up = box(s * 0.5, s * 0.14, 0.02, ink, d * s * 0.06, s * 0.12, z - 0.045), dn = box(s * 0.5, s * 0.14, 0.02, ink, d * s * 0.06, -s * 0.12, z - 0.045);
      up.rotation.z = d * Math.PI / 4; dn.rotation.z = -d * Math.PI / 4;
      g.add(up, dn);
      var pick = box(s * 1.5, s * 1.5, 0.6, mat(COLORS.gold), 0, 0, z - 0.3);
      pick.visible = false;
      pick.userData = { photoArrow: d, pick: true };
      g.add(pick);
      return g;
    }

    function clear() {
      if (!cards) return;
      group.remove(cards);
      cards.traverse(function (o) { if (o.geometry) o.geometry.dispose(); });
      gen++; loaded = []; rings = [];
      pics.forEach(function (r) { try { r.tex.dispose(); r.mat.dispose(); r.geo.dispose(); } catch (e) { /* ignore */ } });
      pics = [];
      cards = null;
    }
    function rebuild() {
      clear();
      cards = new THREE.Group();
      var list = SA.photoBoard.cards();
      list.forEach(function (c, i) { cards.add(buildCard(c, i)); });
      if (SA.photoBoard.hasArrows && SA.photoBoard.hasArrows()) {       // only when more than one page of proofs exists
        var n = SA.proofs.list().length, cur = SA.photoBoard.view();
        SA.photoBoard.arrows().forEach(function (a) { cards.add(buildArrow(a, a.dir < 0 ? cur > 0 : cur < SA.photoBoard.lastPage(n))); });
      }
      shown = list.length;
      group.add(cards);
    }
    /** AS-0565: outline the selected card while `active` (the board is the Use target); no card is outlined otherwise. */
    function showRing(active) {
      var sel = active && SA.photoBoard.selected ? SA.photoBoard.selected(shown) : -1;
      rings.forEach(function (r, i) { r.visible = i === sel; });
    }
    function update(active) {
      var sig;
      try { sig = SA.photoBoard.signature(); } catch (e) { return; }
      if (sig !== lastSig) { lastSig = sig; rebuild(); }
      showRing(active === true);
    }
    update();
    return { group: group, update: update, cardCount: function () { return shown; }, pictures: function () { return loaded.slice(); },
      outlined: function () { for (var i = 0; i < rings.length; i++) if (rings[i].visible) return i; return -1; } };
  };

  /** SA.render.createPhotoBoardTap(THREE, { canvas, camera, node, getPlayer, hitsAnimal, photos?, open? }) -> { tapAt(x, y), use() }: a tap on a page
   *  arrow turns the board's page (SA.photoBoard.turn, AS-0278); a tap on a card whose picture is showing opens it in the big Mis fotos viewer
   *  (AS-0564; a card without a picture does nothing). use() (Use while the board is outlined) opens the picture of the selected card
   *  (SA.photoBoard.selected, AS-0565) of opts.photos (the createPhotoBoard result); opts.active() says the board is the Use target, which
   *  lets Tab / the arrow keys move the selection (key(e) is the handler). Only the arrows' pick volumes and the picture planes are used; ignored while taps are paused,
   *  when an animal is in front, or when the player is too far from the board. opts.open(card) replaces the default viewer (tests). */
  SA.render.createPhotoBoardTap = function (THREE, opts) {
    var canvas = opts.canvas, camera = opts.camera, node = opts.node, B = SA.station.layout().photoBoard;
    var raycaster = new THREE.Raycaster(), ndc = new THREE.Vector2(), tracker = SA.picking.createTapTracker();
    /** AS-0564: open one card's picture in the shared big viewer (SA.albumView, the Mis fotos one). false for no card / no picture / no viewer. */
    function openCard(c) {
      if (!c || typeof c.src !== 'string' || !c.src) return false;
      try {
        if (opts.open) return !!opts.open(c);
        return !!(SA.albumView && SA.albumView.showPicture && SA.albumView.showPicture(c.src, c.label, c.key));
      } catch (e) { return false; }
    }
    /** Use while the board is outlined (AS-0564): opens the picture of the selected card (AS-0565; the first card until the player picks another).
     *  A selected card with no picture showing opens nothing. */
    function useBoard() {
      if (SA.picking.isPaused() || !opts.photos || !opts.photos.pictures) return false;
      var sel = SA.photoBoard.selected(opts.photos.cardCount ? opts.photos.cardCount() : undefined), pics = opts.photos.pictures(), i;
      for (i = 0; i < pics.length; i++) if (pics[i].index === sel) return openCard(pics[i]);
      return false;
    }
    /** AS-0565: Tab / Shift+Tab and the arrow keys move the selection while the board is the Use target (opts.active()). Tab is consumed; the arrows
     *  also keep walking (the camera rig owns them). Returns true when the selection moved. */
    function keyAt(e) {
      if (!e || e.repeat || e.ctrlKey || e.metaKey || e.altKey || SA.picking.isPaused() || !opts.active || !opts.active()) return false;
      var tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') return false;
      var dir = e.key === 'Tab' ? (e.shiftKey ? -1 : 1) : (e.key === 'ArrowLeft' || e.key === 'ArrowUp') ? -1 : (e.key === 'ArrowRight' || e.key === 'ArrowDown') ? 1 : 0;
      if (!dir) return false;
      if (e.key === 'Tab' && e.preventDefault) e.preventDefault();
      SA.photoBoard.moveSelection(dir, opts.photos && opts.photos.cardCount ? opts.photos.cardCount() : undefined);
      return true;
    }
    function tapAt(x, y) {
      if (SA.picking.isPaused()) return false;
      if (opts.hitsAnimal && opts.hitsAnimal(x, y)) return false;
      var r = canvas.getBoundingClientRect();
      if (!r.width || !r.height) return false;
      ndc.set(((x - r.left) / r.width) * 2 - 1, -(((y - r.top) / r.height) * 2 - 1));
      raycaster.setFromCamera(ndc, camera);
      var hits = raycaster.intersectObject(node, true), i, dir = 0, card = null, u;
      for (i = 0; i < hits.length && !dir && !card; i++) {
        u = hits[i].object.userData || {};
        if (u.photoArrow) dir = u.photoArrow; else if (u.photoCard) card = u.photoCard;
      }
      if ((!dir && !card) || !SA.station.canTapBoard(opts.getPlayer ? opts.getPlayer() : null, { x: B.x, z: B.z })) return false;
      if (dir) { SA.photoBoard.turn(dir); return true; }
      return openCard(card);
    }
    canvas.addEventListener('pointerdown', function (e) { tracker.down(e.pointerId, e.clientX, e.clientY); });
    canvas.addEventListener('pointermove', function (e) { tracker.move(e.pointerId, e.clientX, e.clientY); });
    canvas.addEventListener('pointercancel', function () { tracker.cancel(); });
    canvas.addEventListener('pointerup', function (e) { var t = tracker.up(e.pointerId, e.clientX, e.clientY); if (t) tapAt(t.x, t.y); });
    var keyTarget = opts.root || root;
    if (keyTarget && typeof keyTarget.addEventListener === 'function') keyTarget.addEventListener('keydown', keyAt);
    return { tapAt: tapAt, use: useBoard, key: keyAt };
  };
})(typeof window !== 'undefined' ? window : globalThis);
