/* SA.icons: icons that have no emoji, drawn procedurally (AS-0461). Pure strings in, DOM / canvas out; no THREE, no image files.
 * There is no tweezers emoji (🪡 is a needle and thread, 🌵 a cactus), so las pinzas are DRAWN. Data keeps `icon` a short string:
 * an emoji, or a drawn-icon token "icon:<id>" (SA.icons.PINZAS = 'icon:pinzas'). UI code never writes a token with textContent; it calls
 *
 *   SA.icons.set(el, str)            el shows str: plain text, or inline SVG where a token appears ("icon:pinzas Usa las pinzas")
 *   SA.icons.draw(ctx, str, cx, cy, size)   canvas 2D: draws the token centred at (cx,cy) in a size x size box; false for an emoji
 *   SA.icons.isDrawn(str)            true when str is (exactly) a drawn-icon token
 *   SA.icons.svg(id)                 the inline <svg> markup of a drawn icon ('' when unknown)
 * Load before game/data/items.js; works from file:// and in node:vm (set needs an element, draw needs a context).
 */
(function (root) {
  'use strict';
  var SA = root.SA = root.SA || {};

  var STEEL = '#cfd6df', EDGE = '#3b4350', GRIP = '#4aa3df';
  // Tweezers in a 24x24 box, tilted 35 degrees: two metal arms joined at a blue grip, spreading, then meeting at the tip.
  var ARMS = [[[12, 2], [8.6, 13], [11.4, 22]], [[12, 2], [15.4, 13], [12.6, 22]]];

  function svgPinzas() {
    var d = ARMS.map(function (a) { return 'M' + a[0].join(' ') + ' L' + a[1].join(' ') + ' L' + a[2].join(' '); }).join(' ');
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true" ' +
      'style="display:inline-block;vertical-align:-.15em;overflow:visible"><g transform="rotate(35 12 12)" fill="none" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="' + d + '" stroke="' + EDGE + '" stroke-width="3.6"/><path d="' + d + '" stroke="' + STEEL + '" stroke-width="2"/>' +
      '<path d="M12 2 L12 5.5" stroke="' + EDGE + '" stroke-width="4.6"/><path d="M12 2 L12 5.5" stroke="' + GRIP + '" stroke-width="3"/></g></svg>';
  }

  function canvasPinzas(ctx, cx, cy, size) {
    ['save', 'translate', 'rotate', 'scale', 'beginPath', 'moveTo', 'lineTo', 'stroke', 'restore'].forEach(function (m) {
      if (typeof ctx[m] !== 'function') throw new Error('no ' + m);
    });
    ctx.save();
    ctx.translate(cx, cy); ctx.scale(size / 24, size / 24); ctx.rotate(35 * Math.PI / 180); ctx.translate(-12, -12);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    function line(pts, color, w) {
      ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
      for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.strokeStyle = color; ctx.lineWidth = w; ctx.stroke();
    }
    ARMS.forEach(function (a) { line(a, EDGE, 3.6); });
    ARMS.forEach(function (a) { line(a, STEEL, 2); });
    line([[12, 2], [12, 5.5]], EDGE, 4.6);
    line([[12, 2], [12, 5.5]], GRIP, 3);
    ctx.restore();
  }

  var DRAWN = { pinzas: { svg: svgPinzas, canvas: canvasPinzas } };
  var TOKEN = /icon:([a-z]+)/g;

  function isDrawn(str) { return typeof str === 'string' && /^icon:[a-z]+$/.test(str) && !!DRAWN[str.slice(5)]; }
  function svg(id) { return DRAWN[id] ? DRAWN[id].svg() : ''; }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

  function set(el, str) {
    if (!el) return;
    var text = typeof str === 'string' ? str : (str === undefined || str === null ? '' : String(str));
    if (text.indexOf('icon:') < 0) { el.textContent = text; return; }
    var out = '', last = 0, m;
    TOKEN.lastIndex = 0;
    while ((m = TOKEN.exec(text))) {
      out += esc(text.slice(last, m.index)) + svg(m[1]);
      last = m.index + m[0].length;
    }
    el.innerHTML = out + esc(text.slice(last));
  }

  function draw(ctx, str, cx, cy, size) {
    if (!ctx || !isDrawn(str)) return false;
    try { DRAWN[str.slice(5)].canvas(ctx, cx, cy, size); return true; } catch (e) { return false; }
  }

  SA.icons = { PINZAS: 'icon:pinzas', isDrawn: isDrawn, svg: svg, set: set, draw: draw };
})(typeof window !== 'undefined' ? window : globalThis);
