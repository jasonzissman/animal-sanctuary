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
 *   SA.chaseCam.pullFor(prev, heightAt, dt)  AS-0682: share (MIN_PULL..1) of the distance kept so the eye never looks down steeper than
 *                                            MAX_ELEV (35 deg) at the avatar's feet; the dip is also capped at HARD_DIP (30 deg) outside walls
 *   SA.chaseCam.pose(player, yaw, baseY, fovDeg, o?, k?, h?, pull?) -> { eye: {x,y,z}, look: {x,y,z} }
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
  // AS-0682: the chase view is never near top-down. HARD_DIP is the absolute cap on the view axis (deg below the horizon) outside the
  // station's wall pull-in. MAX_ELEV is the steepest the eye may look down on the avatar's feet (deg): when terrain or a peak lifts the
  // eye above it, the rig pulls the camera IN toward the avatar (pullFor) instead of tilting over. Both are documented in docs/DIRECTION.md.
  var HARD_DIP = 30, MAX_ELEV = 35, MIN_PULL = 0.3;

  // k >= 0.999 (no wall pull-in): the framing dip is capped at MAX_DIP, unless that would push the feet off the bottom of the view (a
  // camera lifted high by a peak or the terrain). A wall pull-in (k < 1: the station's walls, indoors) is exempt: the avatar must stay framed.
  function axisDip(fovDeg, o, k, h, pull) {
    o = o || DEFAULTS;
    var back = o.back * kept(k) * pullShare(pull), up = Math.max(0.3, finite(h, heightFor(k, o))), half = Math.tan(finite(fovDeg, 45) * RAD / 2);
    // A point at angle a below the horizon shows at 0.5 + tan(a - dip) / (2 tan(fov/2)) of the height: solve for the dip that puts
    // the middle at frac, and the one that puts the feet at feetFrac; the larger (steeper) one satisfies both.
    var forMid = Math.atan2(up - o.mid, back) - Math.atan((2 * o.frac - 1) * half);
    var forFeet = Math.atan2(up, back) - Math.atan((2 * o.feetFrac - 1) * half);
    var dip = Math.max(forMid, forFeet) / RAD;
    if (kept(k) < 0.999) return dip;
    var visible = (Math.atan2(up, back) - Math.atan((2 * FEET_EDGE - 1) * half)) / RAD;   // the least dip that keeps the feet in view
    return Math.min(dip, Math.max(MAX_DIP, visible), HARD_DIP);
  }

  function pullShare(p) { return Math.max(MIN_PULL, Math.min(1, finite(p, 1))); }

  // True when an eye h metres over the feet, `pull` * back behind, looks down on the avatar steeper than MAX_ELEV.
  function tooSteep(h, pull, o) {
    o = o || DEFAULTS;
    return Math.atan2(finite(h, 0), o.back * pullShare(pull)) / RAD > MAX_ELEV + 1e-6;
  }
  // The highest eye (above the feet) a camera `pull` * back behind may have.
  function maxHeight(pull, o) {
    o = o || DEFAULTS;
    return o.back * pullShare(pull) * Math.tan(MAX_ELEV * RAD);
  }

  // AS-0682: the share of the full distance the camera keeps behind the avatar so the eye is never steeper than MAX_ELEV. heightAt(pull)
  // -> the eye's height over the feet at that pull-in (the rig measures terrain / peak lifts there). Starts from the previous share
  // (pulls in at once when too steep, eases back out when it is not) and never goes below MIN_PULL.
  function pullFor(prev, heightAt, dt, o) {
    var p = pullShare(prev), e = p + (1 - p) * (1 - Math.exp(-2 * Math.max(0, Math.min(0.1, finite(dt, 0)))));
    if (1 - e < 0.01) e = 1;
    if (e > p && !tooSteep(heightAt(e), e, o)) p = e;
    while (p > MIN_PULL && tooSteep(heightAt(p), p, o)) p = Math.max(MIN_PULL, p - 0.1);
    return p;
  }

  function pose(player, yaw, baseY, fovDeg, o, k, h, pull) {
    o = o || DEFAULTS;
    var s = kept(k), pl = pullShare(pull), up = Math.max(0.3, finite(h, heightFor(s, o) * pl)), y = finite(yaw, 0) * RAD, ux = Math.sin(y), uz = Math.cos(y);   // pulled in: lower too, the same slope
    var px = finite(player && player.x, 0), pz = finite(player && player.z, 0), by = finite(baseY, 0);
    var eye = { x: px + ux * o.back * s * pl, y: by + up, z: pz + uz * o.back * s * pl };
    var dip = axisDip(fovDeg, o, s, up, pl) * RAD;
    return { eye: eye, look: { x: eye.x - ux * o.aimDist, y: eye.y - Math.tan(dip) * o.aimDist, z: eye.z - uz * o.aimDist } };
  }

  SA.chaseCam = { DEFAULTS: DEFAULTS, MAX_DIP: MAX_DIP, HARD_DIP: HARD_DIP, MAX_ELEV: MAX_ELEV, MIN_PULL: MIN_PULL, tooSteep: tooSteep, maxHeight: maxHeight, pullFor: pullFor, yawFor: yawFor, follow: follow, heightFor: heightFor, axisDip: axisDip, pose: pose };
})(typeof window !== 'undefined' ? window : globalThis);
