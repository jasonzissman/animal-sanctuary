/* SA.footprint: the ground footprint of one animal as a capsule ALONG ITS HEADING, derived from its model data (AS-0721, slice 2/4 of AS-0704).
 * Pure: no THREE, no DOM; loads in node:vm. Needs SA.animalPlan (the same piece plan the renderer draws) and SA.solids (AS-0720).
 * Nothing special-cases an animal id: a giraffe-like neck, a crocodile snout or a snake tail simply stick out of the old round
 * bodyRadius, so the capsule reaches from the tail tip to the tip of the head or neck.
 *
 *   var fp = SA.footprint.of(animal)    -> { r, a, b, mid, half, zMin, zMax, offs }   (animal-local: +z is the heading; compute once per animal)
 *       zMin / zMax   the model's rear / front extent along z (tail tip .. head or neck tip), padded for idle breathing and sleep-squash (IDLE_PAD)
 *       r             the capsule radius = the widest half-width of body, head, neck and tail (at least MIN_R)
 *       a, b          the capsule axis ends (zMin + r, zMax - r; one point when the animal is no longer than it is wide); mid / half its centre / half length
 *       offs          the circle centres along the axis (spacing <= r), so the capsule is "a few circles"
 *   SA.footprint.depth(fp, x, z, heading, skip?)   deepest overlap (0 = clear) of the footprint at (x, z) facing `heading` (rotation.y: forward is
 *       (sin, cos)) with SA.solids; one grid query, allocates nothing. skip(entry) -> true ignores an entry.
 *   SA.footprint.blocked(fp, x, z, heading, skip?) -> depth > 0
 *   SA.footprint.reach(fp)              the farthest the capsule reaches from the animal's centre (compare with the old body radius)
 */
(function (root) {
  'use strict';
  var SA = root.SA = root.SA || {};

  var MIN_R = 0.2;          // thinnest capsule (a snake is slim, a trunk is not)
  var IDLE_PAD = 1.15;      // breathing (x1.025) and the sleeping squash (x1.12 wider and longer) never push the model past the footprint
  var WIDE_PARTS = { cuerpo: true, cabeza: true, cuello: true, cola: true };   // the parts that set the capsule's width

  /** Half extent along local z of one planned piece (size is its mesh size, rotation.x tilts it: a tilted neck reaches forward). */
  function halfZ(piece) {
    var rx = piece.rotation[0], s = Math.abs(Math.sin(rx)), c = Math.abs(Math.cos(rx));
    return (s * piece.size[1] + c * piece.size[2]) / 2;
  }

  function of(animal) {
    var pieces = SA.animalPlan.plan(animal);
    var zMin = Infinity, zMax = -Infinity, r = MIN_R;
    pieces.forEach(function (p) {
      var h = halfZ(p), z = p.position[2];
      if (z - h < zMin) zMin = z - h;
      if (z + h > zMax) zMax = z + h;
      if (WIDE_PARTS[p.part]) r = Math.max(r, p.size[0] / 2);   // x half-width (a part's own x does not change with a tilt about x)
    });
    if (!isFinite(zMin)) { zMin = -r; zMax = r; }
    zMin = Math.min(zMin, 0) * IDLE_PAD; zMax = Math.max(zMax, 0) * IDLE_PAD; r *= IDLE_PAD;
    var half = (zMax - zMin) / 2, mid = (zMax + zMin) / 2;
    if (half < r) r = half;   // shorter than wide: one circle (the axis collapses to the middle)
    var a = zMin + r, b = zMax - r;
    var n = b - a > 1e-9 ? Math.ceil((b - a) / Math.max(r, 0.05)) + 1 : 1, offs = [];
    for (var i = 0; i < n; i++) offs.push(n === 1 ? mid : a + (b - a) * i / (n - 1));
    return { r: r, a: a, b: b, mid: mid, half: half, zMin: zMin, zMax: zMax, offs: offs };
  }

  function reach(fp) { return Math.max(Math.abs(fp.zMin), Math.abs(fp.zMax)); }

  function depth(fp, x, z, heading, skip) {
    var sn = Math.sin(heading), cs = Math.cos(heading);
    var hits = SA.solids.query(x + sn * fp.mid, z + cs * fp.mid, fp.half + fp.r), worst = 0;
    for (var i = 0; i < hits.length; i++) {
      var e = hits[i];
      if (skip && skip(e)) continue;
      for (var k = 0; k < fp.offs.length; k++) {
        var p = SA.solids.penetration(e, x + sn * fp.offs[k], z + cs * fp.offs[k], fp.r);
        if (p > worst) worst = p;
      }
    }
    return worst;
  }

  function blocked(fp, x, z, heading, skip) { return depth(fp, x, z, heading, skip) > 0; }

  SA.footprint = { MIN_R: MIN_R, IDLE_PAD: IDLE_PAD, of: of, reach: reach, depth: depth, blocked: blocked };
})(typeof window !== 'undefined' ? window : globalThis);
