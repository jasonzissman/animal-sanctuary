/* SA.pickZone: pure sizing of the invisible tap volumes (AS-0400; no THREE, no DOM; unit-tested in node:vm).
 *
 * A part's drawn mesh never changes. Its INVISIBLE pick volume (SA.animalPlan pickSize: 1.6x the part, 1.0x for big masses)
 * is grown, per frame, so no side of it is smaller than MIN_PX on screen (TOUCH_PX for a finger). Thin parts (legs, paws,
 * ears, tails, beaks) get the biggest relative growth; big masses (cuerpo, cabeza) are already larger and stay as they are.
 * Growth is capped in world metres (MAX_WORLD) so a far-away animal never gets a giant box.
 *
 *   SA.pickZone.MIN_PX, TOUCH_PX, MAX_WORLD
 *   minWorld(px, depth, fovDeg, viewH) -> metres that span `px` screen pixels at `depth` metres from the camera (0 when unknown)
 *   grow(size, minWorld, scale?) -> [x,y,z] local box size: each axis at least minWorld (world metres; `scale` = the animal
 *       group's scale, local = world / scale), never shrunk, minWorld capped at MAX_WORLD
 *   forView(size, o) -> grow() for a view: o = { depth, fov, viewH, scale?, touch? }
 *   screenDist(p, pointer) -> px between a part's projected centre ({ x, y }) and the pointer (Infinity when unknown)
 *   zoneRadiusPx(size, { depth, fov, viewH, scale? }) -> half the box diagonal on screen, px (0 when unknown)
 *   weighted(distPx, radiusPx) -> distPx / max(radiusPx, MIN_PX / 2): the pointer distance in units of the zone's own size (AS-0473)
 * Overlapping zones: SA.animalPlan.choosePick(hits, near) picks, among hits just behind the nearest surface, the part with the
 * smallest `near(hit)` = weighted(px from the pointer to its centre, its zone radius), so a big part's zone never swallows a
 * small one beside it, and a thin leg's zone never steals taps from the middle of a big body.
 */
(function (root) {
  'use strict';
  var SA = root.SA;

  var MIN_PX = 44;        // a part's tap zone is at least this wide on screen (mouse)
  var TOUCH_PX = 64;      // ...and this wide for a finger
  var MAX_WORLD = 1.0;    // metres: never grow a side beyond this

  function num(v, d) { return typeof v === 'number' && isFinite(v) ? v : d; }

  function minWorld(px, depth, fovDeg, viewH) {
    if (!(px > 0) || !(depth > 0) || !(viewH > 0) || !(fovDeg > 0)) return 0;
    return Math.min(MAX_WORLD, px * 2 * depth * Math.tan(fovDeg * Math.PI / 360) / viewH);
  }

  function grow(size, minW, scale) {
    var s = num(scale, 1) > 0 ? num(scale, 1) : 1, m = Math.min(MAX_WORLD, Math.max(0, num(minW, 0))) / s;
    return [0, 1, 2].map(function (i) { return Math.max(num(size && size[i], 0), m); });
  }

  function forView(size, o) {
    var px = o.touch ? TOUCH_PX : MIN_PX;
    return grow(size, minWorld(px, o.depth, o.fov, o.viewH), o.scale);
  }

  function screenDist(p, pointer) {
    if (!p || !pointer || !isFinite(p.x) || !isFinite(p.y)) return Infinity;
    return Math.hypot(p.x - pointer.x, p.y - pointer.y);
  }

  // Half the box's diagonal in screen px (`size` = local box, `scale` = the group's scale): how big the zone looks.
  function zoneRadiusPx(size, o) {
    if (!size || !(o.depth > 0) || !(o.viewH > 0) || !(o.fov > 0)) return 0;
    var d = Math.sqrt(num(size[0], 0) * num(size[0], 0) + num(size[1], 0) * num(size[1], 0) + num(size[2], 0) * num(size[2], 0));
    return 0.5 * d * (num(o.scale, 1) > 0 ? num(o.scale, 1) : 1) * o.viewH / (2 * o.depth * Math.tan(o.fov * Math.PI / 360));
  }

  // AS-0473: the nearness choosePick compares = pointer distance in units of the zone's own radius (never below MIN_PX / 2), so a
  // big mass (cuerpo) keeps taps that are well inside it, while a thin leg's small zone still wins taps close to the leg.
  function weighted(dist, radius) {
    return dist / Math.max(num(radius, 0), MIN_PX / 2);
  }

  SA.pickZone = { MIN_PX: MIN_PX, TOUCH_PX: TOUCH_PX, MAX_WORLD: MAX_WORLD, minWorld: minWorld, grow: grow, forView: forView, screenDist: screenDist,
    zoneRadiusPx: zoneRadiusPx, weighted: weighted };
})(typeof window !== 'undefined' ? window : globalThis);
