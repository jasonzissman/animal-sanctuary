/* SA.animalPlan: pure assembly plan for animals (no THREE, no DOM; unit-tested in node:vm).
 *
 * plan(animal, partDefs?) -> [ { animalId, part, builder, size, worldSize, pickSize, color,
 *                                position, rotation, index, count, side } ]
 *   - one entry per part INSTANCE (count: 4 gives 4 entries, index 0..3). A parts[] entry's `also` extras add more specs
 *     with the same part key, one per instance of each extra; `index` then keeps counting across the entry (0..n-1, unique)
 *   - builder      primitive name from the part definition (box | sphere | cone | cylinder)
 *   - shape        'tapered' | 'capsule' | null (AS-0404): a cylinder piece of a part in LIMB_SHAPES (patas -> tapered: narrower
 *                  and rounded at the bottom; cuello -> capsule: rounded ends) is drawn with that smoother geometry. The
 *                  builder, size and pick sizes are unchanged, so fit tests and picking behave exactly as before.
 *   - worldSize    [x,y,z] extents of the part in animal space (the data "scale"; a number means uniform)
 *   - size         local extents to give the unit primitive BEFORE `rotation` (axis-swapped when the
 *                  primitive is turned to point forward/back, so worldSize always holds)
 *   - pickSize     the invisible tap volume, in the same local frame as `size` (so it follows `rotation`):
 *                  PICK_SCALE (1.6x) for small parts, BIG_PICK_SCALE (1.0x) for big masses (cuerpo, cabeza,
 *                  caparazon: world volume > BIG_VOLUME) so they do not swallow their neighbours
 *   - pickVolume   volume of the pick box; choosePick prefers the smallest (most specific) one
 *   - position     [x,y,z] in animal space (+z is forward, +y up; the animal's left is +x)
 *   - rotation     [rx,ry,rz] radians (Euler XYZ)
 *   - extra        true for pieces from an entry's `also` list (neck segments, knees, feet); false for the part itself
 *   - foot         'paw' | 'hoof' | 'claw' | 'webbed' | undefined (AS-0406): set on the generated foot at the end of each leg when animal.feet is one
 *                  of those (builder is then the same name; see SA.render.buildAnimals). Feet are extra pieces tagged 'patas'.
 *   - gradient     true for body / head / neck pieces that stand upright: the renderer gives them a darker-back, lighter-belly
 *                  vertex-colour gradient (AS-0407). Coat markings are planned separately by SA.animalMarkings (game/animal-markings.js).
 *   - side         'left' | 'right' | null (null when centred)
 *   - pupil        '#rrggbb' | null: the data's pupil colour; the renderer adds a small sphere child in front of the part
 *   - eyelid       '#rrggbb' | null (eyes only): the eyelid colour = the entry's optional `eyelid`, else the head's (or body's) colour;
 *                  the renderer adds a half-sphere lid and a white highlight as children (AS-0405)
 * Instances spread symmetrically using |offset.x| as half-width: 2 -> left/right, 4 -> 2x2 grid
 * (rows at +-1.2 * half-width in z), other counts -> evenly across [-w, +w].
 *
 * choosePick(hits) -> the hit the player meant. `hits` are Raycaster results (nearest first) on pick volumes.
 * Among hits within PICK_DEPTH of the nearest one the SMALLEST pick volume wins (ojos beat cabeza, patas beat
 * cuerpo); ties go to the nearest. Parts far behind the first surface are ignored, so you cannot tap an eye
 * through the back of the head.
 * choosePick(hits, near?) (AS-0400): with `near(hit)` (px from the pointer to the part's projected centre, SA.pickZone) the pick
 * volumes are screen-enlarged and overlap, so among those eligible hits the part NEAREST the pointer wins (ties: smallest
 * volume, then nearest surface). Without `near` the smallest volume wins as before.
 * choosePick(hits, near?, want?) (AS-0491): want = { animalId?, part } is the part the active task asks for (SA.picking.wantedPart()).
 * If one of the eligible overlapping hits IS that part it wins (several of it: nearest the pointer, then smallest volume). With no
 * wanted part among the hits the rule above applies unchanged, so it never blocks a pick: a wrong part still gets its funny reaction.
 *
 * placements(animals, opts) -> { <animalId>: { x, z, y, rotY } } deterministic spots on dry ground in each
 * animal's biome (uses SA.map). opts.avoid = [[x,z],...] points (e.g. trees) to keep clear of.
 *
 * herdPlacements(animals, opts) -> [ { instanceId: '<animalId>#<n>', animalId, x, z, y, rotY, radius } ] `animal.herd` (1-5, per baseline
 * 56 x 72 strip; scaled by the biome strip's area through SA.map.scaleCount, AS-0736; species with no `herd` stay single)
 * spread-out instances per species, each with its own wander home (see below). Pure planning only: nothing renders them yet.
 */
(function (root) {
  'use strict';
  var SA = root.SA;

  var PICK_SCALE = 1.6;
  var BIG_PICK_SCALE = 1.0;
  var BIG_VOLUME = 0.2;       // world volume above which a part is a big mass
  var PICK_DEPTH = 0.3;      // how far behind the nearest hit a smaller part can still be picked
  var WANTED_DEPTH = 1.0;    // AS-0491: how far behind the nearest hit the part the active task asks for can still be picked
  var DEFAULT_SPREAD = 0.3;   // half-width used when a multi-count part has offset.x === 0
  var ROW_FACTOR = 1.2;
  var TILT = { top: 0.2, side: 0.3 };
  var HALF_PI = Math.PI / 2;
  var LIMB_SHAPES = { patas: 'tapered', cuello: 'capsule' };   // default smooth shape per part key; only cylinder pieces take it

  var GRADIENT_PARTS = { cuerpo: true, cabeza: true, cuello: true };   // AS-0407: darker back, lighter belly (vertex colours) on these
  var UPRIGHT = 0.5;   // ...unless the piece is turned onto its side (its local y is then not "up"), e.g. a neck pointing forward

  function vec(scale) {
    return Array.isArray(scale) ? [scale[0], scale[1], scale[2]] : [scale, scale, scale];
  }

  /** Offsets [dx, dz] (relative to the part offset) for each instance of a `count`-part. */
  function layout(count, spread, row) {
    var out = [], i;
    if (count === 1) return [[0, 0]];
    if (count === 2) return [[-spread, 0], [spread, 0]];
    if (count === 4) {
      var z = row || spread * ROW_FACTOR;
      return [[-spread, z], [spread, z], [-spread, -z], [spread, -z]];
    }
    for (i = 0; i < count; i++) out.push([-spread + (2 * spread * i) / (count - 1), 0]);
    return out;
  }

  /** Default eyelid colour: the animal's head colour, else its body colour (null when it has neither). */
  function skinColor(animal) {
    var k, e;
    for (k = 0; k < 2; k++) {
      e = animal.parts.filter(function (x) { return x.part === (k ? 'cuerpo' : 'cabeza'); })[0];
      if (e) return e.color;
    }
    return null;
  }

  function sign(n) { return n > 1e-9 ? 1 : n < -1e-9 ? -1 : 0; }

  /** Turn the part to point along z for forward/back anchored cones and cylinders. */
  function orientation(def, builder) {
    var long = builder === 'cone' || builder === 'cylinder' || builder === 'tube' || builder === 'curl' || builder === 'capsule';
    if (long && def.anchor === 'front') return HALF_PI;
    // a cone / tube / curl points its tip back (thick end at the body); a cylinder / capsule is symmetric
    if (long && def.anchor === 'back') return builder === 'cylinder' || builder === 'capsule' ? HALF_PI : -HALF_PI;
    return 0;
  }

  /** Expand one piece (a parts[] entry, or one of its `also` extras) into one spec per instance. A piece may set
   *  `rot` [rx,ry,rz] (radians; replaces the automatic turn, and `scale` is then used as-is) and `row` (half-spacing in z
   *  of the two rows of a count-4 piece; default 1.2 x the x half-width). An extra inherits part/builder/color from `base`. */
  function pieces(animal, def, entry, base, out) {
    var world = vec(entry.scale);
    var builder = entry.builder || base.builder || def.builder;   // an animal may draw a part with another primitive (zigzag tail, blocky head)
    var rot = entry.rot;
    var rx = rot ? 0 : orientation(def, builder);
    var local = rx ? [world[0], world[2], world[1]] : world.slice();
    var ps = world[0] * world[1] * world[2] > BIG_VOLUME ? BIG_PICK_SCALE : PICK_SCALE;
    var pickSize = [local[0] * ps, local[1] * ps, local[2] * ps];
    var spread = Math.abs(entry.offset[0]) || DEFAULT_SPREAD;
    layout(entry.count, spread, entry.row).forEach(function (spot, i) {
      var x = entry.count === 1 ? entry.offset[0] : spot[0];
      var side = sign(x);
      var rz = !rx && !rot && entry.count > 1 && TILT[def.anchor] ? -side * TILT[def.anchor] : 0;
      out.push({
        animalId: animal.id, part: base.part, builder: builder, shape: builder === 'cylinder' && LIMB_SHAPES[base.part] || null, color: entry.color || base.color,
        pupil: entry.pupil || (entry === base ? null : base.pupil) || null,
        eyelid: base.part === 'ojos' ? entry.eyelid || base.eyelid || skinColor(animal) || entry.color || base.color : null,
        gradient: !!GRADIENT_PARTS[base.part] && Math.cos(rot ? rot[0] : rx) > UPRIGHT,
        size: local.slice(), worldSize: world.slice(),
        pickSize: pickSize, pickVolume: pickSize[0] * pickSize[1] * pickSize[2],
        position: [x, entry.offset[1], entry.offset[2] + spot[1]],
        rotation: rot ? [rot[0], rot[1], rot[2]] : [rx, 0, rz], index: i, count: entry.count, extra: entry !== base,
        side: side > 0 ? 'left' : side < 0 ? 'right' : null,
      });
    });
  }

  // AS-0406: the foot an animal's `feet` data value puts at the end of every `patas` leg. A foot is an extra piece of the leg
  // (tagged 'patas', extra: true, so it rides with the leg swing). Sizes derive from the leg's width/height; the foot's bottom
  // sits exactly at the leg's bottom, so ground contact is unchanged. Builders: 'paw' = rounded (flattened sphere), 'hoof' =
  // dark flat cylinder, 'claw' = a small pad (the renderer adds the claw cones), 'webbed' = a flat triangle. `forward` shifts the foot toward the toes.
  var HOOF_COLOR = '#2e2622';
  var FEET = {
    paw:  { width: 1.3, depth: 1.7, height: 0.6, cap: 0.4, forward: 0.25, color: null },
    hoof: { width: 1.1, depth: 1.1, height: 0.5, cap: 0.25, forward: 0, color: HOOF_COLOR },
    claw: { width: 1.2, depth: 1.5, height: 0.4, cap: 0.3, forward: 0.2, color: null },
    webbed: { width: 2.4, depth: 2.6, height: 0.25, cap: 0.18, forward: 0.55, color: null }   // AS-0411: a flat fan (the renderer draws a triangle), wide at the toes
  };

  function footSpec(leg, kind) {
    var f = FEET[kind], w = Math.max(leg.worldSize[0], leg.worldSize[2]);
    var h = Math.min(w * f.height, leg.worldSize[1] * f.cap);
    var world = [w * f.width, h, w * f.depth];
    var pickSize = world.map(function (n) { return n * PICK_SCALE; });
    return {
      animalId: leg.animalId, part: leg.part, builder: kind, foot: kind, shape: null, color: f.color || leg.color, pupil: null, eyelid: null,
      size: world.slice(), worldSize: world, pickSize: pickSize, pickVolume: pickSize[0] * pickSize[1] * pickSize[2],
      position: [leg.position[0], leg.position[1] - leg.worldSize[1] / 2 + h / 2, leg.position[2] + w * f.forward],
      rotation: [0, 0, 0], index: 0, count: leg.count, extra: true, side: leg.side
    };
  }

  /** One foot per leg (the non-extra specs of a `patas` entry, from out[from]) when the animal's `feet` is paw | hoof | claw | webbed. */
  function addFeet(animal, from, out) {
    if (!FEET[animal.feet]) return;
    out.slice(from).filter(function (s) { return !s.extra; }).forEach(function (leg) { out.push(footSpec(leg, animal.feet)); });
  }

  /** An entry's optional `also` pieces (neck segments, knee bumps, feet...) are extra meshes tagged with the SAME part key,
   *  so tapping one answers as that part. `index` keeps counting up across the entry, so each mesh of a part is unique. */
  function plan(animal, partDefs) {
    var lookup = partDefs
      ? function (key) { return Array.isArray(partDefs) ? partDefs.filter(function (d) { return d.key === key; })[0] : partDefs[key]; }
      : function (key) { return SA.data.get('parts', key); };
    var out = [];
    animal.parts.forEach(function (entry) {
      var def = lookup(entry.part);
      if (!def) throw new Error('animal ' + animal.id + ': no part definition for ' + JSON.stringify(entry.part));
      var from = out.length;
      pieces(animal, def, entry, entry, out);
      (entry.also || []).forEach(function (extra) { pieces(animal, def, extra, entry, out); });
      if (entry.part === 'patas') addFeet(animal, from, out);
      for (var k = from; k < out.length; k++) out[k].index = k - from;
    });
    return out;
  }

  function choosePick(hits, near, want) {
    if (!hits || !hits.length) return null;
    var limit = hits[0].distance + PICK_DEPTH, wlimit = hits[0].distance + WANTED_DEPTH, best = null, bd = 0, wanted = false;
    var wp = want && typeof want.part === 'string' ? want.part : '';
    var isWanted = function (u) { return !!wp && u.part === wp && (!want.animalId || u.animalId === want.animalId); };
    // AS-0491: if the ray passes through the part the task asks for (a little deeper than other parts, since the enlarged volumes of a
    // head or body in front would otherwise hide a tail behind them), only that part's hits compete.
    if (wp) hits.forEach(function (h) {
      var u = h.object && h.object.userData;
      if (h.distance <= wlimit && u && u.pickVolume !== undefined && isWanted(u)) wanted = true;
    });
    hits.forEach(function (h) {
      if (!h.object || !h.object.userData || h.distance > (wanted ? wlimit : limit)) return;
      var v = h.object.userData.pickVolume;
      if (v === undefined) return;
      if (wanted && !isWanted(h.object.userData)) return;
      var d = near ? near(h) : 0;   // AS-0400: px from the pointer to the part's centre; without it the smallest volume wins
      if (d !== d) d = Infinity;   // NaN; a negative score (inside the part's drawn disc, AS-0490) is fine: lower = nearer
      var bv = best && best.object.userData.pickVolume;
      if (!best || d < bd || (d === bd && (v < bv || (v === bv && h.distance < best.distance)))) { best = h; bd = d; }
    });
    return best || hits[0];
  }

  /** Radius of a circle around the animal's origin that holds all its (enlarged) pick volumes. Rotation-safe: it uses
   *  each box's half-diagonal, so the animal's heading never matters. 0 when the parts are unknown. */
  function pickRadius(animal) {
    var r = 0;
    try {
      plan(animal).forEach(function (s) {
        var half = 0.5 * Math.sqrt(s.pickSize[0] * s.pickSize[0] + s.pickSize[1] * s.pickSize[1] + s.pickSize[2] * s.pickSize[2]);
        r = Math.max(r, Math.hypot(s.position[0], s.position[2]) + half);
      });
    } catch (e) { r = 0; }
    return r;
  }

  /** AS-0284: true when (x, z) is on a climbable SA.peaks mound (its drawn base footprint plus `pad`), so no home lands on a mountain. */
  function onPeak(x, z, pad) {
    var P = SA.peaks;
    if (!P) return false;
    var r = P.BASE_R + P.PAD + (pad || 0);
    return P.LIST.some(function (p) { return Math.hypot(x - p.x, z - p.z) < r; });
  }

  var MIN_CENTRE = 4.5;      // preferred centre distance between two animals, on top of the hard body gap

  var QUAD_EDGE = 3, QUAD_Z_EDGE = 4;   // margin kept inside a quadrant (strip borders and the map edge)
  var QUAD_ORDER = [[-1, -1], [1, 1], [1, -1], [-1, 1]];   // [x half, z half]: a biome's 2nd animal lands diagonally from its 1st
  var DEFAULT_RADIUS = 3;     // wander radius of an animal that only covers its own spot

  /** The four quadrants of a biome strip (west/east halves by x, south/north halves by z, split at z = 0), in the order
   *  the animals of a biome take them: [{ id: 'sw'|'ne'|'se'|'nw', x0, x1, z0, z1, cx, cz }]. [] for an unknown biome. */
  function quadrants(biome) {
    var M = SA.map, strip = M.biomeRange(biome), B = M.BOUNDS;
    if (!strip) return [];
    return QUAD_ORDER.map(function (q) {
      var x0 = q[0] < 0 ? strip.lo : strip.centerX, x1 = q[0] < 0 ? strip.centerX : strip.hi;
      var z0 = q[1] < 0 ? B.minZ : 0, z1 = q[1] < 0 ? 0 : B.maxZ;
      return { id: (q[1] < 0 ? 's' : 'n') + (q[0] < 0 ? 'w' : 'e'), x0: x0, x1: x1, z0: z0, z1: z1, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2 };
    });
  }

  /** Empty quadrants (a biome with fewer animals than quadrants): a ground animal of that biome (perchers hop between
   *  trees instead) takes each as wander area, so its `radius` grows to reach the quadrant's centre. */
  function coverEmptyQuadrants(animals, result) {
    var byBiome = {};
    animals.forEach(function (a) { (byBiome[a.biome] = byBiome[a.biome] || []).push(a); });
    Object.keys(byBiome).forEach(function (biome) {
      var list = byBiome[biome], walkers = list.filter(function (a) { return a.perch !== 'tree'; }), pool = walkers.length ? walkers : list;
      quadrants(biome).slice(list.length).forEach(function (q, k) {
        var r = result[pool[k % pool.length].id];
        r.radius = Math.max(r.radius, Math.ceil(Math.hypot(r.x - q.cx, r.z - q.cz)) + 1);
      });
    });
  }

  /** AS-0722: nudge a picked spot (and heading) so the animal's whole footprint starts clear of SA.solids (SA.clearSpot), without crowding the
   *  spots already taken (body gap + pick-volume clearance). Returns { x, z, rotY }; unchanged when nothing needs moving. */
  function clearOfSolids(a, x, z, rotY, spots, me, gap) {
    if (!SA.clearSpot) return { x: x, z: z, rotY: rotY };
    return SA.clearSpot.fit(a, x, z, rotY, { ok: function (px, pz) {
      if (!SA.clearSpot.standable(a, px, pz) || onPeak(px, pz, 1) || SA.mountainPlan && SA.mountainPlan.inField(px, pz, 0.5) || SA.desertPlan && SA.desertPlan.near(px, pz, 1) || SA.surfaces && SA.surfaces.near(px, pz, 1)) return false;
      for (var i = 0; i < spots.length; i++) if (Math.hypot(spots[i][0] - px, spots[i][1] - pz) < Math.max(me.r + spots[i][2] + gap, me.pick + spots[i][3])) return false;
      return true;
    } });
  }

  /** Spots keep SA.spacing.GAP between body radii AND stay clear of each other's pick volumes (centre distance >=
   *  the sum of the pick radii), so a tap never lands on two animals. The animals of one biome take its quadrants one
   *  by one (AS-0249: the map is 2x, so they spread over the whole strip, not the middle); empty quadrants become a
   *  ground animal's wander area (coverEmptyQuadrants). If a crowded quadrant has no free spot the one with the most
   *  clearance is used. Row: { x, z, y, rotY, quad, radius }. */
  function placements(animals, opts) {
    var M = SA.map, avoid = (opts && opts.avoid) || [], B = M.BOUNDS;
    var rand = M.rng(7);
    var spots = [], result = {}, taken = {};
    animals.forEach(function (a) {
      var best = null, bestRoom = -Infinity, quads = quadrants(a.biome);
      var qi = taken[a.biome] || 0, q = quads.length ? quads[qi % quads.length] : { id: 'c', x0: -14, x1: 14, z0: -18, z1: 18, cx: 0, cz: 4 };
      taken[a.biome] = qi + 1;
      var me = { r: SA.spacing ? SA.spacing.bodyRadius(a) : 0, pick: pickRadius(a) };
      var gap = SA.spacing ? SA.spacing.GAP : 0;
      var zLo = Math.max(q.z0, B.minZ + QUAD_Z_EDGE), zHi = Math.min(q.z1, B.maxZ - QUAD_Z_EDGE);
      for (var t = 0; t < 800; t++) {
        var x = q.x0 + QUAD_EDGE + rand() * (q.x1 - q.x0 - 2 * QUAD_EDGE), z = zLo + rand() * (zHi - zLo);
        if (M.biomeAt(x) !== a.biome || M.groundHeight(x, z) < M.WATER_LEVEL + 0.45) continue;
        if (SA.forestStreams && SA.forestStreams.inWater(x, z, 0.8)) continue;   // never start in a forest stream (AS-0301)
        if (SA.lookouts && SA.lookouts.near(x, z, 0.5)) continue;   // nor under a lookout tower (AS-0160)
        if (SA.mountainPlan && SA.mountainPlan.inField(x, z, 0.5)) continue;   // nor in the montaña's boulder field (AS-0309)
        if (onPeak(x, z, 1)) continue;   // nor on a climbable peak mound (AS-0284)
        if (SA.fallenLogs && SA.fallenLogs.near(x, z, 1) || SA.desertPlan && SA.desertPlan.near(x, z, 1)) continue;   // nor on a fallen log (AS-0302) or the desierto's arch/oasis (AS-0308)
        if (SA.surfaces && SA.surfaces.near(x, z, 1)) continue;   // nor on a river bridge (AS-0158)
        if (t < 600) {   // flat enough to stand on (no step over 0.6 within 1 unit); the last tries give in so a steep quadrant still gets an animal
          var h = M.groundHeight(x, z);
          if (Math.abs(M.groundHeight(x + 1, z) - h) > 0.6 || Math.abs(M.groundHeight(x, z + 1) - h) > 0.6) continue;
        }
        if (SA.station && SA.station.inFootprint(x, z, 1.5)) continue;   // keep the research station's footprint clear too
        if (SA.player && SA.player.inSpawnZone(x, z, 1)) continue;       // never start next to the spawn (clear radius + 1)
        var room = Infinity, near = Infinity, i, d;   // room: worst clearance beyond the required distance; near: nearest centre
        for (i = 0; i < spots.length; i++) {
          d = Math.hypot(spots[i][0] - x, spots[i][1] - z);
          room = Math.min(room, d - Math.max(me.r + spots[i][2] + gap, me.pick + spots[i][3]));
          near = Math.min(near, d);
        }
        var clear = true;
        for (i = 0; i < avoid.length && clear; i++) clear = Math.hypot(avoid[i][0] - x, avoid[i][1] - z) >= 2.4;
        if (clear && room >= 0 && near >= MIN_CENTRE) { best = [x, z]; bestRoom = Infinity; break; }
        var score = (clear ? 0 : -1000) + Math.min(room, near - MIN_CENTRE);
        if (score > bestRoom) { best = [x, z]; bestRoom = score; }
      }
      best = best || [q.cx, q.cz];
      var rotY = (rand() - 0.5) * 1.2, fit = clearOfSolids(a, best[0], best[1], rotY, spots, me, gap);   // AS-0722: whole footprint clear of scenery
      best = [fit.x, fit.z]; rotY = fit.rotY;
      spots.push([best[0], best[1], me.r, me.pick]);
      result[a.id] = { x: best[0], z: best[1], y: M.groundHeight(best[0], best[1]), rotY: rotY, quad: q.id, radius: DEFAULT_RADIUS };
    });
    coverEmptyQuadrants(animals, result);
    return result;
  }

  // Herds (AS-0254): each species has `herd` instances (1-5), every one with its own home in a different sub-area of its biome.
  var CELL_ORDER = [[0, 0], [1, 2], [1, 0], [0, 2], [0, 1], [1, 1]];   // [column (west/east), row (south..north)] of the 2 x 3 grid; consecutive cells lie far apart

  /** Stable 32-bit FNV-1a hash of a string (AS-0288): seeds per-species / per-instance placement, never the list order. */
  function hashId(str) {
    var h = 0x811c9dc5, i;
    for (i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 0x01000193) >>> 0;
    return h >>> 0;
  }

  /** The 2 x 3 sub-areas of a biome strip, in CELL_ORDER: [{ x0, x1, z0, z1 }]. [] for an unknown biome. */
  function subAreas(biome) {
    var M = SA.map, strip = M.biomeRange(biome), B = M.BOUNDS;
    if (!strip) return [];
    var zLo = B.minZ + QUAD_Z_EDGE, rowH = (B.maxZ - QUAD_Z_EDGE - zLo) / 3;
    return CELL_ORDER.map(function (c) {
      var x0 = c[0] ? strip.centerX : strip.lo, x1 = c[0] ? strip.hi : strip.centerX;
      return { x0: x0 + QUAD_EDGE, x1: x1 - QUAD_EDGE, z0: zLo + c[1] * rowH, z1: zLo + (c[1] + 1) * rowH };
    });
  }

  /** herdPlacements(animals, opts) -> [{ instanceId: '<animalId>#<n>', animalId, x, z, y, rotY, radius }], `animal.herd` (default 1)
   *  instances per animal, in input order. Instance n of a species takes sub-area (h + n) of subAreas(), h = a stable hash of the
   *  animal id, so the homes spread over the whole strip. Every instance draws from its own rng seeded by hash(id + '#' + n)
   *  (AS-0288), and species are placed in id order whatever the list order, so reordering the list moves nothing and adding a
   *  species only ever nudges a spot it would collide with. Spots are dry, flat, off the station footprint and spawn zone, and keep the body gap, the
   *  pick-volume clearance and MIN_CENTRE from every other instance and from opts.avoid ([[x,z],...]); a crowded cell falls back to
   *  its most roomy spot. Deterministic. `radius` is the wander radius around the home. */
  function herdPlacements(animals, opts) {
    var M = SA.map, avoid = (opts && opts.avoid) || [];
    var spots = [], byId = {}, gap = SA.spacing ? SA.spacing.GAP : 0;
    animals.slice().sort(function (p, q) { return p.id < q.id ? -1 : p.id > q.id ? 1 : 0; }).forEach(function (a) {
      var cells = subAreas(a.biome), k = hashId(a.id), rows = byId[a.id] = [];
      var me = { r: SA.spacing ? SA.spacing.bodyRadius(a) : 0, pick: pickRadius(a) };
      var instances = a.herd ? M.scaleCount(a.herd, a.biome) : 1;   // AS-0736: `herd` is the count on a baseline strip; species without one (story, easter eggs) stay single
      for (var n = 0; n < instances; n++) {
        // Its own sub-area first; only when that one is too crowded to hold it (a busy biome, AS-0171) does it try the biome's others.
        var rand = M.rng(hashId(a.id + '#' + n)), home = (k + n) % (cells.length || 1);
        var tryCells = cells.length ? [cells[home]].concat(cells.filter(function (_, j) { return j !== home; })) : [{ x0: -14, x1: 14, z0: -18, z1: 18 }];
        var best = null, bestScore = -Infinity, found = false;
        for (var ci = 0; ci < tryCells.length && !found; ci++) {
        var c = tryCells[ci];
        for (var t = 0; t < 600; t++) {
          var x = c.x0 + rand() * (c.x1 - c.x0), z = c.z0 + rand() * (c.z1 - c.z0), h = M.groundHeight(x, z), i, d;
          if (M.biomeAt(x) !== a.biome || h < M.WATER_LEVEL + 0.45) continue;
          if (SA.forestStreams && SA.forestStreams.inWater(x, z, 0.8)) continue;   // never start in a forest stream (AS-0301)
          if (SA.lookouts && SA.lookouts.near(x, z, 0.5)) continue;   // nor under a lookout tower (AS-0160)
          if (SA.fallenLogs && SA.fallenLogs.near(x, z, 1) || SA.desertPlan && SA.desertPlan.near(x, z, 1)) continue;   // nor on a fallen log (AS-0302) or the desierto's arch/oasis (AS-0308)
          if (SA.mountainPlan && SA.mountainPlan.inField(x, z, 0.5)) continue;   // nor in the montaña's boulder field (AS-0309)
          if (onPeak(x, z, 1)) continue;   // nor on a climbable peak mound (AS-0284)
          if (SA.surfaces && SA.surfaces.near(x, z, 1)) continue;   // nor on a river bridge (AS-0158)
          if (t < 450 && (Math.abs(M.groundHeight(x + 1, z) - h) > 0.6 || Math.abs(M.groundHeight(x, z + 1) - h) > 0.6)) continue;
          if (SA.station && SA.station.inFootprint(x, z, 1.5)) continue;
          if (SA.player && SA.player.inSpawnZone(x, z, 1)) continue;
          var room = Infinity, near = Infinity, clear = true;
          for (i = 0; i < spots.length; i++) {
            d = Math.hypot(spots[i][0] - x, spots[i][1] - z);
            room = Math.min(room, d - Math.max(me.r + spots[i][2] + gap, me.pick + spots[i][3]));
            near = Math.min(near, d);
          }
          for (i = 0; i < avoid.length && clear; i++) clear = Math.hypot(avoid[i][0] - x, avoid[i][1] - z) >= 2.4;
          if (clear && room >= 0 && near >= MIN_CENTRE) { best = [x, z]; found = true; break; }
          var score = (clear ? 0 : -1000) + Math.min(room, near - MIN_CENTRE);
          if (score > bestScore) { best = [x, z]; bestScore = score; }
        }
        }
        best = best || [(c.x0 + c.x1) / 2, (c.z0 + c.z1) / 2];
        var rotY = (rand() - 0.5) * 1.2, fit = clearOfSolids(a, best[0], best[1], rotY, spots, me, gap);   // AS-0722: whole footprint clear of scenery
        best = [fit.x, fit.z]; rotY = fit.rotY;
        spots.push([best[0], best[1], me.r, me.pick]);
        rows.push({ instanceId: a.id + '#' + n, animalId: a.id, x: best[0], z: best[1], y: M.groundHeight(best[0], best[1]), rotY: rotY, radius: DEFAULT_RADIUS });
      }
    });
    return animals.reduce(function (out, a) { return out.concat(byId[a.id]); }, []);
  }

  SA.animalPlan = { LIMB_SHAPES: LIMB_SHAPES, PICK_SCALE: PICK_SCALE, BIG_PICK_SCALE: BIG_PICK_SCALE, DEFAULT_RADIUS: DEFAULT_RADIUS, plan: plan, choosePick: choosePick, pickRadius: pickRadius, quadrants: quadrants, placements: placements,
    subAreas: subAreas, herdPlacements: herdPlacements, onPeak: onPeak };
})(typeof window !== 'undefined' ? window : globalThis);
