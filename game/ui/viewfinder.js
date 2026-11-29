/* SA.viewfinder: the camera's viewfinder frame and the gentle "más cerca" cue (AS-0418, slice 3 of AS-0374). Icon / CSS only, no text.
 * While la cámara is the equipped hotbar item a frame of corner brackets shows in the middle of the 3D view, sized from
 * SA.photo.FRAME_FRACTION (the same central area SA.photo.subjects counts, so what is inside the frame is what the photo sees).
 * When the shutter gets a 'far' verdict (a listed subject is in view but too far) a brief icon cue (a walking kid with an
 * arrow) fades in over the frame and "¡Más cerca!" is spoken via SA.audio. It never punishes: no miss, no timer that fails.
 *
 *   SA.viewfinder.frameRect(viewport, fraction?) -> { left, top, width, height }  centred, `fraction` of each half-axis (default FRAME_FRACTION)
 *   SA.viewfinder.cueFor(verdict)                -> { icon, arrow, key, es } for 'far', else null (pure: the cue choice)
 *   SA.viewfinder.fade(secondsLeft)              -> 0..1 opacity: 1, easing out over the last 0.5 s of the cue
 *   SA.viewfinder.create(doc, opts?) -> { update(dt), cue(verdict), element, cueElement }    thin DOM; no-op without a DOM.
 *       update(dt) every frame: shows the frame only while the camera is equipped (and picking is not paused), keeps it sized, fades the cue.
 *       cue('far') shows the cue and speaks it once (throttled); any other verdict does nothing.
 */
(function (root) {
  'use strict';
  var SA = root.SA;

  var CUE_SECONDS = 1.8, FADE_SECONDS = 0.5, SPEAK_GAP_MS = 2000;
  var FAR_CUE = { icon: '🚶', arrow: '➡️', key: 'phrase:mascerca', es: '¡Más cerca!' };

  function num(v, d) { return typeof v === 'number' && isFinite(v) ? v : d; }

  function frameRect(viewport, fraction) {
    var f = Math.max(0.1, Math.min(1, num(fraction, SA.photo && SA.photo.FRAME_FRACTION ? SA.photo.FRAME_FRACTION : 0.7)));
    var vw = Math.max(0, num(viewport && viewport.width, 0)), vh = Math.max(0, num(viewport && viewport.height, 0));
    var w = Math.round(vw * f), h = Math.round(vh * f);
    return { left: Math.round((vw - w) / 2), top: Math.round((vh - h) / 2), width: w, height: h };
  }

  function cueFor(verdict) {
    return verdict === 'far' ? { icon: FAR_CUE.icon, arrow: FAR_CUE.arrow, key: FAR_CUE.key, es: FAR_CUE.es } : null;
  }

  function fade(left) {
    var l = num(left, 0);
    return l <= 0 ? 0 : Math.min(1, l / FADE_SECONDS);
  }

  function create(doc, opts) {
    var none = { update: function () {}, cue: function () {}, element: null, cueElement: null };
    if (!doc || typeof doc.createElement !== 'function' || !doc.body) return none;
    opts = opts || {};
    var shown = null, left = 0, lastSpoken = -Infinity, clock = 0;

    var frame = doc.createElement('div');
    frame.setAttribute('aria-hidden', 'true');
    frame.setAttribute('data-sa-viewfinder', '1');
    frame.style.cssText = 'position:fixed;z-index:2;display:none;pointer-events:none;box-sizing:border-box;';
    // Four corner brackets (CSS borders): white with a soft dark edge so they read on sky, grass and sand.
    var edge = '.28em solid rgba(255,255,255,.92)', shadow = 'filter:drop-shadow(0 0 .12em rgba(0,0,0,.55));';
    [['top', 'left'], ['top', 'right'], ['bottom', 'left'], ['bottom', 'right']].forEach(function (c) {
      var k = doc.createElement('div');
      k.style.cssText = 'position:absolute;width:12%;height:14%;min-width:1.6rem;min-height:1.6rem;box-sizing:border-box;' + shadow +
        c[0] + ':0;' + c[1] + ':0;border-' + c[0] + ':' + edge + ';border-' + c[1] + ':' + edge + ';' +
        'border-' + c[0] + '-' + c[1] + '-radius:.5em;';
      frame.appendChild(k);
    });
    doc.body.appendChild(frame);

    var cue = doc.createElement('div');
    cue.setAttribute('aria-hidden', 'true');
    cue.setAttribute('data-sa-viewfinder-cue', '1');
    cue.style.cssText = 'position:fixed;z-index:3;display:none;pointer-events:none;align-items:center;gap:.15em;padding:.1em .45em;' +
      'background:rgba(255,255,255,.92);border:.08em solid #24543a;border-radius:1em;box-shadow:0 .15em .6em rgba(0,0,0,.3);' +
      'font:700 3rem system-ui,sans-serif;opacity:0;transform:translateX(-50%);';
    doc.body.appendChild(cue);

    function viewport() {
      return SA.hudPlace && SA.hudPlace.viewport ? SA.hudPlace.viewport() : { width: root.innerWidth || 1280, height: root.innerHeight || 800 };
    }

    function update(dt) {
      var d = Math.max(0, num(dt, 0));
      clock += d * 1000;
      var want = !!SA.photoShutter && SA.photoShutter.equipped() && !(SA.picking && SA.picking.isPaused && SA.picking.isPaused());
      if (want !== shown) { shown = want; frame.style.display = want ? 'block' : 'none'; if (!want) left = 0; }
      if (want) {
        var vp = viewport(), r = frameRect(vp), s = frame.style;
        s.left = r.left + 'px'; s.top = r.top + 'px'; s.width = r.width + 'px'; s.height = r.height + 'px';
        if (left > 0) { cue.style.left = Math.round(vp.width / 2) + 'px'; cue.style.top = Math.round(r.top + r.height * 0.6) + 'px'; }
      }
      if (left > 0) {
        left -= d;
        cue.style.opacity = String(fade(left));
        if (left <= 0) cue.style.display = 'none';
      } else if (cue.style.display !== 'none') cue.style.display = 'none';
    }

    function show(verdict) {
      var c = cueFor(verdict);
      if (!c) return;
      cue.textContent = '';
      var a = doc.createElement('span'), b = doc.createElement('span');
      a.textContent = c.icon; b.textContent = c.arrow;
      cue.appendChild(a); cue.appendChild(b);
      cue.style.display = 'flex'; cue.style.opacity = '1';
      left = CUE_SECONDS;
      if (clock - lastSpoken >= SPEAK_GAP_MS) {
        lastSpoken = clock;
        try { if (SA.audio && typeof SA.audio.say === 'function') SA.audio.say(c.key); } catch (e) { /* speech is best effort */ }
      }
    }

    return { update: update, cue: show, element: frame, cueElement: cue };
  }

  SA.viewfinder = { frameRect: frameRect, cueFor: cueFor, fade: fade, create: create, CUE_SECONDS: CUE_SECONDS };
})(typeof window !== 'undefined' ? window : globalThis);
