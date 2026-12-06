// Opt-in renderer stats (AS-0735): open index.html#stats to see the live draw calls and triangles of the last frame
// (renderer.info.render, which includes the shadow pass because three.js counts it inside the same render() call).
// Also exposed as window.SA_STATS = { calls, triangles, points, lines, geometries, textures, frame, updatedAt } for browser tools.
// Off by default: without the hash main.js never calls create(), so nothing is drawn and nothing runs per frame.
// Local only: no network, no storage, file:// safe.
(function (root) {
  'use strict';
  var SA = root.SA = root.SA || {};
  var EVERY_MS = 500;   // refresh twice a second (the ticket asks for at least once per second)

  /** '#stats' (also '#at=1,2&stats' or '#stats=1') -> true. Anything else (missing, 'stats=0', 'stats=off', 'xstats') -> false. */
  function wanted(hash) {
    if (typeof hash !== 'string') return false;
    var m = /(?:^#?|&)stats(?:=([^&]*))?(?:&|$)/.exec(hash);
    if (!m) return false;
    return m[1] !== '0' && m[1] !== 'off' && m[1] !== 'false';
  }

  /** The numbers from a three.js renderer.info (missing pieces count as 0). */
  function read(info) {
    var r = info && info.render || {}, m = info && info.memory || {};
    return { calls: r.calls | 0, triangles: r.triangles | 0, points: r.points | 0, lines: r.lines | 0, geometries: m.geometries | 0, textures: m.textures | 0 };
  }

  function label(s) { return s.calls + ' calls · ' + s.triangles + ' tris'; }

  /** create({ renderer, document, window }) -> { update(nowMs), sample() }: call update(now) once per frame after renderer.render. */
  function create(opts) {
    opts = opts || {};
    var win = opts.window || root, doc = opts.document || win.document, renderer = opts.renderer;
    var el = null, frame = 0, lastAt = -Infinity;
    if (doc && doc.body && doc.createElement) {
      el = doc.createElement('div');
      el.id = 'sa-stats';
      el.setAttribute('aria-hidden', 'true');
      el.style.cssText = 'position:fixed;left:4px;bottom:4px;z-index:99999;padding:2px 6px;border-radius:4px;background:rgba(0,0,0,.65);color:#fff;font:11px/1.3 monospace;pointer-events:none';
      doc.body.appendChild(el);
    }
    function sample() {
      var s = read(renderer && renderer.info);
      s.frame = frame; s.updatedAt = typeof opts.now === 'function' ? opts.now() : Date.now();
      win.SA_STATS = s;
      if (el) el.textContent = label(s);
      return s;
    }
    function update(nowMs) {
      frame++;
      if (!(nowMs - lastAt >= EVERY_MS)) return null;
      lastAt = nowMs;
      return sample();
    }
    return { update: update, sample: sample, el: el };
  }

  SA.renderStats = { wanted: wanted, read: read, create: create, EVERY_MS: EVERY_MS };
})(typeof window !== 'undefined' ? window : globalThis);
