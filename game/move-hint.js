/* SA.moveHint (AS-0639): pure logic for the first-seconds "how to walk" hint. No THREE, no DOM; unit-tested in node:vm.
 *
 *   SA.moveHint.create({ maxSeconds? }) -> h
 *   h.update(dt, { pos? }) -> { visible, phase, t }
 *        Call once per frame. The hint is visible from the start until the FIRST movement: a walking key (h.onKey), the touch
 *        joystick / a drag (h.noteMove), or the player's position changing by more than MOVE metres. After that it never comes
 *        back this session. It also gives up by itself after MAX_S visible seconds so it can never nag a kid who is just looking.
 *        phase = 0..3 which arrow (up, left, down, right) lights now; it cycles every STEP_S seconds (the view animates with it).
 *   h.onKey(e)     a keydown event (or { key }): returns true when it is a walking key (WASD / arrows) and so ends the hint
 *   h.noteMove()   the joystick or any other walking input moved the player
 *   h.moved() / h.visible()   plain state
 *   SA.moveHint.isMoveKey(key)
 * Never punishes or blocks: it is a picture only (no text), and it does not pause or gate anything.
 */
(function (root) {
  'use strict';
  var SA = root.SA = root.SA || {};
  var MOVE = 0.35, MAX_S = 60, STEP_S = 0.5;
  var KEYS = { w: 1, a: 1, s: 1, d: 1, arrowup: 1, arrowdown: 1, arrowleft: 1, arrowright: 1 };

  function finite(v, d) { return typeof v === 'number' && isFinite(v) ? v : d; }
  function isMoveKey(key) { return typeof key === 'string' && KEYS[key.toLowerCase()] === 1; }

  function create(o) {
    var max = finite(o && o.maxSeconds, MAX_S), t = 0, done = false, start = null;
    function stop() { done = true; }
    return {
      onKey: function (e) {
        if (e && (e.ctrlKey || e.metaKey || e.altKey)) return false;
        if (!isMoveKey(e && e.key)) return false;
        stop();
        return true;
      },
      noteMove: stop,
      update: function (dt, st) {
        var p = st && st.pos;
        if (!done && p && isFinite(p.x) && isFinite(p.z)) {
          if (!start) start = { x: p.x, z: p.z };
          else if (Math.hypot(p.x - start.x, p.z - start.z) > MOVE) stop();
        }
        if (!done) { t += Math.max(0, finite(dt, 0)); if (t >= max) stop(); }
        return { visible: !done, phase: Math.floor(t / STEP_S) % 4, t: t };
      },
      moved: function () { return done; },
      visible: function () { return !done; }
    };
  }

  SA.moveHint = { MOVE: MOVE, MAX_S: MAX_S, STEP_S: STEP_S, isMoveKey: isMoveKey, create: create };
})(typeof window !== 'undefined' ? window : globalThis);
