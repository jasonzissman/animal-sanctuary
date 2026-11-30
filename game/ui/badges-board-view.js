/* SA.badgesBoardView.create(doc, o) -> { render(), element }: the "Insignias" card inside the station menu (DOM only; AS-0239).
 *   o.body   the station menu's room (SA.stationMenuView.create(...).body). No-op without it or a DOM.
 * Shown only when the station opened with source 'badges' (the Insignias board on the front wall: E / Enter or a tap). Each badge is
 * one row: icon + short Spanish name + a progress bar + 'n/m' (✅ when earned, grey while not started); the grid wraps and scrolls
 * (overflow-y:auto) inside the card, which holds only the title and the rows. Tapping a row says its name and goal ('Chef del
 * santuario. Alimenta 5 animales', via SA.audio.say). Rows come from SA.badgesBoard.rows(); the missions view hides itself for this
 * source (ui/missions-board-view.js).
 */
(function (root) {
  'use strict';
  var SA = root.SA;

  function create(doc, o) {
    var none = { render: function () {}, element: null };
    o = o || {};
    if (!doc || typeof doc.createElement !== 'function' || !o.body || !SA.badgesBoard || !SA.station || !SA.station.onOpen) return none;
    function el(tag, css, text) {
      var e = doc.createElement(tag);
      if (css) e.style.cssText = css;
      if (text !== undefined) e.textContent = text;
      return e;
    }
    function english() { try { return !!(SA.settings && SA.settings.get().english); } catch (e) { return false; } }
    // AS-0648: a tap speaks the row's vocab keys (badge name, then goal) one after another
    function speak(keys) { try { if (SA.nameVoice) SA.nameVoice.speak(keys, SA.audio); } catch (e) { /* sound never breaks play */ } }

    var panel = el('div', 'display:none;');
    o.body.appendChild(panel);
    function clear() { while (panel.children && panel.children.length) { if (panel.removeChild) panel.removeChild(panel.children[0]); else panel.children.shift(); } }

    function rowEl(r) {
      var grey = r.locked, bg = r.earned ? '#d9f5c9' : (grey ? '#e4e4e4' : '#fff'), bd = r.earned ? '#2f9e44' : (grey ? '#9a9a9a' : '#24543a');
      var row = el('div', 'box-sizing:border-box;display:flex;align-items:center;gap:.5em;min-width:min(42vw,220px);min-height:64px;padding:.2em .6em;' +
        'border-radius:.8em;border:.12em solid ' + bd + ';background:' + bg + ';font:700 1.2rem system-ui,sans-serif;color:' + (grey ? '#777' : '#24543a') + ';' +
        'cursor:pointer;touch-action:manipulation;');
      var ic = el('span', 'font-size:2.2rem;line-height:1;' + (grey ? 'filter:grayscale(1);opacity:.6;' : ''), r.icon);
      if (SA.icons && SA.icons.isDrawn(r.icon)) SA.icons.set(ic, r.icon);   // AS-0461: a drawn icon (las pinzas) is an inline SVG
      row.appendChild(ic);
      var mid = el('span', 'flex:1;display:flex;flex-direction:column;gap:4px;min-width:0;');
      mid.appendChild(el('span', 'overflow-wrap:anywhere;', r.name));
      var bar = el('span', 'display:block;height:10px;border-radius:5px;background:' + (grey ? '#cfcfcf' : '#d6e4da') + ';overflow:hidden;');
      bar.appendChild(el('span', 'display:block;height:100%;width:' + Math.round(r.fraction * 100) + '%;background:' + (r.earned ? '#2f9e44' : (grey ? '#9a9a9a' : '#f0a020')) + ';'));
      mid.appendChild(bar);
      row.appendChild(mid);
      row.appendChild(el('span', 'font-size:1.4rem;', r.text));
      row.addEventListener('click', function (e) { if (e && e.stopPropagation) e.stopPropagation(); speak(r.keys); });
      return row;
    }

    function render() {
      clear();
      var en = english(), list = SA.badgesBoard.rows({ english: en }), s = SA.badgesBoard.summary(list);
      var w = root.innerWidth || 800, h = root.innerHeight || 600;
      panel.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:6px;max-width:min(92vw,720px);';
      if (o.setTitle) o.setTitle(en ? SA.badgesBoard.TITLE_EN : SA.badgesBoard.TITLE);   // the small title on the ✕ row (AS-0444)
      panel.appendChild(el('div', 'font:700 1.6rem system-ui,sans-serif;', '🏅 ' + s.earned + '/' + s.total));
      var grid = el('div', 'display:flex;flex-wrap:wrap;gap:8px;justify-content:center;align-content:flex-start;box-sizing:border-box;width:100%;' +
        'max-height:' + Math.max(160, Math.round(h * 0.55)) + 'px;overflow-y:auto;padding:6px;max-width:' + Math.round(w * 0.92) + 'px;');
      list.forEach(function (r) { grid.appendChild(rowEl(r)); });
      panel.appendChild(grid);
    }

    SA.station.onOpen(function (source) {
      if (source === 'badges') render(); else panel.style.cssText = 'display:none;';
    });
    if (SA.station.onClose) SA.station.onClose(function () { panel.style.cssText = 'display:none;'; });
    return { render: render, element: panel };
  }

  SA.badgesBoardView = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
