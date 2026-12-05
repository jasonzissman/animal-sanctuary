/* SA.follow: pure follower logic (no THREE, no DOM; node:vm tested). An animal trails behind the player: the baby that
 * walks to mamá (AS-0173), the animal friend (AS-0175). Needs SA.map (BOUNDS, isWater, groundHeight).
 *
 *   var f = SA.follow.create({ x, z, heading? })          a follower { x, z, heading, lift, moving, pop, ... }
 *   SA.follow.step(f, leader, solids, dt)  -> f           advances ONE follower (mutates and returns it)
 *   SA.follow.stepAll(followers, player, solids, dt)      a line of followers: the first follows the player, each next one
 *                                                         follows the one ahead; they never overlap each other
 *   SA.follow.stepGroup(followers, player, solids, dt)    a group (AS-0327): EVERY follower follows the player on its own trail, so
 *                                                         each swims after the player on its own; they
 *                                                         treat each other as solids and never overlap
 *     leader   { x, z, heading, lift? }   the player (or the follower ahead); lift > 0 = airborne (SA.jump)
 *     solids   [[x, z, r(, h)], ...]      same shape as SA.blocking.obstacles; a low solid (h <= HOP_HEIGHT) can be hopped
 *     dt       seconds (clamped to 0.1)
 *   Result fields for the renderer: x, z, heading (rotation.y, forward = (sin, cos)), lift (hop height above the ground),
 *   moving (walk anim), swim (true while in water), and `pop`: null, or { fromX, fromZ, x, z } for the one step it popped (puff of sparkles at both).
 *
 * Rules: it records the leader's breadcrumb trail (a crumb every CRUMB units, also while the leader wades or swims; none
 * while the leader stands in a solid) and walks it, cutting corners only where the straight line is clear. It starts walking
 * when farther than GAP_START (2) from the leader, stops at GAP_STOP (1.75) and turns to face them, and steps back if pushed
 * closer than GAP_MIN (1.5). It walks around solids. WATER IS WALKABLE (AS-0551): it swims across after the leader at
 * SWIM_SPEED (0.8) x its speed and `f.swim` is true while it is in water (the renderer lowers it to the surface and bobs it).
 * There is no wait-at-the-edge state. When the leader jumps a gap (> HOP_GAP of travel in the air) it hops the same gap.
 * GETTING PAST THINGS (AS-0552, helpers in SA.followUnstick): when steering makes no progress for JAM (0.5 s) it HOPS over the
 * blocking solid if h <= 2.5 (no h: r <= 1.5), `f.hop.peak` sizing the lift; otherwise it GHOSTS straight through solids toward
 * the next crumb for up to 1.5 s (`f.ghost` is set meanwhile; it ends outside every solid). Positions inside a solid are
 * therefore only possible while `f.hop` or `f.ghost` is set. Farther than POP_DIST (12) behind, or stuck/escaping for
 * STUCK_SECONDS (2) while it wants to move, it pops to a free spot just
 * behind the leader (dry preferred). When the leader comes back within GAP_START its old footprints are cleared. It always
 * ends outside every solid.
 * BODY FOOTPRINT (AS-0725, slice of AS-0704): a follower with `f.fp` (SA.footprint.of(animal): the capsule from tail tip to head / neck tip
 * along its heading) keeps that WHOLE capsule out of SA.solids, as wanderers do: every step, every turn (a turn that would swing the head or
 * tail into a trunk is held), every hop landing and every pop spot is checked; steering slides or turns around trunks, rocks, logs and
 * buildings. A pose already inside may walk or turn out (the depth only shrinks). Stuck for JAM still hops / ghosts, and the pop-to-player
 * rescue is unchanged. No `fp` (or no SA.footprint / SA.solids loaded): exactly the old round-body behaviour.
 */
(function (root) {
  'use strict';
  var SA = root.SA;

  var GAP_MIN = 1.5, GAP_STOP = 1.75, GAP_START = 2;   // distances to the leader (arm's length rule)
  var POP_DIST = 12, STUCK_SECONDS = 2, STUCK_PROGRESS = 0.3;   // stuck: under 0.3 units of net progress toward the target
  var BODY = 0.4;             // follower body radius (added to each solid's radius; two followers keep 2 x BODY apart)
  var MATE_R = 0.7;           // another follower's radius for the mutual spacing (AS-0609): two followers keep MATE_R + BODY = 1.1 apart, even sharing a lane after a side flip
  var LEADER_JUMP = 1.5;      // a leader that moves farther than this in ONE frame did not walk there (a lane flip): its old crumbs are dropped
  var LEADER_KEY = {};       // stands for "walking straight at the leader" (no crumb) in the stuck mark
  var CRUMB = 0.5;           // spacing of the leader's breadcrumbs
  var REACH = 0.4;            // a crumb this close counts as reached
  var MAX_TRAIL = 120, MAX_DT = 0.1, EDGE = 0.5;
  var MIN_SPEED = 3.5, MAX_SPEED = 9, CATCH_UP = 1.2, BACK_SPEED = 2.5, TURN_RATE = 8;
  var HOP_HEIGHT = 1, HOP_GAP = 1.5, AIR_LIFT = 0.05;
  var U = SA.followUnstick;   // hop / ghost helpers (AS-0552), loaded before this file
  var SWIM_SPEED = 0.8;       // speed factor while in water
  var STEER = [0, 0.5, 1, 1.6, 2.2];   // radians the walking direction may turn (either side) to get around something

  function num(v, d) { return typeof v === 'number' && isFinite(v) ? v : d; }
  function dist(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }
  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function angleDiff(a, b) {
    var d = (b - a) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return d;
  }

  function inMap(x, z) {
    var B = SA.map.BOUNDS;
    return x >= B.minX + EDGE && x <= B.maxX - EDGE && z >= B.minZ + EDGE && z <= B.maxZ - EDGE;
  }

  /** True when a follower may stand at (x, z), wet or dry: on the map and outside every solid. */
  function open(x, z, solids) {
    if (!inMap(x, z)) return false;
    for (var i = 0; i < solids.length; i++) {
      if (Math.hypot(x - solids[i][0], z - solids[i][1]) < solids[i][2] + BODY - 1e-6) return false;
    }
    return true;
  }
  /** True when a follower may stand at (x, z) on dry ground (spawn spots): open and not water. */
  function free(x, z, solids) { return inMap(x, z) && !SA.map.isWater(x, z) && open(x, z, solids); }

  /** Depth (0 = clear) of f's body capsule at (x, z) facing h against SA.solids; 0 without a footprint. Bridge posts are ignored on a deck. */
  var skipX = 0, skipZ = 0;
  function bridgeSkip(e) { return e.kind === 'bridge' && SA.surfaces && SA.surfaces.walkable(skipX, skipZ, 0.9); }
  function fpDepth(f, x, z, h) {
    if (!f.fp || !SA.footprint || !SA.solids) return 0;
    skipX = x; skipZ = z;
    return SA.footprint.depth(f.fp, x, z, h, bridgeSkip);
  }
  /** The body may take the pose (x, z, h): its footprint is clear, or no deeper in scenery than the pose it has now. */
  function poseOk(f, x, z, h) {
    var d = fpDepth(f, x, z, h);
    return d === 0 || d < fpDepth(f, f.x, f.z, f.heading) - 1e-9;
  }
  /** The heading turnTo would give f after dt (without changing f). */
  function turned(f, want, dt) {
    var d = angleDiff(f.heading, want), m = TURN_RATE * dt;
    return f.heading + (Math.abs(d) <= m ? d : (d > 0 ? m : -m));
  }

  /** Walking from f to (x, z) is allowed: water included, on the map, and not deeper into any solid than f already is (so a
   *  follower that a prop landed on can still walk out). With a footprint, the body at heading h must fit too (poseOk). */
  function canStep(f, x, z, solids, h) {
    if (!inMap(x, z)) return false;
    if (f.fp && !poseOk(f, x, z, h)) return false;
    for (var i = 0; i < solids.length; i++) {
      var s = solids[i], lim = s[2] + BODY, d = Math.hypot(x - s[0], z - s[1]);
      if (d < lim - 1e-6 && d < Math.hypot(f.x - s[0], f.z - s[1]) - 1e-6) return false;
    }
    return true;
  }

  /** Straight line from a to b is walkable (sampled every ~0.4 units). */
  function lineClear(a, b, solids) {
    var n = Math.max(1, Math.ceil(dist(a, b) / 0.4));
    for (var i = 1; i <= n; i++) {
      if (!open(a.x + (b.x - a.x) * i / n, a.z + (b.z - a.z) * i / n, solids)) return false;
    }
    return true;
  }

  function create(o) {
    o = o || {};
    return { x: num(o.x, 0), z: num(o.z, 0), heading: num(o.heading, 0), lift: 0, moving: false, pop: null,
      trail: [], hop: null, pendingHop: false, stuck: 0, lost: 0, ghost: null, mark: null, side: 1, swim: false };
  }

  function turnTo(f, want, dt) {
    var d = angleDiff(f.heading, want), m = TURN_RATE * dt;
    f.heading += Math.abs(d) <= m ? d : (d > 0 ? m : -m);
  }
  /** turnTo that holds the turn when it would swing the head or tail into scenery (AS-0725). */
  function turnSafe(f, want, dt) {
    if (f.fp && !poseOk(f, f.x, f.z, turned(f, want, dt))) return;
    turnTo(f, want, dt);
  }
  function faceLeader(f, leader, dt) {
    if (dist(f, leader) > 0.01) turnSafe(f, Math.atan2(leader.x - f.x, leader.z - f.z), dt);
  }

  /** Leader breadcrumb trail. A jump that travels more than HOP_GAP leaves one `hop` crumb at the landing spot. */
  function record(f, leader, solids) {
    // AS-0609: the leader point jumped (SA.heel flipped to the other lane): the old lane's crumbs lead across the player, so start fresh.
    var was = f.leadAt;
    f.leadAt = { x: leader.x, z: leader.z };
    if (was && dist(was, leader) > LEADER_JUMP && !f.hop) { f.trail = []; f.mark = null; f.pendingHop = false; }
    if (num(leader.lift, 0) > AIR_LIFT) { f.pendingHop = true; return; }
    var last = f.trail.length ? f.trail[f.trail.length - 1] : null;
    var far = !last || dist(last, leader) >= CRUMB;
    if (!far && !f.pendingHop) return;
    if (!open(leader.x, leader.z, solids)) return;   // inside a solid: leave no crumb (the jump stays pending); wading leaves them
    var from = last || f;
    f.trail.push({ x: leader.x, z: leader.z, hop: f.pendingHop && dist(from, leader) > HOP_GAP });
    f.pendingHop = false;
    if (f.trail.length > MAX_TRAIL) f.trail.shift();
  }

  function inWater(f) { return SA.map.isWater(f.x, f.z); }

  /** World y for a swimming follower's feet: sunk SWIM_SINK below the water surface with a small bob (t seconds, phase per animal). */
  var SWIM_SINK = 0.3;
  function swimY(t, phase) { return SA.map.WATER_LEVEL - SWIM_SINK + Math.sin(num(t, 0) * 3.2 + num(phase, 0)) * 0.05; }
  function settle(f) { f.swim = inWater(f); return f; }

  /** Pop to a free spot just behind the leader (puff of sparkles: `f.pop` holds where from and to). Dry spots are preferred;
   *  a leader out swimming gets a follower popped into the water behind them. */
  function popBehind(f, leader, solids) {
    var from = { x: f.x, z: f.z }, h = num(leader.heading, 0), spot = null;
    // passes: dry + body clear, any + body clear, then (no spot where the whole body fits) dry, any: the old centre-only rule
    for (var pass = 0; pass < (f.fp ? 4 : 2) && !spot; pass++) {
      var ok = pass % 2 ? open : free, body = f.fp && pass < 2;
      for (var r = GAP_STOP; r <= 4 && !spot; r += 0.75) {
        for (var k = 0; k < 12 && !spot; k++) {
          var off = k === 0 ? 0 : (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.55;
          var x = leader.x - Math.sin(h + off) * r, z = leader.z - Math.cos(h + off) * r;
          if (ok(x, z, solids) && (!body || fpDepth(f, x, z, Math.atan2(leader.x - x, leader.z - z)) === 0)) spot = { x: x, z: z };
        }
      }
    }
    if (!spot && open(leader.x, leader.z, solids)) spot = { x: leader.x, z: leader.z };
    if (spot) { f.x = spot.x; f.z = spot.z; }
    f.trail = []; f.hop = null; f.ghost = null; f.pendingHop = false; f.stuck = 0; f.lost = 0; f.mark = null; f.lift = 0; f.moving = false; f.swim = inWater(f);
    f.heading = Math.atan2(leader.x - f.x, leader.z - f.z);
    f.pop = { fromX: from.x, fromZ: from.z, x: f.x, z: f.z };
    return f;
  }

  function startHop(f, to, peak, esc) {
    var d = dist(f, to);
    f.hop = { t: 0, dur: clamp(d / 7, 0.4, 0.9), fx: f.x, fz: f.z, tx: to.x, tz: to.z, peak: peak || HOP_HEIGHT, esc: !!esc };
    f.moving = true;
  }

  /** After a hop the body must be clear at its heading, or at the hop's own direction (the heading snaps to it). */
  function landsClear(f, h) {
    if (fpDepth(f, f.x, f.z, f.heading) === 0) return true;
    var hd = Math.atan2(h.tx - h.fx, h.tz - h.fz);
    if (Math.hypot(h.tx - h.fx, h.tz - h.fz) > 0.01 && fpDepth(f, f.x, f.z, hd) === 0) { f.heading = hd; return true; }
    return false;
  }

  function advanceHop(f, leader, solids, dt) {
    var h = f.hop;
    h.t += dt;
    if (h.esc) f.lost += dt;
    var u = Math.min(1, h.t / h.dur);
    f.x = h.fx + (h.tx - h.fx) * u;
    f.z = h.fz + (h.tz - h.fz) * u;
    f.lift = 4 * h.peak * u * (1 - u);
    if (Math.hypot(h.tx - h.fx, h.tz - h.fz) > 0.01) turnTo(f, Math.atan2(h.tx - h.fx, h.tz - h.fz), dt);
    if (u < 1) return f;
    f.hop = null; f.lift = 0; f.x = h.tx; f.z = h.tz; f.mark = null; f.stuck = 0;
    if (open(f.x, f.z, solids) && landsClear(f, h)) return settle(f);
    return popBehind(f, leader, solids);   // landing spot got taken (or the body would land in scenery): pop instead
  }

  /** Another follower (a solid tagged `mate`) is in the way of f moving to (x, z): ghosting slips through scenery, never through a friend. */
  function mateAt(f, x, z, solids) {
    for (var i = 0; i < solids.length; i++) {
      var s = solids[i];
      if (s.mate && Math.hypot(x - s[0], z - s[1]) < s[2] + BODY - 1e-6 && Math.hypot(x - s[0], z - s[1]) < Math.hypot(f.x - s[0], f.z - s[1])) return true;
    }
    return false;
  }

  /** Slipping straight through solids toward a crumb (AS-0552): at most GHOST_MAX s, and it only ends outside every solid. */
  function advanceGhost(f, leader, solids, dt) {
    var g = f.ghost;
    g.t += dt; f.lost += dt;
    var dx = g.tx - f.x, dz = g.tz - f.z, left = Math.hypot(dx, dz), len = Math.min(U.GHOST_SPEED * dt, left);
    if (left > 0.001) {
      var nx = f.x + dx / left * len, nz = f.z + dz / left * len;
      if (inMap(nx, nz) && !mateAt(f, nx, nz, solids)) { f.x = nx; f.z = nz; }
      turnTo(f, Math.atan2(dx, dz), dt);
    }
    f.moving = true;
    var ok = open(f.x, f.z, solids);
    if (!ok) g.passed = true;
    if (f.lost > U.LOST_POP) return popBehind(f, leader, solids);
    if (ok && fpDepth(f, f.x, f.z, f.heading) === 0 && (g.passed || left <= len + 1e-6 || g.t >= U.GHOST_MAX)) { f.ghost = null; f.mark = null; f.stuck = 0; }
    return settle(f);
  }

  /** Steering cannot make progress (AS-0552): hop over a low blocker, else start slipping straight through. */
  function escape(f, target, solids) {
    var spot = U.hopSpot(f, target, solids, f.fp ? function (x, z, s) {
      return open(x, z, s) && fpDepth(f, x, z, Math.atan2(x - f.x, z - f.z)) === 0;
    } : open);
    f.mark = null; f.stuck = 0;
    if (spot) startHop(f, spot, spot.peak, true);
    else f.ghost = { t: 0, passed: false, tx: target.x, tz: target.z };
  }

  /** Cut corners: drop the first crumb while the straight line to the second is clear (never past a hop crumb). */
  function smooth(f, solids) {
    var t = f.trail, guard = 0;
    while (t.length > 1 && guard++ < 6 && !t[0].hop && !t[1].hop && lineClear(f, t[1], solids)) t.shift();
  }

  /** Walk up to `len` toward (tx, tz), steering around solids and water. Returns the distance moved. `turnDt` is the time the
   *  caller turns the heading for afterwards (the body is checked at that heading; 0 keeps the heading). */
  function walk(f, tx, tz, len, solids, turnDt) {
    var base = Math.atan2(tx - f.x, tz - f.z);
    for (var i = 0; i < STEER.length; i++) {
      for (var j = 0; j < (i === 0 ? 1 : 2); j++) {
        var off = STEER[i] * (j === 0 ? f.side : -f.side), a = base + off;
        var nx = f.x + Math.sin(a) * len, nz = f.z + Math.cos(a) * len;
        if (!canStep(f, nx, nz, solids, f.fp ? turned(f, a, turnDt || 0) : 0)) continue;
        if (i > 0) f.side = j === 0 ? f.side : -f.side;
        var moved = Math.hypot(nx - f.x, nz - f.z);
        f.x = nx; f.z = nz;
        return { moved: moved, angle: a };
      }
    }
    return { moved: 0, angle: base };
  }

  function step(f, leader, solids, dt) {
    dt = clamp(num(dt, 0), 0, MAX_DT);
    solids = solids || [];
    f.pop = null;
    // The leader is back within reach: old footprints (e.g. from the far bank of a river) are stale, so follow fresh from here.
    if (dist(f, leader) <= GAP_START && !f.hop && !f.pendingHop && num(leader.lift, 0) <= AIR_LIFT) f.trail = [];
    record(f, leader, solids);
    var d = dist(f, leader);
    if (d > POP_DIST) return popBehind(f, leader, solids);
    if (f.hop) return advanceHop(f, leader, solids, dt);
    if (f.ghost) return advanceGhost(f, leader, solids, dt);
    settle(f);
    var want = d > GAP_START || (f.moving && d > GAP_STOP);
    if (!want) {
      f.stuck = 0; f.lost = 0; f.lift = 0; f.mark = null;
      if (d < GAP_MIN) {                                   // pushed too close: step back to arm's length
        var r = walk(f, 2 * f.x - leader.x, 2 * f.z - leader.z, Math.min(BACK_SPEED * dt, GAP_MIN - d + 0.05), solids);
        f.moving = r.moved > 0;
      } else f.moving = false;
      faceLeader(f, leader, dt);
      return settle(f);
    }

    while (f.trail.length && !f.trail[0].hop && dist(f, f.trail[0]) < REACH) f.trail.shift();
    smooth(f, solids);
    var target = f.trail.length ? f.trail[0] : leader;
    if (target.hop) { f.trail.shift(); startHop(f, target); return advanceHop(f, leader, solids, dt); }

    var speed = clamp(MIN_SPEED + CATCH_UP * (d - GAP_STOP), MIN_SPEED, MAX_SPEED) * (f.swim ? SWIM_SPEED : 1);
    var before = dist(f, target);
    var m = f.mark, key = f.trail.length ? target : LEADER_KEY;   // AS-0609: a leader point rebuilt every frame (SA.heel) is still ONE target
    if (!m || m.target !== key) {                     // a new target (e.g. a crumb was reached) counts as progress
      m = f.mark = { x: f.x, z: f.z, ux: (target.x - f.x) / Math.max(before, 0.001), uz: (target.z - f.z) / Math.max(before, 0.001), target: key };
      f.stuck = 0;
    }
    var r2 = walk(f, target.x, target.z, Math.min(speed * dt, Math.max(before, 0.001)), solids, dt);
    f.moving = r2.moved > 0;
    // stuck = no progress toward the target: net movement along the way to it (shuffling or sliding along a bank is not progress)
    if ((f.x - m.x) * m.ux + (f.z - m.z) * m.uz > STUCK_PROGRESS) { f.mark = null; f.lost = 0; } else { f.stuck += dt; f.lost += dt; }
    if (!f.mark) f.stuck = 0;
    if (r2.moved > 0) turnTo(f, r2.angle, dt); else turnSafe(f, Math.atan2(target.x - f.x, target.z - f.z), dt);
    if (f.lost > STUCK_SECONDS) return popBehind(f, leader, solids);
    if (f.stuck >= U.JAM) {                              // steering is going nowhere: hop over it, or slip through it
      escape(f, target, solids);
      return f.hop ? advanceHop(f, leader, solids, 0) : advanceGhost(f, leader, solids, 0);
    }
    return settle(f);
  }

  function mate(o) { var s = [o.x, o.z, MATE_R]; s.mate = true; return s; }

  /** A line of followers:followers[0] trails the player, each next one trails the one ahead and avoids the others. */
  function stepAll(followers, player, solids, dt) {
    for (var i = 0; i < followers.length; i++) {
      var s = (solids || []).slice();
      for (var j = 0; j < followers.length; j++) if (j !== i) s.push(mate(followers[j]));
      step(followers[i], i === 0 ? player : followers[i - 1], s, dt);
    }
    return followers;
  }

  /** A group of followers (AS-0327): each one trails the player itself (own breadcrumbs, swims after the player) and avoids the others.
   *  `leaders` (optional, AS-0472) is one follow target per follower (e.g. SA.heel.leader spots); a missing entry means the player. */
  function stepGroup(followers, player, solids, dt, leaders) {
    for (var i = 0; i < followers.length; i++) {
      var s = (solids || []).slice();
      for (var j = 0; j < followers.length; j++) if (j !== i) s.push(mate(followers[j]));
      step(followers[i], (leaders && leaders[i]) || player, s, dt);
    }
    return followers;
  }

  SA.follow = { GAP_MIN: GAP_MIN, GAP_STOP: GAP_STOP, GAP_START: GAP_START, POP_DIST: POP_DIST, STUCK_SECONDS: STUCK_SECONDS,
    BODY: BODY, poseOk: poseOk, SWIM_SPEED: SWIM_SPEED, swimY: swimY, HOP_HEIGHT: HOP_HEIGHT, create: create, step: step, stepAll: stepAll, stepGroup: stepGroup, free: free, open: open, MATE_R: MATE_R };
})(typeof window !== 'undefined' ? window : globalThis);
