/* SA.textFit: pure "does this text fit its box" maths for the HUD's white boxes (no THREE, no DOM; loadable in node:vm). AS-0401.
 *
 *   SA.textFit.width(text, fontPx)   a deliberately generous estimate of the rendered width of `text` in bold system-ui (px)
 *   SA.textFit.fit(spec)             -> { font, lines, wrap, fits }
 *       spec { text, icon?, en?, box: { width, height }, maxFont, minFont?, padEm?, borderEm?, gapEm?, maxLines?, lineHeight? }
 *       The largest font (px, from maxFont down to minFont, default 9) at which `text` fits the box: on one line when it can,
 *       else wrapped onto at most maxLines (default 2) lines. `icon` (a string; counted ~1.3em wide) and the small `en` line
 *       (half size) sit beside the text; `extraEm` is any other fixed width beside it (em, gaps included). padEm/borderEm/gapEm are the box's own CSS in em (they scale with the font). When
 *       nothing fits, fits is false and font is minFont (the tests make sure no shipped phrase gets there).
 *   SA.textFit.place(el, rect, spec) sizes a DOM box from fit(): fontSize, white-space (nowrap or normal), line-height. Returns the fit.
 *       Without a text it leaves the element alone. `rect` is the box from SA.hud (its size is given to spec.box).
 * The box keeps its SA.hud rect (nothing else moves); the TEXT adapts, so it never clips and never spills out.
 */
(function (root) {
  'use strict';
  var SA = root.SA = root.SA || {};

  var NARROW = 'ijl!¡.,:;\'|íI ', MID = 'tfrJ', WIDE = 'mwMW';   // widths in em: .34 / .45 / .95 (space .3); other letters .62
  function charEm(ch) {
    var c = ch.charCodeAt(0);
    if (c === 0x200d || c === 0xfe0f || (c >= 0x300 && c < 0x370)) return 0;        // joiner, variation selector, combining marks
    if (c === 32) return 0.3;
    if (NARROW.indexOf(ch) >= 0) return 0.34;
    if (MID.indexOf(ch) >= 0) return 0.45;
    if (WIDE.indexOf(ch) >= 0) return 0.95;
    if (ch >= 'A' && ch <= 'Z') return 0.74;
    return 0.62;
  }
  // Width in em: each emoji (a surrogate pair or any symbol above U+2000) counts 1.3em.
  function em(text) {
    var s = String(text === undefined || text === null ? '' : text), w = 0;
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      if (c >= 0xd800 && c <= 0xdbff) { w += 1.3; i++; continue; }
      if (c === 0x200d || c === 0xfe0f) continue;                                    // zero-width joiner / variation selector
      w += c >= 0x2190 ? 1.3 : charEm(s.charAt(i));
    }
    return w;
  }
  function width(text, fontPx) { return em(text) * fontPx; }

  // Lines needed to wrap `text` in `avail` px at `font` px (greedy by words), or Infinity when one word alone is too wide.
  function lineCount(text, avail, font) {
    var words = String(text).split(/\s+/).filter(Boolean), lines = 1, cur = 0, sp = 0.3 * font;
    for (var i = 0; i < words.length; i++) {
      var w = width(words[i], font);
      if (w > avail) return Infinity;
      if (cur === 0) cur = w;
      else if (cur + sp + w <= avail) cur += sp + w;
      else { lines++; cur = w; }
    }
    return lines;
  }

  function fit(spec) {
    var box = spec.box, maxFont = Math.max(1, Math.floor(spec.maxFont)), minFont = Math.min(maxFont, spec.minFont || 9);
    var pad = spec.padEm === undefined ? 0.9 : spec.padEm, border = spec.borderEm === undefined ? 0.12 : spec.borderEm;
    var gap = spec.gapEm === undefined ? 0.5 : spec.gapEm, maxLines = spec.maxLines || 2, lh = spec.lineHeight || 1.1;
    var text = String(spec.text === undefined || spec.text === null ? '' : spec.text);
    var extraEm = (spec.icon ? em(spec.icon) + gap : 0) + (spec.en ? gap + em(spec.en) * 0.5 : 0) + (spec.extraEm || 0);
    for (var f = maxFont; f >= minFont; f--) {
      var avail = box.width - (2 * pad + 2 * border + extraEm) * f;
      if (avail <= 0) continue;
      var n = lineCount(text, avail, f);
      if (n <= maxLines && n * f * lh <= box.height - 2 * border * f) return { font: f, lines: n, wrap: n > 1, fits: true };
    }
    return { font: minFont, lines: maxLines, wrap: maxLines > 1, fits: false };
  }

  function place(el, rect, spec) {
    if (!el || !el.style || !spec || spec.text === undefined || spec.text === null || spec.text === '') return null;
    var s = {};
    Object.keys(spec).forEach(function (k) { s[k] = spec[k]; });
    s.box = { width: rect.width, height: rect.height };
    var r = fit(s);
    el.style.fontSize = r.font + 'px';
    el.style.whiteSpace = r.wrap ? 'normal' : 'nowrap';
    el.style.lineHeight = String(spec.lineHeight || 1.1);
    return r;
  }

  SA.textFit = { width: width, em: em, fit: fit, place: place };
})(typeof window !== 'undefined' ? window : globalThis);
