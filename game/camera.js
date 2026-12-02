/* SA.camera: pure camera math (no THREE, no DOM). State is a plain { x, z, dist, yaw, pitch } object:
 * the ground point the camera looks at, its distance, and the orbit angles in degrees (yaw 0 = camera
 * "south" of the target; pitch = elevation above the ground, from minPitch (near-horizontal, so feet and
 * underside show) up to maxPitch (almost top-down)). All functions return NEW state objects and always
 * clamp to the map, zoom limits and pitch range, whatever (even non-finite) numbers they are given.
 */
(function (root) {
  'use strict';
  var SA = root.SA;

  var DEFAULTS = {
    minDist: 4.8, maxDist: 55, tiltDeg: 55, fovDeg: 45, wheelK: 0.0012,
    minPitch: 10, maxPitch: 89, yawPerPx: 0.3, pitchPerPx: 0.2, yawKeySpeed: 90, pitchKeySpeed: 45,
    // Third-person chase camera (AS-0393): over the shoulder, ~6 m behind the player and ~3.2 m up, looking at a point 7 m ahead
    // at chest height. The view axis then dips only ~8 deg (see viewPitch), so the horizon sits in the upper third of the screen,
    // the ground 15-20 m ahead is visible and the avatar's feet stay just on screen. chaseDist is measured from that look point,
    // not from the player. AS-0546: lookY is 0.4 (was 1.4): the look point sits near the ground ahead, so the avatar rides in the lower-middle of
    // the frame and its head, chest, hips and knees all clear the bottom HUD (SA.cameraFit, test/camera-fit.test.js); the view axis dips ~12 deg and
    // the horizon stays in the upper third. minBack: the camera never sits closer than this behind the player, whatever the zoom or tilt.
    chaseDist: 13.4, chasePitch: 13.5, lookAhead: 7, lookY: 0.4, minBack: 2.4, followRate: 10, turnRate: 6, offsetDecay: 1.5,
    // AS-0399: every "closest the camera can get" value (minDist, minBack, minClear) is 20% larger than before (4 / 2 / 1.5).
    // Collision: the camera stays camMargin outside obstacle circles but never comes closer than minClear to the player.
    camMargin: 0.6, foliageMargin: 0.3, wallMargin: 0.6, roomMargin: 0.4, ceilMargin: 0.5, minClear: 1.8, clearInRate: 14, clearOutRate: 2.5, frontInRate: 6,
  };
  var RAD = Math.PI / 180;

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function finite(v, fallback) { return typeof v === 'number' && isFinite(v) ? v : fallback; }

  /** Yaw wrapped into (-180, 180]; non-finite input gives 0. */
  function wrapYaw(deg) {
    var w = finite(deg, 0) % 360;
    if (w > 180) w -= 360;
    else if (w <= -180) w += 360;
    return w;
  }

  /** Pitch clamped to [minPitch, maxPitch]; non-finite input gives the default tilt. */
  function clampPitch(deg, o) {
    o = o || DEFAULTS;
    if (typeof deg !== 'number' || deg !== deg) deg = o.tiltDeg;   // NaN / junk -> default; +-Infinity clamps
    return clamp(deg, o.minPitch, o.maxPitch);
  }

  /** Pure orbit clamp: any yaw/pitch in, a valid { yaw, pitch } out. */
  function clampOrbit(yaw, pitch, o) { return { yaw: wrapYaw(yaw), pitch: clampPitch(pitch, o) }; }

  function clampState(s, bounds, o) {
    o = o || DEFAULTS;
    var orbit = clampOrbit(s.yaw, s.pitch, o);
    return {
      x: clamp(finite(s.x, 0), bounds.minX, bounds.maxX),
      z: clamp(finite(s.z, 0), bounds.minZ, bounds.maxZ),
      dist: clamp(finite(s.dist, o.maxDist), o.minDist, o.maxDist),
      yaw: orbit.yaw,
      pitch: orbit.pitch,
    };
  }

  /** Rotate a screen-relative ground move (right, down) into world x/z for the current yaw. */
  function groundMove(s, right, down) {
    var y = finite(s.yaw, 0) * RAD, c = Math.cos(y), n = Math.sin(y);
    // position() puts the camera at (sin yaw, cos yaw): screen-right is (cos, -sin), screen-down is (sin, cos).
    return { x: right * c + down * n, z: -right * n + down * c };
  }

  function moved(s, x, z, dist) { return { x: x, z: z, dist: dist, yaw: s.yaw, pitch: s.pitch }; }

  /** World units covered by one screen pixel (horizontally) at this distance. */
  function worldPerPixel(dist, fovDeg, viewH) {
    return (2 * dist * Math.tan((fovDeg * Math.PI) / 360)) / Math.max(1, viewH);
  }

  /** Pan (two-finger or shift/right drag): the ground follows the pointer. dx, dy are pixels moved. */
  function panByPixels(s, dx, dy, viewH, bounds, o) {
    o = o || DEFAULTS;
    var wpp = worldPerPixel(s.dist, o.fovDeg, viewH);
    var sinT = Math.max(0.35, Math.sin(clampPitch(s.pitch, o) * RAD));   // cap vertical-pan speed-up (~2.9x) at low angles
    var m = groundMove(s, -dx * wpp, -(dy * wpp) / sinT);
    return clampState(moved(s, s.x + m.x, s.z + m.z, s.dist), bounds, o);
  }

  /** Drag orbit: dragging right swings the view right (yaw); dragging down looks more from above (pitch). */
  function orbitByPixels(s, dx, dy, bounds, o) {
    o = o || DEFAULTS;
    return clampState({ x: s.x, z: s.z, dist: s.dist, yaw: finite(s.yaw, 0) - finite(dx, 0) * o.yawPerPx,
      pitch: clampPitch(s.pitch, o) + finite(dy, 0) * o.pitchPerPx }, bounds, o);
  }

  /** Keyboard orbit (Q/T, R/F). ayaw: +1 = T / -1 = Q; apitch: +1 = R (higher) / -1 = F (lower). */
  function orbitByKeys(s, ayaw, apitch, dt, bounds, o) {
    o = o || DEFAULTS;
    return clampState({ x: s.x, z: s.z, dist: s.dist, yaw: finite(s.yaw, 0) - finite(ayaw, 0) * o.yawKeySpeed * dt,
      pitch: clampPitch(s.pitch, o) + finite(apitch, 0) * o.pitchKeySpeed * dt }, bounds, o);
  }

  /** Mouse wheel: deltaY > 0 zooms out. */
  function zoomByWheel(s, deltaY, bounds, o) {
    o = o || DEFAULTS;
    return clampState(moved(s, s.x, s.z, s.dist * Math.exp(deltaY * o.wheelK)), bounds, o);
  }

  /** Pinch: scale > 1 means fingers moved apart, so zoom in. */
  function zoomByScale(s, scale, bounds, o) {
    o = o || DEFAULTS;
    if (!(scale > 0)) return clampState(s, bounds, o);
    return clampState(moved(s, s.x, s.z, s.dist / scale), bounds, o);
  }

  /** Where the camera sits for a state (it looks at { x, 0, z }). */
  function position(s, o) {
    o = o || DEFAULTS;
    var t = clampPitch(s.pitch, o) * RAD, y = finite(s.yaw, 0) * RAD, h = s.dist * Math.cos(t);
    return { x: s.x + h * Math.sin(y), y: s.dist * Math.sin(t), z: s.z + h * Math.cos(y) };
  }

  /** Shortest-way ease of an angle (degrees) toward `target`; frame-rate independent. */
  function easeAngle(cur, target, dt, rate) {
    var k = 1 - Math.exp(-(rate || 6) * Math.max(0, finite(dt, 0)));
    return wrapYaw(finite(cur, 0) + wrapYaw(finite(target, 0) - finite(cur, 0)) * k);
  }

  /** Where a chase camera wants to look for player { x, z, heading (rad) }: a point ahead of them, seen from behind
   * (yaw = heading + 180 deg) plus the player's swing `offset` in degrees (Q/E, drag). Returns { x, z, yaw }. */
  function chaseTarget(p, offset, o) {
    o = o || DEFAULTS;
    var h = finite(p.heading, 0);
    return { x: finite(p.x, 0) + Math.sin(h) * o.lookAhead, z: finite(p.z, 0) + Math.cos(h) * o.lookAhead,
      yaw: wrapYaw(h / RAD + 180 + finite(offset, 0)) };
  }

  /** Camera state sitting exactly behind the player (no easing): used at start-up. */
  function chaseStart(p, bounds, o) {
    o = o || DEFAULTS;
    var t = chaseTarget(p, 0, o);
    return clampState({ x: t.x, z: t.z, dist: o.chaseDist, yaw: t.yaw, pitch: o.chasePitch }, bounds, o);
  }

  /** One smoothing step of the chase camera toward the player; keeps the current dist and pitch. */
  function chaseFollow(s, p, offset, dt, bounds, o) {
    o = o || DEFAULTS;
    var t = chaseTarget(p, offset, o), k = 1 - Math.exp(-o.followRate * Math.max(0, finite(dt, 0)));
    return clampState({ x: s.x + (t.x - s.x) * k, z: s.z + (t.z - s.z) * k, dist: s.dist,
      yaw: easeAngle(s.yaw, t.yaw, dt, o.turnRate), pitch: s.pitch }, bounds, o);
  }

  /** Swing offset (degrees) drifts back behind the player while they walk, and is kept as-is while they stand. */
  function decayOffset(offset, moving, dt, o) {
    o = o || DEFAULTS;
    var w = wrapYaw(offset);
    return moving ? wrapYaw(w * Math.exp(-o.offsetDecay * Math.max(0, finite(dt, 0)))) : w;
  }

  /** How far along the ground line from the player to the wanted camera spot the camera may sit without being inside an
   * obstacle. playerPos/desiredCamPos are { x, z }; obstacles are [[x, z, r], ...] (the SA.blocking shape); no ids are read.
   * Returns the full distance when the line is clear, else the distance to just outside the nearest blocking circle
   * (radius + camMargin), never below minClear (nor above the full distance). An obstacle the player stands inside
   * (or hugs) is skipped, so a player next to a tree still gets a camera: only the margin is dropped for it.
   * Optional `walls` (AS-0429): solid boxes { x0, x1, z0, z1 } (the station's walls); the result never goes through one, even
   * below minClear (see wallClear). */
  function clearPath(playerPos, desiredCamPos, obstacles, o, walls) {
    o = o || DEFAULTS;
    var px = finite(playerPos && playerPos.x, 0), pz = finite(playerPos && playerPos.z, 0);
    var dx = finite(desiredCamPos && desiredCamPos.x, px) - px, dz = finite(desiredCamPos && desiredCamPos.z, pz) - pz;
    var full = Math.sqrt(dx * dx + dz * dz);
    if (!(full > 0)) return 0;
    var ux = dx / full, uz = dz / full, best = full, list = obstacles || [];
    for (var i = 0; i < list.length; i++) {
      var ob = list[i], cx = finite(ob && ob[0], NaN) - px, cz = finite(ob && ob[1], NaN) - pz, r = finite(ob && ob[2], 0);
      if (!(r > 0) || cx !== cx || cz !== cz) continue;
      var near = cx * cx + cz * cz;
      var rr = near < (r + o.camMargin) * (r + o.camMargin) ? r : r + o.camMargin;   // hugging it: no margin
      if (near <= rr * rr) continue;                                                   // standing inside it: ignore
      var b = cx * ux + cz * uz;
      if (b <= 0) continue;
      var disc = rr * rr - (near - b * b);
      if (disc < 0) continue;
      var t = b - Math.sqrt(disc);
      if (t < best) best = t;
    }
    var kept = Math.min(full, Math.max(best, Math.min(o.minClear, full)));
    return Math.min(kept, wallClear(px, pz, ux, uz, full, walls, o));
  }

  /** AS-0662 / AS-0677: the eye height (absolute y) that keeps the camera at `eye` ({ x, y, z }) out of the bushes / low foliage
   * ([x, z, r, topY] volumes, SA.groundCoverPlan.foliageNear) it stands over: raised to just above the tallest such top (plus foliageMargin),
   * never above `ceilY` (a small, bounded lift: it never moves the camera in, which used to raise it to a near top-down shot). Plants are
   * soft for the player, so they are not in SA.blocking; a camera 3 m up on flat ground clears them all, so this only bites on slopes. */
  function foliageLift(eye, volumes, ceilY, o) {
    o = o || DEFAULTS;
    var ex = finite(eye && eye.x, NaN), ez = finite(eye && eye.z, NaN), y = finite(eye && eye.y, NaN), m = finite(o.foliageMargin, 0.3);
    if (ex !== ex || ez !== ez || y !== y) return y;
    var list = volumes || [], want = y;
    for (var i = 0; i < list.length; i++) {
      var v = list[i], top = finite(v && v[3], -Infinity) + m, r = finite(v && v[2], 0);
      if (top > want && Math.hypot(ex - finite(v[0], Infinity), ez - finite(v[1], Infinity)) < r + m) want = top;
    }
    return want > y ? Math.min(want, Math.max(y, finite(ceilY, y))) : y;
  }

  /** AS-0429: how far along the ray (px, pz) + t*(ux, uz) the camera may go before it would be through a solid wall box
   * ({ x0, x1, z0, z1 } list), wallMargin short of the face. Unlike circles this has NO minClear floor: a camera swung at a wall
   * from close in is pulled toward the player instead of ending up outside the building. A player already inside a box is skipped. */
  function wallClear(px, pz, ux, uz, full, walls, o) {
    var best = full, list = Array.isArray(walls) ? walls : [];
    for (var i = 0; i < list.length; i++) {
      var w = list[i], x0 = finite(w && w.x0, NaN), x1 = finite(w && w.x1, NaN), z0 = finite(w && w.z0, NaN), z1 = finite(w && w.z1, NaN);
      if (x0 !== x0 || x1 !== x1 || z0 !== z0 || z1 !== z1) continue;
      if (px >= x0 && px <= x1 && pz >= z0 && pz <= z1) continue;
      // AS-0665: the box grown by wallMargin on every side, so a ray that only grazes a wall's end or corner also stops a margin short (a
      // plain "lo - margin" left the eye 0.1 m from a corner). A player already inside the grown box (hugging the wall) uses the plain box.
      var m = finite(o.wallMargin, 0.25), grown = !(px >= x0 - m && px <= x1 + m && pz >= z0 - m && pz <= z1 + m);
      var g = grown ? m : 0, lo = 0, hi = full, ok = true;
      [[px, ux, x0 - g, x1 + g], [pz, uz, z0 - g, z1 + g]].forEach(function (a) {   // slab test per axis
        if (Math.abs(a[1]) < 1e-9) { if (a[0] < a[2] || a[0] > a[3]) ok = false; return; }
        var ta = (a[2] - a[0]) / a[1], tb = (a[3] - a[0]) / a[1];
        lo = Math.max(lo, Math.min(ta, tb)); hi = Math.min(hi, Math.max(ta, tb));
      });
      if (ok && lo <= hi && lo > 0) best = Math.min(best, Math.max(0, grown ? lo : lo - m));
    }
    return best;
  }

  /** AS-0519: the room (the station's inside, { x0, x1, z0, z1, y0, y1 }; y1 = the ceiling) holds the camera while the player is in it.
   * inRoom: the player (x, z, optional y) stands strictly inside the room box (on the roof, y >= y1, is not inside). */
  function inRoom(p, room) {
    if (!room) return false;
    var x = finite(p && p.x, NaN), z = finite(p && p.z, NaN), y = finite(p && p.y, NaN);
    return x > room.x0 && x < room.x1 && z > room.z0 && z < room.z1 && !(y >= room.y1);
  }

  /** How far along the ground line from the player to the wanted camera spot the camera may go and still be roomMargin inside the room
   * box (walls; the front wall too, unless the wanted spot lies clear outside it: see frontOpen, AS-0670). Never above `full`, never below 0.
   * A player not inside the room is not limited (returns `full`). */
  function roomClear(playerPos, desiredCamPos, room, o, forceOpen) {
    o = o || DEFAULTS;
    var open = (forceOpen || frontOpen(desiredCamPos, room, o)) && inRoom(playerPos, room);   // AS-0670: the camera may sit outside the (see-through) front wall
    var px = finite(playerPos && playerPos.x, 0), pz = finite(playerPos && playerPos.z, 0);
    var dx = finite(desiredCamPos && desiredCamPos.x, px) - px, dz = finite(desiredCamPos && desiredCamPos.z, pz) - pz;
    var full = Math.sqrt(dx * dx + dz * dz);
    if (!(full > 0) || !inRoom(playerPos, room)) return full > 0 ? full : 0;
    var m = finite(o.roomMargin, 0.4), ux = dx / full, uz = dz / full, best = full;
    if (ux > 1e-9) best = Math.min(best, (room.x1 - m - px) / ux); else if (ux < -1e-9) best = Math.min(best, (room.x0 + m - px) / ux);
    if (uz > 1e-9) best = Math.min(best, (room.z1 - m - pz) / uz); else if (uz < -1e-9 && !open) best = Math.min(best, (room.z0 + m - pz) / uz);
    // Open front, but a side wall stops the camera short of being clear of the front wall (it would end inside its thickness): hold it inside.
    if (open && !forceOpen && uz < -1e-9 && pz + uz * best > room.z0 - room.t - m) best = Math.min(best, (room.z0 + m - pz) / uz);
    return Math.max(0, best);
  }

  /** AS-0670: a player just inside the door cannot be framed from inside the room (the front wall is right behind them: the camera would
   * be 0.2 m away and look straight down at their hair, with the missions board off screen). So when the wanted camera spot lies clear
   * OUTSIDE the front wall (beyond its outer face, minus roomMargin), the camera may go there: the render fades the front wall to
   * see-through while it does (SA.wallFade.frontTarget). room.t is the wall thickness; a room without it has no open front. */
  function frontOpen(want, room, o) {
    o = o || DEFAULTS;
    if (!room || !(room.t > 0)) return false;
    var z = finite(want && want.z, NaN);
    return z <= room.z0 - room.t - finite(o.roomMargin, 0.4);
  }

  /** The wall boxes without the station's front-wall pieces (those lying on the room's front face): while the camera is outside the open front. */
  function withoutFront(walls, room) {
    var list = Array.isArray(walls) ? walls : [];
    if (!room || !(room.t > 0)) return list;
    return list.filter(function (w) { return !(w && w.z1 <= room.z0 + 1e-6 && w.z0 >= room.z0 - room.t - 1e-6); });
  }

  /** Camera height (absolute y) held below the ceiling (ceilMargin under it) while the player is inside the room; otherwise unchanged. */
  function roomHeight(y, playerPos, room, o) {
    o = o || DEFAULTS;
    return inRoom(playerPos, room) ? Math.min(y, room.y1 - finite(o.ceilMargin, 0.5)) : y;
  }

  /** Smooth the kept fraction (0..1) of the camera's reach: it pulls in fast (so it does not clip) and relaxes out slowly
   * (so it does not jitter as the player brushes past things). Frame-rate independent. */
  function easeClearance(cur, target, dt, o) {
    o = o || DEFAULTS;
    var c = clamp(finite(cur, 1), 0, 1), t = clamp(finite(target, 1), 0, 1);
    var k = 1 - Math.exp(-(t < c ? o.clearInRate : o.clearOutRate) * Math.max(0, finite(dt, 0)));
    return c + (t - c) * k;
  }

  /** AS-0672: the kept fraction while the front wall CLOSES behind the camera (the wanted spot moved from out the door to inside the wall
   * line, so the pull-in target drops ~1.5 m at once). Eases in at frontInRate instead of snapping; the caller caps it by the open-front
   * keep so it never passes a side wall. Frame-rate independent; snaps the last sliver so it ends exactly on `target`. */
  function easeFrontClose(cur, target, dt, o) {
    o = o || DEFAULTS;
    var c = clamp(finite(cur, 1), 0, 1), t = clamp(finite(target, 1), 0, 1);
    if (t >= c) return t;
    var n = c + (t - c) * (1 - Math.exp(-finite(o.frontInRate, 6) * Math.max(0, Math.min(finite(dt, 0), 0.1))));
    return n - t < 0.01 ? t : n;
  }

  /** How far the view axis (camera -> look point at lookY) dips below the horizon, in degrees, for an orbit state. */
  function viewPitch(s, lookY, o) {
    o = o || DEFAULTS;
    var t = clampPitch(s.pitch, o) * RAD, ly = finite(lookY, o.lookY);
    return Math.atan2(s.dist * Math.sin(t) - ly, s.dist * Math.cos(t)) / RAD;
  }

  /** Where the chase camera wants to sit: `position(s)` (it orbits the look point, which is `lookAhead` in front of the player), but
   * never closer than `minBack` behind the player along the view direction, so zooming in or tilting up can never put the camera in
   * front of the avatar looking back at it (AS-0393). player is { x, z }; returns { x, y, z } (y above the player's base). */
  function chasePosition(s, player, o) {
    o = o || DEFAULTS;
    var p = position(s, o), yaw = finite(s.yaw, 0) * RAD, ux = Math.sin(yaw), uz = Math.cos(yaw);
    var back = (p.x - finite(player && player.x, s.x)) * ux + (p.z - finite(player && player.z, s.z)) * uz;
    if (back < o.minBack) { p.x += ux * (o.minBack - back); p.z += uz * (o.minBack - back); }
    return p;
  }

  /** Camera height (above the player's base) when collision pulls the camera from its wanted spot `want` (a chasePosition) to ground
   * spot (px, pz): scaled toward the look point so the view angle stays the same and never steepens near trees or indoors. */
  function pulledHeight(s, want, px, pz, lookY, o) {
    o = o || DEFAULTS;
    var ly = finite(lookY, o.lookY), wy = finite(want && want.y, ly);
    var h = Math.hypot(finite(want && want.x, s.x) - s.x, finite(want && want.z, s.z) - s.z);
    var d = Math.hypot(finite(px, s.x) - s.x, finite(pz, s.z) - s.z);
    return ly + (wy - ly) * (h > 1e-6 ? clamp(d / h, 0, 1) : 1);
  }

  SA.camera = {
    foliageLift: foliageLift, inRoom: inRoom, frontOpen: frontOpen, withoutFront: withoutFront, roomClear: roomClear, roomHeight: roomHeight, viewPitch: viewPitch, chasePosition: chasePosition, pulledHeight: pulledHeight, clearPath: clearPath, easeClearance: easeClearance, easeFrontClose: easeFrontClose,
    easeAngle: easeAngle, chaseTarget: chaseTarget, chaseStart: chaseStart, chaseFollow: chaseFollow, decayOffset: decayOffset,
    DEFAULTS: DEFAULTS, clampState: clampState, worldPerPixel: worldPerPixel, panByPixels: panByPixels,
    orbitByPixels: orbitByPixels, orbitByKeys: orbitByKeys, clampOrbit: clampOrbit,
    wrapYaw: wrapYaw, clampPitch: clampPitch, zoomByWheel: zoomByWheel, zoomByScale: zoomByScale, position: position,
  };
})(typeof window !== 'undefined' ? window : globalThis);
