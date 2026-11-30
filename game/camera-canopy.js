/* SA.camera.canopyFrame (AS-0547): pure treetop framing. No THREE, no DOM. Load after game/camera.js, before game/camera-frame.js.
 * Up a tree (player.climb) the chase camera pulls back and up, and raises its look-at point, just far enough that the avatar (head to
 * knees) AND every animal perched within `near` units are on screen above the bottom HUD. Leaves and branches never pull the camera in
 * (the rig passes no obstacles up a tree), so this is the whole treetop view; it is solved from the chase geometry, not guessed.
 *
 *   SA.camera.canopyFrame(player, animals, ctx?) -> { addDist, addPitch, addLookY, addFov, fits }
 *       player { x, z, y?, heading? }  animals [{ x, y, z }] (perched animals, world positions; only those within `near` count)
 *       ctx { dist, pitch, fov, aspect, hudTop }: the chase view being framed (default: the chase defaults), the viewport aspect
 *       (default 4:3, the narrowest tested) and the top of the bottom HUD as a fraction of the height (default 0.7).
 *       Offsets are added to the chase dist / pitch (degrees) / look-at height / fov (degrees). fits=false: even the farthest view
 *       cannot hold everything (the best effort is returned). Never throws; junk animals are ignored.
 *       AS-0608: addSide = a small sideways slide (units, + = right of the player->camera line) when a perched animal stands between the
 *       camera and the avatar and would hide it; 0 when nothing blocks. The rig moves the camera (not the look-at) by that much.
 *       AS-0619: ctx.prevSide = the slide on screen now (the rig's eased addSide). A slide under way is released only once the animal is
 *       clearly off the line (clearance blockRadius + releaseGap), and it keeps its side: hopping animals do not flicker it.
 *   SA.camera.canopySide(player, animals, { dist, pitch }, prevSide?) -> addSide  the same slide for an already-framed view.
 *   SA.camera.canopyPoints(player, animals) -> [{ x, y, z }]  the world points the solver keeps in view.
 */
(function (root) {
  'use strict';
  var SA = root.SA, C = SA.camera, D = C.DEFAULTS, RAD = Math.PI / 180;

  var K = {
    near: 4.25,         // perched animals within this horizontal distance of the player are framed with them (~4 m, plus rounding slack)
    addPitch: -6, addFov: 8, baseDist: 4, maxAdd: 18, step: 1, minLook: 1.5, lookStep: 0.25, maxLook: 7,   // the search space (maxAdd: farthest pull-back)
    head: 1.45, animalTop: 1.0, animalLow: -0.2,   // body extents (above the feet / the perch) that must be on screen
    pad: 0.05,          // keep every point this fraction of the screen inside the edges and above the HUD
    chest: 0.8, blockRadius: 0.7,   // AS-0608: an animal within this of the camera->avatar-chest line hides the avatar; the camera slides sideways
    sideStep: 0.25, maxSide: 3.5,   // ... in these steps, never more than this far (a nearer animal needs a bigger slide: the line pivots on the avatar)
    holdSide: 0.05,     // AS-0619 hysteresis: a slide already under way (|previous addSide| above this) is kept until the animal is clearly off the line:
    releaseGap: 0.3,    // ... clearance blockRadius + this (not just blockRadius), and it keeps its side, so an animal hopping on / off the line does not flicker.
  };

  function num(v, d) { return typeof v === 'number' && isFinite(v) ? v : d; }

  /** The world points that must stay in view: the avatar's head and feet and, for each near animal, its feet and top. */
  function canopyPoints(player, animals) {
    var px = num(player && player.x, 0), pz = num(player && player.z, 0), py = num(player && player.y, 0), pts = [];
    pts.push({ x: px, y: py + K.animalLow, z: pz }, { x: px, y: py + K.head, z: pz });
    (animals || []).forEach(function (a) {
      if (!a || !isFinite(num(a.x, NaN) + num(a.y, NaN) + num(a.z, NaN))) return;
      if (Math.hypot(a.x - px, a.z - pz) > K.near) return;
      pts.push({ x: a.x, y: a.y + K.animalLow, z: a.z }, { x: a.x, y: a.y + K.animalTop, z: a.z });
    });
    return pts;
  }

  /** Does the view (dist, pitch, lookY above the feet, fov) hold every point? Mirrors the rig: look point `lookAhead` in front. */
  function holds(player, pts, view, aspect, hudTop) {
    var h = num(player.heading, 0), sh = Math.sin(h), ch = Math.cos(h), py = num(player.y, 0);
    var s = { x: player.x + sh * D.lookAhead, z: player.z + ch * D.lookAhead, dist: view.dist, yaw: h / RAD + 180, pitch: C.clampPitch(view.pitch) };
    var p = C.chasePosition(s, player), eye = { x: p.x, y: py + p.y, z: p.z }, look = { x: s.x, y: py + view.lookY, z: s.z };
    var fx = look.x - eye.x, fy = look.y - eye.y, fz = look.z - eye.z, fl = Math.sqrt(fx * fx + fy * fy + fz * fz) || 1;
    fx /= fl; fy /= fl; fz /= fl;
    var rx = -fz, rz = fx, rl = Math.sqrt(rx * rx + rz * rz) || 1;   // right = forward x world-up, normalised (as SA.cameraFit.project)
    rx /= rl; rz /= rl;
    var ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy;          // up = right x forward
    var t = Math.tan(view.fov * RAD / 2);
    for (var i = 0; i < pts.length; i++) {
      var dx = pts[i].x - eye.x, dy = pts[i].y - eye.y, dz = pts[i].z - eye.z, depth = dx * fx + dy * fy + dz * fz;
      if (!(depth > 0.1)) return false;
      var sx = 0.5 + (dx * rx + dz * rz) / (depth * t * aspect * 2), sy = 0.5 - (dx * ux + dy * uy + dz * uz) / (depth * t * 2);
      if (sx < K.pad || sx > 1 - K.pad || sy < K.pad || sy > hudTop - K.pad) return false;
    }
    return true;
  }

  /** Distance (3D) from point m to the segment a-b. */
  function segDist(a, b, m) {
    var vx = b.x - a.x, vy = b.y - a.y, vz = b.z - a.z, l2 = vx * vx + vy * vy + vz * vz || 1;
    var t = Math.max(0, Math.min(1, ((m.x - a.x) * vx + (m.y - a.y) * vy + (m.z - a.z) * vz) / l2));
    return Math.hypot(m.x - a.x - vx * t, m.y - a.y - vy * t, m.z - a.z - vz * t);
  }

  /** AS-0608: how far (units, + = to the right of the player->camera line, - = left) the camera must slide sideways so no perched animal
   *  hides the avatar. 0 when nothing is on the camera-avatar line. `view` = the framed { dist, pitch } (the chase view plus the pull-back). */
  function sideShift(pl, animals, view, prev) {
    // AS-0619: `prev` = the slide on screen now (the rig's eased addSide); while one is under way the thresholds widen (hysteresis).
    var on = Math.abs(num(prev, 0)) > K.holdSide, release = K.blockRadius + (on ? K.releaseGap : 0), near = [];
    (animals || []).forEach(function (a) {
      if (!a || !isFinite(num(a.x, NaN) + num(a.y, NaN) + num(a.z, NaN)) || Math.hypot(a.x - pl.x, a.z - pl.z) > K.near) return;
      near.push({ x: a.x, y: a.y + (K.animalLow + K.animalTop) / 2, z: a.z });
    });
    if (!near.length) return 0;
    var h = pl.heading, s = { x: pl.x + Math.sin(h) * D.lookAhead, z: pl.z + Math.cos(h) * D.lookAhead, dist: view.dist, yaw: h / RAD + 180, pitch: C.clampPitch(view.pitch) };
    var p = C.chasePosition(s, pl), dx = p.x - pl.x, dz = p.z - pl.z, dl = Math.hypot(dx, dz) || 1, rx = -dz / dl, rz = dx / dl;
    var chest = { x: pl.x, y: pl.y + K.chest, z: pl.z };
    function clearance(shift) {
      var eye = { x: p.x + rx * shift, y: pl.y + p.y, z: p.z + rz * shift }, c = Infinity;
      near.forEach(function (m) { c = Math.min(c, segDist(chest, eye, m)); });
      return c;
    }
    if (clearance(0) >= release) return 0;
    var best = 0, bestC = clearance(0), first = on && prev < 0 ? -1 : 1;   // a slide under way keeps its side
    for (var m = K.sideStep; m <= K.maxSide + 1e-9; m += K.sideStep) {
      for (var k = 0; k < 2; k++) {
        var sg = k ? -first : first, c = clearance(m * sg);
        if (c >= K.blockRadius) return m * sg;
        if (c > bestC) { bestC = c; best = m * sg; }
      }
    }
    return best;
  }

  function canopyFrame(player, animals, ctx) {
    ctx = ctx || {};
    var pl = { x: num(player && player.x, 0), z: num(player && player.z, 0), y: num(player && player.y, 0), heading: num(player && player.heading, 0) };
    var dist = num(ctx.dist, D.chaseDist), pitch = num(ctx.pitch, D.chasePitch), fov = num(ctx.fov, D.fovDeg);
    var aspect = Math.max(0.5, num(ctx.aspect, 4 / 3)), hudTop = Math.max(0.4, Math.min(1, num(ctx.hudTop, 0.7)));
    var pts = canopyPoints(pl, animals), best = null;
    for (var add = K.baseDist; add <= K.maxAdd + 1e-9 && !best; add += K.step) {
      for (var look = K.minLook; look <= K.maxLook + 1e-9; look += K.lookStep) {
        var lookY = D.lookY + look;
        if (holds(pl, pts, { dist: dist + add, pitch: pitch + K.addPitch, lookY: lookY, fov: fov + K.addFov }, aspect, hudTop)) {
          best = { addDist: add, addPitch: K.addPitch, addLookY: look, addFov: K.addFov, fits: true }; break;
        }
      }
    }
    best = best || { addDist: K.maxAdd, addPitch: K.addPitch, addLookY: Math.min(K.maxLook, 2), addFov: K.addFov, fits: false };
    best.addSide = sideShift(pl, animals, { dist: dist + best.addDist, pitch: pitch + best.addPitch }, ctx.prevSide);
    return best;
  }

  C.canopyFrame = canopyFrame;
  C.canopyPoints = canopyPoints;
  C.canopySide = sideShift;
  C.CANOPY_DEFAULTS = K;
})(typeof window !== 'undefined' ? window : globalThis);
