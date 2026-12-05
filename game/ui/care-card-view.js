/* SA.careCardView: draws the ONE merged care card (SA.careCard, AS-0711). Harmless without a DOM.
 *
 *   SA.careCardView.create(doc, { replay?, model? }) -> { el, refresh(), place() }
 *       A fully OPAQUE, high-contrast box (no alpha anywhere) placed at SA.hud.layout(viewport).careCard (top centre, or bottom centre when the
 *       animal is up there). Row 1: tool icon + short line + 🔊 (the whole card is the Replay button). Row 2: the part word ("🐾 las patas") and,
 *       for a multi-tap task, a horizontal progress bar of segments that fill with a pop. Never over the hotbar, snapshot or stars (SA.hud).
 *   SA.careCardView.CARD_BG   the card's background colour (opaque; tests check it)
 */
(function (root) {
  'use strict';
  var SA = root.SA = root.SA || {};
  var CARD_BG = '#fffbe6', INK = '#24543a';

  function create(doc, o) {
    o = o || {};
    if (!doc || typeof doc.createElement !== 'function' || !doc.body) return { el: null, refresh: function () {}, place: function () {} };
    var model = o.model || SA.careCard.shared;
    function el(tag, css, text) { var e = doc.createElement(tag); if (css) e.style.cssText = css; if (text !== undefined) e.textContent = text; return e; }

    var card = el('div', 'position:fixed;box-sizing:border-box;z-index:5;display:none;flex-direction:column;justify-content:center;gap:.15em;' +
      'padding:.12em .45em;background:' + CARD_BG + ';color:' + INK + ';border:.1em solid ' + INK + ';border-radius:.7em;cursor:pointer;opacity:1;' +
      'box-shadow:0 .1em .4em rgba(0,0,0,.3);font:700 20px/1.1 system-ui,sans-serif;touch-action:manipulation;overflow:hidden;');
    card.style.display = 'none';
    card.setAttribute('data-sa-care-card', '1');
    card.setAttribute('data-sa-message', '1');
    card.setAttribute('role', 'button');
    card.setAttribute('aria-label', 'Otra vez');
    card.setAttribute('aria-live', 'polite');
    var row1 = el('div', 'display:flex;align-items:center;gap:.35em;min-width:0;');
    var icon = el('span', 'flex:none;font-size:1.5em;line-height:1;', '✋');
    var text = el('span', 'flex:1;min-width:0;white-space:nowrap;overflow:hidden;');
    var speaker = el('span', 'flex:none;font-size:1em;line-height:1;', '🔊');
    speaker.setAttribute('aria-hidden', 'true');
    row1.appendChild(icon); row1.appendChild(text); row1.appendChild(speaker);
    var row2 = el('div', 'display:none;align-items:center;gap:.5em;min-width:0;');
    var part = el('span', 'flex:none;white-space:nowrap;font-size:.85em;', '');
    var bar = el('span', 'flex:1;min-width:2.5em;height:.8em;display:none;gap:.12em;');
    row2.appendChild(part); row2.appendChild(bar);
    card.appendChild(row1); card.appendChild(row2);
    doc.body.appendChild(card);
    card.addEventListener('click', function () { if (o.replay) o.replay(); });

    var rect = null, shownFilled = 0, shownTotal = 0;
    function setIcon(e, s) { if (SA.icons) SA.icons.set(e, s); else e.textContent = s; }

    function fitText(t) {
      if (!rect) return;
      var maxFont = Math.max(10, rect.height * (row2.style.display === 'none' ? 0.46 : 0.34));
      var f = maxFont, avail = Math.max(40, rect.width - 24);                // minus the box's padding and border
      if (SA.textFit) while (f > 9 && SA.textFit.width(t, f) + f * (1.5 + 0.35 + 1 + 0.7) > avail) f -= 1;   // icon, speaker and gaps are em of the same font
      card.style.fontSize = Math.round(f) + 'px';
    }

    function buildBar(total, filled) {
      if (total !== shownTotal) {
        bar.textContent = '';
        for (var i = 0; i < total; i++) {
          bar.appendChild(el('span', 'flex:1;border-radius:.4em;border:.08em solid ' + INK + ';background:#fff;transition:background .25s;'));
        }
        shownTotal = total; shownFilled = 0;
      }
      for (var k = 0; k < bar.children.length; k++) {
        var seg = bar.children[k], on = k < filled;
        seg.style.background = on ? '#ffd23f' : '#fff';
        if (on && k >= shownFilled && typeof seg.animate === 'function') {
          seg.animate([{ transform: 'scaleY(1)' }, { transform: 'scaleY(1.9)' }, { transform: 'scaleY(1)' }], { duration: 380, easing: 'ease-out' });
        }
      }
      shownFilled = filled;
    }

    function refresh() {
      var s = model.state();
      if (!s) { card.style.display = 'none'; shownTotal = 0; return; }
      setIcon(icon, s.icon);
      text.textContent = s.text;
      var hasBar = s.total > 1;
      row2.style.display = s.part || hasBar ? 'flex' : 'none';
      part.style.display = s.part ? '' : 'none';
      part.textContent = s.part ? s.part.icon + ' ' + s.part.es : '';
      bar.style.display = hasBar ? 'flex' : 'none';
      if (hasBar) buildBar(s.total, s.filled);
      card.style.display = 'flex';
      place();
      fitText(s.text);
    }

    function place() {
      if (!SA.hud) return;
      var d = doc.documentElement || {}, vp = { width: root.innerWidth || d.clientWidth || 1280, height: root.innerHeight || d.clientHeight || 800 };
      rect = SA.hud.layout(vp).careCard;
      if (!rect) return;
      var st = card.style;
      st.left = rect.left + 'px'; st.top = rect.top + 'px'; st.width = rect.width + 'px'; st.height = rect.height + 'px';
    }

    model.onChange(refresh);
    if (SA.hudAvoid) SA.hudAvoid.onChange(function () { if (model.active()) refresh(); });      // the animal moved on screen: top <-> bottom
    if (typeof root.addEventListener === 'function') root.addEventListener('resize', function () { if (model.active()) refresh(); });
    return { el: card, refresh: refresh, place: place };
  }

  SA.careCardView = { CARD_BG: CARD_BG, create: create };
})(typeof window !== 'undefined' ? window : globalThis);
