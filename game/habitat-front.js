/* SA.habitatFront: pure "where would the armed habitat item land in front of the player?" math (AS-0449; no THREE, no DOM; node:vm tested).
 *   SA.habitatFront.DIST                 metres ahead of the avatar the ghost is anchored (about one grid cell and a half)
 *   SA.habitatFront.anchor(player)       -> { x, z } on the ground DIST ahead of { x, z, heading } (heading 0 faces +z, like SA.player), or null
 *   SA.habitatFront.ahead(propId, player)
 *        -> { propId, x, z, valid, reason?, placedId } | null: the snapped ghost spot (SA.habitat.preview), plus the id of a placed prop
 *           of the SAME kind already standing on that spot (Use there removes it and refunds), else placedId is null.
 *           null when nothing is armed, the player is unknown or up a tree.
 *   SA.habitatFront.hoverHolds(now, hoverAt)   true while a recent mouse hover (within HOVER_HOLD ms) should keep the ghost under the
 *        pointer instead of ahead of the avatar, so mouse-tap building still previews where it will land.
 * Placement rules stay in SA.habitat / SA.sandbox; this only chooses the spot and which action Use means there.
 */
(function (root) {
  'use strict';
  var SA = root.SA;

  var DIST = 2.6;
  var HOVER_HOLD = 1500;

  function num(v) { return typeof v === 'number' && isFinite(v); }

  function anchor(p) {
    if (!p || !num(p.x) || !num(p.z)) return null;
    var h = num(p.heading) ? p.heading : 0;
    return { x: p.x + Math.sin(h) * DIST, z: p.z + Math.cos(h) * DIST };
  }

  function ahead(propId, p) {
    if (!propId || !p || p.climb) return null;
    var a = anchor(p);
    var pv = a && SA.habitat.preview(propId, a);
    if (!pv) return null;
    var placedId = null;
    SA.habitat.list().forEach(function (r) { if (r.prop === propId && r.x === pv.x && r.z === pv.z) placedId = r.id; });
    return { propId: propId, x: pv.x, z: pv.z, valid: pv.valid, reason: pv.reason, placedId: placedId };
  }

  function hoverHolds(now, hoverAt) {
    return num(now) && num(hoverAt) && now - hoverAt >= 0 && now - hoverAt < HOVER_HOLD;
  }

  SA.habitatFront = { DIST: DIST, HOVER_HOLD: HOVER_HOLD, anchor: anchor, ahead: ahead, hoverHolds: hoverHolds };
})(typeof window !== 'undefined' ? window : globalThis);
