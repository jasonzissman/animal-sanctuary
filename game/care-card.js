/* SA.careCard: the ONE merged care card (AS-0711, slice 2 of AS-0696). Pure model (no THREE, no DOM; loadable in node:vm).
 *
 * During a care task everything the child needs to read is ONE opaque card at a fixed screen spot (top centre; bottom centre when the animal is
 * up there: SA.hudAvoid) instead of a task pill, a "🐾 las patas" part pill, a tool bubble and a bubble over the animal:
 *     [tool icon] short instruction line                    🔊
 *     [part icon] las patas   [██████░░░░░░] 💧   progress bar + goal icon (multi-tap tasks only; AS-0694)
 * This module only holds WHAT the card says; game/ui/care-card-view.js draws it.
 *
 *   SA.careCard.begin({ icon, text, part?: { icon, es }, total?, goal? }) -> state    a care task starts (total = taps needed; > 1 shows the bar,
 *                                     goal = the icon at the full end of the bar)
 *   SA.careCard.end()                 the task is over or put away: the card hides
 *   SA.careCard.active() -> bool      SA.careCard.state() -> { icon, text, part, total, filled, goal, full, line } | null      (text = the temporary line, else the task line)
 *   SA.careCard.instruct(text, ms?)   a short line (a tool hint "Usa las pinzas", a nudge, a cheer) replaces the task line for ms (default 1800)
 *   SA.careCard.flashPart(label, ms?) the tapped part's word ("las orejas") replaces the task's part for ms (default 1800)
 *   SA.careCard.setProgress(n)        n taps done so far (the bar fills; never goes back)
 *   SA.careCard.onChange(fn)          fn() after anything the card shows changed
 *   SA.careCard.create({ now?, setTimeout?, clearTimeout? })   a separate instance (tests); SA.careCard.shared is the one the game uses
 */
(function (root) {
  'use strict';
  var SA = root.SA = root.SA || {};

  var LINE_MS = 1800;

  function create(o) {
    o = o || {};
    var now = o.now || function () { return Date.now(); };
    var setT = o.setTimeout || (typeof root.setTimeout === 'function' ? function (fn, ms) { return root.setTimeout(fn, ms); } : null);
    var clearT = o.clearTimeout || (typeof root.clearTimeout === 'function' ? function (t) { root.clearTimeout(t); } : function () {});
    var st = null, line = null, flash = null, timer = null, listeners = [];

    function emit() { listeners.slice().forEach(function (fn) { try { fn(); } catch (e) { /* a renderer never breaks play */ } }); }
    function arm() {
      if (timer !== null) { clearT(timer); timer = null; }
      var soon = Infinity, t = now();
      [line, flash].forEach(function (m) { if (m) soon = Math.min(soon, m.until - t); });
      if (setT && soon < Infinity) timer = setT(function () { timer = null; tick(); }, Math.max(1, soon));
    }
    function tick() {
      var t = now(), changed = false;
      if (line && t >= line.until) { line = null; changed = true; }
      if (flash && t >= flash.until) { flash = null; changed = true; }
      arm();
      if (changed && st) emit();
    }

    function begin(d) {
      d = d || {};
      line = null; flash = null;
      st = { icon: d.icon || '✋', text: String(d.text || ''), part: d.part && d.part.es ? { icon: d.part.icon || '🐾', es: d.part.es } : null,
        total: d.total > 1 ? Math.floor(d.total) : 0, filled: 0, goal: d.goal || '✨' };
      arm(); emit();
      return state();
    }
    function end() {
      if (!st) return;
      st = null; line = null; flash = null; arm(); emit();
    }
    function state() {
      if (!st) return null;
      tickQuiet();
      return { icon: st.icon, text: line ? line.text : st.text, line: !!line, part: flash ? flash.part : st.part, total: st.total, filled: st.filled, goal: st.goal, full: st.total > 1 && st.filled >= st.total };
    }
    function tickQuiet() {
      var t = now();
      if (line && t >= line.until) line = null;
      if (flash && t >= flash.until) flash = null;
    }
    function instruct(text, ms) {
      if (!st || !text) return;
      line = { text: String(text), until: now() + (ms > 0 ? ms : LINE_MS) };
      arm(); emit();
    }
    function flashPart(label, ms) {
      if (!st || !label || !label.es) return;
      flash = { part: { icon: label.icon || '🐾', es: label.es }, until: now() + (ms > 0 ? ms : LINE_MS) };
      arm(); emit();
    }
    function setProgress(n) {
      if (!st || !st.total || typeof n !== 'number') return;
      var next = Math.max(st.filled, Math.min(st.total, Math.floor(n)));
      if (next === st.filled) return;
      st.filled = next; line = null;      // a tug that counted: the bar is the message, an old hint line steps aside
      arm(); emit();
    }

    return { begin: begin, end: end, active: function () { return !!st; }, state: state, instruct: instruct, flashPart: flashPart, setProgress: setProgress,
      onChange: function (fn) { if (typeof fn === 'function') listeners.push(fn); } };
  }

  SA.careCard = { LINE_MS: LINE_MS, create: create, shared: create() };
})(typeof window !== 'undefined' ? window : globalThis);
