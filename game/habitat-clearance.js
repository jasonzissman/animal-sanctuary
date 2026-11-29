/* SA.habitatClearance: pure "keep props away from buildings" rule for the habitat sandbox (AS-0538; no THREE, no DOM; node:vm tested).
 * Reads the solid structures lazily from SA.station.climbTarget() (the station's outer walls) and SA.lookouts.targets() (tower bases and
 * ladders): both are plain SA.climb target data, so there is no special case for the station. Either module may be absent (then no structures).
 *
 *   SA.habitatClearance.CLEAR            1.5: metres of free ground kept between a prop's own radius and a building's outer edge
 *   SA.habitatClearance.APPROACH         3: depth in metres of the strip kept clear in front of the station door
 *   SA.habitatClearance.structures()     -> [target, ...] the solid structures (climb target data with `footprint` or `radius`)
 *   SA.habitatClearance.blocked(radius, x, z) -> true when a prop of that radius centred at (x, z) is within CLEAR of a structure's base
 *       (the footprint box; noClimb zones are ignored, they only stop climbing), inside a tower's ladder approach, or in the station's door strip
 *   SA.habitatClearance.setStructures(list|null) test hook: replace the list (null = read the live modules again)
 */
(function (root) {
  'use strict';
  var SA = root.SA;

  var CLEAR = 1.5, APPROACH = 3;
  var override = null, cached = null;

  function structures() {
    if (override) return override;
    if (cached) return cached;
    var list = [];
    if (SA.station && SA.station.climbTarget) list.push(SA.station.climbTarget());
    if (SA.lookouts && SA.lookouts.targets) list = list.concat(SA.lookouts.targets());
    if (SA.station && SA.lookouts) cached = list;   // both layouts are deterministic: build once
    return list;
  }

  /** Distance from (x, z) to the structure's base edge (0 inside): SA.climb's edge-distance measure, minus its noClimb zones. */
  function edgeDistance(t, x, z) {
    var f = t.footprint;
    if (f && f.w > 0 && f.d > 0) return Math.hypot(Math.max(0, Math.abs(x - t.x) - f.w / 2), Math.max(0, Math.abs(z - t.z) - f.d / 2));
    return Math.max(0, Math.hypot(x - t.x, z - t.z) - (t.radius > 0 ? t.radius : 1));
  }

  // The doorway strip: the door's width plus the prop radius each side, APPROACH metres out from the front wall (the side the door faces).
  function inDoorStrip(r, x, z) {
    if (!SA.station || !SA.station.layout) return false;
    var L = SA.station.layout(), d = L.door, f = L.facing || { x: 0, z: -1 };
    var along = (x - d.x) * f.x + (z - d.z) * f.z, across = Math.abs(-(x - d.x) * f.z + (z - d.z) * f.x);
    return along > -r - L.wallT && along <= APPROACH + r && across <= d.width / 2 + r;
  }

  function blocked(radius, x, z) {
    var r = typeof radius === 'number' && radius > 0 ? radius : 0;
    var list = structures();
    for (var i = 0; i < list.length; i++) if (edgeDistance(list[i], x, z) < r + CLEAR) return true;
    if (!override && SA.lookouts && SA.lookouts.near && SA.lookouts.near(x, z, r + CLEAR)) return true;   // tower platforms and the ladder approach
    return inDoorStrip(r, x, z);
  }

  function setStructures(list) { override = list || null; cached = null; }

  SA.habitatClearance = { CLEAR: CLEAR, APPROACH: APPROACH, structures: structures, blocked: blocked, setStructures: setStructures };
})(typeof window !== 'undefined' ? window : globalThis);
