/* SA.chaseCam: the ONE camera view (pure math, no THREE, no DOM).
 *
 * Jason (2026-11-30): "Just give me one constant camera view that always works and doesn't change really ever."
 * So: a chase camera at a FIXED distance behind and height above the avatar, always facing the way the avatar faces, tilted so
 * the whole avatar sits in the lower part of the screen (its middle at `frac` of the view height from the top, its feet never
 * below `feetFrac`, which is above the hotbar). There is no orbit, no tilt control, no zoom, no automatic framing and no pull-in
 * around trees, rocks, props or animals. The only corrections the rig makes are safety ones: never under the terrain or inside a
 * peak, and never through the station's walls or ceiling. The tilt is recomputed from the camera's actual distance and height,
 * so after such a correction the avatar is still fully on screen.
 * Do not add camera behaviours here or in render/camera-rig.js; see docs/DIRECTION.md "Camera".
 *
 *   SA.chaseCam.DEFAULTS                     { back, height, mid, frac, feetFrac, aimDist, turnRate }
 *   SA.chaseCam.yawFor(heading)              camera yaw (deg) that sits straight behind an avatar facing `heading` (rad)
 *   SA.chaseCam.follow(yaw, heading, dt)     eased yaw toward yawFor(heading), the short way round (frame-rate independent)
 *   SA.chaseCam.heightFor(k, o?)             camera height above the feet when a wall keeps it k * back behind (rises as k shrinks)
 *   SA.chaseCam.axisDip(fovDeg, o?, k?, h?)  how far (deg) the view axis dips below the horizon for a camera k * back behind
 *                                            (k in (0, 1]: a station wall pulled it in) and h above the avatar's feet. With k = 1 it is
 *                                            capped at MAX_DIP (18 deg, AS-0677) so the horizon stays on screen, unless that would push
 *                                            the feet off it (a very high eye)
 *   SA.chaseCam.pose(player, yaw, baseY, fovDeg, o?, k?, h?) -> { eye: {x,y,z}, look: {x,y,z} }
 *       player { x, z }, baseY = the (eased) height of the avatar's feet, h = camera height above them (default heightFor(k)).
 *       Camera yaw convention as SA.camera.position: the camera sits at (sin yaw, cos yaw) from the avatar.
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  var RAD = Math.PI / 180;

  var DEFAULTS = {
    back: 8,         // metres behind the avatar (horizontal)
    height: 3.2,     // metres above the avatar's feet
    mid: 0.8,        // the avatar's middle, metres above its feet (it is ~1.6 m tall; SA.cameraFit BODY)
    frac: 0.71,      // where that middle sits on screen, as a fraction of the view height from the top (feet ~0.82, head ~0.59)
    feetFrac: 0.83,  // the feet never sit lower than this (the hotbar starts at ~0.84 on a phone, ~0.9 on a desktop)
    aimDist: 20,     // how far ahead the look point is placed (only its direction matters)
    turnRate: 4,     // 1/s: how quickly the camera swings round behind the avatar after it turns
  };

  function finite(v, d) { return typeof v === 'number' && isFinite(v) ? v : d; }
  function wrap(deg) { var w = finite(deg, 0) % 360; if (w > 180) w -= 360; else if (w <= -180) w += 360; return w; }

  function yawFor(heading) { return wrap(finite(heading, 0) / RAD + 180); }

  function follow(yaw, heading, dt) {
    var k = 1 - Math.exp(-DEFAULTS.turnRate * Math.max(0, Math.min(0.1, finite(dt, 0))));
    var cur = finite(yaw, yawFor(heading));
    return wrap(cur + wrap(yawFor(heading) - cur) * k);
  }

  function kept(k) { return Math.max(0.05, Math.min(1, finite(k, 1))); }

  // Camera height above the feet for a camera k * back behind: the full height, raised when a station wall pulls the camera in so it stays
  // as far from the avatar as usual (looking down more steeply) and the whole avatar still fits; the rig then caps it under the ceiling.
  function heightFor(k, o) {
    o = o || DEFAULTS;
    var d = o.back * kept(k), slant = Math.hypot(o.back, o.height);
    return Math.max(o.height, Math.sqrt(Math.max(0, slant * slant - d * d)));
  }

  // AS-0677: the most the view axis may dip below the horizon while walking (the vertical half-fov is 22.5 deg, so the horizon stays on
  // screen with room to spare), and the lowest screen share (from the top) the feet may be pushed to by that clamp: still on screen.
  var MAX_DIP = 18, FEET_EDGE = 0.97;

  // k >= 0.999 (no wall pull-in): the framing dip is capped at MAX_DIP, unless that would push the feet off the bottom of the view (a
  // camera lifted high by a peak or the terrain). A wall pull-in (k < 1: the station's walls, indoors) is exempt: the avatar must stay framed.
  function axisDip(fovDeg, o, k, h) {
    o = o || DEFAULTS;
    var back = o.back * kept(k), up = Math.max(0.3, finite(h, heightFor(k, o))), half = Math.tan(finite(fovDeg, 45) * RAD / 2);
    // A point at angle a below the horizon shows at 0.5 + tan(a - dip) / (2 tan(fov/2)) of the height: solve for the dip that puts
    // the middle at frac, and the one that puts the feet at feetFrac; the larger (steeper) one satisfies both.
    var forMid = Math.atan2(up - o.mid, back) - Math.atan((2 * o.frac - 1) * half);
    var forFeet = Math.atan2(up, back) - Math.atan((2 * o.feetFrac - 1) * half);
    var dip = Math.max(forMid, forFeet) / RAD;
    if (kept(k) < 0.999) return dip;
    var visible = (Math.atan2(up, back) - Math.atan((2 * FEET_EDGE - 1) * half)) / RAD;   // the least dip that keeps the feet in view
    return Math.min(dip, Math.max(MAX_DIP, visible));
  }

  function pose(player, yaw, baseY, fovDeg, o, k, h) {
    o = o || DEFAULTS;
    var s = kept(k), up = Math.max(0.3, finite(h, heightFor(s, o))), y = finite(yaw, 0) * RAD, ux = Math.sin(y), uz = Math.cos(y);
    var px = finite(player && player.x, 0), pz = finite(player && player.z, 0), by = finite(baseY, 0);
    var eye = { x: px + ux * o.back * s, y: by + up, z: pz + uz * o.back * s };
    var dip = axisDip(fovDeg, o, s, up) * RAD;
    return { eye: eye, look: { x: eye.x - ux * o.aimDist, y: eye.y - Math.tan(dip) * o.aimDist, z: eye.z - uz * o.aimDist } };
  }

  SA.chaseCam = { DEFAULTS: DEFAULTS, MAX_DIP: MAX_DIP, yawFor: yawFor, follow: follow, heightFor: heightFor, axisDip: axisDip, pose: pose };
})(typeof window !== 'undefined' ? window : globalThis);
