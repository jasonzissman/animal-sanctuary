/* SA.grownupView.create(doc, o) -> { open(), close(), isOpen(), isUnlocked(), press(), release(), tick(now?), element }: the "Para grandes 🔒" page (DOM only; the
 * gate timing is SA.grownupGate, the settings are SA.settings). Opened from the station's "Para grandes" poster (E / Enter / tap, AS-0441). It first shows ONLY
 * a big hold button: press and hold it about 2 s (a bar fills) and the grown-up panel appears; letting go early starts over, so a child cannot reach reset
 * by accident. The panel holds: a feedback box (SA.settings.sendFeedback), the difficulty pin (setDifficulty), graphics quality (setQuality) and
 * "Borrar progreso" with a confirm step (resetProgress, then the page reloads so every module starts from the fresh save). Short Spanish labels with icons.
 * Closing always locks it again; the page is rebuilt each time it opens. No-op without a DOM. No network calls (feedback goes through the local telemetry queue).
 *   o.onToggle(isOpen)  optional, e.g. main.js pauses picking while it is open.   o.now()  optional clock (ms), default performance.now.
 *   o.reload()          optional, what happens after a reset (default: location.reload()).
 *   SA.grownupView.open() opens the one the game created (the scene calls it without holding a reference); .current() returns it.
 */
(function (root) {
  'use strict';
  var SA = root.SA;

  var BTN = 'font:700 1.3rem system-ui,sans-serif;color:#24543a;background:#fff;border:.12em solid #24543a;border-radius:.8em;cursor:pointer;touch-action:manipulation;padding:.4em .7em;margin:0;min-height:48px;';
  var ON = 'background:#d9f5c9;border-color:#2f9e44;border-width:.2em;';
  var ROW = 'display:flex;flex-wrap:wrap;gap:8px;align-items:center;';
  var LABEL = 'font:700 1.2rem system-ui,sans-serif;color:#fff8d6;margin:.9em 0 .3em;';

  function create(doc, o) {
    var none = { open: function () { return false; }, close: function () {}, isOpen: function () { return false; }, isUnlocked: function () { return false; },
      press: function () {}, release: function () {}, tick: function () {}, element: null };
    if (!doc || typeof doc.createElement !== 'function' || !doc.body || !SA.grownupGate || !SA.settings) return none;
    o = o || {};
    var gate = SA.grownupGate.create(), opened = false, timer = null;
    function now() { return o.now ? o.now() : (root.performance && root.performance.now ? root.performance.now() : Date.now()); }
    function el(tag, css, text) {
      var e = doc.createElement(tag);
      if (css) e.style.cssText = css;
      if (text !== undefined) e.textContent = text;
      return e;
    }
    function button(text, fn, css) {
      var b = el('button', BTN + (css || ''), text);
      b.type = 'button';
      b.addEventListener('click', fn);
      return b;
    }
    function clear(n) { while (n.children && n.children.length) { if (n.removeChild) n.removeChild(n.children[0]); else n.children.shift(); } }

    var page = el('div', 'position:fixed;inset:0;z-index:10;display:none;flex-direction:column;background:rgba(36,84,58,.96);padding:12px;box-sizing:border-box;overflow:auto;');
    var head = el('div', 'display:flex;align-items:center;gap:.6em;color:#fff8d6;font:700 2rem system-ui,sans-serif;margin-bottom:.6em;');
    var title = el('div', 'flex:1;min-width:0;overflow-wrap:anywhere;', '');
    // AS-0601: the header follows settings.english like the 3D poster (same title data); refreshed each time the page opens.
    function setTitle() {
      var en = !!SA.settings.get().english;
      title.textContent = SA.grownupGate.ICON + ' ' + (SA.posterLayout && SA.posterLayout.titleFor ? SA.posterLayout.titleFor('grownup', en) : SA.grownupGate.TITLE.es);
    }
    setTitle();
    var closeBtn = button('✕', function () { setOpen(false); }, 'width:64px;height:64px;font-size:1.8rem;flex:none;');
    closeBtn.setAttribute('aria-label', 'Cerrar');
    head.appendChild(title); head.appendChild(closeBtn);

    // The hold gate: one big button and a bar that fills while it is held.
    var gateBox = el('div', 'display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;flex:1;');
    var holdBtn = button('🔒 Mantén pulsado', function () {}, 'font-size:1.8rem;min-width:min(80vw,360px);min-height:96px;position:relative;overflow:hidden;user-select:none;-webkit-user-select:none;');
    holdBtn.setAttribute('aria-label', 'Mantén pulsado');
    var bar = el('div', 'width:min(80vw,360px);height:16px;background:#fff8d6;border-radius:8px;overflow:hidden;');
    var fill = el('div', 'width:0%;height:100%;background:#2f9e44;');
    bar.appendChild(fill);
    gateBox.appendChild(holdBtn); gateBox.appendChild(bar);
    var panel = el('div', 'display:none;flex-direction:column;max-width:640px;width:100%;margin:0 auto;');
    page.appendChild(head); page.appendChild(gateBox); page.appendChild(panel);
    doc.body.appendChild(page);

    function stopTimer() { if (timer !== null && root.clearInterval) root.clearInterval(timer); timer = null; }
    function tick(t) {
      t = typeof t === 'number' ? t : now();
      fill.style.width = Math.round(gate.progress(t) * 100) + '%';
      if (gate.update(t)) { stopTimer(); showPanel(); }
    }
    function press() {
      if (!gate.press(now())) return;
      if (root.setInterval && timer === null) timer = root.setInterval(function () { tick(); }, 50);
    }
    function release() { gate.release(); stopTimer(); if (!gate.isOpen()) fill.style.width = '0%'; }

    ['pointerdown', 'mousedown', 'touchstart'].forEach(function (ev) { holdBtn.addEventListener(ev, function (e) { if (e && e.preventDefault) e.preventDefault(); press(); }); });
    ['pointerup', 'pointerleave', 'pointercancel', 'mouseup', 'mouseleave', 'touchend', 'touchcancel', 'blur'].forEach(function (ev) { holdBtn.addEventListener(ev, release); });
    holdBtn.addEventListener('keydown', function (e) {   // keyboard: hold Enter or Space
      if (e && (e.key === 'Enter' || e.key === ' ')) { if (e.preventDefault) e.preventDefault(); if (e.stopPropagation) e.stopPropagation(); if (!e.repeat) press(); }
    });
    holdBtn.addEventListener('keyup', release);
    // Pointer events on the page stop here so a tap never also walks/picks in the 3D world underneath.
    ['pointerdown', 'mousedown', 'touchstart'].forEach(function (ev) { page.addEventListener(ev, function (e) { if (e && e.stopPropagation) e.stopPropagation(); }); });

    function choices(list, current, set) {
      var row = el('div', ROW);
      list.forEach(function (c) {
        var b = button(c.icon + ' ' + c.es, function () { set(c.id); build(); }, c.id === current ? ON : '');
        b.setAttribute('aria-label', c.es);
        row.appendChild(b);
      });
      return row;
    }

    function build() {
      clear(panel);
      var s = SA.settings.get();
      panel.appendChild(el('div', LABEL, '💬 Opinión'));
      var text = el('textarea', 'font:1.1rem system-ui,sans-serif;min-height:90px;border-radius:.6em;border:.12em solid #24543a;padding:.5em;box-sizing:border-box;width:100%;');
      text.setAttribute('aria-label', 'Opinión');
      var sent = el('span', 'font:700 1.2rem system-ui,sans-serif;color:#fff8d6;');
      var send = button('📨 Enviar', function () {
        var ev = SA.settings.sendFeedback(text.value, 'feedback');
        if (ev) { text.value = ''; sent.textContent = '✓'; } else sent.textContent = '';
      });
      var frow = el('div', ROW + 'margin-top:8px;');
      frow.appendChild(send); frow.appendChild(sent);
      panel.appendChild(text); panel.appendChild(frow);

      panel.appendChild(el('div', LABEL, '🎓 Dificultad'));
      panel.appendChild(choices(SA.grownupGate.DIFFICULTIES, s.difficulty, SA.settings.setDifficulty));
      panel.appendChild(el('div', LABEL, '🖥️ Gráficos'));
      panel.appendChild(choices(SA.grownupGate.QUALITIES, s.quality, SA.settings.setQuality));

      panel.appendChild(el('div', LABEL, '🗑️ Progreso'));
      var reset = button('🗑️ Borrar progreso', function () { reset.style.display = 'none'; confirm.style.display = 'flex'; }, 'color:#8a1c1c;');
      var confirm = el('div', ROW + 'display:none;');
      confirm.appendChild(el('span', 'font:700 1.3rem system-ui,sans-serif;color:#fff8d6;', '¿Borrar todo?'));
      var yes = button('✓ Sí, borrar', doReset, 'color:#fff;background:#8a1c1c;border-color:#8a1c1c;');
      var no = button('✕ No', function () { confirm.style.display = 'none'; reset.style.display = 'block'; });
      confirm.appendChild(yes); confirm.appendChild(no);
      panel.appendChild(reset); panel.appendChild(confirm);
    }

    function doReset() {
      SA.settings.resetProgress();
      setOpen(false);
      try { if (o.reload) o.reload(); else if (root.location && root.location.reload) root.location.reload(); } catch (e) { /* the fresh save is already written */ }
    }

    function showPanel() {
      gateBox.style.display = 'none';
      panel.style.display = 'flex';
      build();
    }

    function setOpen(on) {
      if (on === opened) return;
      opened = on;
      if (on) setTitle();
      stopTimer(); gate.reset();
      fill.style.width = '0%';
      gateBox.style.display = 'flex'; panel.style.display = 'none'; clear(panel);   // always locked again
      page.style.display = on ? 'flex' : 'none';
      if (o.onToggle) o.onToggle(on);
    }

    if (doc.addEventListener) doc.addEventListener('keydown', function (e) { if (opened && e && e.key === 'Escape') setOpen(false); });
    var api = { open: function () { if (opened) return false; setOpen(true); return true; }, close: function () { setOpen(false); }, isOpen: function () { return opened; },
      isUnlocked: function () { return gate.isOpen(); }, press: press, release: release, tick: tick, element: page };
    current = api;
    return api;
  }

  var current = null;
  SA.grownupView = { create: create, open: function () { return current ? current.open() : false; }, current: function () { return current; } };
})(typeof window !== 'undefined' ? window : globalThis);
