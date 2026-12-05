/* SA.habitat: pure habitat-sandbox logic (no THREE, no DOM; unit-tested in node:vm).
 * Needs SA.map, SA.data (kind "props"), SA.save.
 *
 *   SA.habitat.snap(v)                       grid-snaps a world coordinate (GRID units)
 *   SA.habitat.check(propId, x, z)           -> { ok, reason?, x, z } for the snapped spot. reason is one of
 *                                            unknown | bounds | terrain | biome | building | occupied | full | stars
 *                                            (building: within ~1.5 m of the station / a tower, or in the door approach: game/habitat-clearance.js)
 *   SA.habitat.preview(propId, {x,z})        -> { x, z, valid, reason? } snapped spot + green/red validity for the ghost, or null
 *   SA.habitat.place(propId, x, z)           validates, spends the stars and saves a record in save.placedProps:
 *                                            { status: 'placed', prop: { id, prop, x, z }, stars } | { status: 'rejected', reason }
 *   SA.habitat.remove(placedId)              refunds the stars: { status: 'removed', refund, stars, prop } | { status: 'missing' }
 *   SA.habitat.cleanup()                     on load: removes saved props that break the building rule and refunds their stars:
 *                                            { removed: [record], refund, stars } (never throws; junk records are kept as they are)
 *   SA.habitat.syncSolids()                  AS-0726: puts the solid placed props into SA.solids (place/remove/cleanup call it; restore on load)
 *   SA.habitat.list()                    valid placed records from the save (corrupt entries are skipped)
 *   SA.habitat.rayToGround(origin, dir)      -> { x, z } where a camera ray meets the terrain, or null
 */
(function (root) {
  'use strict';
  var SA = root.SA;

  var GRID = 2;          // world units between grid cells
  var MAX_PROPS = 60;    // keeps the scene light on classroom hardware

  function snap(v) { return Math.round(v / GRID) * GRID + 0; }   // "+ 0" turns -0 into 0

  function isRecord(r) {
    return !!r && typeof r.id === 'string' && typeof r.prop === 'string' && typeof r.x === 'number' && typeof r.z === 'number' &&
      isFinite(r.x) && isFinite(r.z) && !!SA.data.get('props', r.prop);
  }

  function list() { return (SA.save.get().placedProps || []).filter(isRecord); }

  // AS-0726: keep SA.solids (the wanderers' / followers' body footprints) in step with the saved props. Only solid props count (setPlaced skips flowers).
  function syncSolids() {
    try { if (SA.solids && SA.solids.setPlaced) SA.solids.setPlaced(list()); } catch (e) { /* never block placing */ }
  }

  function onLand(x, z) { return SA.map.groundHeight(x, z) >= SA.map.WATER_LEVEL + 0.3; }

  function check(propId, x, z) {
    var def = SA.data.get('props', propId);
    var sx = snap(x), sz = snap(z), B = SA.map.BOUNDS;
    var out = function (reason) { return { ok: !reason, reason: reason, x: sx, z: sz }; };
    if (!def) return out('unknown');
    if (typeof x !== 'number' || typeof z !== 'number' || !isFinite(x) || !isFinite(z)) return out('bounds');
    if (sx < B.minX + GRID || sx > B.maxX - GRID || sz < B.minZ + GRID || sz > B.maxZ - GRID) return out('bounds');
    if (def.biomes.indexOf(SA.map.biomeAt(sx)) < 0) return out('biome');
    var ok = def.where === 'shore' ? (SA.map.isWater(sx, sz) || SA.map.nearWater(sx, sz, 2)) : onLand(sx, sz);
    if (!ok) return out('terrain');
    if (SA.habitatClearance && SA.habitatClearance.blocked(def.radius, sx, sz)) return out('building');   // AS-0538: no half-buried props
    var placed = list();
    if (placed.some(function (r) { return r.x === sx && r.z === sz; })) return out('occupied');
    if (placed.length >= MAX_PROPS) return out('full');
    if (SA.save.get().stars < def.cost) return out('stars');
    return out(null);
  }

  // Hover/drag preview: the snapped spot plus whether a tap there would place the prop (green) or not (red).
  // -> { x, z, valid, reason? } or null when there is no usable pointer point / prop.
  function preview(propId, pt) {
    if (!propId || !pt || typeof pt.x !== 'number' || typeof pt.z !== 'number' || !isFinite(pt.x) || !isFinite(pt.z)) return null;
    if (!SA.data.get('props', propId)) return null;
    var c = check(propId, pt.x, pt.z);
    return { x: c.x, z: c.z, valid: !!c.ok, reason: c.reason };
  }

  function nextId(placed) {
    var n = 0;
    placed.forEach(function (r) {
      var m = /^p(\d+)$/.exec(r.id);
      if (m) n = Math.max(n, parseInt(m[1], 10));
    });
    return 'p' + (n + 1);
  }

  function place(propId, x, z) {
    var c = check(propId, x, z);
    if (!c.ok) return { status: 'rejected', reason: c.reason };
    var def = SA.data.get('props', propId);
    var placed = list();
    var rec = { id: nextId(placed), prop: propId, x: c.x, z: c.z };
    var stars = SA.save.get().stars - def.cost;
    SA.save.update({ stars: stars, placedProps: placed.concat([rec]) });
    syncSolids();
    return { status: 'placed', prop: rec, stars: stars };
  }

  function remove(placedId) {
    var placed = list();
    var rec = placed.filter(function (r) { return r.id === placedId; })[0];
    if (!rec) return { status: 'missing' };
    var refund = SA.data.get('props', rec.prop).cost;
    var stars = SA.save.get().stars + refund;
    SA.save.update({ stars: stars, placedProps: placed.filter(function (r) { return r !== rec; }) });
    syncSolids();
    return { status: 'removed', refund: refund, stars: stars, prop: rec };
  }

  // AS-0539: old saves may hold props inside or against the station / a tower / the door approach. Remove exactly those (only the
  // 'building' rule counts; other reasons never remove anything) and refund their stars. Malformed records are left untouched.
  // -> { removed: [record, ...], refund, stars }
  function cleanup() {
    var out = { removed: [], refund: 0, stars: 0 };
    var s = SA.save.get(), all = Array.isArray(s.placedProps) ? s.placedProps : [];
    out.stars = typeof s.stars === 'number' ? s.stars : 0;
    if (!SA.habitatClearance) { syncSolids(); return out; }
    var drop = all.filter(function (r) {
      return isRecord(r) && SA.habitatClearance.blocked(SA.data.get('props', r.prop).radius, r.x, r.z);
    });
    if (!drop.length) { syncSolids(); return out; }
    drop.forEach(function (r) { out.refund += SA.data.get('props', r.prop).cost || 0; });
    out.removed = drop;
    out.stars += out.refund;
    SA.save.update({ stars: out.stars, placedProps: all.filter(function (r) { return drop.indexOf(r) < 0; }) });
    syncSolids();
    return out;
  }

  // The terrain is a gentle heightfield, so march the ray onto the y=0 plane then refine against groundHeight.
  function rayToGround(origin, dir) {
    if (!origin || !dir || dir.y >= -1e-6) return null;
    var t = -origin.y / dir.y, x = 0, z = 0;
    for (var i = 0; i < 4; i++) {
      x = origin.x + dir.x * t; z = origin.z + dir.z * t;
      t = (SA.map.groundHeight(x, z) - origin.y) / dir.y;
    }
    x = origin.x + dir.x * t; z = origin.z + dir.z * t;
    return isFinite(x) && isFinite(z) ? { x: x, z: z } : null;
  }

  SA.habitat = { GRID: GRID, MAX_PROPS: MAX_PROPS, snap: snap, check: check, place: place, remove: remove, cleanup: cleanup, list: list, syncSolids: syncSolids, preview: preview, rayToGround: rayToGround };
})(typeof window !== 'undefined' ? window : globalThis);
