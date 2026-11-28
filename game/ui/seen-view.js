/* SA.seenView.create(doc, o) -> { open(), close(), toggle(), isOpen(), element }: the "Animales vistos 🐾" list (DOM only; logic is SA.seenAnimals).
 *   o.onToggle(isOpen)  optional, e.g. main.js pauses picking while the list is open.
 * Opened from the station's "Animales vistos" poster (E / Enter / tap, AS-0440): a full-screen page with the title and the "N / total" count,
 * a big ✕, and one cell per species: a seen animal = its icon and Spanish name with article (tap = hear it); an unseen one = a dark silhouette
 * with "?" (tap = a little wobble, no name: it stays a surprise). The page is rebuilt each time it opens. No-op without a DOM.
 *   SA.seenView.open() opens the one the game created (the scene calls it without holding a reference); SA.seenView.current() returns it.
 */
(function (root) {
  'use strict';
  var SA = root.SA;

  var BTN = 'font:700 2rem system-ui,sans-serif;color:#24543a;background:#fff;border:.1em solid #24543a;border-radius:1em;cursor:pointer;touch-action:manipulation;padding:0;';
  var CELL = 'display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.2em;padding:.5em .4em;margin:0;min-width:0;' +
    'background:#fff8d6;border:.12em solid #24543a;border-radius:.8em;font:700 1.4rem system-ui,sans-serif;color:#24543a;cursor:pointer;touch-action:manipulation;';

  function create(doc, o) {
    var none = { open: function () {}, close: function () {}, toggle: function () {}, isOpen: function () { return false; }, element: null };
    if (!doc || typeof doc.createElement !== 'function' || !doc.body || !SA.seenAnimals) return none;
    o = o || {};
    function el(tag, css, text) {
      var e = doc.createElement(tag);
      if (css) e.style.cssText = css;
      if (text !== undefined) e.textContent = text;
      return e;
    }
    function say(key) { if (key && SA.audio && SA.audio.say) SA.audio.say(key); }
    function wobble(node) {
      if (!node.animate) return;
      try { node.animate([{ transform: 'rotate(-6deg)' }, { transform: 'rotate(6deg)' }, { transform: 'rotate(0)' }], { duration: 300 }); } catch (e) { /* cosmetic */ }
    }

    var page = el('div', 'position:fixed;inset:0;z-index:10;display:none;flex-direction:column;background:rgba(36,84,58,.94);padding:12px;box-sizing:border-box;overflow:auto;');
    var head = el('div', 'display:flex;align-items:center;gap:.6em;color:#fff8d6;font:700 2rem system-ui,sans-serif;margin-bottom:.6em;');
    var title = el('div', 'flex:1;min-width:0;overflow-wrap:anywhere;', SA.seenAnimals.ICON + ' ' + SA.seenAnimals.TITLE.es);
    var close = el('button', BTN + 'width:64px;height:64px;font-size:1.8rem;flex:none;', '✕');
    close.type = 'button';
    close.setAttribute('aria-label', 'Cerrar');
    head.appendChild(title); head.appendChild(close);
    var grid = el('div', 'display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:12px;');
    page.appendChild(head); page.appendChild(grid);
    doc.body.appendChild(page);
    var opened = false;

    function cell(e) {
      var c = el('div', CELL);
      c.setAttribute('role', 'button');
      c.setAttribute('aria-label', e.seen ? e.es : '?');
      if (e.seen) {
        c.appendChild(el('div', 'font-size:3.4rem;line-height:1.1;', e.icon));
        c.appendChild(el('div', 'overflow-wrap:anywhere;text-align:center;', e.es));
        c.addEventListener('click', function () { say(e.key); });
      } else {
        c.style.background = '#cfd8d2';
        c.appendChild(el('div', 'font-size:3.4rem;line-height:1.1;filter:brightness(0) opacity(.45);', e.icon));
        c.appendChild(el('div', 'font-size:2rem;', '?'));
        c.addEventListener('click', function () { wobble(c); });
      }
      return c;
    }

    function build() {
      while (grid.firstChild) grid.removeChild(grid.firstChild);
      var m = SA.seenAnimals.model();
      title.textContent = m.icon + ' ' + m.title.es + ' ' + m.count;
      m.entries.forEach(function (e) { grid.appendChild(cell(e)); });
    }

    function setOpen(on) {
      if (on === opened) return;
      opened = on;
      if (on) build();
      page.style.display = on ? 'flex' : 'none';
      if (o.onToggle) o.onToggle(on);
    }

    // Pointer events on the page stop here so a tap never also walks/picks in the 3D world underneath.
    ['pointerdown', 'mousedown', 'touchstart'].forEach(function (ev) {
      page.addEventListener(ev, function (e) { e.stopPropagation(); });
    });
    close.addEventListener('click', function () { setOpen(false); });
    var api = { open: function () { if (opened) build(); else setOpen(true); }, close: function () { setOpen(false); },
      toggle: function () { setOpen(!opened); }, isOpen: function () { return opened; }, element: page };
    current = api;
    return api;
  }

  var current = null;
  SA.seenView = { create: create, open: function () { if (!current) return false; current.open(); return true; }, current: function () { return current; } };
})(typeof window !== 'undefined' ? window : globalThis);
