/* SA.waterPatches (AS-0512): pure plan for the low spots of natural ground that SA.map.isWater counts as shallow water but that are
 * neither the river nor the pond (e.g. the basin north of the station spawn, z about -5 to -10). game/render/world.js draws one flat water
 * surface over them so what the kid sees agrees with where movement wades and footsteps splash. No THREE, no DOM; node:vm tested. Needs SA.map.
 *
 *   SA.waterPatches.STEP          -> 1  the cell size in metres (the terrain mesh's own grid, so cells and ground vertices line up)
 *   SA.waterPatches.covered(x, z) -> true where the river or pond surface (game/render/world.js) already lies
 *   SA.waterPatches.cells()       -> [[x0, z0], ...] unit cells (x0..x0+STEP, z0..z0+STEP) with at least one wet corner that are not already
 *       covered; the surface sits at SA.map.WATER_LEVEL, so wherever the ground is higher the terrain hides it. Computed once, deterministic.
 *   SA.waterPatches.contains(x, z) -> true when (x, z) lies in a patch cell
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  var STEP = 1, RIVER_PAD = 0.8, POND_PAD = 0.6;   // the same widths game/render/world.js gives the river and pond surfaces
  var cached = null, index = null;

  function covered(x, z) {
    var M = SA.map;
    return Math.abs(x - M.riverX(z)) <= M.RIVER.halfWidth + RIVER_PAD ||
      Math.hypot(x - M.POND.x, z - M.POND.z) <= M.POND.radius + POND_PAD;
  }

  function key(x0, z0) { return x0 + ',' + z0; }

  function build() {
    var M = SA.map, B = M.BOUNDS, out = [], idx = {}, x0, z0;
    for (x0 = B.minX; x0 < B.maxX; x0 += STEP) {
      for (z0 = B.minZ; z0 < B.maxZ; z0 += STEP) {
        var cs = [[x0, z0], [x0 + STEP, z0], [x0, z0 + STEP], [x0 + STEP, z0 + STEP]], wet = false, allCovered = true;
        for (var i = 0; i < 4; i++) {
          if (M.isWater(cs[i][0], cs[i][1])) wet = true;
          if (!covered(cs[i][0], cs[i][1])) allCovered = false;
        }
        if (wet && !allCovered) { out.push([x0, z0]); idx[key(x0, z0)] = true; }
      }
    }
    index = idx;
    return out;
  }

  function cells() { return cached || (cached = build()); }

  function contains(x, z) {
    cells();
    var B = SA.map.BOUNDS;   // a point on the far edge belongs to the last cell
    return !!index[key(Math.min(Math.floor(x / STEP) * STEP, B.maxX - STEP), Math.min(Math.floor(z / STEP) * STEP, B.maxZ - STEP))];
  }

  SA.waterPatches = { STEP: STEP, covered: covered, cells: cells, contains: contains };
})(typeof window !== 'undefined' ? window : globalThis);
