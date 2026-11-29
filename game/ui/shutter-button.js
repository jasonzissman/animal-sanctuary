/* SA.shutterButton.create(doc, { shoot }) -> { update(), element }: the big 📷 shutter button (AS-0416), bottom centre just above the
 * hotbar, shown ONLY while la cámara is the equipped item (touch, Chromebook and mouse alike). Pressing it calls shoot(), the same
 * path as Enter / E / Space and a tap in the 3D view. Icon only (aria-label for screen readers). Call update() every frame.
 * Its place comes from the hotbar's rect (SA.hudPlace.layout().hotbar) so it never covers the hotbar. No-op without a DOM.
 */
(function (root) {
  'use strict';
  var SA = root.SA;

  /** { left, top, size } for the button: centred, `gap` px above the hotbar AND the feed tray's reserved slot (opts.tray), then moved
   *  clear of every other HUD rect (opts.avoid: hotbar, tray, joystick, use / jump / climb, orbit pad) with SA.hud.nudge, so it never
   *  covers the feed tray, the hotbar or a touch button (AS-0419). Pure. */
  function place(viewport, hotbar, compact, opts) {
    var size = compact ? 64 : 84, gap = 10, o = opts || {};
    var low = hotbar ? hotbar.top : viewport.height - (compact ? 120 : 160);
    if (o.tray && o.tray.top < low) low = o.tray.top;
    var p = { left: Math.round((viewport.width - size) / 2), top: Math.max(0, Math.round(low - gap - size)), size: size };
    if (o.avoid && o.avoid.length && SA.hud && SA.hud.nudge) {
      var r = SA.hud.nudge({ left: p.left, top: p.top, width: size, height: size }, o.avoid, viewport.width, viewport.height);
      p.left = r.left; p.top = r.top;
    }
    return p;
  }

  function create(doc, opts) {
    var none = { update: function () {}, element: null };
    if (!doc || typeof doc.createElement !== 'function' || !doc.body || !opts || typeof opts.shoot !== 'function') return none;
    var shown = null;
    var b = doc.createElement('button');
    b.type = 'button';
    b.textContent = '📷';
    b.setAttribute('aria-label', 'Foto');
    b.style.cssText = 'position:fixed;z-index:4;display:none;margin:0;padding:0;border-radius:50%;border:.12em solid #24543a;' +
      'background:rgba(255,255,255,.95);font:700 2.6rem system-ui,sans-serif;cursor:pointer;touch-action:none;user-select:none;' +
      '-webkit-user-select:none;box-shadow:0 .1em .4em rgba(0,0,0,.35);pointer-events:auto;';
    b.addEventListener('pointerdown', function (e) { e.preventDefault(); e.stopPropagation(); opts.shoot(); });
    b.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    doc.body.appendChild(b);

    function update() {
      var want = !!SA.photoShutter && SA.photoShutter.equipped() && !(SA.picking && SA.picking.isPaused && SA.picking.isPaused());
      if (want !== shown) { shown = want; b.style.display = want ? 'block' : 'none'; }
      if (!want) return;
      var vp = SA.hudPlace && SA.hudPlace.viewport ? SA.hudPlace.viewport() : { width: root.innerWidth || 1280, height: root.innerHeight || 800 };
      var lay = SA.hudPlace && SA.hudPlace.layout ? SA.hudPlace.layout() : null;
      var avoid = lay ? ['hotbar', 'feedTray', 'joystick', 'orbitPad', 'use', 'jump', 'climb'].map(function (id) { return lay[id]; }).filter(Boolean) : [];
      var p = place(vp, lay && lay.hotbar, vp.width < 560, { tray: lay && lay.feedTray, avoid: avoid }), s = b.style;
      s.left = p.left + 'px'; s.top = p.top + 'px'; s.width = p.size + 'px'; s.height = p.size + 'px'; s.fontSize = Math.round(p.size * 0.5) + 'px';
    }
    return { update: update, element: b };
  }

  SA.shutterButton = { create: create, place: place };
})(typeof window !== 'undefined' ? window : globalThis);
