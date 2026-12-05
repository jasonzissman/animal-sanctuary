/* SA.missionsBoardView.create(doc, o) -> { render(), element }: the Misiones list inside the station menu card (DOM only; AS-0714).
 *   o.body        the station menu's room (SA.stationMenuView.create(...).body). No-op without it or a DOM.
 *   o.onClose()   closes the menu (default: SA.station.close). Called after a mission starts and on Continuar.
 * Logic: SA.missions (state, start, abandon) and SA.missionsBoard (row mapping, restart plan, layout). ONE simple list, one card per mission:
 * number, state glyph, icon and short Spanish title. Tapping or focusing a card speaks its title (SA.audio.say with the vocab key).
 * done = green ✓ + "Otra vez ↻" (restarts it; asks first when another mission runs), next = "¡Vamos!" (ONE tap starts it and closes the card),
 * running = highlighted, "En curso" with Continuar / Abandonar, locked = dimmed 🔒 with no title; once every mission is done, a trailing locked
 * "Próximamente" card (AS-0265). The ONLY close control is the station card's corner ✕ (ui/station-menu-view.js; plus Escape and a tap
 * outside): no second ✕, no scientist emoji, no separate 🔊 button, no intro card. Re-rendered each time SA.station opens; the list is the
 * only part that scrolls, inside the station card (AS-0376), at any screen size.
 */
(function (root) {
  'use strict';
  var SA = root.SA;

  var BTN = 'font:700 1.4rem system-ui,sans-serif;color:#24543a;background:#fff;border:.12em solid #24543a;border-radius:.8em;' +
    'cursor:pointer;touch-action:manipulation;min-height:64px;padding:0 .8em;margin:0;';

  function create(doc, o) {
    var none = { render: function () {}, element: null };
    o = o || {};
    if (!doc || typeof doc.createElement !== 'function' || !o.body || !SA.missions || !SA.missionsBoard) return none;
    function el(tag, css, text) {
      var e = doc.createElement(tag);
      if (css) e.style.cssText = css;
      if (text !== undefined) e.textContent = text;
      return e;
    }
    // AS-0648: every caller passes a vocab key (a row's c.key, SA.missionsBoard.keyFor(label), the scientist line's key): test/missions-board-keys.test.js
    // checks that each mission name, each fixed label and each locked "Misión N" resolves to a registered key, so no raw text reaches the speech engine.
    function say(key) { if (key && SA.audio && SA.audio.say) SA.audio.say(key); }
    // Speaks several keys one after another (the celebration's two phrases): each starts when the last clip ends (or after 2.5 s).
    function sayAll(keys, i) {
      i = i || 0;
      if (!keys || i >= keys.length || !SA.audio || !SA.audio.say) return;
      var went = false;
      function next() { if (went) return; went = true; sayAll(keys, i + 1); }
      SA.audio.say(keys[i], next);
      if (i + 1 < keys.length && root.setTimeout) root.setTimeout(next, 2500);
    }
    function closeMenu() { if (o.onClose) o.onClose(); else if (SA.station && SA.station.close) SA.station.close(); }
    function english() { try { return !!(SA.settings && SA.settings.get().english); } catch (e) { return false; } }
    function size() {
      var w = root.innerWidth || (doc.documentElement && doc.documentElement.clientWidth) || 800;
      var h = root.innerHeight || (doc.documentElement && doc.documentElement.clientHeight) || 600;
      return { w: w, h: h };
    }

    var D = SA.missionsDialogue;
    var strip = el('div', 'display:none;');      // the scientist's celebration (board mode only)
    var confirmBox = el('div', 'display:none;'); // "¿Cambiar de misión?": asked before restarting a done mission while another one runs
    var grid = el('div', '');                    // the list of rows: the only part that scrolls
    o.body.appendChild(strip);
    o.body.appendChild(confirmBox);
    o.body.appendChild(grid);
    var ask = null;        // the done mission id waiting for the switch confirm, else null
    var pointId = null;    // the newly unlocked card the scientist points at (until the station opens again)
    var party = null;      // the celebration being shown
    function clear(n) {
      while (n.children && n.children.length) { if (n.removeChild) n.removeChild(n.children[0]); else n.children.shift(); }
    }

    function startNow(id) {
      var r = SA.missions.start(id);
      if (r && r.ok) closeMenu(); else render();   // busy (another one is running): just refresh, nothing breaks
    }

    function nightNow() { try { return SA.daynight && SA.daynight.instance ? !!SA.daynight.instance().isNight() : true; } catch (e) { return true; } }

    // The row's button: ¡Vamos! (starts the next mission at once) or Otra vez ↻ (restart; asks first if another mission runs).
    function tapAction(c) {
      if (c.waiting) { say(SA.missionsBoard.keyFor(SA.missionsBoard.ESPERA_NOCHE)); return; }   // AS-0371: gentle, no punishment: just a spoken hint, the row stays
      if (c.action === 'start') {
        if (c.busy) say(c.key); else say(SA.missionsBoard.keyFor(SA.missionsBoard.VAMOS));
        if (!SA.missions.active()) startNow(c.id);                      // (busy: the running row's buttons come first, nothing breaks)
        return;
      }
      if (c.action !== 'restart') return;
      if (SA.missionsBoard.restartPlan(SA.missions.list(), c.id) === 'confirm') { ask = c.id; render(); say(SA.missionsBoard.keyFor(SA.missionsBoard.CAMBIAR)); return; }
      say(c.key);
      startNow(c.id);
    }

    // AS-0267: the board abandons without going through the rescue flow, so tell SA.focus now (not at the next frame): it flips to
    // 'free' and main.js begins the small-task flow again, which releases any animal the rescue mission had pinned.
    function freeSmall() { try { if (SA.focus && SA.focus.update) SA.focus.update(); } catch (e) { /* never breaks play */ } }

    // Confirmed: switch to the restarted mission (the running one is dropped only if start refuses it as busy).
    function confirmSwitch() {
      var id = ask;
      ask = null;
      var r = SA.missions.start(id);
      if (r && !r.ok && r.reason === 'busy') { SA.missions.abandon(); freeSmall(); r = SA.missions.start(id); }
      if (r && r.ok) closeMenu(); else render();
    }

    function button(text, fn) {
      var b = el('button', BTN + 'box-sizing:border-box;flex:1 1 auto;min-width:0;max-width:100%;overflow-wrap:anywhere;', text);
      b.type = 'button';
      b.addEventListener('click', function (e) { if (e && e.stopPropagation) e.stopPropagation(); fn(); });
      return b;
    }

    // One row: [number] [✓ / ⭐ / 🔒 / ▶️] [icon] [title (+ note, English)] [buttons]. children: 0 number, 1 glyph, 2 icon, 3 text, then buttons.
    function rowEl(c, L) {
      var look = c.state === 'active' ? 'background:#d9f5c9;border-color:#2f9e44;'
        : c.state === 'next' ? 'background:#fff3a0;border-color:#e6a700;box-shadow:0 0 10px 3px #ffd43b;' +
          (c.id === pointId ? 'box-shadow:0 0 18px 8px #ff922b;border-color:#e8590c;' : '')
        : c.state === 'locked' ? 'background:#d4d4d4;border-color:#9a9a9a;color:#6b6b6b;opacity:.65;filter:grayscale(1);'
        : 'background:#fff8d6;';
      if (c.waiting) look = 'background:#2b3a67;border-color:#7d8fd0;color:#fff;';   // AS-0371: waiting for night
      var node = el('div', 'box-sizing:border-box;display:flex;flex-wrap:wrap;align-items:center;gap:.3em .6em;width:100%;min-height:' + L.rowH + 'px;' +
        'flex:0 0 auto;padding:.3em .6em;border-radius:.8em;border:.12em solid #24543a;font:700 1.2rem system-ui,sans-serif;color:#24543a;' +
        'touch-action:manipulation;cursor:' + (c.tappable ? 'pointer;' : 'default;') + look);
      node.setAttribute('aria-label', c.speak);
      var glyph = c.waiting ? '🌙' : c.state === 'done' ? c.glyph : c.id === pointId && c.state === 'next' ? '👇' : c.glyph;
      node.appendChild(el('span', 'min-width:1.4em;text-align:center;font-size:1.1rem;opacity:.8;', String(c.n)));
      node.appendChild(el('span', 'min-width:1.4em;text-align:center;font-size:1.6rem;line-height:1;' + (c.state === 'done' && !c.waiting ? 'color:#2f9e44;' : ''), glyph));
      node.appendChild(el('span', 'font-size:2rem;line-height:1;min-width:1.2em;text-align:center;', c.icon));
      var text = el('span', 'flex:1 1 7em;min-width:0;overflow-wrap:anywhere;line-height:1.15;', c.es);
      if (c.state === 'active') text.appendChild(el('div', 'font-size:1rem;font-weight:400;', c.note));
      if (c.waiting) text.appendChild(el('div', 'font-size:1rem;font-weight:400;', SA.missionsBoard.ESPERA_NOCHE));
      if (c.en) text.appendChild(el('div', 'font-size:.8rem;font-weight:400;', c.waiting ? SA.missionsBoard.ESPERA_NOCHE_EN : c.en));
      node.appendChild(text);
      if (c.state === 'active') {
        // AS-0446: on a narrow card the pair takes its own full-width line and wraps (one button per line); each button may shrink
        // below its text width and wrap the text, so nothing is ever clipped by the list's overflow-x:hidden.
        var acts = el('span', 'display:flex;flex-wrap:wrap;gap:8px;flex:1 1 auto;min-width:0;max-width:100%;box-sizing:border-box;');
        acts.appendChild(button('▶️ ' + SA.missionsBoard.CONTINUAR, function () { say(SA.missionsBoard.keyFor(SA.missionsBoard.CONTINUAR)); closeMenu(); }));
        acts.appendChild(button('↩️ ' + SA.missionsBoard.ABANDONAR, function () { SA.missions.abandon(); freeSmall(); render(); }));
        node.appendChild(acts);
      } else if (c.action) {
        var b = button(c.waiting ? '🌙' : c.action === 'start' ? '⭐ ' + c.label : c.label, function () { tapAction(c); });
        if (c.busy) b.style.cssText += 'opacity:.55;';   // another mission is running: the button only says the name
        node.appendChild(b);
      }
      // AS-0714: tapping or focusing (Tab) a card speaks its title; a mouse click focuses then clicks, so the same key never repeats within 400 ms
      var lastAt = 0;
      function speakCard() {
        var now = Date.now();
        if (now - lastAt < 400) return;
        lastAt = now;
        say(c.key);
      }
      node.setAttribute('tabindex', '0');
      node.setAttribute('role', 'listitem');
      node.addEventListener('click', speakCard);
      node.addEventListener('focus', speakCard);
      return node;
    }

    // AS-0265: the trailing locked "Próximamente" card once every built mission is done: an icon and the word, no button, no tap action.
    function soonEl(L) {
      var node = el('div', 'box-sizing:border-box;display:flex;align-items:center;justify-content:center;gap:.6em;width:100%;min-height:' + L.rowH + 'px;' +
        'flex:0 0 auto;padding:.3em .6em;border-radius:.8em;border:.12em dashed #9a9a9a;font:700 1.2rem system-ui,sans-serif;color:#6b6b6b;' +
        'background:#d4d4d4;opacity:.65;filter:grayscale(1);cursor:default;');
      node.setAttribute('aria-label', SA.missionsBoard.PROXIMAMENTE);
      node.appendChild(el('span', 'font-size:2rem;line-height:1;', '🔒'));
      node.appendChild(el('span', 'overflow-wrap:anywhere;line-height:1.15;', SA.missionsBoard.PROXIMAMENTE));
      return node;
    }

    // "¿Cambiar de misión?": one short question, two big buttons (✋ No keeps the running one; ✔ switches). Never punishing.
    function renderConfirm() {
      var row = SA.missions.list().filter(function (m) { return m.id === ask; })[0];
      clear(confirmBox);
      confirmBox.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:.5em;padding:6px;max-width:100%;font:700 1.4rem system-ui,sans-serif;color:#24543a;';
      confirmBox.appendChild(el('div', 'font-size:3rem;line-height:1;', '🔄 ' + (row ? row.icon : '')));
      confirmBox.appendChild(el('div', 'text-align:center;overflow-wrap:anywhere;', SA.missionsBoard.CAMBIAR));
      var acts = el('div', 'display:flex;flex-wrap:wrap;gap:12px;justify-content:center;');
      acts.appendChild(button('✋ No', function () { ask = null; render(); }));
      acts.appendChild(button('✔️ Sí', confirmSwitch));
      confirmBox.appendChild(acts);
    }

    // The celebration: once after a mission is finished, a cheer (SFX + short phrase) and the new card is highlighted.
    function showParty(p) {
      party = p;
      pointId = p.unlockedId;
      D.markSeen();
      if (SA.audio && SA.audio.sfx) { try { SA.audio.sfx(p.sfx); } catch (e) { /* silent */ } }
      sayAll(p.keys || p.lines);
      if (root.SAT && root.SAT.track) { try { root.SAT.track('mission.celebrate', { id: p.id }); } catch (e) { /* telemetry never breaks play */ } }
    }

    function renderStrip() {
      clear(strip);
      if (!party) { strip.style.cssText = 'display:none;'; return; }
      strip.style.cssText = 'display:flex;align-items:center;justify-content:center;gap:.4em;padding:.3em .6em;margin-bottom:6px;' +
        'background:#d9f5c9;border:.12em solid #2f9e44;border-radius:.8em;font:700 1.3rem system-ui,sans-serif;';
      strip.appendChild(el('span', 'font-size:2rem;', '🎉'));
      strip.appendChild(el('span', '', party.lines.join(' ')));
    }

    function render(celebrate) {
      if (celebrate) {
        party = null; pointId = null;
        var p = D && D.celebration();
        if (p) showParty(p);
      }
      clear(grid);
      renderStrip();
      if (ask && !SA.missions.active()) ask = null;   // nothing runs any more: no need to ask
      if (ask) {
        strip.style.cssText = 'display:none;';
        grid.style.cssText = 'display:none;';
        renderConfirm();
        return;
      }
      confirmBox.style.cssText = 'display:none;';
      var rows = SA.missionsBoard.cards(SA.missions.list(), { english: english(), isNight: nightNow() });
      var soon = rows.length > 0 && !!SA.missions.comingSoon && SA.missions.comingSoon();
      var s = size(), L = SA.missionsBoard.layout(rows.length + (soon ? 1 : 0), s.w, s.h);
      // AS-0376 / AS-0445: one column of rows that takes the room the station card (max 90vh) has left and scrolls inside it, padded,
      // never past the border; rows keep their height (flex:0 0 auto) so they scroll instead of squashing.
      grid.style.cssText = 'display:flex;flex-direction:column;gap:' + L.gap + 'px;align-items:stretch;box-sizing:border-box;' +
        'width:' + L.availW + 'px;max-width:100%;max-height:' + L.maxH + 'px;flex:1 1 auto;min-height:0;overflow-y:auto;overflow-x:hidden;padding:12px;';
      rows.forEach(function (c) { grid.appendChild(rowEl(c, L)); });
      if (soon) grid.appendChild(soonEl(L));
    }

    // Hook for the intro conversation (AS-0142): open the list and point at the next card (👇); its ¡Vamos! starts it in one tap.
    SA.missionsBoard.pointAndStartFirst = function () {
      if (SA.missions.active()) return { ok: false, reason: 'busy' };
      var next = SA.missions.next();
      if (!next) return { ok: false, reason: 'none' };
      if (SA.station && SA.station.open) SA.station.open('intro');
      pointId = next.id;
      render();
      return { ok: true, id: next.id };
    };

    render(false);
    if (SA.station && SA.station.onOpen) SA.station.onOpen(function (source) {
      if (source === 'badges') {   // the Insignias card (ui/badges-board-view.js, AS-0239) owns the room: hide this one, keep any celebration for next time
        ask = null; strip.style.cssText = 'display:none;'; grid.style.cssText = 'display:none;'; confirmBox.style.cssText = 'display:none;';
        return;
      }
      if (o.setTitle) o.setTitle('Misiones');   // the small title on the ✕ row (AS-0444)
      ask = null;
      render(true);
    });
    if (SA.station && SA.station.onClose) SA.station.onClose(function () { ask = null; });   // closing the station (Esc, ✕, tap outside, start) drops a pending question
    return { render: function () { render(false); }, element: grid, confirm: confirmBox };
  }

  SA.missionsBoardView = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
