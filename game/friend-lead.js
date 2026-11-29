/* SA.friendLead: your animal friend leads the way to the mission compass target (AS-0385; the small-task hint is AS-0175's SA.friend.hint).
 * Pure (no THREE, no DOM; node:vm tested). It never knows an animal or mission id: the target is whatever the step engine reports.
 *
 *   SA.friendLead.pick({ runtime, directions }) -> { x, z } | null
 *       runtime.target() (the compass target of the current story-mission step) wins; otherwise, only while directions.hint() is true (the faint
 *       hint pointer is showing), runtime.hintTarget(). Null when neither exists or the coordinates are not finite.
 *   SA.friendLead.create({ friend, runtime, directions, getPlayer?, every? }) -> { update(dt) -> bool }
 *       Each frame: no target -> resets (the friend just keeps following, SA.friend.step). A new target -> the friend runs ahead at once
 *       (SA.friend.hint: runs HINT_RUN units toward it, calls '¡Por aquí!', comes back); then again every `every` (8) seconds while the same
 *       target stays. Never while the friend is already leading, never when the player is already within NEAR (4) of the target.
 *       Returns true on the frame it asked the friend to lead. No text, nothing punishing; a missing friend/runtime is a no-op.
 */
(function (root) {
  'use strict';
  var SA = root.SA = root.SA || {};
  var EVERY = 8, NEAR = 4;

  function ok(t) { return t && typeof t.x === 'number' && typeof t.z === 'number' && isFinite(t.x) && isFinite(t.z); }
  function safe(fn) { try { return fn(); } catch (e) { return null; } }

  function pick(o) {
    var rt = (o && o.runtime) || SA.missionRuntime, dir = (o && o.directions) || SA.missionDirections;
    if (!rt) return null;
    var t = rt.target ? safe(function () { return rt.target(); }) : null;
    if (!ok(t) && dir && dir.hint && rt.hintTarget && safe(function () { return dir.hint(); })) t = safe(function () { return rt.hintTarget(); });
    return ok(t) ? { x: t.x, z: t.z } : null;
  }

  function create(o) {
    o = o || {};
    var every = typeof o.every === 'number' && o.every > 0 ? o.every : EVERY, key = '', wait = 0;

    function friend() { return o.friend || SA.friend; }

    return {
      update: function (dt) {
        var fr = friend(), t = pick(o);
        if (!t) { key = ''; wait = 0; return false; }
        var k = t.x.toFixed(1) + ',' + t.z.toFixed(1), fresh = k !== key;
        if (fresh) { key = k; wait = 0; }
        wait = Math.max(0, wait - Math.max(0, dt || 0));
        if (!fr || !fr.hint || wait > 0 || (fr.leading && fr.leading())) return false;
        var p = o.getPlayer ? safe(o.getPlayer) : null;
        if (p && Math.hypot(p.x - t.x, p.z - t.z) < NEAR) return false;
        wait = every;
        return !!safe(function () { return fr.hint(t, p); });
      },
    };
  }

  SA.friendLead = { pick: pick, create: create, EVERY: EVERY, NEAR: NEAR };
})(typeof window !== 'undefined' ? window : globalThis);
