/* SA.partHint: after a WRONG part is tapped in a care task, the part the task asks for glows/pulses for ~1.5 s (AS-0492). Pure (no
 * THREE, no DOM; unit-tested in node:vm). Load before game/ui/care-flow.js. Data-driven: it only reads the task's `part`, never an animal id.
 *
 *   SA.partHint.decide(task, res) -> { animalId, part } | null
 *        res = the SA.care.tap result. A hint only when a task with a part is active (not done, not a feed task) and the tap was a
 *        wrong one ({ status: 'wrong' }) on a DIFFERENT part. Correct taps, no task, a right part with the wrong tool (that has its own
 *        tool hint, SA.toolHint) and feed picks never hint.
 *   SA.partHint.trigger(task, res, opts?) -> hint | null   decide(), then remember it for HINT_MS and track 'care.part_hint'
 *        { part, tapped }. opts.now injects the clock, opts.track the telemetry hook.
 *   SA.partHint.current(o?) -> { animalId, part, phase } | null   while fresh; phase 0..1 is the pulse level (o.now injects the clock)
 *   SA.partHint.clear()
 * The renderer (game/render/picking.js) reads current() every frame and glows that part's meshes. Never any text; never a penalty.
 */
(function (root) {
  'use strict';
  var SA = root.SA = root.SA || {};
  var HINT_MS = 1500, PULSE_HZ = 3;
  var hint = null;

  function clock(o) { return o && typeof o.now === 'function' ? o.now() : Date.now(); }

  function decide(task, res) {
    if (!task || task.done || task.kind === 'alimentar' || typeof task.part !== 'string' || !task.part || !task.animalId) return null;
    if (!res || res.status !== 'wrong' || res.part === task.part) return null;
    return { animalId: task.animalId, part: task.part };
  }

  function trigger(task, res, opts) {
    var h = decide(task, res);
    if (!h) return null;
    hint = { animalId: h.animalId, part: h.part, start: clock(opts) };
    try {
      var f = { part: h.part, tapped: res.part };
      if (opts && opts.track) opts.track('care.part_hint', f);
      else if (root.SAT && root.SAT.track) root.SAT.track('care.part_hint', f);
    } catch (e) { /* telemetry never breaks play */ }
    return h;
  }

  function current(o) {
    if (!hint) return null;
    var dt = clock(o) - hint.start;
    if (dt >= HINT_MS) { hint = null; return null; }
    return { animalId: hint.animalId, part: hint.part, phase: 0.5 + 0.5 * Math.sin((dt / 1000) * Math.PI * 2 * PULSE_HZ - Math.PI / 2) };
  }

  SA.partHint = { HINT_MS: HINT_MS, PULSE_HZ: PULSE_HZ, decide: decide, trigger: trigger, current: current, clear: function () { hint = null; } };
})(typeof window !== 'undefined' ? window : globalThis);
