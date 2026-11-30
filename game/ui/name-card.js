/* SA.nameCard: the '¿Cómo se llama?' card shown after a rescue photo (AS-0169). DOM only; the flow is SA.names.session (pure).
 *
 *   var card = SA.nameCard.create(doc, { onToggle(open)?, resolve(animalId) -> individualId | null, audio? })
 *   card.offer(animalId) -> true when the card opened (false when it is open already, the animal has no individual id, or it is already named)
 *   card.isOpen()   card.close()   card.element
 * Step 1: five big spoken name cards. Step 2: five big adjective cards (icon + the word that agrees with the animal). They sit in a wrapping
 * grid (3 columns on a laptop, 2 on a phone) that fits without scrolling. The name step has a sixth card, ✏️ Escribe (AS-0567): a big text field
 * plus a ✔ that stays disabled until the text is a valid name (SA.names.sanitizeCustom), then on to the adjectives (pick-only). Tapping a card says it
 * ('Luna', then 'Luna la rápida') and moves on; the last tap saves the name, says '¡Hola, Luna la rápida!' and the card closes. ✕ skips at
 * any time (a name picked already is kept by itself). Never required, never a penalty. 🔊 repeats the question. A no-op without a DOM.
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  var BTN = 'font:700 1.6rem system-ui,sans-serif;color:#24543a;background:#fff8d6;border:.12em solid #24543a;border-radius:.8em;' +
    'cursor:pointer;touch-action:manipulation;';
  var CLOSE_MS = 1600;

  function create(doc, o) {
    var none = { offer: function () { return false; }, isOpen: function () { return false; }, close: function () {}, element: null };
    if (!doc || typeof doc.createElement !== 'function' || !doc.body || !SA.names) return none;
    o = o || {};
    function el(tag, css, text) {
      var e = doc.createElement(tag);
      if (css) e.style.cssText = css;
      if (text !== undefined) e.textContent = text;
      return e;
    }
    function say(key) { try { var a = o.audio || SA.audio; if (a && a.say && key) a.say(key); } catch (e) { /* sound never breaks play */ } }
    // AS-0648: a name / name + adjective / greeting is a list of vocab keys (SA.nameVoice); a typed name is the one item with no clip.
    function speak(items) { try { if (SA.nameVoice) SA.nameVoice.speak(items, o.audio || SA.audio, o.later ? { later: o.later } : undefined); } catch (e) { /* sound never breaks play */ } }
    function later(fn, ms) { return typeof root.setTimeout === 'function' ? root.setTimeout(fn, ms) : (fn(), null); }

    var wrap = el('div', 'position:fixed;inset:0;z-index:9;display:none;align-items:center;justify-content:center;background:rgba(0,0,0,.35);');
    var panel = el('div', 'position:relative;box-sizing:border-box;width:min(92vw,660px);max-height:96vh;overflow:auto;padding:14px 16px 16px;background:#fff;border:.15em solid #24543a;' +
      'border-radius:1em;display:flex;flex-direction:column;align-items:center;gap:12px;font:700 1.8rem system-ui,sans-serif;color:#24543a;');
    // max-width keeps a 52px lane free on each side so the title and 🔊 never sit under the corner ✕ on a phone (AS-0568).
    var head = el('div', 'display:flex;align-items:center;justify-content:center;gap:12px;box-sizing:border-box;max-width:calc(100% - 104px);text-align:center;');
    var title = el('div', 'font-size:clamp(1.3rem,5.4vw,1.8rem);', '🐾 ¿Cómo se llama?');
    var speaker = el('button', BTN + 'width:56px;height:56px;flex:none;font-size:1.6rem;', '🔊');
    var close = el('button', BTN + 'width:56px;height:56px;font-size:1.6rem;position:absolute;top:8px;right:8px;', '✕');
    [speaker, close].forEach(function (b) { b.type = 'button'; });
    speaker.setAttribute('aria-label', 'Escuchar');
    close.setAttribute('aria-label', 'Saltar');
    var chosenLine = el('div', 'min-height:1.4em;font-size:1.6rem;');
    var row = el('div', 'display:grid;grid-template-columns:repeat(auto-fit,minmax(min(150px,38vw),1fr));gap:clamp(6px,1.6vh,12px);width:100%;');
    head.appendChild(title); head.appendChild(speaker);
    panel.appendChild(head); panel.appendChild(chosenLine); panel.appendChild(row); panel.appendChild(close);
    wrap.appendChild(panel);
    doc.body.appendChild(wrap);
    ['pointerdown', 'mousedown', 'touchstart'].forEach(function (ev) { wrap.addEventListener(ev, function (e) { if (e && e.stopPropagation) e.stopPropagation(); }); });

    var session = null, opened = false, busy = false, onDone = null, typing = false;

    function setOpen(on) {
      if (on === opened) return;
      opened = on;
      wrap.style.display = on ? 'flex' : 'none';
      if (o.onToggle) o.onToggle(on);
    }

    // ✏️ Escribe (AS-0567): a big text field and a ✔ that stays disabled until the text is a valid name. Names only; adjectives are pick-only.
    function renderTyping() {
      var input = el('input', 'box-sizing:border-box;width:100%;min-width:0;padding:.3em .5em;font:700 clamp(1.6rem,6vh,2.4rem) system-ui,sans-serif;' +
        'color:#24543a;background:#fff;border:.12em solid #24543a;border-radius:.6em;text-align:center;');
      input.type = 'text'; input.maxLength = 12; input.placeholder = '✏️';
      input.setAttribute('aria-label', 'Escribe');
      input.setAttribute('autocomplete', 'off'); input.setAttribute('autocapitalize', 'words'); input.setAttribute('spellcheck', 'false');
      var ok = el('button', BTN + 'min-height:clamp(64px,12vh,96px);width:100%;font-size:clamp(1.8rem,6vh,2.6rem);', '✔');
      ok.type = 'button'; ok.setAttribute('aria-label', 'Listo');
      function sync() { var good = !!SA.names.sanitizeCustom(input.value); ok.disabled = !good; ok.style.opacity = good ? '1' : '.35'; return good; }
      function submit() { if (sync()) typeName(input.value); }
      input.addEventListener('input', sync);
      input.addEventListener('keydown', function (e) { if (e && e.stopPropagation) e.stopPropagation(); if (e && (e.key === 'Enter')) submit(); });
      ok.addEventListener('click', function (e) { if (e && e.stopPropagation) e.stopPropagation(); submit(); });
      row.appendChild(input); row.appendChild(ok);
      sync();
      if (typeof input.focus === 'function') later(function () { try { input.focus(); } catch (e) { /* no keyboard */ } }, 0);
    }

    function typeName(raw) {
      if (!session || busy || !session.type(raw)) return;
      typing = false;
      speak(session.voice());
      render();
    }

    function render() {
      while (row.firstChild) row.removeChild(row.firstChild);
      if (!session) return;
      chosenLine.textContent = session.text();
      if (typing) { renderTyping(); return; }
      session.options().forEach(function (opt, i) {
        var b = el('button', BTN + 'min-width:0;min-height:clamp(80px,14vh,120px);padding:.3em .4em;font-size:clamp(1.1rem,3.6vh,1.6rem);' +
          'display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.1em;');
        b.type = 'button';
        b.setAttribute('aria-label', opt.es);
        b.appendChild(el('div', 'font-size:clamp(1.8rem,6vh,2.8rem);line-height:1.1;', opt.icon));
        b.appendChild(el('div', 'max-width:100%;overflow-wrap:anywhere;', opt.es));
        b.addEventListener('click', function (e) { if (e && e.stopPropagation) e.stopPropagation(); pick(i, opt); });
        row.appendChild(b);
      });
      if (session.step === 'name') {     // the sixth card; the adjective step has none
        var w = el('button', BTN + 'min-width:0;min-height:clamp(80px,14vh,120px);padding:.3em .4em;font-size:clamp(1.1rem,3.6vh,1.6rem);' +
          'display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.1em;background:#e8f6ee;');
        w.type = 'button';
        w.setAttribute('aria-label', 'Escribe');
        w.appendChild(el('div', 'font-size:clamp(1.8rem,6vh,2.8rem);line-height:1.1;', '✏️'));
        w.appendChild(el('div', 'max-width:100%;overflow-wrap:anywhere;', 'Escribe'));
        w.addEventListener('click', function (e) { if (e && e.stopPropagation) e.stopPropagation(); if (busy) return; typing = true; say('phrase:escribe'); render(); });
        row.appendChild(w);
      }
    }

    function pick(i, opt) {
      if (!session || busy) return;
      speak(opt.speak);
      var step = session.choose(i);
      if (step === 'done') { finish(); return; }
      render();
    }

    function finish() {
      var r = session && session.result;
      busy = true;
      while (row.firstChild) row.removeChild(row.firstChild);
      if (r) {
        title.textContent = '🎉 ' + r.text;
        chosenLine.textContent = '';
        speak(SA.nameVoice ? SA.nameVoice.forId(r.id, true) : []);
        later(function () { busy = false; shut(); }, CLOSE_MS);
      } else { busy = false; shut(); }
    }

    function shut() {
      var r = session && session.result, cb = onDone;
      session = null; onDone = null; setOpen(false);
      if (cb) { try { cb(r); } catch (e) { /* a caller never breaks the card */ } }
    }

    function skip() {
      if (!session || busy) return;
      session.skip();
      finish();
    }

    speaker.addEventListener('click', function (e) { if (e && e.stopPropagation) e.stopPropagation(); say('phrase:como-se-llama'); });
    close.addEventListener('click', function (e) { if (e && e.stopPropagation) e.stopPropagation(); skip(); });

    // opts (AS-0175, the animal friend): { exact: animalId IS the individual id (no resolve), force: rename an animal that already has a name,
    // done(result): runs when the card closes (result = the saved name or null) }.
    function offer(animalId, opts) {
      if (opened || typeof animalId !== 'string') return false;
      opts = opts || {};
      var id = o.resolve && !opts.exact ? o.resolve(animalId) : animalId;
      if (!id || (SA.names.has(id) && !opts.force)) return false;
      onDone = typeof opts.done === 'function' ? opts.done : null;
      session = SA.names.session(id);
      busy = false; typing = false;
      title.textContent = '🐾 ¿Cómo se llama?';
      render();
      setOpen(true);
      say('phrase:como-se-llama');
      return true;
    }

    return { offer: offer, isOpen: function () { return opened; }, close: function () { if (opened) { busy = false; skip(); } }, element: wrap };
  }

  SA.nameCard = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
