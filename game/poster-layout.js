/* SA.posterLayout.compute(spec) -> { W, H, margin, parts, titleBoxes, bands }: the shared, pure poster layout (AS-0520, slice 3 of AS-0517).
 * A station poster is a sheet with separate vertical BANDS (title, icon, previews, footer), each with its own box, so text never overlaps
 * another part. The sheet is sized to its content: the width fits the widest band in EITHER language, so switching settings.english (AS-0443)
 * never resizes the sheet or pushes the title past the edge. No THREE, no DOM (node:vm tested).
 *
 *   spec = { titles: { es, en }, english: bool, px: one block of SA.render.blockText,
 *            icon: { w, h, band: 'top' | 'footer' } | null,           'top' = its own band under the title; 'footer' = in the bottom row (beside the counts)
 *            previews: { count, cols, cellW, cellH, gap? } | null,    a grid of equal cells (frames / animal cells)
 *            counts: { w, h } | null,                                 the "N / total" box, in the footer row
 *            margin?: 0.16, gap?: 0.12 }
 *   A box is { x, y, w, h }: its CENTRE in the sheet's local space (origin = the sheet's centre, +y up), size w x h.
 *   parts = { title: box (the current language) + anchor: { x, y } (where SA.render.blockText's group origin goes), icon, previews: [box], preview: the grid's union box, counts }.
 *   titleBoxes = { es, en }.  SA.posterLayout.edges(box) -> { x0, x1, y0, y1 }; SA.posterLayout.overlaps(a, b) -> true when two boxes share area.
 * Block letters (SA.render.blockTextBlocks, game/render/block-text.js) are 3 wide + 1 gap, 5 rows tall; an accent tick rises to 3.9 blocks above the middle row.
 */
(function (root) {
  'use strict';
  var SA = root.SA;

  var LINE_STEP = 7;          // AS-0521: the distance between two title lines, in blocks (a 5-row line, its accent tick and a 1.5 block gap)
  var TITLE_BLOCKS_H = 6.4;   // the title's height in blocks: 5 rows plus the accent tick (the middle row sits 2.5 blocks above the box's bottom)

  function blocks(text) {
    var f = SA.render && SA.render.blockTextBlocks;
    return f ? f(String(text)) : 4 * String(text).length - 1;   // fallback: every letter 4 blocks wide
  }

  function edges(b) { return { x0: b.x - b.w / 2, x1: b.x + b.w / 2, y0: b.y - b.h / 2, y1: b.y + b.h / 2 }; }
  function overlaps(a, b) {
    var p = edges(a), q = edges(b), e = 1e-9;
    return p.x0 < q.x1 - e && p.x1 > q.x0 + e && p.y0 < q.y1 - e && p.y1 > q.y0 + e;
  }
  function box(x, y, w, h) { return { x: x, y: y, w: w, h: h }; }

  function compute(spec) {
    spec = spec || {};
    var px = spec.px || 0.04, m = spec.margin != null ? spec.margin : 0.16, gap = spec.gap != null ? spec.gap : 0.12;
    var titles = spec.titles || { es: '', en: '' };
    // AS-0521: a title may have several lines (spec.lines = { es: [..], en: [..] }); the title band is as tall as the longer language, so it never resizes.
    var lines = spec.lines || { es: [titles.es], en: [titles.en != null ? titles.en : titles.es] };
    var nLines = Math.max(lines.es.length, lines.en.length, 1);
    function lineW(arr) { var w = 0; arr.forEach(function (l) { w = Math.max(w, blocks(l) * px); }); return w; }
    var wEs = lineW(lines.es), wEn = lineW(lines.en), titleH = (TITLE_BLOCKS_H + (nLines - 1) * LINE_STEP) * px;
    var icon = spec.icon || null, pv = spec.previews || null, counts = spec.counts || null, side = spec.side || null;
    var pgap = pv && pv.gap != null ? pv.gap : 0.05;
    var cols = pv ? Math.max(1, Math.min(pv.cols || pv.count, pv.count)) : 0, rows = pv ? Math.ceil(pv.count / cols) : 0;
    var gridW = pv ? cols * pv.cellW + (cols - 1) * pgap : 0, gridH = pv ? rows * pv.cellH + (rows - 1) * pgap : 0;
    var footer = !!(counts || (icon && icon.band === 'footer')), topIcon = !!(icon && icon.band !== 'footer');
    var footIcon = footer && icon && icon.band === 'footer' ? icon : null;
    var footW = (footIcon ? footIcon.w : 0) + (footIcon && counts ? gap : 0) + (counts ? counts.w : 0);
    var footH = Math.max(footIcon ? footIcon.h : 0, counts ? counts.h : 0);

    var sideW = side ? 2 * (side.w + gap) : 0;   // two side boxes (page arrows) flank the title in its own band
    var contentW = Math.max(wEs + sideW, wEn + sideW, gridW, topIcon ? icon.w : 0, footW);
    var W = contentW + 2 * m, H = 2 * m + titleH;
    if (topIcon) H += gap + icon.h;
    if (pv) H += gap + gridH;
    if (footer) H += gap + footH;

    var cursor = H / 2 - m;   // the top edge of the next band (+y up)
    function band(h) { var c = cursor - h / 2; cursor -= h + gap; return c; }
    var parts = {}, tY = band(titleH);
    function titleBox(wd) { return box(0, tY, wd, titleH); }
    var titleBoxes = { es: titleBox(wEs), en: titleBox(wEn) };
    parts.title = spec.english ? titleBoxes.en : titleBoxes.es;
    // Where each line's blockText group origin goes: the first line is on top; the last line sits on the box's bottom (like a one-line title).
    var curLines = spec.english ? lines.en : lines.es, topLine = tY + titleH / 2 - (TITLE_BLOCKS_H - 2.5) * px;
    parts.anchors = curLines.map(function (l, i) { return { x: 0, y: topLine - i * LINE_STEP * px }; });
    parts.anchor = parts.anchors[0] || { x: 0, y: topLine };
    if (side) {
      var sx = W / 2 - m - side.w / 2;
      parts.sides = [box(-sx, tY, side.w, side.h), box(sx, tY, side.w, side.h)];
    }
    if (topIcon) parts.icon = box(0, band(icon.h), icon.w, icon.h);
    if (pv) {
      var gy = band(gridH), gx0 = -gridW / 2, cells = [];
      for (var i = 0; i < pv.count; i++) {
        var r = Math.floor(i / cols), c = i % cols;
        cells.push(box(gx0 + pv.cellW / 2 + c * (pv.cellW + pgap), gy + gridH / 2 - pv.cellH / 2 - r * (pv.cellH + pgap), pv.cellW, pv.cellH));
      }
      parts.previews = cells;
      parts.preview = box(0, gy, gridW, gridH);
    }
    if (footer) {
      var fy = band(footH), fx = -footW / 2;
      if (footIcon) { parts.icon = box(fx + footIcon.w / 2, fy, footIcon.w, footIcon.h); fx += footIcon.w + gap; }
      if (counts) parts.counts = box(fx + counts.w / 2, fy, counts.w, counts.h);
    }
    return { W: W, H: H, margin: m, parts: parts, titleBoxes: titleBoxes, bands: ['title'].concat(topIcon ? ['icon'] : [], pv ? ['previews'] : [], footer ? ['footer'] : []) };
  }

  // The content descriptions of the two big station posters (sizes in metres). The render files and the tests both read these.
  // "Mis fotos": title, the camera icon, three picture frames.  "Animales vistos": title, 8 animal cells (icon + name), the paw and "N / total".
  var SPECS = {
    fotos: { titles: { es: 'Mis fotos', en: 'My photos' }, px: 0.05, icon: { w: 0.7, h: 0.6, band: 'top' }, previews: { count: 3, cols: 3, cellW: 0.62, cellH: 0.46, gap: 0.1 } },
    vistos: { titles: { es: 'Animales vistos', en: 'Seen animals' }, px: 0.036, icon: { w: 0.5, h: 0.45, band: 'footer' }, previews: { count: 8, cols: 4, cellW: 0.5, cellH: 0.45, gap: 0.04 }, counts: { w: 0.9, h: 0.4 } },
    // AS-0521 (slice 4 of AS-0517): the rest of the station's wall items. `host` is the size (w x h, metres) of the thing the sheet hangs on or in
    // (a SA.station.layout() board's panel, or a poster/amigos spot), and `old` the size it had before (the tests check ~1.5-2x and that the sheet fits).
    // Lista de misiones: two title lines and a doodle band (scribbles, star, tick, ring, paw), inside the 4.8 x 2.9 board (a 0.1 frame all round).
    misiones: { lines: { es: ['Lista de', 'misiones'], en: ['Mission', 'list'] }, titles: { es: 'Lista de misiones', en: 'Mission list' }, px: 0.1, icon: { w: 3.2, h: 0.9, band: 'top' },
      host: { w: 4.6, h: 2.7 }, old: { w: 3.2, h: 1.8 } },
    // Insignias: one title line and the three medals + star, inside the 2.4 x 2.2 board.
    insignias: { titles: { es: 'Insignias', en: 'Badges' }, px: 0.05, margin: 0.14, gap: 0.1, icon: { w: 1.5, h: 1.1, band: 'top' }, host: { w: 2.2, h: 2.0 }, old: { w: 1.6, h: 1.4 } },
    // Photo board: the title between two page arrows, then the 4 x 2 grid of cards, inside the 5.4 x 3.4 board.
    fotosBoard: { titles: { es: 'Fotos', en: 'Photos' }, px: 0.08, margin: 0.16, gap: 0.12, side: { w: 0.5, h: 0.5 }, previews: { count: 8, cols: 4, cellW: 1.1, cellH: 1.0, gap: 0.1 },
      host: { w: 5.2, h: 3.2 }, old: { w: 3.6, h: 2.2 } },
    // Mis amigos: the title, then the big paw flanked by two hearts, on a 2.4 x 1.8 spot (the sheet plus its 0.04 card edge must fit).
    amigos: { titles: { es: 'Mis amigos', en: 'My friends' }, px: 0.05, icon: { w: 1.8, h: 0.9, band: 'top' }, host: { w: 2.32, h: 1.72 }, old: { w: 1.6, h: 1.2 } },
    // Para grandes: the title and a big padlock, on a 2.4 x 1.8 spot.
    grownup: { titles: { es: 'Para grandes', en: 'For grown-ups' }, px: 0.038, icon: { w: 0.9, h: 1.0, band: 'top' }, host: { w: 2.32, h: 1.72 }, old: { w: 1.5, h: 1.1 } },
  };
  /** The layout of one named poster ('fotos' | 'vistos') in the given language. */
  function forPoster(name, english) {
    var s = {}, src = SPECS[name];
    Object.keys(src).forEach(function (k) { s[k] = src[k]; });
    s.english = !!english;
    return compute(s);
  }

  /** The title lines of a named poster in a language: the lines of a multi-line title, else the one-element [title]. */
  function linesFor(name, english) {
    var src = SPECS[name], k = english ? 'en' : 'es';
    return src.lines ? src.lines[k].slice() : [src.titles[k]];
  }

  /** AS-0601: the one-line title of a named poster in a language (the same data the 3D poster draws), so DOM pages follow settings.english too. */
  function titleFor(name, english) {
    var src = SPECS[name];
    if (!src) return '';
    var t = src.titles;
    return english && t.en != null ? t.en : t.es;
  }

  SA.posterLayout = { compute: compute, forPoster: forPoster, linesFor: linesFor, titleFor: titleFor, specs: SPECS, edges: edges, overlaps: overlaps, TITLE_BLOCKS_H: TITLE_BLOCKS_H };
})(typeof window !== 'undefined' ? window : globalThis);
