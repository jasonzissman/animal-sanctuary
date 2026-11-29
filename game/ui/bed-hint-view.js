/* SA.bedHint.create(doc, spaceUse, { clock?, now? }) -> { update(), element, text() }: the Use hint near the station bed (AS-0381).
 * While the bed is the SA.spaceUse target a small chip shows in the HUD's transient strip ('bedHint', SA.hud): "🛏️ Dormir" at dusk or night, "🛏️ Dormir 🌙" dimmed by day
 * (SA.bed.hint). When the kid uses the bed by day (SA.bed.notNow) the chip shows "Es de día. Duerme por la noche 🌙" for ~2.5 s with a
 * small bounce. Nothing else is drawn: no panel, no button (touch players already get the big use button). Call update() every frame.
 * DOM only, harmless without one. The wording and the rules live in game/bed.js.
 */
(function (root) {
  'use strict';
  var SA = root.SA;

  var SAY_MS = 2500;

  function create(doc, spaceUse, o) {
    o = o || {};
    var none = { update: function () {}, element: null, text: function () { return ''; } };
    if (!doc || typeof doc.createElement !== 'function' || !doc.body || !SA.bed || !spaceUse || typeof spaceUse.target !== 'function') return none;
    function now() { return o.now ? o.now() : Date.now(); }
    function phase() { var c = o.clock || (SA.daynight && SA.daynight.instance && SA.daynight.instance()); return c ? c.phase() : 'day'; }
    var chip = doc.createElement('div'), shown = null, text = '', dim = false, sayUntil = 0;
    chip.setAttribute('aria-live', 'polite');
    // The rect comes from SA.hud ('bedHint', the transient strip); SA.textFit shrinks the font so the line never overflows the chip (AS-0401).
    chip.style.cssText = 'position:fixed;z-index:4;display:none;box-sizing:border-box;border-radius:1em;background:rgba(255,248,214,.96);'
      + 'border:.1em solid #24543a;color:#24543a;font:700 1.2rem system-ui,sans-serif;text-align:center;overflow:hidden;pointer-events:none;'
      + 'box-shadow:0 .1em .4em rgba(0,0,0,.3);';
    doc.body.appendChild(chip);
    var rect = null;
    function fit() {
      if (rect && text && SA.textFit) SA.textFit.place(chip, rect, { text: text, maxFont: rect.height * 0.5, padEm: 0.8, borderEm: 0.1, gapEm: 0.4 });
    }
    function setText(s) { text = s; chip.textContent = s; fit(); }
    if (SA.hudPlace) SA.hudPlace.register('bedHint', chip, { onPlace: function (r) { rect = r; fit(); } });
    SA.bed.onNotNow(function (ans) {
      sayUntil = now() + SAY_MS;
      setText(ans.text);
      if (typeof chip.animate === 'function') { try { chip.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(-14px)' }, { transform: 'translateY(0)' }], { duration: 380, easing: 'ease-out' }); } catch (e) { /* the bounce is optional */ } }
    });

    function update() {
      var t = spaceUse.target();
      var want = SA.bed.isBedTarget(t);
      if (want) {
        var h = SA.bed.hint(phase());
        if (now() >= sayUntil && h.label !== text) setText(h.label);
        var d = h.dim && now() >= sayUntil;
        if (d !== dim || !shown) { dim = d; chip.style.opacity = d ? '0.6' : '1'; }
      }
      if (want !== shown) {
        shown = want; chip.style.display = want ? 'block' : 'none';
        if (!want) { text = ''; sayUntil = 0; }
        if (SA.hudPlace) SA.hudPlace.refresh();
      }
    }
    return { update: update, element: chip, text: function () { return text; } };
  }

  SA.bedHint = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
