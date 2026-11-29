/* SA.raceCountView.create({ doc, race?, rig? }) -> { update(dt), shown() }: the big 3 · 2 · 1 · ¡Ya! numeral of Mission 10's race countdown (AS-0360).
 * It mirrors SA.missionRace.view().race.count (the beat the pure SA.racePace machine is on, in step with the spoken word and the pop SFX), so it is
 * never ahead of or behind the audio. One huge, outlined numeral just above the screen centre (a full-screen click-through layer); it pops in on every new beat, ignores taps
 * (pointer-events: none), and hides when the race starts (¡Ya! holds a moment, see SA.racePace.YA_HOLD), is won, restarts or the mission is
 * abandoned (view() / race is null). No text beyond the numerals and ¡Ya!; nothing here can fail or punish. A no-op without a DOM.
 *   race  object with view() (default SA.missionRace)
 */
(function (root) {
  'use strict';
  var SA = root.SA, POP_S = 0.35;

  // A full-screen click-through layer (inset:0, no numeric offsets: SA.hud owns every placed element) that centres the numeral a little above the middle.
  var CSS = 'position:fixed;inset:0;z-index:4;display:none;align-items:center;justify-content:center;margin:0;padding:0 0 18vh;box-sizing:border-box;' +
    'pointer-events:none;user-select:none;';
  var GLYPH_CSS = 'display:block;font:900 min(34vmin,260px)/1 "Trebuchet MS",system-ui,sans-serif;color:#ffd94a;' +
    '-webkit-text-stroke:.04em #24543a;text-shadow:0 .04em 0 #24543a,0 .1em .25em rgba(0,0,0,.4);white-space:nowrap;';

  // The pop: a quick overshoot from small to 1 (pure; t = seconds since the beat began).
  function scaleAt(t) {
    var p = Math.min(1, Math.max(0, t / POP_S));
    return p >= 1 ? 1 : 0.3 + 0.7 * p + 0.4 * Math.sin(p * Math.PI);
  }

  function create(o) {
    o = o || {};
    var doc = o.doc;
    if (!doc || typeof doc.createElement !== 'function' || !doc.body) return { update: function () {}, shown: function () { return null; } };
    var el = doc.createElement('div'), num = doc.createElement('span'), key = null, age = 0;
    el.setAttribute('aria-hidden', 'true');
    el.style.cssText = CSS;
    num.style.cssText = GLYPH_CSS;
    el.appendChild(num);
    doc.body.appendChild(el);

    function view() { var r = o.race || SA.missionRace; return r && r.view ? r.view() : null; }
    function hide() { if (key !== null) { el.style.display = 'none'; key = null; } }

    return {
      update: function (dt) {
        var v = null, k = null;
        try { v = view(); k = v && v.race ? v.race.count || null : null; } catch (e) { k = null; }
        var glyph = k && SA.racePace ? SA.racePace.numeral(k) : null;
        if (!glyph) { hide(); return; }
        if (k !== key) { key = k; age = 0; num.textContent = glyph; el.style.display = 'flex'; }
        else age += Math.max(0, dt || 0);
        num.style.transform = 'scale(' + scaleAt(age).toFixed(3) + ')';
      },
      shown: function () { return key; },
    };
  }

  SA.raceCountView = { create: create, scaleAt: scaleAt };
})(typeof window !== 'undefined' ? window : globalThis);
