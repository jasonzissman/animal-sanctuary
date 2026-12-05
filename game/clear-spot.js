/* SA.clearSpot: ONE shared "start clear of scenery" helper for every placed animal (AS-0722, slice 3/4 of AS-0704).
 * Herds (SA.animalPlan), mission animals (SA.missionSpawn, SA.missionDoctor, SA.missionFriends) and a friend that starts to follow all
 * call it with the spot they picked. If the animal's whole footprint (SA.footprint: tail tip .. head / neck tip along its heading, AS-0721)
 * overlaps a solid (SA.solids: trunks, rocks, logs, walls, towers), it first tries other headings on the spot, then the nearest clear
 * spot on growing rings around it. Pure (no THREE, no DOM; loads in node:vm); it knows no animal id: size and shape come from the model data.
 * Without SA.solids / SA.footprint / SA.animalPlan loaded it returns the spot unchanged.
 *
 *   SA.clearSpot.fit(animal, x, z, rotY, opts?) -> { x, z, rotY, moved }
 *       animal   the animal data row (game/data/animals.js)
 *       rotY     the heading (rotation.y; forward is (sin, cos))
 *       opts.ok(x, z)   extra rule for a candidate spot (e.g. a herd's spacing); default: the animal's own biome, dry flat-enough ground,
 *                       inside the map and off the research station
 *       opts.maxR (6)   how far it may be nudged; opts.step (0.4) the ring spacing
 *   SA.clearSpot.isClear(animal, x, z, rotY) -> true when the whole footprint is clear of SA.solids
 *   SA.clearSpot.allClear(items) -> AS-0727: true when every { animal: id | row, x, z, rotY } of a composed mission arrangement (a family ring, a pup, a
 *       rabbit at the start flag) is clear; the mission placers use it to reject a candidate spot instead of nudging their arrangement's shape
 */
(function (root) {
  'use strict';
  var SA = root.SA = root.SA || {};

  var MAX_R = 6, STEP = 0.4, HEADINGS = 12, EDGE = 1.5;
  var cache = {};

  function ready() { return !!(SA.solids && SA.footprint && SA.animalPlan); }

  function fpOf(animal) { return cache[animal.id] || (cache[animal.id] = SA.footprint.of(animal)); }

  function clear(animal, x, z, h) {
    var fp = fpOf(animal);
    if (SA.footprint.depth(fp, x, z, h) > 0) return false;
    return !(SA.spacing && SA.solids.depth(x, z, SA.spacing.bodyRadius(animal)) > 0);
  }

  // The default rule: where a wanderer of that biome may stand (the same checks as SA.wander's inBounds, minus per-frame extras).
  function standable(animal, x, z) {
    var M = SA.map;
    if (!M) return true;
    var B = M.BOUNDS;
    if (x < B.minX + EDGE || x > B.maxX - EDGE || z < B.minZ + EDGE || z > B.maxZ - EDGE) return false;
    if (animal.biome && (M.biomeAt(x - 1) !== animal.biome || M.biomeAt(x + 1) !== animal.biome)) return false;
    if (SA.forestStreams && SA.forestStreams.inWater(x, z, 0.8)) return false;
    if (SA.fallenLogs && SA.fallenLogs.near(x, z, 0.6)) return false;
    if (SA.station && SA.station.inFootprint && SA.station.inFootprint(x, z, 1.5)) return false;
    return M.groundHeight(x, z) >= M.WATER_LEVEL + 0.45;
  }

  // The nearest heading to rotY at which the footprint is clear, or null.
  function headingAt(animal, x, z, rotY) {
    for (var k = 0; k <= HEADINGS / 2; k++) {
      for (var sg = -1; sg <= 1; sg += 2) {
        if (k === 0 && sg === 1) continue;
        var h = rotY + sg * k * 2 * Math.PI / HEADINGS;
        if (clear(animal, x, z, h)) return h;
      }
    }
    return null;
  }

  function isClear(animal, x, z, rotY) { return !ready() || !animal || clear(animal, x, z, rotY || 0); }

  function allClear(items) {
    if (!ready()) return true;
    for (var i = 0; i < (items || []).length; i++) {
      var it = items[i], row = it && (typeof it.animal === 'string' ? SA.data.get('animals', it.animal) : it.animal);
      if (row && row.perch !== 'tree' && !clear(row, it.x, it.z, it.rotY || 0)) return false;
    }
    return true;
  }

  function fit(animal, x, z, rotY, opts) {
    rotY = rotY || 0;
    var same = { x: x, z: z, rotY: rotY, moved: false };
    if (!ready() || !animal || animal.perch === 'tree') return same;
    var o = opts || {}, okFn = o.ok || function (px, pz) { return standable(animal, px, pz); };
    if (clear(animal, x, z, rotY)) return same;
    var h = headingAt(animal, x, z, rotY);
    if (h !== null) return { x: x, z: z, rotY: h, moved: true };
    var step = o.step || STEP, maxR = o.maxR || MAX_R;
    for (var r = step; r <= maxR + 1e-9; r += step) {
      var n = Math.max(8, Math.ceil(2 * Math.PI * r / step));
      for (var i = 0; i < n; i++) {
        var a = i * 2 * Math.PI / n, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
        if (!okFn(px, pz)) continue;
        var hh = headingAt(animal, px, pz, rotY);
        if (hh !== null) return { x: px, z: pz, rotY: hh, moved: true };
      }
    }
    return same;   // nowhere clear within reach: keep the spot (SA.wander's own rules still walk it out)
  }

  SA.clearSpot = { fit: fit, isClear: isClear, allClear: allClear, standable: standable };
})(typeof window !== 'undefined' ? window : globalThis);
