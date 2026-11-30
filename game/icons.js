/* SA.icons: icons that have no emoji, drawn procedurally (AS-0461). Pure strings in, DOM / canvas out; no THREE, no image files.
 * There is no tweezers emoji (🪡 is a needle and thread, 🌵 a cactus), so las pinzas are DRAWN. Data keeps `icon` a short string:
 * an emoji, or a drawn-icon token "icon:<id>" (SA.icons.PINZAS = 'icon:pinzas', SA.icons.BOTELLA = 'icon:botella': the water bottle, AS-0525). UI code never writes a token with textContent; it calls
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

  // Stroke widths shared by the SVG and canvas drawings (AS-0580: thickened so they read at the 29px hotbar glyph and the 64px need sprite).
  var W_EDGE = 4.4, W_STEEL = 2.6, W_GRIP_EDGE = 5.6, W_GRIP = 3.8;

  function svgPinzas() {
    var d = ARMS.map(function (a) { return 'M' + a[0].join(' ') + ' L' + a[1].join(' ') + ' L' + a[2].join(' '); }).join(' ');
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true" ' +
      'style="display:inline-block;vertical-align:-.15em;overflow:visible"><g transform="rotate(35 12 12)" fill="none" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="' + d + '" stroke="' + EDGE + '" stroke-width="' + W_EDGE + '"/><path d="' + d + '" stroke="' + STEEL + '" stroke-width="' + W_STEEL + '"/>' +
      '<path d="M12 2 L12 5.5" stroke="' + EDGE + '" stroke-width="' + W_GRIP_EDGE + '"/><path d="M12 2 L12 5.5" stroke="' + GRIP + '" stroke-width="' + W_GRIP + '"/></g></svg>';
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
    ARMS.forEach(function (a) { line(a, EDGE, W_EDGE); });
    ARMS.forEach(function (a) { line(a, STEEL, W_STEEL); });
    line([[12, 2], [12, 5.5]], EDGE, W_GRIP_EDGE);
    line([[12, 2], [12, 5.5]], GRIP, W_GRIP);
    ctx.restore();
  }

  // AS-0525: la botella de agua (there is no water-bottle emoji; the pouring-liquid one read as a glass tipping over). One list of path ops feeds both the SVG and
  // the canvas drawing: a see-through light-blue body with a shoulder and neck, darker water in the lower two-thirds, a white cap, a shine, a droplet.
  var GLASS = '#cdeeff', WATER = '#2f8fe0', CAP = '#ffffff', SHINE = '#ffffff';
  var BOTTLE_BODY = [['M', 10, 4.6], ['L', 14, 4.6], ['L', 14, 7], ['C', 14, 8.8, 17.6, 9.2, 17.6, 12], ['L', 17.6, 20], ['Q', 17.6, 22.6, 15, 22.6],
    ['L', 9, 22.6], ['Q', 6.4, 22.6, 6.4, 20], ['L', 6.4, 12], ['C', 6.4, 9.2, 10, 8.8, 10, 7], ['Z']];
  var BOTTLE_WATER = [['M', 6.4, 12.6], ['Q', 9.2, 11.4, 12, 12.6], ['Q', 14.8, 13.8, 17.6, 12.6], ['L', 17.6, 20], ['Q', 17.6, 22.6, 15, 22.6],
    ['L', 9, 22.6], ['Q', 6.4, 22.6, 6.4, 20], ['Z']];
  var BOTTLE_CAP = [['M', 9.4, 1.6], ['L', 14.6, 1.6], ['L', 14.6, 4.6], ['L', 9.4, 4.6], ['Z']];
  var BOTTLE_SHINE = [['M', 8.6, 12.4], ['L', 8.6, 19]];
  var BOTTLE_DROP = [['M', 12, 14.4], ['Q', 14, 17, 12, 19.4], ['Q', 10, 17, 12, 14.4], ['Z']];

  function opsSvg(ops) {
    return ops.map(function (o) { return o[0] + o.slice(1).join(' '); }).join(' ');
  }

  function svgBotella() {
    var body = opsSvg(BOTTLE_BODY);
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true" ' +
      'style="display:inline-block;vertical-align:-.15em;overflow:visible"><g stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="' + body + '" fill="' + GLASS + '"/><path d="' + opsSvg(BOTTLE_WATER) + '" fill="' + WATER + '"/>' +
      '<path d="' + opsSvg(BOTTLE_DROP) + '" fill="' + SHINE + '"/>' +
      '<path d="' + opsSvg(BOTTLE_SHINE) + '" fill="none" stroke="' + SHINE + '" stroke-width="1.2"/>' +
      '<path d="' + body + '" fill="none" stroke="' + EDGE + '" stroke-width="1.5"/>' +
      '<path d="' + opsSvg(BOTTLE_CAP) + '" fill="' + CAP + '" stroke="' + EDGE + '" stroke-width="1.5"/></g></svg>';
  }

  function canvasBotella(ctx, cx, cy, size) {
    ['save', 'translate', 'scale', 'beginPath', 'moveTo', 'lineTo', 'quadraticCurveTo', 'bezierCurveTo', 'closePath', 'fill', 'stroke', 'restore'].forEach(function (m) {
      if (typeof ctx[m] !== 'function') throw new Error('no ' + m);
    });
    function trace(ops) {
      ctx.beginPath();
      ops.forEach(function (o) {
        if (o[0] === 'M') ctx.moveTo(o[1], o[2]);
        else if (o[0] === 'L') ctx.lineTo(o[1], o[2]);
        else if (o[0] === 'Q') ctx.quadraticCurveTo(o[1], o[2], o[3], o[4]);
        else if (o[0] === 'C') ctx.bezierCurveTo(o[1], o[2], o[3], o[4], o[5], o[6]);
        else ctx.closePath();
      });
    }
    function fillOps(ops, color) { trace(ops); ctx.fillStyle = color; ctx.fill(); }
    function strokeOps(ops, color, w) { trace(ops); ctx.strokeStyle = color; ctx.lineWidth = w; ctx.stroke(); }
    ctx.save();
    ctx.translate(cx, cy); ctx.scale(size / 24, size / 24); ctx.translate(-12, -12);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    fillOps(BOTTLE_BODY, GLASS);
    fillOps(BOTTLE_WATER, WATER);
    fillOps(BOTTLE_DROP, SHINE);
    strokeOps(BOTTLE_SHINE, SHINE, 1.2);
    strokeOps(BOTTLE_BODY, EDGE, 1.5);
    fillOps(BOTTLE_CAP, CAP);
    strokeOps(BOTTLE_CAP, EDGE, 1.5);
    ctx.restore();
  }

  var DRAWN = { pinzas: { svg: svgPinzas, canvas: canvasPinzas }, botella: { svg: svgBotella, canvas: canvasBotella } };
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

  SA.icons = { PINZAS: 'icon:pinzas', BOTELLA: 'icon:botella', isDrawn: isDrawn, svg: svg, set: set, draw: draw };
})(typeof window !== 'undefined' ? window : globalThis);
