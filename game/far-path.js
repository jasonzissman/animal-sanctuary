/* SA.farPath (AS-0685): what a too-far tap on an animal shows (pure; no THREE, no DOM; unit-tested in node:vm).
 * The tapped animal glows and soft ground arrows lead from the kid to a spot they CAN stand on near it, for a few seconds. No text.
 *
 *   SA.farPath.spot(player, animal, targets?, obstacles?) -> { x, z, kind: 'ground' | 'base', target? }
 *       player { x, z }   animal { x, y?, z }   targets: climb targets (SA.climb: trees, peaks, the station roof, ladders)
 *       obstacles: [[x, z, r(, h)], ...] (SA.player.step's list)
 *     A ground animal (feet within ELEVATED of the terrain): the free spot STAND metres from it on the kid's side.
 *     An animal up on a platform (treetop, peak, roof): the nearest climb target to it, and the free spot BASE_GAP beyond that target's
 *     base edge on the kid's side (where SA.climb can start: the foot of the tree / ramp / ladder), never inside an obstacle or water.
 *     No climb target near it: the ground spot under the animal.
 *   SA.farPath.create() -> fp
 *       fp.trigger({ x, y?, z, animalId?, instanceId? }, player, { targets?, obstacles? }) -> the cue { spot, ... }, restarts the timer
 *       fp.update(dt) -> null | { clock, alpha, glow, spot, animal }   alpha 0..1 (fades over the last FADE s of SECONDS), glow 0..1 pulse
 *       fp.active()
 *   SA.farPath.markers(player, cue) -> [{ x, z, yaw, alpha, scale }]   SA.guide.path markers toward cue.spot, scaled by cue.alpha
 */
(function (root) {
  'use strict';
  var SA = root.SA;

  var SECONDS = 4, FADE = 1.3;
  var STAND = 2.2;        // m from a ground animal (inside SA.reach's 5 m)
  var BASE_GAP = 1.5;     // m beyond a climb target's base edge (SA.climb starts within 2.2 of the edge; the trunk obstacle is ~1.6 from the centre)
  var ELEVATED = 1.2;     // m an animal's feet above the terrain before it counts as "up on something"
  var TARGET_RANGE = 7;   // m: the climb target must be this near the animal's base
  var CLEAR = 0.6;        // m of room kept from every obstacle edge (the avatar's body)
  var OFFSETS = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7, 8];   // x 22.5 degrees away from the kid's side, nearest first

  function num(v, d) { return typeof v === 'number' && isFinite(v) ? v : d; }

  function open(x, z, obstacles, skip) {
    if (SA.map && SA.map.isWater && SA.map.isWater(x, z)) return false;
    if (SA.map && SA.map.BOUNDS) {
      var B = SA.map.BOUNDS;
      if (x < B.minX || x > B.maxX || z < B.minZ || z > B.maxZ) return false;
    }
    for (var i = 0; i < (obstacles ? obstacles.length : 0); i++) {
      var o = obstacles[i];
      if (!o || (skip && skip(o))) continue;
      if (Math.hypot(x - o[0], z - o[1]) < num(o[2], 1) + CLEAR) return false;
    }
    return true;
  }

  function groundSpot(player, animal, obstacles) {
    var base = Math.atan2(num(player.z, 0) - animal.z, num(player.x, 0) - animal.x);
    var own = function (o) { return Math.hypot(o[0] - animal.x, o[1] - animal.z) < 0.3; };   // the tapped animal's own blocking circle
    for (var rr = 0; rr < 2; rr++) {
      for (var i = 0; i < OFFSETS.length; i++) {
        var a = base + OFFSETS[i] * Math.PI / 8, x = animal.x + Math.cos(a) * (STAND + rr), z = animal.z + Math.sin(a) * (STAND + rr);
        if (open(x, z, obstacles, own)) return { x: x, z: z, kind: 'ground' };
      }
    }
    return { x: animal.x + Math.cos(base) * STAND, z: animal.z + Math.sin(base) * STAND, kind: 'ground' };
  }

  function baseSpot(player, t, obstacles) {
    var K = SA.climb, f = K.focusPoint(t, player.x, player.z), fx = num(f && f.x, t.x), fz = num(f && f.z, t.z);
    var base = Math.atan2(num(player.z, 0) - fz, num(player.x, 0) - fx);
    var own = function (o) { return K.edgeDistance(t, o[0], o[1]) <= 0.5; };   // the target's own trunk / wall circles
    for (var i = 0; i < OFFSETS.length; i++) {
      var a = base + OFFSETS[i] * Math.PI / 8, c = Math.cos(a), s = Math.sin(a);
      for (var r = 0; r <= 12; r += 0.25) {
        var x = fx + c * r, z = fz + s * r, e = K.edgeDistance(t, x, z);
        if (!isFinite(e) || e < BASE_GAP) continue;
        if (open(x, z, obstacles, own)) return { x: x, z: z, kind: 'base', target: t };
        break;   // a blocked ring at this bearing: try the next bearing
      }
    }
    return null;
  }

  function spot(player, animal, targets, obstacles) {
    player = player || { x: 0, z: 0 };
    animal = { x: num(animal && animal.x, 0), y: num(animal && animal.y, 0), z: num(animal && animal.z, 0) };
    var ground = SA.map && SA.map.groundHeight ? SA.map.groundHeight(animal.x, animal.z) : 0;
    if (animal.y - ground > ELEVATED && SA.climb && SA.climb.edgeDistance && targets && targets.length) {
      var best = null, bd = TARGET_RANGE;
      for (var i = 0; i < targets.length; i++) {
        var d = SA.climb.edgeDistance(targets[i], animal.x, animal.z);
        if (isFinite(d) && d <= bd) { bd = d; best = targets[i]; }
      }
      var b = best ? baseSpot(player, best, obstacles) : null;
      if (b) return b;
      return groundSpot(player, animal, obstacles);   // nothing to climb nearby: stand right under it
    }
    return groundSpot(player, animal, obstacles);
  }

  function create() {
    var left = 0, cue = null, clock = 0;
    return {
      trigger: function (animal, player, ctx) {
        ctx = ctx || {};
        cue = { animal: animal || null, spot: spot(player, animal, ctx.targets, ctx.obstacles) };
        left = SECONDS; clock = 0;
        return cue;
      },
      update: function (dt) {
        if (!cue || left <= 0) return null;
        dt = Math.max(0, num(dt, 0));
        left -= dt; clock += dt;
        if (left <= 0) { cue = null; return null; }
        var alpha = Math.min(1, left / FADE, 0.2 + clock / 0.3);
        return { clock: clock, alpha: alpha, glow: alpha * (0.5 + 0.5 * Math.sin(clock * 7)), spot: cue.spot, animal: cue.animal };
      },
      active: function () { return left > 0 && !!cue; },
    };
  }

  function markers(player, cue) {
    if (!cue || !cue.spot || !SA.guide || !SA.guide.path) return [];
    return SA.guide.path(player, cue.spot, num(cue.clock, 0)).map(function (m) {
      m.alpha = Math.min(1, m.alpha) * Math.max(0, Math.min(1, cue.alpha));
      return m;
    });
  }

  SA.farPath = { SECONDS: SECONDS, FADE: FADE, STAND: STAND, BASE_GAP: BASE_GAP, spot: spot, create: create, markers: markers };
})(typeof window !== 'undefined' ? window : globalThis);
