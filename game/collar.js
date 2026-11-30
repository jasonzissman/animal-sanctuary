/* SA.collar (pure, AS-0403): where the golden collar (SA.treasure 'collar-dorado') sits on an animal friend.
 *   SA.collar.plan(animal) -> { y, z, r, tube, tilt } | null     animal-local ring centre (y up, z forward), ring radius, tube radius,
 *                                                                and the x-rotation (radians) that turns a flat ring (normal +z) to face along the neck
 *   SA.collar.neckHeight(animal) -> number | null                 just the y (the "neck height" read from data)
 * Data first: an animal may declare `collar: { y, z, r, tilt? }` (explicit neck point and radius; optional ring x-rotation for a leaning neck). Otherwise it is derived from the animal's own
 * parts: a point just below the `cabeza` towards the `cuerpo`, sized from the head's width. No animal id is ever special-cased.
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  var HEAD_DROP = 0.75;    // the ring sits this many head-radii from the head centre, towards the body
  var MAX_DROP = 0.6;      // but never past this fraction of the head-to-body distance
  var RING_FIT = 0.85;     // ring radius as a fraction of the head radius
  var MIN_R = 0.06;

  function find(parts, key) {
    for (var i = 0; i < (parts || []).length; i++) if (parts[i].part === key) return parts[i];
    return null;
  }
  function width(e) { return Array.isArray(e.scale) ? e.scale[0] : e.scale; }
  function off(e) { return [e.offset[0] || 0, e.offset[1] || 0, e.offset[2] || 0]; }
  function pack(y, z, r, dy, dz) {
    var len = Math.sqrt(dy * dy + dz * dz);
    return { y: y, z: z, r: r, tube: Math.max(0.02, r * 0.22), tilt: len > 1e-6 ? Math.atan2(-dy, dz) : Math.PI / 2 };
  }

  function plan(animal) {
    if (!animal || !animal.parts) return null;
    var head = find(animal.parts, 'cabeza'), body = find(animal.parts, 'cuerpo') || animal.parts[0];
    if (!head && !animal.collar) return null;
    var h = head ? off(head) : [0, 0, 0], b = body ? off(body) : [0, 0, 0];
    var dy = b[1] - h[1], dz = b[2] - h[2], dist = Math.sqrt(dy * dy + dz * dz);
    if (animal.collar) {
      var o = pack(animal.collar.y, animal.collar.z, Math.max(MIN_R, animal.collar.r), dy || -1, dz);
      if (typeof animal.collar.tilt === 'number') o.tilt = animal.collar.tilt;   // a leaning neck (the camel's): the ring's own x-rotation
      return o;
    }
    var hr = Math.max(MIN_R, width(head) / 2);
    var drop = dist > 1e-6 ? Math.min(hr * HEAD_DROP, dist * MAX_DROP) : 0;
    var k = dist > 1e-6 ? drop / dist : 0;
    return pack(h[1] + dy * k, h[2] + dz * k, Math.max(MIN_R, hr * RING_FIT), dy || -1, dz);
  }

  SA.collar = { plan: plan, neckHeight: function (a) { var p = plan(a); return p ? p.y : null; } };
})(typeof window !== 'undefined' ? window : globalThis);
