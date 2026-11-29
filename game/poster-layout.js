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
    var wEs = blocks(titles.es) * px, wEn = blocks(titles.en != null ? titles.en : titles.es) * px, titleH = TITLE_BLOCKS_H * px;
    var icon = spec.icon || null, pv = spec.previews || null, counts = spec.counts || null;
    var pgap = pv && pv.gap != null ? pv.gap : 0.05;
    var cols = pv ? Math.max(1, Math.min(pv.cols || pv.count, pv.count)) : 0, rows = pv ? Math.ceil(pv.count / cols) : 0;
    var gridW = pv ? cols * pv.cellW + (cols - 1) * pgap : 0, gridH = pv ? rows * pv.cellH + (rows - 1) * pgap : 0;
    var footer = !!(counts || (icon && icon.band === 'footer')), topIcon = !!(icon && icon.band !== 'footer');
    var footIcon = footer && icon && icon.band === 'footer' ? icon : null;
    var footW = (footIcon ? footIcon.w : 0) + (footIcon && counts ? gap : 0) + (counts ? counts.w : 0);
    var footH = Math.max(footIcon ? footIcon.h : 0, counts ? counts.h : 0);

    var contentW = Math.max(wEs, wEn, gridW, topIcon ? icon.w : 0, footW);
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
    parts.anchor = { x: 0, y: tY - titleH / 2 + 2.5 * px };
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
  };
  /** The layout of one named poster ('fotos' | 'vistos') in the given language. */
  function forPoster(name, english) {
    var s = {}, src = SPECS[name];
    Object.keys(src).forEach(function (k) { s[k] = src[k]; });
    s.english = !!english;
    return compute(s);
  }

  SA.posterLayout = { compute: compute, forPoster: forPoster, specs: SPECS, edges: edges, overlaps: overlaps, TITLE_BLOCKS_H: TITLE_BLOCKS_H };
})(typeof window !== 'undefined' ? window : globalThis);
