/* SA.boardCue (AS-0636): the non-text guide to the Misiones board for a player who has no mission running (pure, no THREE, no DOM;
 * unit-tested in node:vm). Needs SA.station (+ game/station-board.js) and SA.missions; both are optional at runtime (no cue without them).
 *
 *   SA.boardCue.active(opts?)       -> true while NO mission is active, a mission is still left to start (SA.missions.next()) and the
 *                                      missions card is closed. opts: { missions?, station? } (tests inject stubs). Goes false the moment
 *                                      a mission starts, so every cue below disappears with it.
 *   SA.boardCue.target(opts?)       -> { x, z, role: 'board', id: 'station-board' } | null: the floor spot in front of the board where the kid
 *                                      stands to use it (the compass arrow points here; it hides once the kid is there, then the glow remains).
 *   SA.boardCue.state(opts?)        -> { active, target, glow, icon } glow 0..1 (a slow pulse; stronger just after ping()); icon '📋' while active.
 *   SA.boardCue.glow(nowMs?)        -> 0..1 soft pulse of the board (base 0.35..0.75; a ping adds up to 1 for PING_S seconds)
 *   SA.boardCue.ping(nowMs?)        the scientist was used: the board glow beats strongly for PING_S seconds
 *   SA.boardCue.isClose(player, opts?) -> true when the player is within AUTO_REACH of the board (the scientist then opens it straight away)
 *   SA.boardCue.scientistMark(opts?) -> { show, icon, lift } AS-0715: the small bobbing "!" over the scientist. show only while active() (a
 *                                      mission waits to be started); no text. lift = metres it bobs (opts.now in ms for tests).
 * The views: ui/compass-view.js (arrow, falls back to this target when no mission step has one), render/station-board.js (glow + floating 📋)
 * and render/scientist-cue.js (the "!" over the scientist).
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  var STAND = 2.0, AUTO_REACH = 6, PING_S = 6, ICON = '📋';
  var pingAt = -Infinity;

  function now(t) { return typeof t === 'number' && isFinite(t) ? t : Date.now(); }

  function active(o) {
    var m = (o && o.missions) || SA.missions, st = (o && o.station) || SA.station;
    try {
      if (!st || !st.layout || !st.layout().board) return false;
      if (st.isOpen && st.isOpen()) return false;
      if (!m || !m.active || !m.next) return false;
      if (m.active()) return false;
      return !!m.next();
    } catch (e) { return false; }
  }

  function board(o) { var st = (o && o.station) || SA.station; try { return st.layout().board; } catch (e) { return null; } }

  function target(o) {
    var B = board(o);
    if (!B) return null;
    var f = B.facing || { x: 0, z: -1 };
    return { x: B.x + f.x * STAND, z: B.z + f.z * STAND, role: 'board', id: 'station-board' };
  }

  function glow(t) {
    var ms = now(t), base = 0.55 + 0.2 * Math.sin(ms / 1000 * 3);
    var since = (ms - pingAt) / 1000;
    if (since >= 0 && since < PING_S) return Math.min(1, base + 0.45 * Math.abs(Math.sin(since * Math.PI * 1.5)) + 0.2);
    return base;
  }

  function ping(t) { pingAt = now(t); }

  function state(o) {
    var on = active(o);
    return { active: on, target: on ? target(o) : null, glow: on ? glow(o && o.now) : 0, icon: on ? ICON : '' };
  }

  // AS-0715: the scientist is the mission board, so she wears the cue: a "!" while a mission waits, nothing otherwise.
  function scientistMark(o) {
    var on = active(o);
    return { show: on, icon: on ? '!' : '', lift: on ? 0.1 * Math.sin(now(o && o.now) / 1000 * 3.5) : 0 };
  }

  function isClose(player, o) {
    var B = board(o);
    if (!B || !player || !isFinite(player.x) || !isFinite(player.z)) return false;
    return Math.hypot(player.x - B.x, player.z - B.z) <= AUTO_REACH;
  }

  SA.boardCue = { active: active, target: target, state: state, glow: glow, ping: ping, scientistMark: scientistMark, isClose: isClose, STAND: STAND, AUTO_REACH: AUTO_REACH, PING_S: PING_S, ICON: ICON };
})(typeof window !== 'undefined' ? window : globalThis);
