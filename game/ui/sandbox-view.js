/* SA.sandboxView.create(doc) -> view: the habitat toast line (DOM only). AS-0448: the prop tray is gone; building is hotbar items.
 *   view { setStars(n), toast(msg) }
 * toast(msg) shows a short gentle phrase ("🌳 el árbol", "⭐ Necesitas más", "🙈 Aquí no", "+2 ⭐") in the transient 'toast' slot for
 * ~1.4 s. setStars(n) is kept for the controller's star counter (the HUD counter is updated by main.js). Harmless no-op without a DOM.
 */
(function (root) {
  'use strict';
  var SA = root.SA;

  function create(doc) {
    var noop = function () {};
    if (!doc || typeof doc.createElement !== 'function' || !doc.body) return { setStars: noop, toast: noop };
    var toastEl = doc.createElement('div');
    // Gentle messages use the transient 'toast' slot (the same one the prompt's toast uses).
    toastEl.style.cssText = 'position:fixed;z-index:6;display:none;box-sizing:border-box;align-items:center;justify-content:center;' +
      'white-space:nowrap;overflow:hidden;padding:0 .4em;background:#fff;color:#24543a;border-radius:1em;' +
      'font:700 2.2rem system-ui,sans-serif;box-shadow:0 .15em .6em rgba(0,0,0,.3);pointer-events:none;';
    doc.body.appendChild(toastEl);
    if (SA.hudPlace) SA.hudPlace.register('toast', toastEl, { reserve: true, onPlace: function (r) {
      if (toastEl.textContent && SA.textFit) SA.textFit.place(toastEl, r, { text: toastEl.textContent, maxFont: r.height * 0.62, padEm: 0.4, borderEm: 0, gapEm: 0.4 });   // AS-0401
      else toastEl.style.fontSize = Math.max(10, Math.round(r.height * 0.62)) + 'px';
    } });

    var timer = null;
    return {
      setStars: noop,
      toast: function (msg) {
        toastEl.textContent = msg;
        toastEl.style.display = 'flex';
        if (SA.hudPlace) SA.hudPlace.refresh();
        if (typeof root.setTimeout !== 'function') return;
        if (timer !== null) root.clearTimeout(timer);
        timer = root.setTimeout(function () { toastEl.style.display = 'none'; timer = null; }, 1400);
      }
    };
  }

  SA.sandboxView = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
