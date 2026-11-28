/* SA.photo.subjects / frameVerdict: pure "what is in the photo?" logic (AS-0415, slice 1 of AS-0374). No THREE, no DOM.
 * Load after game/photo.js (it adds to SA.photo). No input or UI uses it yet.
 *
 *   SA.photo.PHOTO_RANGE   14   metres: an animal farther than this is "in view but too far"
 *   SA.photo.FRAME_FRACTION 0.7 the central part of the frame (each axis) where an animal's centre counts
 *   SA.photo.subjects(cam, animals, obstacles?) -> [{ id, dist, offCentre, inRange }] sorted by offCentre, then dist
 *       cam { position: {x,y,z}, forward: {x,y,z}, fov (vertical degrees), aspect (width / height) }
 *       animals [{ id, position: {x,y,z} }]   (flat { x, y, z } also works; y defaults to 0)
 *       obstacles [{ centre: {x,y,z}, radius }]  spheres, or  [{ centre: {x,y,z}, half: {x,y,z} }]  axis-aligned boxes
 *           (`position`/`center` are accepted for `centre`). One that contains the camera or the animal's centre never blocks
 *           (an animal standing in a bush is still seen).
 *       dist = distance camera -> animal; offCentre = 0 at the frame centre, 1 at the frame edge (max of the two axes);
 *       inRange = dist <= PHOTO_RANGE. Animals behind the camera, outside the central frame, or hidden behind an obstacle
 *       are left out. Never throws; junk entries are skipped.
 *   SA.photo.frameVerdict(subjects, subjectIds) -> 'hit' (a listed subject is in range) | 'far' (listed, in view, all too far)
 *       | 'none'
 */
(function (root) {
  'use strict';
  var SA = root.SA = root.SA || {};
  var P = SA.photo = SA.photo || {};
  var PHOTO_RANGE = 14, FRAME_FRACTION = 0.7, RAD = Math.PI / 180;

  function num(v, d) { return typeof v === 'number' && isFinite(v) ? v : d; }
  function vec(o) { return o && typeof o === 'object' ? { x: num(o.x, 0), y: num(o.y, 0), z: num(o.z, 0) } : null; }
  function posOf(o) { return o && (vec(o.position) || (typeof o.x === 'number' ? vec(o) : null)); }
  function dot(a, b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
  function cross(a, b) { return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x }; }
  function norm(a) { var l = Math.sqrt(dot(a, a)); return l > 1e-9 ? { x: a.x / l, y: a.y / l, z: a.z / l } : null; }

  /** True when the segment a -> b passes through the obstacle (a sphere or an axis-aligned box). */
  function blocks(ob, a, b) {
    var c = vec(ob && (ob.centre || ob.center || ob.position));
    if (!c) return false;
    var d = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
    var half = vec(ob.half), r = num(ob.radius, 0);
    if (half) {
      var lo = { x: c.x - half.x, y: c.y - half.y, z: c.z - half.z }, hi = { x: c.x + half.x, y: c.y + half.y, z: c.z + half.z };
      var inside = function (p) { return p.x >= lo.x && p.x <= hi.x && p.y >= lo.y && p.y <= hi.y && p.z >= lo.z && p.z <= hi.z; };
      if (inside(a) || inside(b)) return false;
      var t0 = 0, t1 = 1;
      var axes = ['x', 'y', 'z'];
      for (var i = 0; i < 3; i++) {
        var k = axes[i];
        if (Math.abs(d[k]) < 1e-9) { if (a[k] < lo[k] || a[k] > hi[k]) return false; continue; }
        var ta = (lo[k] - a[k]) / d[k], tb = (hi[k] - a[k]) / d[k];
        t0 = Math.max(t0, Math.min(ta, tb)); t1 = Math.min(t1, Math.max(ta, tb));
        if (t0 > t1) return false;
      }
      return true;
    }
    if (r <= 0) return false;
    var ra = { x: a.x - c.x, y: a.y - c.y, z: a.z - c.z };
    if (dot(ra, ra) <= r * r) return false;
    var rb = { x: b.x - c.x, y: b.y - c.y, z: b.z - c.z };
    if (dot(rb, rb) <= r * r) return false;
    var len2 = dot(d, d);
    var t = len2 > 0 ? Math.max(0, Math.min(1, -dot(ra, d) / len2)) : 0;
    var q = { x: ra.x + d.x * t, y: ra.y + d.y * t, z: ra.z + d.z * t };
    return dot(q, q) < r * r;
  }

  function subjects(cam, animals, obstacles) {
    var eye = cam && vec(cam.position), fwd = cam && norm(vec(cam.forward) || { x: 0, y: 0, z: 0 });
    if (!eye || !fwd || !Array.isArray(animals)) return [];
    var tanV = Math.tan(Math.max(1, Math.min(170, num(cam.fov, 60))) * RAD / 2);
    var tanH = tanV * Math.max(0.1, num(cam.aspect, 1));
    var right = norm(cross(fwd, { x: 0, y: 1, z: 0 })) || { x: 1, y: 0, z: 0 };   // looking straight up/down: any right will do
    var up = cross(right, fwd);
    var obs = Array.isArray(obstacles) ? obstacles : [];
    var out = [];
    animals.forEach(function (an) {
      var p = posOf(an);
      if (!p || typeof an.id !== 'string') return;
      var d = { x: p.x - eye.x, y: p.y - eye.y, z: p.z - eye.z };
      var depth = dot(d, fwd);
      if (depth <= 1e-6) return;                                   // behind (or level with) the camera
      var nx = Math.abs(dot(d, right) / (depth * tanH)), ny = Math.abs(dot(d, up) / (depth * tanV));
      if (nx > FRAME_FRACTION || ny > FRAME_FRACTION) return;      // outside the central frame
      if (obs.some(function (ob) { return blocks(ob, eye, p); })) return;
      var dist = Math.sqrt(dot(d, d));
      out.push({ id: an.id, dist: dist, offCentre: Math.max(nx, ny), inRange: dist <= PHOTO_RANGE });
    });
    out.sort(function (a, b) { return a.offCentre - b.offCentre || a.dist - b.dist; });
    return out;
  }

  function frameVerdict(list, ids) {
    if (!Array.isArray(list) || !Array.isArray(ids)) return 'none';
    var seen = false;
    for (var i = 0; i < list.length; i++) {
      var s = list[i];
      if (!s || ids.indexOf(s.id) < 0) continue;
      if (s.inRange) return 'hit';
      seen = true;
    }
    return seen ? 'far' : 'none';
  }

  P.PHOTO_RANGE = PHOTO_RANGE;
  P.FRAME_FRACTION = FRAME_FRACTION;
  P.subjects = subjects;
  P.frameVerdict = frameVerdict;
})(typeof window !== 'undefined' ? window : globalThis);
