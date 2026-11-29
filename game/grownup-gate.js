/* SA.grownupGate: the pure logic behind the "Para grandes 🔒" station poster (AS-0441; no THREE, no DOM; node:vm tested).
 * The poster opens a panel with feedback, reset progress, the difficulty pin and graphics quality. A small child must not reach reset by
 * accident, so the panel only opens after a press-and-hold of about 2 s (the same gesture the old ⚙️ drawer used). Time is passed in
 * (ms), never read here, so the gate is deterministic.
 *
 *   SA.grownupGate.HOLD_MS                       2000
 *   SA.grownupGate.create(o?) -> gate            o.holdMs overrides the hold length
 *     gate.press(now)          start a hold (ignored while holding or once open)
 *     gate.release(now)        let go: before the time is up the hold restarts from nothing (never opens)
 *     gate.progress(now)       0..1 of the hold done so far (1 once open, 0 when not holding)
 *     gate.update(now)         true exactly once: the moment the hold is long enough (the gate is then open)
 *     gate.isHolding() / gate.isOpen() / gate.reset()   reset() locks it again (the panel closed)
 *   SA.grownupGate.TITLE / ICON                  { es: 'Para grandes' } / '🔒'
 *   SA.grownupGate.DIFFICULTIES / QUALITIES      [{ id, icon, es }] in SA.settings order: the choices the panel shows (ids match SA.settings)
 */
(function (root) {
  'use strict';
  var SA = root.SA = root.SA || {};
  var HOLD_MS = 2000;

  var DIFFICULTIES = [{ id: 'auto', icon: '🤖', es: 'Auto' }, { id: 'beginner', icon: '🌱', es: 'Fácil' },
    { id: 'intermediate', icon: '🌿', es: 'Medio' }, { id: 'challenge', icon: '🌳', es: 'Reto' }];
  var QUALITIES = [{ id: 'auto', icon: '🤖', es: 'Auto' }, { id: 'low', icon: '🐢', es: 'Bajo' },
    { id: 'medium', icon: '🐇', es: 'Medio' }, { id: 'high', icon: '🚀', es: 'Alto' }];

  function finite(n) { return typeof n === 'number' && isFinite(n); }

  function create(o) {
    var holdMs = o && finite(o.holdMs) && o.holdMs > 0 ? o.holdMs : HOLD_MS;
    var start = null, open = false;

    function press(now) {
      if (open || start !== null || !finite(now)) return false;
      start = now;
      return true;
    }
    function release() { start = null; }
    function progress(now) {
      if (open) return 1;
      if (start === null || !finite(now)) return 0;
      return Math.max(0, Math.min(1, (now - start) / holdMs));
    }
    function update(now) {
      if (open || start === null || progress(now) < 1) return false;
      open = true; start = null;
      return true;
    }
    function reset() { start = null; open = false; }
    return { press: press, release: release, progress: progress, update: update, reset: reset,
      isHolding: function () { return start !== null; }, isOpen: function () { return open; }, holdMs: holdMs };
  }

  SA.grownupGate = { HOLD_MS: HOLD_MS, create: create, TITLE: { es: 'Para grandes' }, ICON: '🔒', DIFFICULTIES: DIFFICULTIES, QUALITIES: QUALITIES };
})(typeof window !== 'undefined' ? window : globalThis);
