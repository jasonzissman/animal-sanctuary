/* SA.station: pure layout of the research station beside the spawn (no THREE, no DOM; node:vm tested). Needs SA.map.
 * The kid starts just outside its door, looking out; the building is where the scientist and the briefing live (next slices).
 *
 *   SA.station.layout()            -> the one layout object (computed once, deterministic):
 *       { cx, cz, floorY, halfW, halfD, wallH, wallT, facing: { x: 0, z: -1 },   building centre, floor height, half sizes
 *         door:   { x, z, width, height }      centre of the doorway in the front wall (z = cz - halfD)
 *         window: { x, z, width, height, y }   in the front wall, beside the door
 *         roof:   { y, overhang, thickness }, dish: { x, y, z, radius }   satellite dish on the roof, antenna: { x, y, z, height }
 *         telescope: { x, y, z, radius }   Mission 12's telescope on the roof (AS-0371; solid on the roof, y = the roof surface)
 *         sign:   { text: 'Estación', icon: 'atom', x, y, z }              over the door
 *         board:  { x, y, z, width, height, depth, facing }  the "Lista de misiones" board on the back wall's inner face, facing the door (AS-0210)
 *         badgesBoard: { x, y, z, width, height, depth, facing }  the "Insignias" board on the front wall's inner face, left of the doorway, facing +z (AS-0239)
 *         photoBoard: { x, y, z, width, height, depth, facing }  the photo-proof board on the WEST wall's inner face, facing +x; width runs along z (AS-0207)
 *         bed:    { x, z, w, d, h }   the bed inside, against the east wall (AS-0170); lamp: { x, y, z } the porch lamp by the door
 *         plinth: box   the slab under and round the walls (AS-0427): lies wholly on the flat pad, top 0.05 above the floor level
 *         bench:  { x, z, w, d },  crates: [{ x, z, size }],  walls: [box], scientist: { x, z } (her post), spawn: { x, z, heading } }
 *     a box is { x0, x1, z0, z1, y0, y1 } in world units. Door and window are gaps/openings; the walls leave the doorway open.
 *   SA.station.posterSpots()       -> [{ id, wall, x, y, z, facing, width, height }] free spots for ~1.5 m posters at eye height on the inner wall faces (AS-0426)
 *   SA.station.spots()             -> the named anchors: the poster spots + 'amigos' (the "Mis amigos" board, on the west wall) + 'armario'
 *       (the wardrobe/mirror floor corner, back-west: { x, y, z, facing, w, d, box, stand: { x, z } }; box is its footprint, stand is where the kid stands).
 *       The armario's box is solid (in collisionBoxes(), AS-0431); game/render/station-wardrobe.js builds the cabinet and game/wardrobe.js is what Use opens.
 *   SA.station.pad(x, z, h)       -> the ground height with the station's levelled pad applied to the natural height h (SA.map.groundHeight calls it, AS-0425)
 *   SA.station.collisionBoxes()   -> [box] the solid parts at ground level: the wall pieces (doorway left open) and the crates
 *   SA.station.obstacles()         -> [[x, z, r], ...] those boxes as circle chains for SA.player.step / SA.camera.clearPath
 *   SA.station.spawn()             -> { x, z, heading } outside the door, straight in front of the scientist's post, looking along the facade toward +x (AS-0665; heading 0 = looking toward +z)
 *   SA.station.inFootprint(x, z, pad?) true within pad of the building, bench and crates (decor and animals keep out)
 *   SA.station.avoidPoints()       -> [[x, z], ...] sparse points across the footprint for placement code that spaces by distance
 *   SA.station.climbTarget()       -> the station as a generic SA.climb target (AS-0194), plain data:
 *       { kind: 'building', id: 'station', x, z, footprint: { w, d } (the walls' outer box), topY (roof surface),
 *         top: { shape: 'rect', size: { w, d }, solids: [[x, z, r]] } (the flat roof incl. its overhang; the dish and antenna are solid on it),
 *         noClimb: [box] (AS-0165: the doorway strip and the room inside; the station can't be climbed from there) }
 * SA.player.spawn() reads SA.station.spawn() when this module is loaded, so there is one source for where the game starts.
 */
(function (root) {
  'use strict';
  var SA = root.SA;

  // AS-0518: WALL_H is 3x the old 2.9 so the chase camera stays inside the room. The roof, dish, antenna and telescope are all derived from it
  // (yTop in build), so climbTarget().topY follows and wall climbing (AS-0165) reaches the new roof. Falls from the roof never hurt (SA.climb).
  // AS-0425: at least double the old length and width. OLD_* are the previous half sizes (6.4 x 5.2 between wall centre lines).
  var OLD_HALF_W = 3.2, OLD_HALF_D = 2.6, HALF_W = 7.0, HALF_D = 5.6, WALL_H = 8.7, WALL_T = 0.5, DOOR_W = 2.2, DOOR_H = 2.1;
  var BOARD_D = 0.12;    // how far the missions board stands out from the back wall's inner face
  var SPAWN_GAP = 2.6;  // spawn this far in front of the front wall's outer face
  // AS-0665: the kid spawns looking ALONG the facade (toward +x, the open pad and the selva), not at it: facing the 8.7 m wall from 2.6 m the
  // facade filled ~60% of the chase view; this way it covers < 40% and the world ahead shows (test/station-spawn-view.test.js).
  var SPAWN_HEADING = 1.3;
  var SCI_X = 1.7, SCI_GAP = 0.9;   // the scientist's post: this far right of the door's centre line, this far in front of the front wall's outer face
  // AS-0425: the station is ~14 x 11, bigger than any naturally flat patch beside the bosque/selva border (the rolling hills and the lake
  // there span >1 m over that area), so it stands on a levelled PAD: SA.map.groundHeight calls SA.station.pad(x, z, h), which flattens the
  // ground to SITE.floorY under the building, bench, crates and the spawn strip and blends back to the natural hills over PAD_BLEND metres.
  // The site is fixed (dry, bosque side of x = 0, clear of the river and the lake); nothing here reads the terrain, so there is no recursion.
  // AS-0427: PAD_BLEND is 5 (was 3.5): the shallow basin in front of the spawn (natural ground ~ -0.7, 1.3 m below the pad) is now reached by a
  // ramp that never exceeds ~0.4 rise per metre (was 0.58), so no hard seam shows. Wider would start to lift the river bank west of the pad.
  var SITE = { cx: -8.5, cz: 7, floorY: 0.6 }, PAD_BLEND = 5;
  // The plinth (AS-0427): the low stone slab round the walls. It must lie wholly on the flat pad, so its top stands PLINTH_TOP above the level
  // ground (never buried, never floating) and its foot PLINTH_DEPTH below it. Margins are beyond the wall centre lines (front is larger: a step).
  var PLINTH_TOP = 0.05, PLINTH_DEPTH = 1.2, PLINTH_SIDE = 0.6, PLINTH_FRONT = 0.9;
  var cached = null;

  function box(x0, x1, z0, z1, y0, y1) { return { x0: x0, x1: x1, z0: z0, z1: z1, y0: y0, y1: y1 }; }

  /** The levelled pad (see SITE): the ground height at (x, z) given the natural height h. Pure and cheap (called for every terrain sample). */
  function pad(x, z, h) {
    // The pad rectangle: x cx-HW-1.5..cx+HW+2.5 (crates and bench), z cz-HD-SPAWN_GAP-1.5..cz+HD+1 (the strip out to the spawn).
    var mz = SITE.cz - (SPAWN_GAP + 0.5) / 2, hz = HALF_D + SPAWN_GAP / 2 + 1.25;
    var dx = Math.max(0, Math.abs(x - (SITE.cx + 0.5)) - (HALF_W + 2)), dz = Math.max(0, Math.abs(z - mz) - hz);
    var d = Math.sqrt(dx * dx + dz * dz);
    if (d >= PAD_BLEND) return h;
    var u = 1 - d / PAD_BLEND, w = u * u * (3 - 2 * u);
    return h + (SITE.floorY - h) * w;
  }

  function pickSite() { return { cx: SITE.cx, cz: SITE.cz, spread: 0, floorY: SITE.floorY }; }

  function build() {
    var s = pickSite(), cx = s.cx, cz = s.cz, y0 = s.floorY, fz = cz - HALF_D;   // fz: front wall centre line
    var wx0 = cx - HALF_W, wx1 = cx + HALF_W, wz0 = cz - HALF_D, wz1 = cz + HALF_D, t = WALL_T / 2, yTop = y0 + WALL_H;
    var dx0 = cx - DOOR_W / 2, dx1 = cx + DOOR_W / 2;
    var walls = [
      box(wx0, dx0, fz - t, fz + t, y0, yTop),                       // front, left of the door
      box(dx1, wx1, fz - t, fz + t, y0, yTop),                       // front, right of the door
      box(wx0, wx1, wz1 - t, wz1 + t, y0, yTop),                     // back
      box(wx0 - t, wx0 + t, wz0 + t, wz1 - t, y0, yTop),             // west side
      box(wx1 - t, wx1 + t, wz0 + t, wz1 - t, y0, yTop),             // east side
    ];
    var crates = [{ x: wx1 + 1.0, z: wz0 + 0.2, size: 0.9 }, { x: wx1 + 1.0, z: wz0 + 1.3, size: 0.8 }, { x: wx1 + 1.0, z: wz0 + 0.7, size: 0.7, stacked: true }];
    return {
      cx: cx, cz: cz, floorY: y0, halfW: HALF_W, halfD: HALF_D, wallH: WALL_H, wallT: WALL_T, facing: { x: 0, z: -1 }, spread: s.spread,
      door: { x: cx, z: fz, width: DOOR_W, height: DOOR_H },
      window: { x: cx + 2.15, z: fz, width: 1.1, height: 0.9, y: y0 + 1.0 },
      roof: { y: yTop, overhang: 0.5, thickness: 0.3 },
      dish: { x: cx - 3.6, y: yTop + 0.3, z: cz + 2.4, radius: 0.8 },
      antenna: { x: cx + 5.0, y: yTop + 0.3, z: cz + 3.6, height: 2.2 },
      telescope: { x: cx + 2.4, y: yTop + 0.3, z: cz - 0.5, radius: 0.5 },   // AS-0371: Mission 12's roof telescope (y = the roof surface)
      sign: { text: 'Estación', icon: 'atom', x: cx, y: y0 + DOOR_H + 0.5, z: fz - t - 0.05 },
      bench: { x: cx - 2.1, z: fz - t - 0.55, w: 1.7, d: 0.55 },
      // "Lista de misiones" board (AS-0210): on the inside face of the back wall, centred on the doorway's line so it is the first thing
      // seen on the way in. (x, y, z) is the slab's centre; it stands `depth` out from the wall, facing the door.
      board: { x: cx, y: y0 + 2.15, z: wz1 - t - BOARD_D / 2, width: 4.8, height: 2.9, depth: BOARD_D, facing: { x: 0, z: -1 } },
      // "Insignias" board (AS-0239): on the inside face of the FRONT wall (opposite the missions board), in the strip left of the doorway
      // (the window is on the right). It faces +z, into the room, so the render group is turned half a circle.
      badgesBoard: { x: cx - 4.2, y: y0 + 1.9, z: fz + t + BOARD_D / 2, width: 2.4, height: 2.2, depth: BOARD_D, facing: { x: 0, z: 1 } },
      // Photo board (AS-0207): on the inside face of the WEST wall, facing +x into the room. Its long side (width) runs along z.
      photoBoard: { x: wx0 + t + BOARD_D / 2, y: y0 + 2.1, z: cz, width: 5.4, height: 3.4, depth: BOARD_D, facing: { x: 1, z: 0 } },
      // The bed (AS-0170): a low bed against the east wall inside, head to the back wall. Using it sleeps through the night.
      bed: { x: wx1 - t - 0.65, z: wz1 - t - 1.15, w: 1.1, d: 2.0, h: 0.5 },   // AS-0425: in the back-east corner, against the east wall
      // The porch lamp (AS-0170): on the front wall's outer face between the door and the window; it glows warm at night.
      lamp: { x: cx + 1.35, y: y0 + 2.1, z: fz - t - 0.12 },
      crates: crates, walls: walls,
      plinth: box(wx0 - PLINTH_SIDE, wx1 + PLINTH_SIDE, wz0 - PLINTH_FRONT, wz1 + PLINTH_SIDE, y0 - PLINTH_DEPTH, y0 + PLINTH_TOP),   // AS-0427
      // The scientist's post (SA.npc reads it). The kid spawns straight in front of her, 1.7 m from her (AS-0212); since AS-0665 they
      // look along the facade (east), so she and the door are beside the view and the hint arrow / prompt point to the station.
      scientist: { x: cx + SCI_X, z: fz - t - SCI_GAP },
      spawn: { x: cx + SCI_X, z: fz - t - SPAWN_GAP, heading: SPAWN_HEADING },
    };
  }

  function layout() { return cached || (cached = build()); }

  function collisionBoxes() {
    var L = layout(), out = L.walls.slice();
    L.crates.forEach(function (c) { if (!c.stacked) out.push(box(c.x - c.size / 2, c.x + c.size / 2, c.z - c.size / 2, c.z + c.size / 2, L.floorY, L.floorY + c.size)); });
    var b = L.board;   // stands out from the wall, so it is solid too (a thin strip against the back wall)
    out.push(box(b.x - b.width / 2, b.x + b.width / 2, b.z - b.depth / 2, b.z + b.depth / 2, b.y - b.height / 2, b.y + b.height / 2));
    var bd = L.bed;   // the bed (AS-0170): low, so a jump clears it, but it is not walked through
    out.push(box(bd.x - bd.w / 2, bd.x + bd.w / 2, bd.z - bd.d / 2, bd.z + bd.d / 2, L.floorY, L.floorY + bd.h));
    var k = L.badgesBoard;   // the Insignias board too
    out.push(box(k.x - k.width / 2, k.x + k.width / 2, k.z - k.depth / 2, k.z + k.depth / 2, k.y - k.height / 2, k.y + k.height / 2));
    var ph = L.photoBoard;   // the photo board (width runs along z, on the west wall)
    out.push(box(ph.x - ph.depth / 2, ph.x + ph.depth / 2, ph.z - ph.width / 2, ph.z + ph.width / 2, ph.y - ph.height / 2, ph.y + ph.height / 2));
    var a = armario().box;   // the wardrobe cabinet in the back-west corner (AS-0431): floor to head height
    out.push(box(a.x0, a.x1, a.z0, a.z1, L.floorY, L.floorY + ARMARIO_H));
    return out;
  }

  /** A box as a chain of overlapping circles along its long side (each circle covers the box's short side). */
  function circles(b) {
    var w = b.x1 - b.x0, d = b.z1 - b.z0, along = w >= d, short = Math.min(w, d), r = short / 2, out = [];
    var lo = along ? b.x0 : b.z0, hi = along ? b.x1 : b.z1, len = hi - lo;
    var n = Math.max(1, Math.ceil((len - short) / (r * 1.6)) + 1);
    for (var i = 0; i < n; i++) {
      var u = n === 1 ? (lo + hi) / 2 : lo + r + (len - short) * i / (n - 1);
      out.push(along ? [u, (b.z0 + b.z1) / 2, r] : [(b.x0 + b.x1) / 2, u, r]);
    }
    return out;
  }

  function obstacles() {
    var out = [];
    collisionBoxes().forEach(function (b) { circles(b).forEach(function (c) { out.push(c); }); });
    return out;
  }

  function climbTarget() {
    var L = layout(), o = L.roof.overhang, t = L.wallT / 2, d = L.door, m = 0.3, fz = d.z;
    // Nobody climbs from the doorway (it is the station-menu Use target, AS-0146) or from inside the room.
    var noClimb = [{ x0: d.x - d.width / 2 - m, x1: d.x + d.width / 2 + m, z0: fz - 3, z1: fz + t },
      { x0: L.cx - L.halfW, x1: L.cx + L.halfW, z0: fz, z1: L.cz + L.halfD }];
    // The dish and the antenna stay solid on the roof (circles on the flat top).
    var solids = [[L.dish.x, L.dish.z, L.dish.radius * 0.8], [L.antenna.x, L.antenna.z, 0.35], [L.telescope.x, L.telescope.z, 0.4]];
    return { kind: 'building', id: 'station', x: L.cx, z: L.cz, footprint: { w: 2 * L.halfW + L.wallT, d: 2 * L.halfD + L.wallT },
      topY: L.roof.y + L.roof.thickness, top: { shape: 'rect', size: { w: 2 * (L.halfW + o), d: 2 * (L.halfD + o) }, solids: solids }, noClimb: noClimb };
  }

  function spawn() { var s = layout().spawn; return { x: s.x, z: s.z, heading: s.heading }; }

  function inFootprint(x, z, pad) {
    var L = layout(), p = (pad || 0) + 0.5;
    var inside = x > L.cx - L.halfW - p - 0.5 && x < L.cx + L.halfW + p + 0.5 && z > L.cz - L.halfD - p && z < L.cz + L.halfD + p;
    var b = L.bench, bench = Math.abs(x - b.x) < b.w / 2 + p && Math.abs(z - b.z) < b.d / 2 + p;
    var crate = L.crates.some(function (c) { return Math.abs(x - c.x) < c.size / 2 + p && Math.abs(z - c.z) < c.size / 2 + p; });
    return inside || bench || crate;
  }

  function avoidPoints() {
    var L = layout(), out = [];
    for (var x = L.cx - L.halfW; x <= L.cx + L.halfW + 1.2; x += 2) for (var z = L.cz - L.halfD; z <= L.cz + L.halfD; z += 2) out.push([x, z]);
    return out;
  }

  // AS-0426: named wall anchors (derived from the layout, nothing hard-coded in world space). Posters, the "Mis amigos" board and the wardrobe
  // corner can be placed on these without touching the geometry again. A wall's free runs are what is left of its inner face after the door,
  // window, boards, bed and the wardrobe (each plus SPOT_GAP) are cut out; each run holds as many POSTER_PITCH-wide spots as fit, spread evenly.
  // AS-0520: the first BIG_COUNT spots (Mis fotos, Animales vistos) are BIG_W x BIG_H, ~1.6x the usual poster, sized by SA.posterLayout (their sheet
  // is up to ~2.45 x 2.2 m, so they get a slightly roomier spot); the rest stay POSTER_W x POSTER_H. Every spot's BOTTOM edge is POSTER_BOTTOM above the
  // floor (as before, so the Use outline/reach is unchanged); a spot's centre y is that bottom plus half its height.
  var POSTER_W = 2.4, POSTER_H = 1.8, POSTER_BOTTOM = 0.85, POSTER_PITCH = 2.5, SPOT_GAP = 0.4, WALL_END_GAP = 0.3, SPOT_BAND = 0.3;
  var BIG_COUNT = 2, BIG_W = 2.6, BIG_H = 2.3, BIG_PITCH = 2.7;
  var AMIGOS_W = 2.4, AMIGOS_H = 1.8, ARMARIO_W = 2.4, ARMARIO_D = 0.9, ARMARIO_STAND = 1.2, ARMARIO_H = 3.0;

  function rect(x0, x1, z0, z1) { return { x0: x0, x1: x1, z0: z0, z1: z1 }; }

  /** The wardrobe/mirror corner: a cabinet in the back-west corner facing into the room, with its footprint and the floor point to stand on. */
  function armario() {
    var L = layout(), t = L.wallT / 2, x0 = L.cx - L.halfW + t, z1 = L.cz + L.halfD - t;
    var bx = rect(x0, x0 + ARMARIO_W, z1 - ARMARIO_D, z1), fx = (bx.x0 + bx.x1) / 2;
    return { id: 'armario', x: fx, y: L.floorY, z: (bx.z0 + bx.z1) / 2, facing: { x: 0, z: -1 }, w: ARMARIO_W, d: ARMARIO_D, box: bx,
      stand: { x: fx, z: bx.z0 - ARMARIO_STAND } };
  }

  /** Everything standing against an inner wall face, as plan rectangles (door and window are openings in the front wall). */
  function wallItems() {
    var L = layout(), t = L.wallT / 2, d = L.door, w = L.window, B = L.board, K = L.badgesBoard, P = L.photoBoard, bd = L.bed;
    return [rect(d.x - d.width / 2, d.x + d.width / 2, d.z - t, d.z + t), rect(w.x - w.width / 2, w.x + w.width / 2, w.z - t, w.z + t),
      rect(B.x - B.width / 2, B.x + B.width / 2, B.z - B.depth / 2, B.z + B.depth / 2), rect(K.x - K.width / 2, K.x + K.width / 2, K.z - K.depth / 2, K.z + K.depth / 2),
      rect(P.x - P.depth / 2, P.x + P.depth / 2, P.z - P.width / 2, P.z + P.width / 2), rect(bd.x - bd.w / 2, bd.x + bd.w / 2, bd.z - bd.d / 2, bd.z + bd.d / 2), armario().box];
  }

  /** The four inner wall faces: the coordinate of the face, the axis its normal is on, the span along it and the way it looks (into the room). */
  function wallFaces() {
    var L = layout(), t = L.wallT / 2, x0 = L.cx - L.halfW + t, x1 = L.cx + L.halfW - t, z0 = L.cz - L.halfD + t, z1 = L.cz + L.halfD - t;
    return [{ wall: 'back', n: 'z', at: z1, lo: x0, hi: x1, facing: { x: 0, z: -1 } }, { wall: 'front', n: 'z', at: z0, lo: x0, hi: x1, facing: { x: 0, z: 1 } },
      { wall: 'west', n: 'x', at: x0, lo: z0, hi: z1, facing: { x: 1, z: 0 } }, { wall: 'east', n: 'x', at: x1, lo: z0, hi: z1, facing: { x: -1, z: 0 } }];
  }

  /** The free runs along one wall face: [lo, hi] pairs left after cutting out everything touching that face. */
  function freeRuns(f, items) {
    var cuts = [];
    items.forEach(function (r) {
      var n0 = f.n === 'z' ? r.z0 : r.x0, n1 = f.n === 'z' ? r.z1 : r.x1;
      if (n1 < f.at - SPOT_BAND || n0 > f.at + SPOT_BAND) return;   // not against this face
      cuts.push(f.n === 'z' ? [r.x0 - SPOT_GAP, r.x1 + SPOT_GAP] : [r.z0 - SPOT_GAP, r.z1 + SPOT_GAP]);
    });
    cuts.sort(function (a, b) { return a[0] - b[0]; });
    var runs = [], at = f.lo + WALL_END_GAP;
    cuts.forEach(function (c) { if (c[0] > at) runs.push([at, c[0]]); at = Math.max(at, c[1]); });
    if (f.hi - WALL_END_GAP > at) runs.push([at, f.hi - WALL_END_GAP]);
    return runs;
  }

  /** The free wall anchors, wall by wall: [{ id, wall, x, y, z, facing, width, height }]. A run holds as many spots as fit (the first BIG_COUNT in the
   * whole list are big, the rest POSTER_PITCH-wide), spread evenly. */
  function wallSlots() {
    var L = layout(), items = wallItems(), out = [], off = 0.04;   // off: just proud of the wall so nothing z-fights
    wallFaces().forEach(function (f) {
      freeRuns(f, items).forEach(function (run) {
        var room = run[1] - run[0], sizes = [], used = 0;
        for (;;) {
          var big = out.length + sizes.length < BIG_COUNT, p = big ? BIG_PITCH : POSTER_PITCH;
          if (room - used < p - 1e-9) break;
          sizes.push(big); used += p;
        }
        var gap = (room - used) / (sizes.length + 1), at = run[0] + gap;
        sizes.forEach(function (big) {
          var p = big ? BIG_PITCH : POSTER_PITCH, u = at + p / 2, h = big ? BIG_H : POSTER_H;
          at += p + gap;
          out.push({ id: 'poster-' + f.wall + '-' + (out.length + 1), wall: f.wall, x: f.n === 'z' ? u : f.at + f.facing.x * off, y: L.floorY + POSTER_BOTTOM + h / 2,
            z: f.n === 'z' ? f.at + f.facing.z * off : u, facing: { x: f.facing.x, z: f.facing.z }, width: big ? BIG_W : POSTER_W, height: h });
        });
      });
    });
    return out;
  }

  // The friends board takes the first free west-wall slot (nearest the door end). AS-0521: the photo board is now so big that the west wall may have no
  // room left, so then it takes the LAST slot of the list (never one of the BIG_COUNT big poster slots, which hang Mis fotos and Animales vistos).
  function amigosIndex(slots) {
    for (var i = 0; i < slots.length; i++) if (slots[i].wall === 'west') return i;
    return slots.length > BIG_COUNT ? slots.length - 1 : -1;
  }

  /** The free poster spots (about 1.5 m wide, at eye height on the inner wall faces), not counting the friends board's. */
  function posterSpots() {
    var slots = wallSlots(), a = amigosIndex(slots);
    return slots.filter(function (s, i) { return i !== a; });
  }

  /** All named anchors: the poster spots plus 'amigos' (the friends board, on a wall) and 'armario' (the wardrobe corner on the floor). */
  function spots() {
    var slots = wallSlots(), a = amigosIndex(slots), out = posterSpots();
    if (a >= 0) { var m = slots[a]; out.push({ id: 'amigos', wall: m.wall, x: m.x, y: m.y, z: m.z, facing: m.facing, width: AMIGOS_W, height: AMIGOS_H }); }
    out.push(armario());
    return out;
  }

  /** AS-0519: the room inside the walls ({ x0, x1, z0, z1, y0, y1 }: the walls' inner faces, the floor and the ceiling = the roof's underside)
   * for SA.camera.roomClear / roomHeight, which keep the chase camera inside while the player is. */
  function room() {
    var L = layout(), t = L.wallT / 2;
    return { x0: L.cx - L.halfW + t, x1: L.cx + L.halfW - t, z0: L.cz - L.halfD + t, z1: L.cz + L.halfD - t, y0: L.floorY, y1: L.roof.y, t: L.wallT };   // t: wall thickness (AS-0670)
  }

  SA.station = { pad: pad, layout: layout, room: room, collisionBoxes: collisionBoxes, obstacles: obstacles, spawn: spawn, inFootprint: inFootprint, avoidPoints: avoidPoints, climbTarget: climbTarget,
    posterSpots: posterSpots, spots: spots, ARMARIO_H: ARMARIO_H,
    DOOR_W: DOOR_W, SPAWN_GAP: SPAWN_GAP, OLD_HALF_W: OLD_HALF_W, OLD_HALF_D: OLD_HALF_D };
})(typeof window !== 'undefined' ? window : globalThis);
