/* SA.camera.tightView (AS-0575): the chase camera's view when a trunk (or other obstacle) pulls it in close behind the avatar. Pure (no THREE,
 * no DOM); load after game/camera.js. Pulling the camera in scales its height down with it (SA.camera.pulledHeight keeps the view angle), so
 * against a tree the lens ends up ~1 m up and ~2 m back, looking along the ground: the avatar fills the frame and its torso drops behind the
 * hotbar. This solves a better pose from the geometry instead: the camera rises just enough, the view axis is aimed, and the fov widens a
 * little if needed, so the avatar's head AND torso (hips) sit on screen above the hotbar. (o.low replaces the hips height, AS-0577.)
 *
 *   SA.camera.tightView(back, o?) -> { camY, axisDeg, fovAdd, fits }
 *       back  horizontal distance (units) from the camera to the avatar (the pulled-in distance). o { fov, hudTop, camY }: the base vertical fov
 *       (degrees; default the chase fov), the top of the bottom HUD as a fraction of the height (default 0.7), the camera height the pull-in
 *       already gives (units above the feet; the solver prefers the lowest height >= this that fits).
 *       camY     camera height above the avatar's feet.  axisDeg  view-axis angle below the horizontal (positive = looking down).
 *       fovAdd   degrees to add to the base fov (0..TIGHT.maxFov).  fits=false: even the widest view cannot hold both points (best effort).
 *   SA.camera.tightWeight(clearK) -> 0..1   how much of the tight view to use for the rig's kept fraction (1 = free camera -> 0; pulled well in -> 1).
 *   SA.camera.TIGHT  the tuning numbers.
 */
(function (root) {
  'use strict';
  var SA = root.SA, C = SA.camera, RAD = Math.PI / 180;

  // head / hips: heights above the feet that must show (SA.cameraFit.BODY: head 1.45, hips 0.55); topPad / botPad: screen-fraction margins.
  // AS-0576: head is the hair crown (~1.62 with the tallest hair), not the head centre: a 4:3 check showed the crown clipped at 1.45.
  var TIGHT = { head: 1.6, hips: 0.55, topPad: 0.06, botPad: 0.04, minCam: 0.9, maxCam: 2.6, camStep: 0.1, maxFov: 16, fovStep: 2, from: 0.9, to: 0.6 };

  function num(v, d) { return typeof v === 'number' && isFinite(v) ? v : d; }

  // Screen fractions (0 top .. 1 bottom) of the head and the hips for a camera at height H, `back` away, axis `ax` (radians below level), half-fov tangent T.
  function screenY(H, back, ax, T, y) { return 0.5 - Math.tan(Math.atan2(y - H, back) + ax) / (2 * T); }

  /** The axis angle (radians below level) that puts the head at topPad. Bisection: the head's screen y falls as the axis tips down. */
  function axisFor(H, back, T, topPad) {
    var lo = -1.4, hi = 1.4;
    for (var i = 0; i < 40; i++) {
      var mid = (lo + hi) / 2;
      if (screenY(H, back, mid, T, TIGHT.head) < topPad) hi = mid; else lo = mid;
    }
    return (lo + hi) / 2;
  }

  function tightView(back, o) {
    o = o || {};
    var b = Math.max(0.5, num(back, C.DEFAULTS.minClear)), fov = num(o.fov, C.DEFAULTS.fovDeg);
    var low = num(o.low, TIGHT.hips);   // AS-0577: the lowest body height that must clear the hotbar (indoors the knees, so legs show too)
    var hudTop = Math.max(0.4, Math.min(1, num(o.hudTop, 0.7))), start = Math.min(TIGHT.maxCam, Math.max(TIGHT.minCam, num(o.camY, TIGHT.minCam))), best = null;   // start <= maxCam: a camera already higher than that (a slope) still solves, never a null `best`
    for (var add = 0; add <= TIGHT.maxFov + 1e-9; add += TIGHT.fovStep) {
      var T = Math.tan((fov + add) * RAD / 2);
      for (var H = start; H <= TIGHT.maxCam + 1e-9; H += TIGHT.camStep) {
        var ax = axisFor(H, b, T, TIGHT.topPad), hips = screenY(H, b, ax, T, low);
        if (hips <= hudTop - TIGHT.botPad) return { camY: H, axisDeg: ax / RAD, fovAdd: add, fits: true };
        if (!best || hips < best.hips) best = { camY: H, axisDeg: ax / RAD, fovAdd: add, fits: false, hips: hips };
      }
    }
    return { camY: best.camY, axisDeg: best.axisDeg, fovAdd: best.fovAdd, fits: false };
  }

  /** 0 while the camera keeps >= TIGHT.from of its reach, 1 once it is pulled in to TIGHT.to or less; smooth in between. */
  function tightWeight(clearK) {
    var k = num(clearK, 1), t = Math.max(0, Math.min(1, (TIGHT.from - k) / (TIGHT.from - TIGHT.to)));
    return t * t * (3 - 2 * t);
  }

  C.tightView = tightView;
  C.tightWeight = tightWeight;
  C.TIGHT = TIGHT;
})(typeof window !== 'undefined' ? window : globalThis);
