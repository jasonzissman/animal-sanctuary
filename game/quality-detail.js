/* SA.qualityDetail (AS-0413): pure helpers that turn SA.quality's params into detail amounts. No THREE, no DOM, no allocation per call.
 *   count(total, density)   instances to draw out of `total` at `density` (0..1): round(total*density), at least 1 when total > 0
 *   radius(base, density)   draw distance for a recycled pool: base * sqrt(density), so the covered AREA (and the instance count) follows density
 *   order(n, seed)          a seeded shuffled Int32Array 0..n-1. Static systems write instance i from list[order[i]] once at build time, so
 *                           drawing a PREFIX (mesh.count = count(n, density)) is an evenly spread random subset, never one whole corner
 *   fogScale(params)        fogFar / HIGH_FAR: multiplies the day/night fog near/far (high = 1 = how the game always looked)
 *   cameraFar(params)       the camera far plane that follows the fog's draw distance (stars and sky sit within ~110 m, so keep that margin)
 *   subscribe(fn)           fn(params) now and after every SA.quality change; returns the unsubscribe function (no-op without SA.quality)
 * Only repeated scenery uses this. Animals, pick volumes, mission targets and colliders never read it.
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  var HIGH_FAR = 150;

  function clamp01(d) { return d >= 1 ? 1 : d > 0 ? d : 0; }

  function count(total, density) {
    if (!(total > 0)) return 0;
    return Math.min(total, Math.max(1, Math.round(total * clamp01(density))));
  }

  function radius(base, density) { return base * Math.sqrt(clamp01(density)); }

  function order(n, seed) {
    var out = new Int32Array(n > 0 ? n : 0), s = (seed >>> 0) || 1, i, j, t;
    for (i = 0; i < out.length; i++) out[i] = i;
    for (i = out.length - 1; i > 0; i--) {   // Fisher-Yates with a small xorshift
      s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
      j = s % (i + 1); t = out[i]; out[i] = out[j]; out[j] = t;
    }
    return out;
  }

  function fogScale(params) { return params && params.fogFar > 0 ? params.fogFar / HIGH_FAR : 1; }
  function cameraFar(params) { return Math.round((params && params.fogFar > 0 ? params.fogFar : HIGH_FAR) + 80); }

  function subscribe(fn) {
    var Q = SA.quality;
    if (!Q) return function () {};
    fn(Q.params());
    return Q.onChange(function (info) { fn(info.params); });
  }

  SA.qualityDetail = { HIGH_FAR: HIGH_FAR, count: count, radius: radius, order: order, fogScale: fogScale, cameraFar: cameraFar, subscribe: subscribe };
})(typeof window !== 'undefined' ? window : globalThis);
