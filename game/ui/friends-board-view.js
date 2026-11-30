/* SA.friendsBoardView.create(doc, o) -> { open(), close(), toggle(), isOpen(), render(), element }: the "Mis amigos 🐾" page (DOM only; the cards and the
 * choosing are SA.friendsBoard, AS-0467). Opened from the station's friends board (E / Enter / tap, AS-0468): a full-screen page with a big ✕ and
 * one big tappable card per rescued animal (picture + name) plus a final "Ninguno" card. The current choice has a thick green ring and a ✓.
 * Tapping a card calls SA.friendsBoard.choose (so who follows you changes, and it is saved), says its name and redraws. The current friend's
 * card also has a ✏️ button: it closes the board and opens the existing name card (SA.friendCard.rename). Text is a short word that wraps inside
 * its card (never overflows). Never punishing: every card is fine to tap. The page is rebuilt each time it opens. No-op without a DOM.
 *   o.onToggle(isOpen)  optional, e.g. main.js pauses picking while the board is open.
 *   SA.friendsBoardView.open() opens the one the game created (the scene calls it without holding a reference); .current() returns it.
 */
(function (root) {
  'use strict';
  var SA = root.SA;

  var BTN = 'font:700 2rem system-ui,sans-serif;color:#24543a;background:#fff;border:.1em solid #24543a;border-radius:1em;cursor:pointer;touch-action:manipulation;padding:0;';
  var CARD = 'position:relative;box-sizing:border-box;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.2em;padding:.6em .4em;margin:0;' +
    'min-width:0;min-height:150px;overflow:hidden;background:#fff8d6;border:.15em solid #24543a;border-radius:.8em;font:700 1.4rem system-ui,sans-serif;' +
    'color:#24543a;cursor:pointer;touch-action:manipulation;';
  var CURRENT = 'border:.3em solid #2f9e44;background:#d9f5c9;box-shadow:0 0 0 .2em #fff8d6;';

  function create(doc, o) {
    var none = { open: function () { return false; }, close: function () {}, toggle: function () {}, isOpen: function () { return false; }, render: function () {}, element: null };
    if (!doc || typeof doc.createElement !== 'function' || !doc.body || !SA.friendsBoard) return none;
    o = o || {};
    function el(tag, css, text) {
      var e = doc.createElement(tag);
      if (css) e.style.cssText = css;
      if (text !== undefined) e.textContent = text;
      return e;
    }
    // AS-0648: a tap speaks the card's voice keys (friends-board.js), word after word; a typed friend name is the one item with no clip
    function speak(items) { try { if (SA.nameVoice) SA.nameVoice.speak(items, SA.audio); } catch (e) { /* sound never breaks play */ } }
    function later(fn, ms) { return typeof root.setTimeout === 'function' ? root.setTimeout(fn, ms) : (fn(), null); }
    function clear(n) { while (n.children && n.children.length) { if (n.removeChild) n.removeChild(n.children[0]); else n.children.shift(); } }

    var page = el('div', 'position:fixed;inset:0;z-index:10;display:none;flex-direction:column;background:rgba(36,84,58,.94);padding:12px;box-sizing:border-box;overflow:auto;');
    var head = el('div', 'display:flex;align-items:center;gap:.6em;color:#fff8d6;font:700 2rem system-ui,sans-serif;margin-bottom:.6em;');
    var title = el('div', 'flex:1;min-width:0;overflow-wrap:anywhere;', '');
    // AS-0601: the header follows settings.english like the 3D poster (same title data); refreshed on open and on every redraw.
    function english() {
      if (SA.photoPoster && SA.photoPoster.english) return SA.photoPoster.english();
      try { return !!(SA.save && SA.save.get().settings.english); } catch (e) { return false; }
    }
    function setTitle() {
      var en = english();
      title.textContent = '🐾 ' + (SA.posterLayout && SA.posterLayout.titleFor ? SA.posterLayout.titleFor('amigos', en) : (en ? SA.friendsBoard.TITLE_EN : SA.friendsBoard.TITLE));
    }
    setTitle();
    var closeBtn = el('button', BTN + 'width:64px;height:64px;font-size:1.8rem;flex:none;', '✕');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', 'Cerrar');
    head.appendChild(title); head.appendChild(closeBtn);
    var grid = el('div', 'display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:12px;');
    page.appendChild(head); page.appendChild(grid);
    doc.body.appendChild(page);
    var opened = false;

    function cardEl(c) {
      // AS-0581: the current friend's card keeps its picture below the 48px ✏️ row, so the button never touches it in a narrow (360px) card.
      var card = el('div', CARD + (c.current ? CURRENT : '') + (c.current && !c.none ? 'padding-top:52px;' : ''));
      card.setAttribute('role', 'button');
      card.setAttribute('aria-label', c.name);
      card.setAttribute('aria-pressed', c.current ? 'true' : 'false');
      var ic = el('div', 'font-size:3.4rem;line-height:1.1;', c.icon);
      if (SA.icons && SA.icons.isDrawn && SA.icons.isDrawn(c.icon)) SA.icons.set(ic, c.icon);
      card.appendChild(ic);
      card.appendChild(el('div', 'max-width:100%;text-align:center;overflow-wrap:anywhere;font-size:' + (c.name.length > 14 ? '1.1rem' : '1.4rem') + ';', c.name));
      if (c.current) {
        card.appendChild(el('div', 'position:absolute;top:4px;left:6px;font-size:1.6rem;line-height:1;color:#2f9e44;', '✓'));
        if (!c.none) {   // the current friend can still be renamed (AS-0169 name card)
          var ren = el('button', BTN + 'position:absolute;top:2px;right:2px;width:48px;height:48px;font-size:1.4rem;', '✏️');   // AS-0470: 48px so it clears the picture in a 150px card
          ren.type = 'button';
          ren.setAttribute('aria-label', 'Cambiar el nombre');
          ren.addEventListener('click', function (e) {
            if (e && e.stopPropagation) e.stopPropagation();
            setOpen(false);
            later(function () { if (SA.friendCard && SA.friendCard.rename) SA.friendCard.rename(); }, 150);
          });
          card.appendChild(ren);
        }
      }
      card.addEventListener('click', function () {
        if (!SA.friendsBoard.choose(c.id)) return;
        speak(c.voice);
        build();
      });
      return card;
    }

    function build() {
      setTitle();
      clear(grid);
      SA.friendsBoard.cards().forEach(function (c) { grid.appendChild(cardEl(c)); });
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
      page.addEventListener(ev, function (e) { if (e && e.stopPropagation) e.stopPropagation(); });
    });
    closeBtn.addEventListener('click', function () { setOpen(false); });
    var api = { open: function () { if (opened) build(); else setOpen(true); return true; }, close: function () { setOpen(false); },
      toggle: function () { setOpen(!opened); }, isOpen: function () { return opened; }, render: build, element: page };
    current = api;
    return api;
  }

  var current = null;
  SA.friendsBoardView = { create: create, open: function () { if (!current) return false; current.open(); return true; }, current: function () { return current; } };
})(typeof window !== 'undefined' ? window : globalThis);
