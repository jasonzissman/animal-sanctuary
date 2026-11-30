/* SA.homeCue (AS-0638): the 🏠 "way home" target for the HUD compass arrow (pure, no THREE, no DOM; unit-tested in node:vm).
 * When there is no mission step target (and no board cue) and the player has wandered far from the station, the compass arrow points at the
 * station door and shows a small 🏠 badge, so a kid facing a wall or a trunk always has a landmark to steer by. Reuses SA.compass (angle, hide when
 * near and on screen), so nothing here knows about the camera.
 *
 *   SA.homeCue.target(player, o?) -> { x, z, role: 'home', id: 'station-home' } | null
 *       null while the player is within FAR (30 m) of the station door; once shown it stays until the player is within BACK (22 m) of it
 *       (hysteresis, so walking along the boundary never flickers). o.station (tests) stands in for SA.station.
 *   SA.homeCue.reset()  forget the hysteresis;  SA.homeCue.ICON '🏠';  SA.homeCue.FAR, SA.homeCue.BACK
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  var FAR = 30, BACK = 22, ICON = '🏠';
  var on = false;

  function door(o) {
    var st = (o && o.station) || SA.station;
    try { var d = st.layout().door; return d && isFinite(d.x) && isFinite(d.z) ? { x: d.x, z: d.z } : null; } catch (e) { return null; }
  }

  function target(player, o) {
    var d = door(o);
    if (!d || !player || !isFinite(player.x) || !isFinite(player.z)) { on = false; return null; }
    var dist = Math.hypot(player.x - d.x, player.z - d.z);
    on = on ? dist > BACK : dist > FAR;
    return on ? { x: d.x, z: d.z, role: 'home', id: 'station-home' } : null;
  }

  SA.homeCue = { target: target, reset: function () { on = false; }, ICON: ICON, FAR: FAR, BACK: BACK };
})(typeof window !== 'undefined' ? window : globalThis);
