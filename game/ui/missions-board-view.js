/* SA.missionsBoardView.create(doc, o) -> { render(), element }: the Misiones board inside the station menu (DOM only).
 *   o.body        the station menu's room (SA.stationMenuView.create(...).body). No-op without it or a DOM.
 *   o.onClose()   closes the menu (default: SA.station.close). Called after a mission starts and on Continuar.
 * Logic: SA.missions (state, start, abandon) and SA.missionsBoard (card mapping + layout). A row of picture cards in mission
 * order: ✅ done (tap replays), ⭐ next (glows; tap starts it, the scientist's intro comes later), 🔒 locked (grey silhouette
 * with its number), and the running one shows "En curso" with big Continuar / Abandonar buttons. Every card speaks its name
 * (SA.audio.say: speechSynthesis / text fallback). Re-rendered each time SA.station opens; the running mission's card is fixed above the tiles
 * and only the tile grid scrolls inside the station card (AS-0376).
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
    function say(text) { if (text && SA.audio && SA.audio.say) SA.audio.say(text); }
    function closeMenu() { if (o.onClose) o.onClose(); else if (SA.station && SA.station.close) SA.station.close(); }
    function english() { try { return !!(SA.settings && SA.settings.get().english); } catch (e) { return false; } }
    function size() {
      var w = root.innerWidth || (doc.documentElement && doc.documentElement.clientWidth) || 800;
      var h = root.innerHeight || (doc.documentElement && doc.documentElement.clientHeight) || 600;
      return { w: w, h: h };
    }

    var D = SA.missionsDialogue;
    var strip = el('div', 'display:none;');      // the scientist's celebration (board mode only)
    var talkBox = el('div', 'display:none;');    // the scientist's intro lines (instead of the grid: one panel at a time)
    var current = el('div', 'display:none;');    // AS-0376: the running mission's card stays fixed above the tiles
    var grid = el('div', '');                    // the tiles: the only part that scrolls
    o.body.appendChild(strip);
    o.body.appendChild(talkBox);
    o.body.appendChild(current);
    o.body.appendChild(grid);
    var talk = null;       // SA.missionsDialogue state while the intro plays, else null
    var pointId = null;    // the newly unlocked card the scientist points at (until the station opens again)
    var party = null;      // the celebration being shown
    function clear(n) {
      while (n.children && n.children.length) { if (n.removeChild) n.removeChild(n.children[0]); else n.children.shift(); }
    }

    function startNow(id) {
      var r = SA.missions.start(id);
      talk = null;   // the start card is done either way: a later E / Enter in the world must never reach it
      if (r && r.ok) closeMenu(); else render();   // busy (another one is running): just refresh, nothing breaks
    }

    function nightNow() { try { return SA.daynight && SA.daynight.instance ? !!SA.daynight.instance().isNight() : true; } catch (e) { return true; } }

    function tapCard(c) {
      if (c.waiting) { say(SA.missionsBoard.ESPERA_NOCHE); return; }   // AS-0371: gentle, no punishment: just a spoken hint, the card stays
      if (c.state === 'next' && D && !SA.missions.active()) { beginTalk(c.id); return; }   // the scientist introduces a new mission (speaking its lines) before ¡Vamos! starts it
      say(c.speak);
      if (c.state === 'locked' || c.state === 'active') return;   // active: its Continuar / Abandonar buttons do the work
      startNow(c.id);                                            // a done card replays at once
    }

    function beginTalk(id) {
      var row = SA.missions.list().filter(function (m) { return m.id === id; })[0];
      talk = D && row ? D.begin(row) : null;
      if (!talk) { startNow(id); return; }
      render();
      sayLine();
    }
    function sayLine() { var v = D.view(talk); if (v) say(v.line.es); }

    function button(text, fn) {
      var b = el('button', BTN, text);
      b.type = 'button';
      b.addEventListener('click', function (e) { if (e && e.stopPropagation) e.stopPropagation(); fn(); });
      return b;
    }

    function cardEl(c, L) {
      var base = 'box-sizing:border-box;display:flex;align-items:center;justify-content:center;border-radius:.8em;' +
        'border:.12em solid #24543a;font:700 1.2rem system-ui,sans-serif;color:#24543a;touch-action:manipulation;overflow:hidden;';
      var node;
      if (c.state === 'active') {
        node = el('div', base + 'width:' + L.availW + 'px;max-width:100%;flex-direction:row;flex-wrap:wrap;gap:.3em .8em;padding:.4em;' +
          'background:#d9f5c9;border-color:#2f9e44;');   // compact: icon, name and state on one line, then the buttons
        node.appendChild(el('div', 'font-size:2.2rem;line-height:1;', c.glyph + ' ' + c.icon));
        node.appendChild(el('div', 'overflow-wrap:anywhere;', c.es));
        node.appendChild(el('div', 'font-size:1.3rem;', SA.missionsBoard.EN_CURSO));
        var row = el('div', 'display:flex;flex-wrap:wrap;gap:12px;justify-content:center;');
        row.appendChild(button('▶️ ' + SA.missionsBoard.CONTINUAR, function () { say(SA.missionsBoard.CONTINUAR); closeMenu(); }));
        row.appendChild(button('✖️ ' + SA.missionsBoard.ABANDONAR, function () { SA.missions.abandon(); render(); }));
        node.appendChild(row);
        node.addEventListener('click', function () { say(c.speak); });
        return node;
      }
      var look = c.state === 'next' ? 'background:#fff3a0;border-color:#e6a700;box-shadow:0 0 14px 4px #ffd43b;cursor:pointer;' +
          (c.id === pointId ? 'box-shadow:0 0 22px 10px #ff922b;border-color:#e8590c;transform:scale(1.06);' : '')
        : c.state === 'locked' ? 'background:#b8b8b8;border-color:#7a7a7a;color:#6b6b6b;filter:grayscale(1);cursor:default;'
        : 'background:#fff8d6;cursor:pointer;';
      node = el('button', base + 'flex-direction:column;gap:.15em;padding:.3em;margin:0;width:' + L.cardW + 'px;height:' + L.cardH + 'px;' + look);
      node.type = 'button';
      node.setAttribute('aria-label', c.es);
      if (c.waiting) node.style.cssText += 'background:#2b3a67;border-color:#7d8fd0;color:#fff;box-shadow:none;';   // AS-0371: waiting for night
      node.appendChild(el('div', 'font-size:1.1rem;line-height:1;', c.waiting ? '🌙' : c.id === pointId && c.state === 'next' ? '👇 ' + c.glyph : c.glyph));
      node.appendChild(el('div', 'font-size:2.6rem;line-height:1.1;', c.state === 'locked' ? String(c.n) : c.icon));
      node.appendChild(el('div', 'font-size:1rem;line-height:1.1;text-align:center;overflow-wrap:anywhere;', c.state === 'locked' ? '' : c.waiting ? SA.missionsBoard.ESPERA_NOCHE : c.es));
      if (c.en) node.appendChild(el('div', 'font-size:.8rem;font-weight:400;', c.waiting ? SA.missionsBoard.ESPERA_NOCHE_EN : c.en));
      node.addEventListener('click', function () { tapCard(c); });
      return node;
    }

    // The scientist's intro: ONE picture card (mission icon, title, one short line) and one big button: ¡Vamos! starts at once.
    // 🔊 replays the line; ✕ goes back to the board. Enter / E press the button too (capture phase, only while the card shows).
    function renderTalk() {
      var v = D.view(talk);
      clear(talkBox);
      talkBox.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:.5em;padding:6px;max-width:100%;';
      talkBox.appendChild(el('div', 'font-size:2.4rem;line-height:1;', '🧑‍🔬'));
      var pic = el('div', 'display:flex;flex-direction:column;align-items:center;gap:.2em;padding:.5em 1em;background:#fff;' +
        'border:.12em solid #24543a;border-radius:.8em;min-width:min(60vw,260px);max-width:100%;text-align:center;');
      pic.appendChild(el('div', 'font-size:4.5rem;line-height:1;', v.icon || v.line.icon));
      pic.appendChild(el('div', 'font-size:1.1rem;overflow-wrap:anywhere;', v.title));
      pic.appendChild(el('div', 'font-size:1.6rem;overflow-wrap:anywhere;', v.line.es));
      if (v.line.en && english()) pic.appendChild(el('div', 'font-size:.9rem;font-weight:400;', v.line.en));
      talkBox.appendChild(pic);
      var row = el('div', 'display:flex;flex-wrap:wrap;gap:12px;justify-content:center;');
      row.appendChild(button('🔊 Otra vez', sayLine));
      row.appendChild(button('✕', function () { talk = null; render(); }));
      row.appendChild(button('▶️ ' + v.label, startTalk));
      talkBox.appendChild(row);
    }
    function startTalk() { if (!talk) return; var id = talk.id; say(D.VAMOS); startNow(id); }

    if (doc.addEventListener) {
      doc.addEventListener('keydown', function (e) {
        if (!talk || !e || (e.key !== 'Enter' && e.key !== 'e' && e.key !== 'E')) return;
        if (SA.station && SA.station.isOpen && !SA.station.isOpen()) { talk = null; return; }   // card not on screen: leave the key to the world
        if (e.preventDefault) e.preventDefault();
        if (e.stopPropagation) e.stopPropagation();
        startTalk();
      }, true);
    }

    // The celebration: once after a mission is finished, the scientist cheers (SFX + short phrase) and points at the new card.
    function showParty(p) {
      party = p;
      pointId = p.unlockedId;
      D.markSeen();
      if (SA.audio && SA.audio.sfx) { try { SA.audio.sfx(p.sfx); } catch (e) { /* silent */ } }
      say(p.lines.join(' '));
      if (root.SAT && root.SAT.track) { try { root.SAT.track('mission.celebrate', { id: p.id }); } catch (e) { /* telemetry never breaks play */ } }
    }

    function renderStrip() {
      clear(strip);
      if (!party) { strip.style.cssText = 'display:none;'; return; }
      strip.style.cssText = 'display:flex;align-items:center;justify-content:center;gap:.4em;padding:.3em .6em;margin-bottom:6px;' +
        'background:#d9f5c9;border:.12em solid #2f9e44;border-radius:.8em;font:700 1.3rem system-ui,sans-serif;';
      strip.appendChild(el('span', 'font-size:2rem;', '🧑‍🔬'));
      strip.appendChild(el('span', 'font-size:2rem;', '🎉'));
      strip.appendChild(el('span', '', party.lines.join(' ')));
    }

    function render(celebrate) {
      if (celebrate) {
        talk = null; party = null; pointId = null;
        var p = D && D.celebration();
        if (p) showParty(p);
      }
      clear(grid);
      clear(current);
      renderStrip();
      if (talk) {
        strip.style.cssText = 'display:none;';
        grid.style.cssText = 'display:none;';
        current.style.cssText = 'display:none;';
        renderTalk();
        return;
      }
      talkBox.style.cssText = 'display:none;';
      var cards = SA.missionsBoard.cards(SA.missions.list(), { english: english(), isNight: nightNow() });
      var running = cards.filter(function (c) { return c.state === 'active'; });
      var tiles = cards.filter(function (c) { return c.state !== 'active'; });
      var s = size(), L = SA.missionsBoard.layout(tiles.length, s.w, s.h);
      // AS-0376: the grid takes the room the station card (max 90vh) has left and scrolls inside it, padded, never past the border
      grid.style.cssText = 'display:flex;flex-wrap:wrap;gap:' + L.gap + 'px;justify-content:center;align-content:flex-start;box-sizing:border-box;' +
        'width:' + L.availW + 'px;max-width:100%;max-height:' + L.maxH + 'px;flex:1 1 auto;min-height:0;overflow-y:auto;overflow-x:hidden;padding:12px;';
      current.style.cssText = running.length ? 'display:flex;flex:0 0 auto;justify-content:center;max-width:100%;padding:6px;box-sizing:border-box;' : 'display:none;';
      running.forEach(function (c) { current.appendChild(cardEl(c, L)); });
      tiles.forEach(function (c) { grid.appendChild(cardEl(c, L)); });
    }

    // Hook for the intro conversation (AS-0142): open the board, point at the next card and run its intro card; ¡Vamos! starts it.
    SA.missionsBoard.pointAndStartFirst = function () {
      if (SA.missions.active()) return { ok: false, reason: 'busy' };
      var next = SA.missions.next();
      if (!next) return { ok: false, reason: 'none' };
      if (SA.station && SA.station.open) SA.station.open('intro');
      pointId = next.id;
      beginTalk(next.id);
      return { ok: true, id: next.id };
    };

    render(false);
    if (SA.station && SA.station.onOpen) SA.station.onOpen(function (source) {
      if (source === 'badges') {   // the Insignias card (ui/badges-board-view.js, AS-0239) owns the room: hide this one, keep any celebration for next time
        talk = null; strip.style.cssText = 'display:none;'; talkBox.style.cssText = 'display:none;'; grid.style.cssText = 'display:none;'; current.style.cssText = 'display:none;';
        return;
      }
      if (o.setTitle) o.setTitle('Misiones');   // the small title on the ✕ row (AS-0444)
      render(true);
    });
    if (SA.station && SA.station.onClose) SA.station.onClose(function () { talk = null; });   // closing the station (Esc, ✕, start) drops the start card
    return { render: function () { render(false); }, element: grid, current: current };
  }

  SA.missionsBoardView = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
