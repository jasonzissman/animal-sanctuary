/* SA.stepPillView: moves the mission pill between the centre (medium) and the top centre (small) of the screen (AS-0422).
 * DOM only; the timing and the state come from the pure SA.missionStepStage, the rects from SA.hud.layout (stepCentre / stepTop).
 *
 *   var sv = SA.stepPillView.create({ bar, rects: () => layoutRects | null, fit: (rect) => void, root?, now?, reducedMotion?: () => bool })
 *   sv.begin()    a new step starts: show centred at once, and glide to the top centre after CENTRE_MS (no glide under reduced motion)
 *   sv.end()      the step is over (free roam or cleared): drops the step styles; the caller puts the bar back
 *   sv.reflow()   re-apply the current state's rect (window resized / layout recomputed)
 *   sv.active() / sv.state()
 * fit(rect) sizes the bar's content (icon, font) for that rect. The centred bar has pointer-events: none so it never blocks input.
 */
(function (root) {
  'use strict';
  var SA = root.SA = root.SA || {};
  var MOVE = 'left .5s ease, top .5s ease, width .5s ease, height .5s ease, font-size .5s ease';

  function create(o) {
    var bar = o.bar, host = o.root || root, stage = SA.missionStepStage;
    var now = o.now || function () { return Date.now(); };
    var reduced = o.reducedMotion || function () {
      try { return typeof host.matchMedia === 'function' && !!host.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; }
    };
    var start = null, timer = null, st = null;

    function stop() { if (timer !== null && typeof host.clearTimeout === 'function') host.clearTimeout(timer); timer = null; }

    function apply(animate) {
      var rects = o.rects && o.rects();
      var r = rects && rects[stage.rectKey(st.state)];
      if (!r) return;
      bar.style.transition = animate ? MOVE : 'none';
      bar.style.left = r.left + 'px'; bar.style.top = r.top + 'px'; bar.style.width = r.width + 'px'; bar.style.height = r.height + 'px';
      bar.style.pointerEvents = stage.interactive(st.state) ? '' : 'none';
      o.fit(r);
    }

    function tick() {
      timer = null;
      if (start === null) return;
      st = stage.view({ startMs: start, nowMs: now(), reducedMotion: reduced() });
      apply(st.animate);
      if (st.remainingMs > 0 && typeof host.setTimeout === 'function') timer = host.setTimeout(tick, st.remainingMs);
    }

    return {
      begin: function () { stop(); start = now(); tick(); },
      end: function () { stop(); start = null; st = null; bar.style.transition = 'none'; bar.style.pointerEvents = ''; },
      reflow: function () { if (start !== null) { st = stage.view({ startMs: start, nowMs: now(), reducedMotion: reduced() }); apply(false); } },
      active: function () { return start !== null; },
      state: function () { return st ? st.state : null; },
    };
  }

  SA.stepPillView = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
