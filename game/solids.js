/* SA.solids: ONE list of every scenery item with a ground footprint, in a spatial grid (AS-0720, slice 1/4 of AS-0704). Pure: no THREE, no DOM;
 * loads in node:vm. Animals (game/wander.js) keep their centre plus body radius clear of it so they never stand inside a trunk, a rock or a wall.
 * Sizes come from data and the plan modules (decor rows x SA.decorPlan, SA.junglePlan, SA.desertPlan, SA.mountainPlan, SA.fallenLogs, SA.station,
 * SA.lookouts, SA.surfaces, SA.grottoPlan, SA.forestStreams), never from an animal id. A module that is not loaded is simply skipped.
 *
 *   An entry is a plain object { kind, shape: 'circle', x, z, r(, h) }  or  { kind, shape: 'box', x0, x1, z0, z1 }  (+ id for the grid; do not mutate).
 *   h (AS-0723) marks a LOW solid (rocks, logs, stream stones, flat boulders): its top, so the player can jump over it; no h = always blocks.
 *   The walking player reads the circles through SA.blocking.scenery() (AS-0723); 'peak' (decor peaks) and 'pool' (oasis / waterfall pool) are for it.
 *   kinds: 'tree' (decor trees), 'giant' (selva giants), 'rock' (decor rocks, cacti, stream stones), 'boulder' (montaña field + cliffs), 'log',
 *          'desert' (arch pillars, palms), 'grotto', 'station' (walls, crates, bed, boards: boxes), 'lookout' (tower base box), 'bridge' (rail posts).
 *   SA.solids.list()                 -> every entry (built once, lazily)
 *   SA.solids.query(x, z, r)         -> the SHARED array of entries a circle (x, z, r) really overlaps (grid lookup; reused buffer: read it at once,
 *                                       do not keep it; allocates nothing after the first calls)
 *   SA.solids.blocked(x, z, r, skip?) -> true when any entry overlaps; skip(entry) -> true ignores that entry
 *   SA.solids.depth(x, z, r, skip?)  -> deepest overlap (0 = clear): a body already inside may walk out when this shrinks
 *   SA.solids.setPlaced(records)     -> AS-0726: the player's solid placed props (kind 'prop', radius from data) join the grid; not in list() (see below)
 *   SA.solids.add(entry)             -> AS-0728: join the world at runtime (same entry shapes; copied, not kept); returns a stable id, or null for an invalid
 *                                       entry. Found by query/blocked/depth and listed in list(). Survives build() and setPlaced(); ids are never reused.
 *   SA.solids.remove(id)             -> take an added entry out of list() and the grid; an unknown id is a harmless no-op (returns false)
 *   SA.solids.build(src?)           -> rebuild from the plans (src is for tests: { entries: [...] } replaces the world); returns the list
 *   SA.solids.overlaps(entry, x, z, r)  the exact test; SA.solids.CELL the grid cell size
 */
(function (root) {
  'use strict';
  var SA = root.SA = root.SA || {};

  var CELL = 4, OFF = 4096, STRIDE = 16384;
  var TREE_TRUNK = 0.4, ROCK_FRAC = 0.8, CACTUS_FRAC = 0.6, GIANT_ROOT = 1.55;   // trunk base per unit of data radius / the giant's buttress flare (game/render/jungle-giants.js)
  var MIN_R = 0.12, TALL = 99;   // a plan's 4th number >= TALL means too tall to jump (stored with no h)

  var entries = [], placed = [], grid = null, stamps = null, stamp = 0, out = [], built = false;
  var runtime = new Map(), nextRid = 1, slots = 0, freeSlots = [];   // AS-0728: entries added at runtime (rid -> entry); grid slots (e.id) in use / released

  function num(v) { return typeof v === 'number' && isFinite(v); }
  function circle(kind, x, z, r, h) {
    if (!(num(x) && num(z) && num(r) && r > 0)) return;
    var e = { kind: kind, shape: 'circle', x: x, z: z, r: r };
    if (num(h) && h > 0 && h < TALL) e.h = h;   // a LOW solid (AS-0723): the player may jump over / land on it; no h = always blocks
    entries.push(e);
  }
  function box(kind, x0, x1, z0, z1) { if (num(x0) && num(x1) && num(z0) && num(z1) && x1 > x0 && z1 > z0) entries.push({ kind: kind, shape: 'box', x0: x0, x1: x1, z0: z0, z1: z1 }); }
  function circles(kind, list) { (list || []).forEach(function (s) { circle(kind, s[0], s[1], s[2], s[3]); }); }
  function safe(fn) { try { fn(); } catch (e) { if (root.SAT && root.SAT.error) root.SAT.error('solids.build', e); } }

  /** Exact overlap of the circle (x, z, r) with an entry. */
  function overlaps(e, x, z, r) { return penetration(e, x, z, r) > 0; }

  function penetration(e, x, z, r) {
    if (e.shape === 'circle') return e.r + r - Math.sqrt((e.x - x) * (e.x - x) + (e.z - z) * (e.z - z));
    var cx = x < e.x0 ? e.x0 : x > e.x1 ? e.x1 : x, cz = z < e.z0 ? e.z0 : z > e.z1 ? e.z1 : z;
    var d = Math.sqrt((cx - x) * (cx - x) + (cz - z) * (cz - z));
    if (d === 0) return r + Math.min(x - e.x0, e.x1 - x, z - e.z0, e.z1 - z);   // the centre is inside the box
    return r - d;
  }

  function decorEntries() {
    if (!SA.decorPlan || !SA.data) return;
    SA.decorPlan.plan({ seed: 42 }).forEach(function (d) {
      var row = null;
      try { row = SA.data.get('decor', d.decor); } catch (e) { row = null; }
      if (!row || !row.solid) return;
      var s = num(d.size) && d.size > 0 ? d.size : 1;
      if (row.kind) circle('tree', d.x, d.z, Math.max(MIN_R, TREE_TRUNK * row.radius * s));
      else if (typeof row.height === 'number') circle('rock', d.x, d.z, row.radius * s * ROCK_FRAC, row.height * s);
      else if (row.prick) circle('rock', d.x, d.z, row.radius * s * CACTUS_FRAC);
    });
  }

  function gatherWorld() {
    safe(decorEntries);
    safe(function () {
      if (!SA.junglePlan) return;
      var L = SA.junglePlan.get();
      L.giants.forEach(function (g) { circle('giant', g.x, g.z, Math.max(g.solidR || 0, (g.trunkR || 0) * GIANT_ROOT)); });
      L.waterfalls.forEach(function (w) { circles('boulder', w.cliffSolids); });
    });
    safe(function () { if (SA.peaks) SA.peaks.LIST.forEach(function (p) { circle('peak', p.x, p.z, SA.peaks.SOLID_R); }); });   // the climbable grey peaks: the walking player stops at their foot (AS-0723)
    safe(function () { if (SA.grottoPlan) circles('grotto', SA.grottoPlan.solids()); });
    safe(function () {
      if (!SA.mountainPlan) return;
      var L = SA.mountainPlan.get();
      L.boulders.forEach(function (b) { circle('boulder', b.x, b.z, b.r, b.h); });
      L.waterfalls.forEach(function (w) { circles('boulder', w.cliffSolids); circles('pool', w.poolSolid ? [w.poolSolid] : []); });
    });
    safe(function () { if (SA.fallenLogs) circles('log', SA.fallenLogs.solids()); });
    safe(function () { if (SA.forestStreams && SA.forestStreams.stoneSolids) circles('rock', SA.forestStreams.stoneSolids()); });
    safe(function () {
      if (!SA.desertPlan) return;
      var L = SA.desertPlan.get();
      if (L.arch) L.arch.pillars.forEach(function (p) { circle('desert', p.x, p.z, L.arch.pillarR); });
      if (L.oasis) {
        L.oasis.palms.forEach(function (p) { circle('desert', p.x, p.z, 0.35); });
        circle('pool', L.oasis.x, L.oasis.z, L.oasis.poolR);   // water: the walking player stops at its rim (wanderers already keep out via SA.desertPlan.near)
      }
    });
    safe(function () { if (SA.station && SA.station.collisionBoxes) SA.station.collisionBoxes().forEach(function (b) { box('station', b.x0, b.x1, b.z0, b.z1); }); });
    safe(function () {
      if (!SA.lookouts) return;
      SA.lookouts.towers().forEach(function (t) { box('lookout', t.x - t.base / 2, t.x + t.base / 2, t.z - t.base / 2, t.z + t.base / 2); });
    });
    safe(function () { if (SA.surfaces) circles('bridge', SA.surfaces.solids()); });
  }

  function cellKey(ix, iz) { return (ix + OFF) * STRIDE + (iz + OFF); }

  /** Visit every grid cell key an entry's bounding box touches. */
  function eachCell(e, fn) {
    var x0, x1, z0, z1;
    if (e.shape === 'circle') { x0 = e.x - e.r; x1 = e.x + e.r; z0 = e.z - e.r; z1 = e.z + e.r; } else { x0 = e.x0; x1 = e.x1; z0 = e.z0; z1 = e.z1; }
    for (var ix = Math.floor(x0 / CELL); ix <= Math.floor(x1 / CELL); ix++) {
      for (var iz = Math.floor(z0 / CELL); iz <= Math.floor(z1 / CELL); iz++) fn(cellKey(ix, iz));
    }
  }

  function index() {
    grid = new Map();
    var all = placed.length ? entries.concat(placed) : entries;
    stamps = new Int32Array(all.length);
    slots = all.length;
    freeSlots = [];
    all.forEach(function (e, i) {
      e.id = i;
      eachCell(e, function (k) {
        var cell = grid.get(k);
        if (!cell) grid.set(k, (cell = []));
        cell.push(e);
      });
    });
    stamp = 0;
  }

  function build(src) {
    entries = [];
    if (src && src.entries) src.entries.forEach(function (e) { entries.push(e.shape === 'box' ? { kind: e.kind, shape: 'box', x0: e.x0, x1: e.x1, z0: e.z0, z1: e.z1 } : (e.h > 0 ? { kind: e.kind, shape: 'circle', x: e.x, z: e.z, r: e.r, h: e.h } : { kind: e.kind, shape: 'circle', x: e.x, z: e.z, r: e.r })); });
    else gatherWorld();
    runtime.forEach(function (e) { entries.push(e); });   // AS-0728: runtime scenery outlives a rebuild
    index();
    built = true;
    return entries;
  }

  function ensure() { if (!built) build(); }
  function list() { ensure(); return entries; }

  /** AS-0726: the solid habitat props the player placed (records { prop, x, z }; SA.data 'props' rows with solid: true; flowers etc. are skipped).
   *  Replaces the previous placed set and re-indexes (only when something changed). They are queried like any other entry but are NOT in list():
   *  the walking player already gets them from SA.blocking.solidProps. A world rebuild (build) keeps them. */
  function setPlaced(records) {
    var next = [];
    (records || []).forEach(function (r) {
      var def = null;
      try { def = r && typeof r.prop === 'string' && SA.data ? SA.data.get('props', r.prop) : null; } catch (e) { def = null; }
      if (!def || !def.solid || !num(r.x) || !num(r.z) || !num(def.radius) || def.radius <= 0) return;
      var e = { kind: 'prop', shape: 'circle', x: r.x, z: r.z, r: def.radius };
      if (num(def.height) && def.height > 0) e.h = def.height;
      next.push(e);
    });
    var same = next.length === placed.length && next.every(function (e, i) { var p = placed[i]; return p.x === e.x && p.z === e.z && p.r === e.r; });
    if (same) return placed;
    placed = next;
    if (built) index();
    return placed;
  }

  /** AS-0728: add one solid at runtime. Returns its id (also e.rid on the stored entry), or null when the entry is not a valid circle / box. */
  function add(spec) {
    if (!spec || typeof spec !== 'object') return null;
    var e;
    if (spec.shape === 'box') {
      if (!(num(spec.x0) && num(spec.x1) && num(spec.z0) && num(spec.z1) && spec.x1 > spec.x0 && spec.z1 > spec.z0)) return null;
      e = { kind: spec.kind, shape: 'box', x0: spec.x0, x1: spec.x1, z0: spec.z0, z1: spec.z1 };
    } else if (spec.shape === 'circle') {
      if (!(num(spec.x) && num(spec.z) && num(spec.r) && spec.r > 0)) return null;
      e = { kind: spec.kind, shape: 'circle', x: spec.x, z: spec.z, r: spec.r };
      if (num(spec.h) && spec.h > 0 && spec.h < TALL) e.h = spec.h;
    } else return null;
    ensure();
    var rid = nextRid++;
    e.rid = rid;
    e.id = freeSlots.length ? freeSlots.pop() : slots++;
    if (e.id >= stamps.length) { var bigger = new Int32Array(Math.max(16, stamps.length * 2, e.id + 1)); bigger.set(stamps); stamps = bigger; }
    eachCell(e, function (k) {
      var cell = grid.get(k);
      if (!cell) grid.set(k, (cell = []));
      cell.push(e);
    });
    entries.push(e);
    runtime.set(rid, e);
    return rid;
  }

  /** AS-0728: remove a solid added with add(). Unknown ids (never issued, already removed, a static entry's id) do nothing and return false. */
  function remove(rid) {
    var e = runtime.get(rid);
    if (!e) return false;
    runtime.delete(rid);
    var at = entries.indexOf(e);
    if (at >= 0) entries.splice(at, 1);
    eachCell(e, function (k) {
      var cell = grid.get(k);
      if (!cell) return;
      var i = cell.indexOf(e);
      if (i >= 0) cell.splice(i, 1);
      if (!cell.length) grid.delete(k);
    });
    freeSlots.push(e.id);
    return true;
  }

  function query(x, z, r) {
    ensure();
    out.length = 0;
    if (!entries.length && !placed.length) return out;
    if (++stamp > 2147483000) { stamps.fill(0); stamp = 1; }
    var ix0 = Math.floor((x - r) / CELL), ix1 = Math.floor((x + r) / CELL), iz0 = Math.floor((z - r) / CELL), iz1 = Math.floor((z + r) / CELL);
    for (var ix = ix0; ix <= ix1; ix++) {
      for (var iz = iz0; iz <= iz1; iz++) {
        var cell = grid.get(cellKey(ix, iz));
        if (!cell) continue;
        for (var i = 0; i < cell.length; i++) {
          var e = cell[i];
          if (stamps[e.id] === stamp) continue;
          stamps[e.id] = stamp;
          if (penetration(e, x, z, r) > 0) out.push(e);
        }
      }
    }
    return out;
  }

  function blocked(x, z, r, skip) {
    var hits = query(x, z, r || 0);
    for (var i = 0; i < hits.length; i++) if (!skip || !skip(hits[i])) return true;
    return false;
  }

  function depth(x, z, r, skip) {
    var hits = query(x, z, r || 0), worst = 0;
    for (var i = 0; i < hits.length; i++) {
      if (skip && skip(hits[i])) continue;
      var p = penetration(hits[i], x, z, r || 0);
      if (p > worst) worst = p;
    }
    return worst;
  }

  SA.solids = { CELL: CELL, build: build, list: list, add: add, remove: remove, setPlaced: setPlaced, query: query, blocked: blocked, depth: depth, overlaps: overlaps, penetration: penetration };
})(typeof window !== 'undefined' ? window : globalThis);
