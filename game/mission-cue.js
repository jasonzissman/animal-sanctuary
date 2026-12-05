/* SA.missionCue (AS-0716, replaces SA.boardCue AS-0636): the non-text guide to the scientist for a player who has no mission running (pure, no
 * THREE, no DOM; unit-tested in node:vm). The station's mission board is gone: the scientist IS the mission list (AS-0713). Needs SA.npc
 * (her post) and SA.missions; both are optional at runtime (no cue without them).
 *
 *   SA.missionCue.active(opts?)       -> true while NO mission is active, a mission is still left to start (SA.missions.next()) and the
 *                                        missions card is closed. opts: { missions?, station? } (tests inject stubs). Goes false the moment
 *                                        a mission starts, so every cue below disappears with it.
 *   SA.missionCue.target(opts?)       -> { x, z, role: 'scientist', id: 'scientist' } | null: her post (the compass arrow and the first-play
 *                                        ground path point here; the arrow hides when the kid is near it).  opts.npc replaces SA.npc.
 *   SA.missionCue.scientistMark(opts?) -> { show, icon, lift } AS-0715: the small bobbing "!" over the scientist. show only while active() (a
 *                                        mission waits to be started); no text. lift = metres it bobs (opts.now in ms for tests).
 *   SA.missionCue.ICON '📋' (the badge on the big first-play arrow)
 * The views: ui/compass-view.js (arrow, falls back to this target when no mission step has one) and render/scientist-cue.js (the "!").
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  var ICON = '📋';

  function now(t) { return typeof t === 'number' && isFinite(t) ? t : Date.now(); }

  function active(o) {
    var m = (o && o.missions) || SA.missions, st = (o && o.station) || SA.station;
    try {
      if (st && st.isOpen && st.isOpen()) return false;
      if (!m || !m.active || !m.next) return false;
      if (m.active()) return false;
      return !!m.next();
    } catch (e) { return false; }
  }

  function target(o) {
    var npc = (o && o.npc) || SA.npc, p = null;
    try { p = npc && npc.scientist ? npc.scientist() : null; } catch (e) { p = null; }
    return p && isFinite(p.x) && isFinite(p.z) ? { x: p.x, z: p.z, role: 'scientist', id: 'scientist' } : null;
  }

  function scientistMark(o) {
    var on = active(o);
    return { show: on, icon: on ? '!' : '', lift: on ? 0.1 * Math.sin(now(o && o.now) / 1000 * 3.5) : 0 };
  }

  SA.missionCue = { active: active, target: target, scientistMark: scientistMark, ICON: ICON };
})(typeof window !== 'undefined' ? window : globalThis);
