/* SA.careCardView: draws the ONE merged care card (SA.careCard, AS-0711). Harmless without a DOM.
 *
 *   SA.careCardView.create(doc, { replay?, model? }) -> { el, refresh(), place() }
 *       A fully OPAQUE, high-contrast box (no alpha anywhere) placed at SA.hud.layout(viewport).careCard (top centre, or bottom centre when the
 *       animal is up there). Row 1: tool icon + short line + 🔊 (the whole card is the Replay button). Row 2: the part word ("🐾 las patas") and,
 *       for a multi-tap task, a wide horizontal progress bar (>= 60% of the card) with the goal icon at its full end: each right tap fills
 *       its share with a quick eased fill and a sparkle at the edge; the last one fills to full and flashes (reduced motion: instant, no flash). Never over the hotbar, snapshot or stars (SA.hud).
 *   SA.careCardView.CARD_BG   the card's background colour (opaque; tests check it)
 */
(function (root) {
  'use strict';
  var SA = root.SA = root.SA || {};
  var CARD_BG = '#fffbe6', INK = '#24543a', GOLD = '#ffc933', DONE = '#3fae6b';
  var FILL_MS = 260;      // one step fills in about a quarter of a second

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
    var row2 = el('div', 'display:none;align-items:center;gap:.4em;min-width:0;');
    var part = el('span', 'flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:.85em;', '');
    // AS-0694: the progress bar: one wide rounded track (>= 60% of the card) that fills left to right, a sparkle at the fill edge, and the goal icon at the full end.
    var bar = el('span', 'flex:1 0 60%;position:relative;height:1em;display:none;');
    var track = el('span', 'position:absolute;left:0;right:0;top:0;bottom:0;overflow:hidden;border-radius:1em;background:#fff;border:.1em solid ' + INK + ';');
    var fill = el('span', 'position:absolute;left:0;top:0;bottom:0;width:0%;border-radius:1em;background:' + GOLD + ';');
    var spark = el('span', 'position:absolute;top:50%;left:0;width:0;height:0;pointer-events:none;');
    var sparkIcon = el('span', 'position:absolute;left:-.55em;top:-.55em;font-size:1.1em;line-height:1;opacity:0;', '✨');
    var goal = el('span', 'flex:none;font-size:1.2em;line-height:1;', '✨');
    track.appendChild(fill); spark.appendChild(sparkIcon); bar.appendChild(track); bar.appendChild(spark);
    row2.appendChild(part); row2.appendChild(bar); row2.appendChild(goal);
    card.appendChild(row1); card.appendChild(row2);
    doc.body.appendChild(card);
    card.addEventListener('click', function () { if (o.replay) o.replay(); });

    var rect = null, shownFilled = 0, shownTotal = 0, hasBar = false;
    function reduced() {
      if (typeof o.reducedMotion === 'function') return !!o.reducedMotion();
      try { return typeof root.matchMedia === 'function' && !!root.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; }
    }
    function setIcon(e, s) { if (SA.icons) SA.icons.set(e, s); else e.textContent = s; }

    function fitText(t) {
      if (!rect) return;
      var maxFont = Math.max(10, rect.height * (row2.style.display === 'none' ? 0.46 : hasBar ? 0.30 : 0.34));
      var f = maxFont, avail = Math.max(40, rect.width - 24);                // minus the box's padding and border
      if (SA.textFit) while (f > 9 && SA.textFit.width(t, f) + f * (1.5 + 0.35 + 1 + 0.7) > avail) f -= 1;   // icon, speaker and gaps are em of the same font
      card.style.fontSize = Math.round(f) + 'px';
    }

    function anim(e, frames, ms) { if (typeof e.animate === 'function') { try { e.animate(frames, { duration: ms, easing: 'ease-out' }); } catch (x) { /* cosmetic */ } } }

    // The fill is the share of taps done: an eased width transition, a sparkle popping at the fill edge, and on the last step a flash
    // (the celebration follows). Reduced motion: the width jumps and nothing moves. A new task (fewer taps than shown) starts empty at once.
    function updateBar(total, filled, icon) {
      var fresh = total !== shownTotal || filled < shownFilled, still = reduced();
      var pct = Math.round(100 * Math.min(filled, total) / total);
      setIcon(goal, icon);
      fill.style.transition = fresh || still ? 'none' : 'width ' + FILL_MS + 'ms cubic-bezier(.2,.9,.3,1.15)';
      fill.style.width = pct + '%';
      fill.style.background = filled >= total ? DONE : GOLD;
      track.style.borderColor = INK;
      if (fresh && typeof fill.offsetWidth === 'number') fill.offsetWidth;     // commit the instant reset before the next transition
      if (!fresh && filled > shownFilled) {
        spark.style.left = pct + '%';
        if (!still) {
          anim(sparkIcon, [{ opacity: 1, transform: 'scale(.4)' }, { opacity: 1, transform: 'scale(1.7)' }, { opacity: 0, transform: 'scale(1)' }], 420);
          anim(bar, [{ transform: 'scaleY(1)' }, { transform: 'scaleY(1.35)' }, { transform: 'scaleY(1)' }], 260);
          if (filled >= total) {
            anim(fill, [{ background: DONE }, { background: '#fff' }, { background: DONE }, { background: '#fff' }, { background: DONE }], 520);
            anim(goal, [{ transform: 'scale(1)' }, { transform: 'scale(1.7)' }, { transform: 'scale(1)' }], 520);
          }
        }
      }
      shownTotal = total; shownFilled = filled;
      bar.setAttribute('data-sa-filled', filled + '/' + total);
    }

    function refresh() {
      var s = model.state();
      if (!s) { card.style.display = 'none'; shownTotal = 0; shownFilled = 0; return; }
      if (!rect) place();
      setIcon(icon, s.icon);
      text.textContent = s.text;
      hasBar = s.total > 1;
      row2.style.display = s.part || hasBar ? 'flex' : 'none';
      part.style.display = s.part ? '' : 'none';
      var narrow = hasBar && rect && rect.width < 300;      // a narrow phone card: the word gets the room, not its paw icon
      part.textContent = s.part ? (narrow ? '' : s.part.icon + ' ') + s.part.es : '';
      bar.style.display = hasBar ? 'block' : 'none';
      goal.style.display = hasBar ? '' : 'none';
      if (hasBar) updateBar(s.total, s.filled, s.goal || '✨');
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
