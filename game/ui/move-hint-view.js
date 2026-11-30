/* SA.moveHintView.create(doc, win, o) -> { update(dt, pos), element, hint }: the first-seconds "how to walk" picture (AS-0639; DOM only).
 *   Mouse / keyboard: four big keycaps (▲ ◀ ▼ ▶) with "WASD" on a small tag; the keys light one after another (SA.moveHint.phase).
 *   Touch (SA.touch): a big 👆 that drifts in a cross over four arrows, pointing at the joystick that appears on the first touch.
 *   It shows at the start and disappears for good after the first movement (a walking key, the joystick or the player's position
 *   changing; logic in SA.moveHint, game/move-hint.js). Click-through (pointer-events:none), below the greeting card, no words.
 *   o.paused() optional: hide while a card / board is open. Respects prefers-reduced-motion (no animation, all keys lit softly).
 * No-op without a DOM.
 */
(function (root) {
  'use strict';
  var SA = root.SA;

  var KEY = 'display:grid;place-items:center;box-sizing:border-box;width:64px;height:64px;border-radius:.4em;border:.1em solid #24543a;' +
    'background:rgba(255,248,214,.95);color:#24543a;font:700 2rem system-ui,sans-serif;box-shadow:0 .15em 0 #24543a;transition:transform .15s,background .15s;';
  var LIT = 'background:#ff9f1c;transform:translateY(.12em);box-shadow:0 .03em 0 #24543a;';
  var ARROWS = ['▲', '◀', '▼', '▶'];   // phase order: up, left, down, right
  var CELL = [[1, 0], [0, 1], [1, 1], [2, 1]];   // [col, row] of each arrow in the 3x2 grid (inverted T, like a keyboard)

  function create(doc, win, o) {
    var none = { update: function () {}, element: null, hint: null };
    if (!doc || typeof doc.createElement !== 'function' || !doc.body || !SA.moveHint) return none;
    o = o || {};
    var hint = SA.moveHint.create(o.logic || {});
    var touch = SA.touch ? SA.touch.get(win) : null;
    var reduced = false;
    try { reduced = !!(win && typeof win.matchMedia === 'function' && win.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { reduced = false; }

    var wrap = doc.createElement('div');
    wrap.setAttribute('aria-hidden', 'true');
    // A full-screen click-through layer (no numeric offsets; the box sits left of the avatar, above the hotbar and the touch buttons' rows).
    wrap.style.cssText = 'position:fixed;inset:0;z-index:5;display:flex;flex-direction:column;align-items:flex-start;justify-content:flex-end;' +
      'box-sizing:border-box;padding:0 0 max(150px,20vh) max(12px,calc(22vw - 102px));pointer-events:none;';
    doc.body.appendChild(wrap);
    var box = doc.createElement('div');
    box.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:.4em;';
    wrap.appendChild(box);

    var grid = doc.createElement('div');
    grid.style.cssText = 'position:relative;display:grid;grid-template-columns:repeat(3,64px);grid-template-rows:repeat(2,64px);gap:6px;';
    box.appendChild(grid);
    var caps = ARROWS.map(function (a, i) {
      var k = doc.createElement('div');
      k.style.cssText = KEY + 'grid-column:' + (CELL[i][0] + 1) + ';grid-row:' + (CELL[i][1] + 1) + ';';
      k.textContent = a;
      grid.appendChild(k);
      return k;
    });
    var tag = doc.createElement('div');
    tag.style.cssText = 'font:700 1.1rem system-ui,sans-serif;color:#fff;background:rgba(36,84,58,.85);border-radius:1em;padding:0 .8em;line-height:1.5;';
    tag.textContent = 'WASD';
    box.appendChild(tag);
    // The touch picture: a fingertip that drifts around the four arrows.
    var finger = doc.createElement('div');
    finger.style.cssText = 'position:absolute;left:50%;top:50%;font-size:3.2rem;line-height:1;transform:translate(-50%,-50%);transition:transform .45s ease-in-out;';
    finger.textContent = '👆';
    grid.appendChild(finger);
    var FINGER = ['translate(-50%,-130%)', 'translate(-150%,-50%)', 'translate(-50%,30%)', 'translate(50%,-50%)'];

    var shown = null, lastPhase = -1, lastTouch = null;
    function show(on) { if (on !== shown) { shown = on; wrap.style.display = on ? 'flex' : 'none'; } }

    function paint(phase, isTouch) {
      if (isTouch !== lastTouch) {
        lastTouch = isTouch;
        tag.style.display = isTouch ? 'none' : 'block';
        finger.style.display = isTouch ? 'block' : 'none';
        caps.forEach(function (k) { k.style.opacity = isTouch ? '0.55' : '1'; });
      }
      if (phase === lastPhase) return;
      lastPhase = phase;
      caps.forEach(function (k, i) { k.style.cssText = KEY + 'grid-column:' + (CELL[i][0] + 1) + ';grid-row:' + (CELL[i][1] + 1) + ';' +
        'opacity:' + (isTouch ? '0.55' : '1') + ';' + (i === phase && !reduced ? LIT : ''); });
      if (isTouch && !reduced) finger.style.transform = FINGER[phase];
    }

    // A walking key ends the hint for good (capture phase, so a card that swallows the key still counts as the first move).
    if (win && win.addEventListener) win.addEventListener('keydown', function (e) { hint.onKey(e); show(hint.visible()); }, true);
    if (touch && touch.onChange) touch.onChange(function () { lastPhase = -1; });

    return {
      element: wrap,
      hint: hint,
      update: function (dt, pos) {
        var paused = false;
        try { paused = !!(o.paused && o.paused()); } catch (e) { paused = false; }
        var r = hint.update(dt, { pos: pos });
        show(r.visible && !paused);
        if (r.visible) paint(r.phase, !!(touch && touch.is()));
      }
    };
  }

  SA.moveHintView = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
