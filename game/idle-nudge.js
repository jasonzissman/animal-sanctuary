/* SA.idleNudge (AS-0624): pure idle tracking for the gentle "next goal" nudge and for the session.end context. No THREE, no DOM.
 *
 *   SA.idleNudge.create({ after? }) -> n          after = seconds of no input before the nudge (default AFTER = 20)
 *   n.input()                 any key / tap / click / wheel: idle restarts and the pulse stops at once
 *   n.update(dt, { pos?, busy? })
 *                             call once per frame. pos {x,z} moving counts as input; busy (a board / card is open) holds the nudge,
 *                             and opening or closing one counts as input, so closing a card never fires the nudge straight away.
 *                             Returns { pulse, t }: pulse is true for ONE short pulse (PULSE_S seconds) per idle stretch, t = seconds into it.
 *   n.idleSeconds()           whole seconds since the last input (also counts while busy)
 *   n.pulsing()               true while the one pulse plays
 *   SA.idleNudge.beat(t)      0..1 size of the pulse beat at time t (3 soft beats), for the compass arrow
 *   SA.idleNudge.choose({ arrow, target, replay }) -> 'arrow' | 'highlight' | 'replay' | 'none'   (AS-0625) what the one pulse beats: the
 *                             compass arrow while it shows; else the target's existing glow (the AS-0513 stuck-nudge highlight) when a clue
 *                             round / care task has a target; else the 🔊 replay pill when it shows; else nothing.
 *   SA.idleNudge.driver({ target, canReplay, highlight, replay, active? }) -> d   d.update(nudge, arrowShown) decides ONCE per pulse (choose),
 *                             lights then clears the highlight (never overriding a stuck-nudge glow already on) or beats the 🔊 pill.
 *   SA.idleNudge.context(active, uiOpen, idleSeconds) -> { mission, step, ui_open, idle_seconds } for SAT.setContext
 * Never punishes: nothing fails or ends; the pulse only draws the eye to the existing compass arrow, target glow or 🔊 pill (no text).
 */
(function (root) {
  'use strict';
  var SA = root.SA = root.SA || {};
  var AFTER = 20, PULSE_S = 3, MOVE = 0.05;

  function finite(v, d) { return typeof v === 'number' && isFinite(v) ? v : d; }

  function beat(t) {
    if (!(t >= 0) || t >= PULSE_S) return 0;
    return Math.abs(Math.sin(t * Math.PI));   // one beat per second
  }

  function create(o) {
    var after = finite(o && o.after, AFTER), idle = 0, pulseT = -1, fired = false, last = null, wasBusy = false;
    function input() { idle = 0; pulseT = -1; fired = false; }
    return {
      input: input,
      update: function (dt, st) {
        dt = Math.max(0, finite(dt, 0));
        var p = st && st.pos, busy = !!(st && st.busy);
        if (p && isFinite(p.x) && isFinite(p.z)) {
          if (last && Math.hypot(p.x - last.x, p.z - last.z) > MOVE) input();
          last = { x: p.x, z: p.z };
        }
        if (busy !== wasBusy) { wasBusy = busy; input(); }
        idle += dt;
        if (pulseT >= 0) {
          pulseT += dt;
          if (pulseT >= PULSE_S) pulseT = -1;   // the one pulse is over; `fired` keeps it from repeating until the next input
        } else if (!fired && !busy && idle >= after) { fired = true; pulseT = 0; }
        return { pulse: pulseT >= 0, t: pulseT >= 0 ? pulseT : 0 };
      },
      idleSeconds: function () { return Math.floor(idle); },
      pulsing: function () { return pulseT >= 0; },
    };
  }

  // AS-0625: which thing the idle pulse beats. Pure; the arrow wins, then the target's glow, then the 🔊 replay pill.
  function choose(o) {
    if (o && o.arrow) return 'arrow';
    if (o && o.target) return 'highlight';
    if (o && o.replay) return 'replay';
    return 'none';
  }

  function driver(o) {
    var mode = null, lit = null;
    function stop() {
      if (lit) { try { if (!o.active || o.active() === lit) o.highlight(null); } catch (e) { /* the glow never breaks play */ } lit = null; }
      if (mode === 'replay') { try { o.replay(0); } catch (e) { /* the pill never breaks play */ } }
      mode = null;
    }
    return {
      update: function (nz, arrowShown) {
        try {
          if (!nz || !nz.pulse) { if (mode) stop(); return mode; }
          if (!mode) {
            var w = o.target ? o.target() : null;
            mode = choose({ arrow: !!arrowShown, target: w, replay: o.canReplay ? o.canReplay() : false });
            if (mode === 'highlight') {
              if (o.active && o.active()) mode = 'none';   // a stuck-nudge glow is already on: leave it be
              else { lit = { kind: w.kind, level: 1, animalIds: w.animalIds, part: w.part || null }; o.highlight(lit); }
            }
          }
          if (mode === 'replay') o.replay(beat(nz.t));
        } catch (e) { mode = null; lit = null; }
        return mode;
      },
    };
  }

  // The session.tick / session.end context fields (documented in the src/health.js header): where a session was when it stopped.
  function context(active, uiOpen, idleSeconds) {
    var id = active && typeof active.id === 'string' ? active.id.slice(0, 40) : null, step = active && isFinite(active.step) ? active.step : null;
    return { mission: id, step: id === null ? null : step, ui_open: !!uiOpen, idle_seconds: Math.max(0, Math.floor(finite(idleSeconds, 0))) };
  }

  SA.idleNudge = { AFTER: AFTER, PULSE_S: PULSE_S, beat: beat, choose: choose, driver: driver, create: create, context: context };
})(typeof window !== 'undefined' ? window : globalThis);
