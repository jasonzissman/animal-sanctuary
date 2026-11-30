/* SA.photoBoard: layout and card data for the station's photo board (AS-0207, slice 2 of AS-0143). Pure (no THREE, no DOM; node:vm tested).
 * The board (game/render/photo-board.js) shows one framed card per proof stored by SA.proofs. This module decides WHAT and WHERE:
 *
 *   SA.photoBoard.COLS / ROWS / PAGE            the grid: 4 x 2 = 8 cards per page
 *   SA.photoBoard.slots(w?, h?)                 -> [{ col, row, x, y, w, h }]  PAGE card slots in board-local units, row-major from the
 *                                                  top left of the READER's view: x grows to the reader's right, y up; (0, 0) is the board's
 *                                                  centre. The title strip is reserved at the top (TITLE_H).
 *   SA.photoBoard.pageCount(n)                  -> pages for n proofs (at least 1)
 *   SA.photoBoard.lastPage(n)                   -> index of the newest page (the board shows it, so a new photo is always visible)
 *   SA.photoBoard.page(proofs, index)           -> the proofs on that page, oldest first (an out-of-range index is clamped)
 *   SA.photoBoard.card(proof)                   -> { id, kind, label, color: '#rrggbb', icon, animalId?, missionId? }
 *                                                  rescue: the animal's Spanish name on its body colour; mission: 'Misión N' on gold
 *   SA.photoBoard.cards(proofs?, pageIndex?)    -> cards for a page (defaults: SA.proofs.list(), the newest page), each with its slot
 *   SA.photoBoard.signature(proofs?)            -> a short string that changes whenever the shown proofs or the viewed page change (the render polls it)
 *   SA.photoBoard.hasArrows(n?)                 -> true only when more than PAGE proofs exist (AS-0278: the board then shows icon-only page arrows)
 *   SA.photoBoard.view(proofs?)                 -> the page being viewed: the newest until the player pages; a new proof snaps back to the newest
 *   SA.photoBoard.turn(dir, proofs?)            -> page by dir (-1 older, +1 newer), clamped; returns true when the page changed
 *   SA.photoBoard.cardBands(w, h)               -> { pic, label } (AS-0563): inside a card of w x h (card-local units, centre origin, y up) the real photo's
 *                                                  band and the "Misión N" / animal-name band under it: separate boxes { x, y, w, h }, inside the card, never overlapping
 *   SA.photoBoard.selected(n?)                  -> (AS-0565) the selected card's index on the page, clamped to 0..n-1 (n defaults to the cards shown); default 0
 *   SA.photoBoard.select(i, n?)                 -> set the selection (clamped), returns it; turning the page resets it to the first card
 *   SA.photoBoard.moveSelection(delta, n?)      -> step one card (delta < 0 back, else forward), WRAPPING at the ends; returns the new index
 *   SA.photoBoard.arrows(w?, h?)              -> [{ dir, x, y, size }] the two arrow spots in the title strip (reader's left = -1)
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  var COLS = 4, ROWS = 2, PAGE = COLS * ROWS, TITLE_H = 0.5, PAD = 0.15, GAP = 0.1;
  var HEX = /^#[0-9a-fA-F]{6}$/;
  var GOLD = '#ffd24a', GREY = '#b8b0a0';

  // AS-0521: with no size given, the slots and arrows come from the shared poster layout (SA.posterLayout 'fotosBoard': title band with the arrows
  // beside it, then the grid), so the cards are bigger and never touch the title. A size given by a caller keeps the old fixed-strip maths.
  function layoutOf() { return SA.posterLayout ? SA.posterLayout.forPoster('fotosBoard', false) : null; }

  function slots(w, h) {
    var lay = w === undefined && h === undefined ? layoutOf() : null;
    if (lay) return lay.parts.previews.map(function (b, i) { return { col: i % COLS, row: Math.floor(i / COLS), x: b.x, y: b.y, w: b.w, h: b.h }; });
    w = w || 3.6; h = h || 2.2;
    var areaW = w - 2 * PAD, areaH = h - TITLE_H - 2 * PAD, cw = (areaW - (COLS - 1) * GAP) / COLS, ch = (areaH - (ROWS - 1) * GAP) / ROWS, out = [];
    for (var r = 0; r < ROWS; r++) for (var c = 0; c < COLS; c++) {
      out.push({ col: c, row: r, w: cw, h: ch,
        x: -w / 2 + PAD + cw / 2 + c * (cw + GAP),
        y: h / 2 - TITLE_H - PAD - ch / 2 - r * (ch + GAP) });
    }
    return out;
  }

  function pageCount(n) { return Math.max(1, Math.ceil((n > 0 ? n : 0) / PAGE)); }
  function lastPage(n) { return pageCount(n) - 1; }
  function page(proofs, index) {
    var all = Array.isArray(proofs) ? proofs : [], last = lastPage(all.length);
    var i = Math.max(0, Math.min(last, Math.floor(index) || 0));
    return all.slice(i * PAGE, i * PAGE + PAGE);
  }

  function animalOf(id) { try { return SA.data.get('animals', id); } catch (e) { return null; } }
  function bodyColor(a) {
    var parts = a && Array.isArray(a.parts) ? a.parts : [], i;
    for (i = 0; i < parts.length; i++) if (parts[i].part === 'cuerpo' && HEX.test(parts[i].color)) return parts[i].color;
    for (i = 0; i < parts.length; i++) if (HEX.test(parts[i].color)) return parts[i].color;
    return GREY;
  }
  function missionOf(id) {
    try {
      var all = SA.missions.list();
      for (var i = 0; i < all.length; i++) if (all[i].id === id) return all[i];
    } catch (e) { /* no missions loaded */ }
    return null;
  }

  // AS-0563: a card's photo and its label sit in separate bands: the label strip at the bottom, the picture above it, both inside the card's cream mat.
  var MAT = 0.04, LABEL_H = 0.2, BAND_GAP = 0.02;
  function cardBands(w, h) {
    var iw = Math.max(0.01, w - 2 * MAT), ih = Math.max(0.02, h - 2 * MAT), lh = Math.min(LABEL_H, ih * 0.4), ph = Math.max(0.01, ih - lh - BAND_GAP);
    return { pic: { x: 0, y: h / 2 - MAT - ph / 2, w: iw, h: ph }, label: { x: 0, y: -h / 2 + MAT + lh / 2, w: iw, h: lh } };
  }

  function card(p) {
    if (!p || typeof p !== 'object') return null;
    var c = { id: String(p.id), kind: p.kind, label: '', color: GREY, icon: '📷' };
    if (p.animalId) c.animalId = p.animalId;
    if (p.missionId) c.missionId = p.missionId;
    if (typeof p.picId === 'string' && p.picId) c.picId = p.picId;
    if (p.kind === 'mission') {
      var m = missionOf(p.missionId);
      c.color = GOLD; c.icon = (m && m.icon) || '⭐';
      c.label = m && m.n ? 'Misión ' + m.n : 'Misión';
    } else {
      var a = animalOf(p.animalId);
      if (a) { c.color = bodyColor(a); c.icon = a.icon || c.icon; c.label = a.name && a.name.es ? a.name.es : ''; }
    }
    return c;
  }

  function currentList() { try { return SA.proofs ? SA.proofs.list() : []; } catch (e) { return []; } }

  // Which page is on the board (AS-0278). null follows the newest page; a count change resets it so a new photo is always visible.
  var viewed = null, viewedCount = -1;
  function hasArrows(n) { return (n === undefined ? currentList().length : n) > PAGE; }
  function view(proofs) {
    var all = Array.isArray(proofs) ? proofs : currentList(), last = lastPage(all.length);
    if (all.length !== viewedCount) { viewedCount = all.length; viewed = null; sel = 0; }
    return viewed === null ? last : Math.max(0, Math.min(last, viewed));
  }
  function turn(dir, proofs) {
    var all = Array.isArray(proofs) ? proofs : currentList(), cur = view(all), next = Math.max(0, Math.min(lastPage(all.length), cur + (dir < 0 ? -1 : 1)));
    if (next === cur) return false;
    viewed = next;
    sel = 0;
    return true;
  }

  // AS-0565: which card on the page Use opens. An index into the page's cards, default the first; it wraps at both ends; a new page starts at the first.
  var sel = 0;
  function count(n) { return n === undefined ? cards().length : Math.max(0, Math.floor(n) || 0); }
  function selected(n) { var c = count(n); return c ? Math.max(0, Math.min(c - 1, sel)) : 0; }
  function select(i, n) { var c = count(n); sel = c ? Math.max(0, Math.min(c - 1, Math.floor(i) || 0)) : 0; return sel; }
  function moveSelection(delta, n) {
    var c = count(n);
    if (!c) { sel = 0; return 0; }
    sel = (((selected(c) + (delta < 0 ? -1 : 1)) % c) + c) % c;
    return sel;
  }
  function arrows(w, h) {
    var lay = w === undefined && h === undefined ? layoutOf() : null;
    if (lay && lay.parts.sides) return [{ dir: -1, x: lay.parts.sides[0].x, y: lay.parts.sides[0].y, size: lay.parts.sides[0].w }, { dir: 1, x: lay.parts.sides[1].x, y: lay.parts.sides[1].y, size: lay.parts.sides[1].w }];
    w = w || 3.6; h = h || 2.2;
    var size = TITLE_H * 0.8, x = w / 2 - PAD - size / 2 - 0.05, y = h / 2 - TITLE_H / 2 - 0.05;
    return [{ dir: -1, x: -x, y: y, size: size }, { dir: 1, x: x, y: y, size: size }];
  }

  function cards(proofs, pageIndex) {
    var all = Array.isArray(proofs) ? proofs : currentList();
    var shown = page(all, pageIndex === undefined ? view(all) : pageIndex), sl = slots(), out = [];
    shown.forEach(function (p, i) {
      var c = card(p);
      if (c) { c.slot = sl[i]; out.push(c); }
    });
    return out;
  }

  function signature(proofs) {
    var all = Array.isArray(proofs) ? proofs : currentList();
    return all.length + ':' + view(all) + ':' + page(all, view(all)).map(function (p) { return p && (p.id + (p.picId ? '+' : '')); }).join(',');
  }

  SA.photoBoard = { COLS: COLS, ROWS: ROWS, PAGE: PAGE, TITLE_H: TITLE_H, slots: slots, cardBands: cardBands, pageCount: pageCount, lastPage: lastPage,
    page: page, card: card, cards: cards, signature: signature,
    hasArrows: hasArrows, view: view, turn: turn, arrows: arrows, selected: selected, select: select, moveSelection: moveSelection };
})(typeof window !== 'undefined' ? window : globalThis);
