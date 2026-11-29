/* SA.nameLabelFit(camDist, fovY, viewH, viewW) -> { scale, visible }   (AS-0569) Pure maths, no THREE, no DOM; loadable in node:vm.
 * Keeps a floating pet-name pill small on screen however close the camera is (a following friend walks right up to the chase camera).
 *   camDist  distance from the camera to the label's anchor (world units)
 *   fovY     the camera's vertical field of view in DEGREES;  viewH / viewW  the viewport in CSS px
 *   scale    the pill's world HEIGHT (its width is scale * ASPECT). It is the natural size (NATURAL_H) shrunk, when needed, so the pill is
 *            at most MAX_H_FRAC of the viewport height and MAX_W_FRAC of its width on screen.
 *   visible  false when the anchor is closer than MIN_DIST to the camera (the pill would be a blob; hide it instead).
 * SA.nameLabelFit.rect(sx, sy, scale, camDist, fovY, viewH) -> { x0, y0, x1, y1 } the pill's screen rect (px) around its centre (sx, sy).
 * SA.nameLabelFit.overlaps(a, b) -> true when two such rects intersect.
 */
(function (root) {
  'use strict';
  var SA = root.SA, RAD = Math.PI / 180;
  var ASPECT = 5, NATURAL_H = 0.5, MIN_DIST = 2.5, MAX_H_FRAC = 0.04, MAX_W_FRAC = 0.3;

  function fit(camDist, fovY, viewH, viewW) {
    var d = Number(camDist), fov = Number(fovY) > 0 ? Number(fovY) : 60, h = Number(viewH) > 0 ? Number(viewH) : 800;
    var w = Number(viewW) > 0 ? Number(viewW) : h * 1.6;
    if (!(d >= MIN_DIST)) return { scale: 0, visible: false };
    var worldViewH = 2 * d * Math.tan(fov * RAD / 2);                         // world units the viewport height spans at this distance
    var cap = Math.min(MAX_H_FRAC * worldViewH, (MAX_W_FRAC * w / h) * worldViewH / ASPECT);
    return { scale: Math.min(NATURAL_H, cap), visible: true };
  }

  function rect(sx, sy, scale, camDist, fovY, viewH) {
    var px = scale / (2 * camDist * Math.tan(fovY * RAD / 2)) * viewH;       // pill height in px
    return { x0: sx - px * ASPECT / 2, y0: sy - px / 2, x1: sx + px * ASPECT / 2, y1: sy + px / 2 };
  }

  function overlaps(a, b) { return !!a && !!b && a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0; }

  fit.ASPECT = ASPECT; fit.NATURAL_H = NATURAL_H; fit.MIN_DIST = MIN_DIST; fit.MAX_H_FRAC = MAX_H_FRAC; fit.MAX_W_FRAC = MAX_W_FRAC;
  fit.rect = rect; fit.overlaps = overlaps;
  SA.nameLabelFit = fit;
})(typeof window !== 'undefined' ? window : globalThis);
