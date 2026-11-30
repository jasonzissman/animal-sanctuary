// Debug-only teleport (AS-0590): open index.html#at=x,z to start the player at that ground point (so a browser tool can
// reach e.g. the giant canopies). Pure parsing here; the camera rig registers the real teleport. No network, no UI, and
// with no (or a malformed) hash nothing happens, so normal play is unchanged.
(function (root) {
  'use strict';
  var SA = root.SA = root.SA || {};
  var handler = null;

  /** '#at=10.4,9.2' (also '#a=1&at=-3,4') -> { x, z }, or null for anything missing, malformed or non-finite. */
  function parseAt(hash) {
    if (typeof hash !== 'string') return null;
    var m = /(?:^#?|&)at=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)(?:&|$)/.exec(hash);
    if (!m) return null;
    var x = parseFloat(m[1]), z = parseFloat(m[2]);
    return isFinite(x) && isFinite(z) ? { x: x, z: z } : null;
  }

  /** The camera rig registers fn(x, z); until then (and for bad input) teleport does nothing and returns false. */
  function setHandler(fn) { handler = typeof fn === 'function' ? fn : null; }
  function teleport(x, z) {
    if (!handler || typeof x !== 'number' || typeof z !== 'number' || !isFinite(x) || !isFinite(z)) return false;
    handler(x, z);
    return true;
  }
  /** Applies a location hash once at boot; true when it teleported. */
  function applyHash(hash) { var p = parseAt(hash); return p ? teleport(p.x, p.z) : false; }

  // AS-0600: index.html#open=<board> opens a station board or page at boot, so a browser tool can reach e.g. the grown-up page.
  var BOARDS = ['grownup', 'missions', 'badges', 'friends', 'photos', 'seen', 'wardrobe', 'name'];   // AS-0618: 'name' = the pet name card

  /** '#open=grownup' (also '#at=1,2&open=friends') -> the board id, or null for a missing, unknown or malformed value. */
  function parseOpen(hash) {
    if (typeof hash !== 'string') return null;
    var m = /(?:^#?|&)open=([a-z]+)(?:&|$)/.exec(hash);
    return m && BOARDS.indexOf(m[1]) >= 0 ? m[1] : null;
  }

  /** Opens the hash's board through opener(id) (the game wires each id to its view); true only when it opened. Never throws. */
  function applyOpen(hash, opener) {
    var id = parseOpen(hash);
    if (!id || typeof opener !== 'function') return false;
    try { return !!opener(id); } catch (e) { return false; }
  }

  /** AS-0618: the animal the #open=name card is for: the first non-story animal id in `animals` (SA.data rows), or null when there is none. */
  function nameAnimal(animals) {
    if (!Array.isArray(animals)) return null;
    for (var i = 0; i < animals.length; i++) {
      var a = animals[i];
      if (a && typeof a.id === 'string' && a.id && !a.story) return a.id;
    }
    return null;
  }

  // AS-0617: index.html#follow=<animalId> starts with that animal as your follower, standing by a tree and a rock, so a browser tool
  // can capture follower states (e.g. the ghost squash). Pure parsing and spot-picking here; main.js wires the real friend and rig.

  /** '#follow=piglet' (also '#at=1,2&follow=piglet') -> the animal id, or null when missing, malformed or not a known animal.
   *  `known(id)` (optional) says whether an id is an animal; the default asks SA.data and says no when the data is not loaded. */
  function parseFollow(hash, known) {
    if (typeof hash !== 'string') return null;
    var m = /(?:^#?|&)follow=([a-z][a-z0-9_-]*)(?:&|$)/.exec(hash);
    if (!m) return null;
    var isKnown = typeof known === 'function' ? known : function (id) { return !!(SA.data && SA.data.get && SA.data.get('animals', id)); };
    var ok = false;
    try { ok = !!isKnown(m[1]); } catch (e) { ok = false; }
    return ok ? m[1] : null;
  }

  /** Picks the tree + rock pair (at most `maxGap` apart) whose middle is nearest `ref`. `plan` = decor placements [{ decor, x, z }],
   *  `kindOf(decorId)` = 'tree' | 'rock' | null. Returns { tree, rock, x, z (the middle), player: { x, z } (3 m off the middle, towards ref) } or null. */
  function followSpot(plan, kindOf, ref, maxGap) {
    if (!Array.isArray(plan) || typeof kindOf !== 'function') return null;
    var r = ref && isFinite(ref.x) && isFinite(ref.z) ? ref : { x: 0, z: 0 }, gap = typeof maxGap === 'number' ? maxGap : 6, trees = [], rocks = [], best = null;
    plan.forEach(function (p) { var k = p && isFinite(p.x) && isFinite(p.z) ? kindOf(p.decor) : null; if (k === 'tree') trees.push(p); else if (k === 'rock') rocks.push(p); });
    trees.forEach(function (t) {
      rocks.forEach(function (k) {
        var g = Math.hypot(t.x - k.x, t.z - k.z);
        if (g > gap) return;
        var x = (t.x + k.x) / 2, z = (t.z + k.z) / 2, d = Math.hypot(x - r.x, z - r.z);
        if (!best || d < best.d) best = { d: d, tree: t, rock: k, x: x, z: z };
      });
    });
    if (!best) return null;
    var dx = r.x - best.x, dz = r.z - best.z, len = Math.hypot(dx, dz) || 1;
    return { tree: best.tree, rock: best.rock, x: best.x, z: best.z, player: { x: best.x + dx / len * 3, z: best.z + dz / len * 3 } };
  }

  /** Applies a hash's #follow once at boot. deps: { friend: { debugFollow(id, spot) }, plan, kindOf, ref? (default: the #at point, else the spawn),
   *  teleport?(x, z) (only used when the hash has no #at, to stand the player by the pair) }. True only when the friend was started. Never throws. */
  function applyFollow(hash, deps) {
    try {
      deps = deps || {};
      var id = parseFollow(hash, deps.known);
      if (!id || !deps.friend || typeof deps.friend.debugFollow !== 'function') return false;
      var at = parseAt(hash), spot = followSpot(deps.plan, deps.kindOf, at || deps.ref);
      if (!spot) return false;
      if (!at && typeof deps.teleport === 'function') deps.teleport(spot.player.x, spot.player.z);
      return !!deps.friend.debugFollow(id, { x: spot.x, z: spot.z });
    } catch (e) { return false; }
  }

  // AS-0628: index.html#canopy=<animalId> starts with the avatar up the nearest palm canopy and that animal perched in the same palm, so a
  // browser tool can capture the treetop camera (AS-0547 / 0608 / 0619). Pure parsing and spot-picking here; main.js wires the rig + ambient.

  /** '#canopy=tucan' (also '#at=1,2&canopy=tucan') -> the animal id, or null when missing, malformed or not a known animal (same rules as parseFollow). */
  function parseCanopy(hash, known) {
    if (typeof hash !== 'string') return null;
    var m = /(?:^#?|&)canopy=([a-z][a-z0-9_-]*)(?:&|$)/.exec(hash);
    if (!m) return null;
    var isKnown = typeof known === 'function' ? known : function (id) { return !!(SA.data && SA.data.get && SA.data.get('animals', id)); };
    var ok = false;
    try { ok = !!isKnown(m[1]); } catch (e) { ok = false; }
    return ok ? m[1] : null;
  }

  /** The palm (`trees` = climbable { x, z, y?, scale?, kind }) nearest `ref`. Returns { tree, ground: { x, z } (2 m from the trunk, on the ref side,
   *  inside climbing range), perch: { x, y, z } (a SA.perch branch spot of that palm) } or null when there is no palm. */
  function canopySpot(trees, ref) {
    if (!Array.isArray(trees)) return null;
    var r = ref && isFinite(ref.x) && isFinite(ref.z) ? ref : { x: 0, z: 0 }, best = null;
    trees.forEach(function (t) {
      if (!t || t.kind !== 'palm' || !isFinite(t.x) || !isFinite(t.z)) return;
      var d = Math.hypot(t.x - r.x, t.z - r.z);
      if (!best || d < best.d) best = { d: d, tree: t };
    });
    if (!best) return null;
    var t = best.tree, dx = r.x - t.x, dz = r.z - t.z, len = Math.hypot(dx, dz) || 1;
    var ground = len < 1e-6 ? { x: t.x, z: t.z + 2 } : { x: t.x + dx / len * 2, z: t.z + dz / len * 2 };
    var sp = SA.perch && SA.map ? SA.perch.spots([t], SA.map.biomeAt(t.x), 1)[0] : null;
    return { tree: t, ground: ground, perch: sp ? { x: sp.x, y: sp.y, z: sp.z } : null };
  }

  /** Applies a hash's #canopy once at boot. deps: { trees (the climbables), rig: { teleport(x, z), climbTree(tree) }, perch(animalId, tree) -> bool
   *  (puts that animal on the palm's branches), ref (default: the #at point, else the player) }. True only when the animal was perched. Never throws. */
  function applyCanopy(hash, deps) {
    try {
      deps = deps || {};
      var id = parseCanopy(hash, deps.known);
      if (!id || !deps.rig || typeof deps.rig.teleport !== 'function' || typeof deps.rig.climbTree !== 'function' || typeof deps.perch !== 'function') return false;
      var spot = canopySpot(deps.trees, parseAt(hash) || deps.ref);
      if (!spot || !spot.perch || !deps.perch(id, spot.tree)) return false;
      deps.rig.teleport(spot.ground.x, spot.ground.z);
      deps.rig.climbTree(spot.tree);
      return true;
    } catch (e) { return false; }
  }

  // AS-0629: index.html#mission=<missionId>&step=<n> starts that mission at that step (default 0), so a browser tool can reach a late step from disk.
  // Pure parsing here; the player stands by a tree + rock pair as #follow= does, and the friends the step already invited stand beside them.

  /** '#mission=fiesta&step=3' (also '#at=1,2&mission=fiesta') -> { id, step }, or null when missing, malformed, an unknown mission or a step out of range.
   *  `lookup(id)` (optional) returns the mission row ({ steps: [...] }) or null; the default asks SA.data and says no when the data is not loaded. */
  function parseMission(hash, lookup) {
    if (typeof hash !== 'string') return null;
    var m = /(?:^#?|&)mission=([a-z][a-z0-9_-]*)(?:&|$)/.exec(hash);
    if (!m) return null;
    var s = /(?:^#?|&)step=([^&]*)(?:&|$)/.exec(hash), step = 0;
    if (s) { if (!/^\d{1,3}$/.test(s[1])) return null; step = parseInt(s[1], 10); }
    var row = null;
    try { row = typeof lookup === 'function' ? lookup(m[1]) : SA.data && SA.data.get ? SA.data.get('missions', m[1]) : null; } catch (e) { row = null; }
    return row && Array.isArray(row.steps) && step < row.steps.length ? { id: m[1], step: step } : null;
  }

  /** Applies a hash's #mission once at boot. deps: { missions: { debugStart(id, step) }, friends?: { debugGather(points) }, plan, kindOf, ref?, teleport?(x, z)
   *  (only without #at), lookup? }. Sets the friends' spots (a short row in front of the pair) before the mission starts. True only when it started. Never throws. */
  function applyMission(hash, deps) {
    try {
      deps = deps || {};
      var p = parseMission(hash, deps.lookup);
      if (!p || !deps.missions || typeof deps.missions.debugStart !== 'function') return false;
      var at = parseAt(hash), spot = followSpot(deps.plan, deps.kindOf, at || deps.ref);
      if (spot && !at && typeof deps.teleport === 'function') deps.teleport(spot.player.x, spot.player.z);
      if (spot && deps.friends && typeof deps.friends.debugGather === 'function') {
        var dx = spot.player.x - spot.x, dz = spot.player.z - spot.z, len = Math.hypot(dx, dz) || 1, ux = dx / len, uz = dz / len, pts = [];
        for (var k = 0; k < 6; k++) pts.push({ x: spot.x + ux * 1.5 - uz * (k - 2.5) * 1.2, z: spot.z + uz * 1.5 + ux * (k - 2.5) * 1.2 });   // 1.5 m off the wall, side by side
        deps.friends.debugGather(pts);
      }
      var r = deps.missions.debugStart(p.id, p.step);
      return !!(r && r.ok);
    } catch (e) { return false; }
  }

  SA.debug = { parseMission: parseMission, applyMission: applyMission, parseAt: parseAt, teleport: teleport, setHandler: setHandler, applyHash: applyHash, boards: BOARDS.slice(), parseOpen: parseOpen, applyOpen: applyOpen, nameAnimal: nameAnimal,
    parseFollow: parseFollow, followSpot: followSpot, applyFollow: applyFollow, parseCanopy: parseCanopy, canopySpot: canopySpot, applyCanopy: applyCanopy };
})(typeof window !== 'undefined' ? window : globalThis);
