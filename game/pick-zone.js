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
 *   drawnRadiusPx(size, o) -> px radius of a part's DRAWN mesh on screen: its mean half-extent (size = the mesh's [x,y,z]),
 *       o = { depth, fov, viewH, scale? } (0 when unknown)
 *   nearScore(distPx, radiusPx, touch?) -> the "how near is this part" the picker ranks by (AS-0490): the pointer's distance from the
 *       part's centre as a fraction of the part's own tap radius, max(drawn radius, half the minimum zone width). 0 = dead centre,
 *       1 = on the edge of its zone. A big part's centre is far from most of its area, so raw pixels let a small part's enlarged zone
 *       steal taps on the cheek or flank; as a fraction each part is judged by its own size, and a tap on a small part still wins it.
 * Overlapping zones: SA.animalPlan.choosePick(hits, near) picks, among hits just behind the nearest surface, the part whose
 * centre is nearest the pointer (`near(hit)` = px), so a big part's zone never swallows a small one beside it.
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

  function drawnRadiusPx(size, o) {
    if (!size || !o || !(o.depth > 0) || !(o.viewH > 0) || !(o.fov > 0)) return 0;
    var mean = (num(size[0], 0) + num(size[1], 0) + num(size[2], 0)) / 3, sc = num(o.scale, 1) > 0 ? num(o.scale, 1) : 1;
    return mean * sc / 2 * o.viewH / (2 * o.depth * Math.tan(o.fov * Math.PI / 360));
  }

  function nearScore(distPx, radiusPx, touch) {
    var d = num(distPx, Infinity), floor = (touch ? TOUCH_PX : MIN_PX) / 2;
    return d / Math.max(floor, num(radiusPx, 0));
  }

  SA.pickZone = { drawnRadiusPx: drawnRadiusPx, nearScore: nearScore, MIN_PX: MIN_PX, TOUCH_PX: TOUCH_PX, MAX_WORLD: MAX_WORLD, minWorld: minWorld, grow: grow, forView: forView, screenDist: screenDist };
})(typeof window !== 'undefined' ? window : globalThis);
