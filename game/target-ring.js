/* SA.targetRing (AS-0626): pure logic for the soft ground ring under the current mission step's target. No THREE, no DOM.
 * When the compass arrow is hidden because the target is near and on screen (SA.compass reason 'near'), nothing else marks the
 * target in 3D, so a small ring fades in on the ground there. It never shows while the arrow shows; no text.
 *
 *   SA.targetRing.wanted({ target, arrow, reason }) -> bool   target = SA.missionRuntime.target() ({x,z,role,id}) | null;
 *       arrow = the compass result's `show`; reason = its `reason`. True only with a target, the arrow hidden AND reason 'near'
 *       (near and on screen: 'reached' / 'none' / off-screen / far all say no).
 *   SA.targetRing.create() -> r;  r.update(dt, { target, arrow, reason }) -> { opacity, x, z, visible }
 *       fades opacity 0..MAX in (FADE_IN s) and out (FADE_OUT s); a different target (role + id) or no target drops the ring at once,
 *       so it never lingers into the next step or after the mission ends.
 */
(function (root) {
  'use strict';
  var SA = root.SA = root.SA || {};
  var MAX = 0.6, FADE_IN = 0.5, FADE_OUT = 0.35;

  function finite(v, d) { return typeof v === 'number' && isFinite(v) ? v : d; }
  function valid(t) { return !!t && typeof t.x === 'number' && isFinite(t.x) && typeof t.z === 'number' && isFinite(t.z); }

  function wanted(o) {
    return !!o && valid(o.target) && o.arrow === false && o.reason === 'near';
  }

  function create() {
    var op = 0, key = null, x = 0, z = 0;
    return {
      update: function (dt, o) {
        dt = Math.max(0, finite(dt, 0));
        var t = o && o.target, k = valid(t) ? String(t.role) + ':' + String(t.id) : null;
        if (k !== key) { key = k; op = 0; }
        if (valid(t)) { x = t.x; z = t.z; }
        if (wanted(o)) op = Math.min(MAX, op + MAX * dt / FADE_IN);
        else op = Math.max(0, op - MAX * dt / FADE_OUT);
        return { opacity: op, x: x, z: z, visible: op > 0.001 };
      },
    };
  }

  SA.targetRing = { MAX: MAX, FADE_IN: FADE_IN, FADE_OUT: FADE_OUT, wanted: wanted, create: create };
})(typeof window !== 'undefined' ? window : globalThis);
