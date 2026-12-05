/* SA.photoOccluders: the real 3D volumes that hide an animal from the camera (AS-0708, slice 2 of AS-0695). Pure: no THREE, no DOM;
 * loads in node:vm. The walk list ([[x, z, r(, h)]] ground circles) is only a footprint; a frog behind a tree seen from a treetop needs the
 * trunk AND the canopy at their real heights. Everything here is built from data (decor rows, SA.perch.KINDS, the plans), never an animal id.
 * The volumes are the shapes SA.photo.subjects takes: spheres { centre, radius } and boxes { centre, half } (see game/photo-frame.js).
 *
 *   SA.photoOccluders.build(src) -> [volume]   src (every key optional; junk is skipped, never throws):
 *       decor   [{ x, y?, z, decor, scale? }]  placed decor (y = ground there). A decor row with `kind` (a tree) -> a trunk box + a canopy sphere
 *                                              at the SA.perch.KINDS height; a row with `height` (rocks) -> a box at its real height x scale;
 *                                              another small solid (cactus) -> a box SOLID_H tall; a big one (a peak) is terrain, left to the ground ray
 *       giants  [{ x, y, z, trunkR, topY, canopyR }]  the selva's giant trees (SA.junglePlan.get().giants): trunk box + flat canopy slab
 *       solids  [[x, z, r, h]]                 low/tall footprints with a height (fallen logs, stream stones, boulders, desert rocks, grotto walls) -> boxes
 *       towers  [{ x, z, groundY, topY, base, platform }]  lookout towers (SA.lookouts.towers()): the platform slab and the four legs
 *       boxes   [{ x0, x1, z0, z1, y0, y1 }]   building boxes (SA.station.collisionBoxes()); `roof` { x0, x1, z0, z1, y, thickness } adds the roof slab
 *       props   [{ prop, x, z, y? }]           placed habitat props (SA.habitat.list()); a solid prop's data `occluder` { kind, height } (game/data/props.js,
 *                                              AS-0709) gives a tree (trunk + crown), a rock (box), a canopy (slab) or nothing (a flat pond); no id checks
 *       ground  function (x, z) -> height      the terrain: solids and towers stand on it when they carry no y
 *   SA.photoOccluders.KIND_CANOPY(kindHeight, scale) -> { y, r }   the canopy sphere of a tree whose perch height is kindHeight
 *   SA.photoOccluders.SOLID_H  default height of a small solid decor item without data height
 */
(function (root) {
  'use strict';
  var SA = root.SA = root.SA || {};
  var SOLID_H = 1.6, TRUNK_FRAC = 0.3, PEAK_RADIUS = 1.5;

  function num(v, d) { return typeof v === 'number' && isFinite(v) ? v : d; }
  function box(x0, x1, z0, z1, y0, y1) {
    if (!(x1 > x0 && z1 > z0 && y1 > y0)) return null;
    return { centre: { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2 }, half: { x: (x1 - x0) / 2, y: (y1 - y0) / 2, z: (z1 - z0) / 2 } };
  }
  function ball(x, y, z, r) { return r > 0 ? { centre: { x: x, y: y, z: z }, radius: r } : null; }
  function put(out, v) { if (v) out.push(v); }

  /** A tree's canopy ball from its perch (standing) height: it sits over the upper part of the tree and its top reaches that height. */
  function KIND_CANOPY(kindHeight, scale) {
    var s = num(scale, 1) > 0 ? num(scale, 1) : 1, h = num(kindHeight, 4) * s;
    return { y: h * 0.78, r: h * 0.2 + 0.7 * s };
  }

  function decorVolumes(out, list, ground) {
    var K = SA.perch && SA.perch.KINDS;
    list.forEach(function (d) {
      if (!d || typeof d.x !== 'number' || typeof d.z !== 'number' || typeof d.decor !== 'string') return;
      var row = null;
      try { row = SA.data.get('decor', d.decor); } catch (e) { row = null; }
      if (!row || !row.solid) return;
      var s = num(d.scale, 1) > 0 ? num(d.scale, 1) : 1, g = typeof d.y === 'number' ? d.y : ground(d.x, d.z);
      if (row.kind) {
        var k = K && (K[row.kind] || K.jungle), h = k ? k.height : 4.5;
        var tr = Math.max(0.12, row.radius * TRUNK_FRAC * s), c = KIND_CANOPY(h, s);
        put(out, box(d.x - tr, d.x + tr, d.z - tr, d.z + tr, g, g + h * s * 0.8));      // the trunk
        put(out, ball(d.x, g + c.y, d.z, c.r));                                          // the crown
      } else if (typeof row.height === 'number') {                                       // a rock: its real height, a squat footprint
        var rr = row.radius * s * 0.8;
        put(out, box(d.x - rr, d.x + rr, d.z - rr, d.z + rr, g, g + row.height * s));
      } else if (row.radius <= PEAK_RADIUS) {                                            // a cactus and the like
        var cr = row.radius * s * 0.6;
        put(out, box(d.x - cr, d.x + cr, d.z - cr, d.z + cr, g, g + SOLID_H * s));
      }                                                                                  // else a peak: terrain, the ground ray blocks it
    });
  }

  function propVolumes(out, list, ground) {
    list.forEach(function (r) {
      if (!r || typeof r.x !== 'number' || typeof r.z !== 'number' || typeof r.prop !== 'string') return;
      var def = null;
      try { def = SA.data.get('props', r.prop); } catch (e) { def = null; }
      var o = def && def.solid ? def.occluder : null;
      if (!o || o.kind === 'none' || !(o.height > 0)) return;
      var g = typeof r.y === 'number' ? r.y : ground(r.x, r.z), rad = def.radius, h = o.height;
      if (o.kind === 'tree') {
        var tr = Math.max(0.12, rad * 0.25), cr = rad * 0.9;
        put(out, box(r.x - tr, r.x + tr, r.z - tr, r.z + tr, g, g + h * 0.6));           // the trunk
        put(out, ball(r.x, g + h - cr, r.z, cr));                                          // the crown, topping out at the data height
      } else if (o.kind === 'canopy') {
        var sr = rad * 0.9;
        put(out, box(r.x - sr, r.x + sr, r.z - sr, r.z + sr, g + h - 0.6, g + h));       // a slab on a pole: you see under it
      } else {                                                                           // a rock: a squat box of its real height
        var rr = rad * 0.8;
        put(out, box(r.x - rr, r.x + rr, r.z - rr, r.z + rr, g, g + h));
      }
    });
  }

  function build(src) {
    src = src || {};
    var out = [], ground = typeof src.ground === 'function' ? function (x, z) { return num(src.ground(x, z), 0); } : function () { return 0; };
    try { decorVolumes(out, Array.isArray(src.decor) ? src.decor : [], ground); } catch (e) { /* a bad row never breaks the shutter */ }
    try { propVolumes(out, Array.isArray(src.props) ? src.props : [], ground); } catch (e) { /* a bad record never breaks the shutter */ }
    (Array.isArray(src.giants) ? src.giants : []).forEach(function (t) {
      if (!t || typeof t.x !== 'number' || typeof t.z !== 'number' || !(t.topY > 0)) return;
      var g = num(t.y, ground(t.x, t.z)), tr = num(t.trunkR, 1.9) * 0.8, cr = num(t.canopyR, 5) * 0.85;
      put(out, box(t.x - tr, t.x + tr, t.z - tr, t.z + tr, g, t.topY - 0.5));
      put(out, box(t.x - cr, t.x + cr, t.z - cr, t.z + cr, t.topY - 2, t.topY));
    });
    (Array.isArray(src.solids) ? src.solids : []).forEach(function (s) {
      if (!s || !(s[2] > 0) || !(s[3] > 0)) return;
      var g = ground(s[0], s[1]), r = s[2] * 0.85;
      put(out, box(s[0] - r, s[0] + r, s[1] - r, s[1] + r, g, g + s[3]));
    });
    (Array.isArray(src.towers) ? src.towers : []).forEach(function (t) {
      if (!t || typeof t.x !== 'number' || typeof t.z !== 'number' || !(t.topY > 0)) return;
      var gy = num(t.groundY, ground(t.x, t.z)), p = num(t.platform, 4) / 2, b = num(t.base, 2) / 2, leg = 0.15;
      put(out, box(t.x - p, t.x + p, t.z - p, t.z + p, t.topY - 0.3, t.topY));
      [-1, 1].forEach(function (sx) { [-1, 1].forEach(function (sz) {
        put(out, box(t.x + sx * b - leg, t.x + sx * b + leg, t.z + sz * b - leg, t.z + sz * b + leg, gy, t.topY - 0.3));
      }); });
    });
    (Array.isArray(src.boxes) ? src.boxes : []).forEach(function (b) { if (b) put(out, box(b.x0, b.x1, b.z0, b.z1, b.y0, b.y1)); });
    var r = src.roof;
    if (r && typeof r.y === 'number') put(out, box(r.x0, r.x1, r.z0, r.z1, r.y, r.y + num(r.thickness, 0.3)));
    return out;
  }

  SA.photoOccluders = { build: build, KIND_CANOPY: KIND_CANOPY, SOLID_H: SOLID_H };
})(typeof window !== 'undefined' ? window : globalThis);
