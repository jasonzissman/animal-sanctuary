/* SA.photo.subjects / frameVerdict: pure "what is in the photo?" logic (AS-0415, slice 1 of AS-0374). No THREE, no DOM.
 * Load after game/photo.js (it adds to SA.photo). No input or UI uses it yet.
 *
 * AS-0707: a photo counts only when the animal is PRETTY CLOSE TO THE PLAYER (3D distance, so standing on a tree counts the height) and
 * BIG ENOUGH ON SCREEN. The range and the real-world height come from a size tier (data, below), not magic numbers.
 *
 *   SA.photo.SIZE_TIERS    { diminuto: { range: 4, height: 0.9 }, pequeño: { 5, 1.0 }, mediano: { 6, 1.4 }, grande: { 9, 2.4 } }  metres
 *                          range = how close the player must be; height = about how tall it stands (for the on-screen size)
 *   SA.photo.DEFAULT_TIER  'mediano' (about 6 m) for a subject with no / an unknown size
 *   SA.photo.MIN_SCREEN_HEIGHT 0.12  its projected height must be at least this fraction of the frame height (a speck never counts)
 *   SA.photo.PHOTO_RANGE   6    the default (mediano) range, in metres
 *   SA.photo.FRAME_FRACTION 0.7 the central part of the frame (each axis) where an animal's centre counts
 *   SA.photo.sizeOf(id)    the tier of an animal id from SA.data ('photoSize', else traits.size; 'place:*' = 'grande'; default 'mediano')
 *   SA.photo.subjects(cam, animals, obstacles?) -> [{ id, dist, offCentre, inRange, screen }] sorted by offCentre, then dist
 *       cam { position: {x,y,z}, forward: {x,y,z}, fov (vertical degrees), aspect (width / height), player?: {x,y,z} }
 *           `player` = the avatar's position: dist is measured from it, NOT from the camera (the chase camera trails behind). Without
 *           `player` the camera is used. Occlusion and the frame still use the camera.
 *       animals [{ id, position: {x,y,z}, size?, height?, range? }]   (flat { x, y, z } also works; y defaults to 0)
 *           size = a SIZE_TIERS key, or a trait size ('pequeño' | 'mediano' | 'grande'); the animal data's `photoSize` ('diminuto' for
 *           frogs, lizards, mice) is what the game passes. `height` / `range` override the tier.
 *       obstacles [{ centre: {x,y,z}, radius }]  spheres, or  [{ centre: {x,y,z}, half: {x,y,z} }]  axis-aligned boxes
 *           (`position`/`center` are accepted for `centre`). One that contains the camera or the animal's centre never blocks
 *           (an animal standing in a bush is still seen).
 *       dist = distance player (else camera) -> animal; offCentre = 0 at the frame centre, 1 at the frame edge (max of the two axes);
 *       screen = projected height / frame height, judged from the PLAYER's spot (the chase camera trails ~8.6 m behind and would make a
 *       frog 3 m ahead a speck); without a `player` the camera depth is used; inRange = dist <= its own range AND screen >= MIN_SCREEN_HEIGHT. Animals behind the
 *       camera, outside the central frame, or hidden behind an obstacle are left out. Never throws; junk entries are skipped.
 *       AS-0708: the animal's centre must be visible from the camera AND from the player (both rays clear of every obstacle). 4th argument
 *       opts { ground: (x, z) -> terrain height }: a hill / ridge / peak above either ray hides the animal too (SA.photo.terrainBlocks).
 *       The volumes themselves (trunks + canopies, rocks, buildings) come from SA.photoOccluders.build (game/photo-occluders.js).
 *   SA.photo.frameVerdict(subjects, subjectIds) -> 'hit' (a listed subject is in range) | 'far' (listed, in view, all too far or too
 *       small: the gentle "¡Acércate!" cue, never a photo announcement) | 'none'
 */
(function (root) {
  'use strict';
  var SA = root.SA = root.SA || {};
  var P = SA.photo = SA.photo || {};
  var SIZE_TIERS = {
    'diminuto': { range: 4, height: 0.9 }, 'pequeño': { range: 5, height: 1.0 },
    'mediano': { range: 6, height: 1.4 }, 'grande': { range: 9, height: 2.4 }
  };
  var DEFAULT_TIER = 'mediano', MIN_SCREEN_HEIGHT = 0.12, FRAME_FRACTION = 0.7, RAD = Math.PI / 180;
  var TERRAIN_STEP = 0.5, TERRAIN_SKIP = 0.6;
  var PHOTO_RANGE = SIZE_TIERS[DEFAULT_TIER].range;

  function tierOf(an) { return SIZE_TIERS[an && an.size] || SIZE_TIERS[DEFAULT_TIER]; }

  /** The size tier of an animal id from the data (`photoSize`, else traits.size); 'place:*' subjects (a big tree, a mailbox) are 'grande'. */
  function sizeOf(id) {
    if (typeof id === 'string' && id.indexOf('place:') === 0) return 'grande';
    var a = null;
    try { a = SA.data && SA.data.get('animals', id); } catch (e) { a = null; }
    var s = a && (a.photoSize || (a.traits && a.traits.size));
    return SIZE_TIERS[s] ? s : DEFAULT_TIER;
  }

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

  /** AS-0708: true when the terrain (a hill, a ridge, a peak) rises above the segment a -> b. `ground` is (x, z) -> height. Sampled every
   *  TERRAIN_STEP metres; the first and last TERRAIN_SKIP metres are ignored (the animal's own slope, the player's own feet). */
  function terrainBlocks(ground, a, b) {
    if (typeof ground !== 'function') return false;
    var dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (!(len > 2 * TERRAIN_SKIP)) return false;
    var n = Math.min(200, Math.ceil(len / TERRAIN_STEP)), t0 = TERRAIN_SKIP / len;
    for (var i = 0; i <= n; i++) {
      var t = t0 + (1 - 2 * t0) * i / n, h = ground(a.x + dx * t, a.z + dz * t);
      if (typeof h === 'number' && h > a.y + dy * t) return true;
    }
    return false;
  }

  /** The line of sight from `from` to `to` is hidden by an obstacle volume or by the terrain. */
  function hidden(obs, ground, from, to) {
    return obs.some(function (ob) { return blocks(ob, from, to); }) || terrainBlocks(ground, from, to);
  }

  function subjects(cam, animals, obstacles, opts) {
    var eye = cam && vec(cam.position), fwd = cam && norm(vec(cam.forward) || { x: 0, y: 0, z: 0 });
    if (!eye || !fwd || !Array.isArray(animals)) return [];
    var tanV = Math.tan(Math.max(1, Math.min(170, num(cam.fov, 60))) * RAD / 2);
    var tanH = tanV * Math.max(0.1, num(cam.aspect, 1));
    var right = norm(cross(fwd, { x: 0, y: 1, z: 0 })) || { x: 1, y: 0, z: 0 };   // looking straight up/down: any right will do
    var up = cross(right, fwd);
    var who = vec(cam.player) || eye;                              // distance is from the PLAYER; the camera only frames and occludes
    var obs = Array.isArray(obstacles) ? obstacles : [], ground = opts && opts.ground;
    var out = [];
    animals.forEach(function (an) {
      var p = posOf(an);
      if (!p || typeof an.id !== 'string') return;
      var d = { x: p.x - eye.x, y: p.y - eye.y, z: p.z - eye.z };
      var depth = dot(d, fwd);
      if (depth <= 1e-6) return;                                   // behind (or level with) the camera
      var nx = Math.abs(dot(d, right) / (depth * tanH)), ny = Math.abs(dot(d, up) / (depth * tanV));
      if (nx > FRAME_FRACTION || ny > FRAME_FRACTION) return;      // outside the central frame
      if (hidden(obs, ground, eye, p)) return;                     // the camera's line of sight (AS-0708: real 3D volumes + the terrain)
      if (cam.player && hidden(obs, ground, who, p)) return;       // and the PLAYER's: a tree between you and the frog never counts
      var dp = { x: p.x - who.x, y: p.y - who.y, z: p.z - who.z };
      var dist = Math.sqrt(dot(dp, dp));
      var tier = tierOf(an), range = num(an.range, tier.range) > 0 ? num(an.range, tier.range) : tier.range;
      var h = num(an.height, tier.height) > 0 ? num(an.height, tier.height) : tier.height;
      var seen = cam.player ? Math.max(0.5, dist) : depth;         // size is judged from the PLAYER's spot: the chase camera trails ~8.6 m behind and would shrink every frog
      var screen = h / (2 * seen * tanV);                          // projected height as a fraction of the frame height
      out.push({ id: an.id, dist: dist, offCentre: Math.max(nx, ny), screen: screen, inRange: dist <= range && screen >= MIN_SCREEN_HEIGHT });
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

  P.SIZE_TIERS = SIZE_TIERS;
  P.DEFAULT_TIER = DEFAULT_TIER;
  P.MIN_SCREEN_HEIGHT = MIN_SCREEN_HEIGHT;
  P.sizeOf = sizeOf;
  P.PHOTO_RANGE = PHOTO_RANGE;
  P.FRAME_FRACTION = FRAME_FRACTION;
  P.subjects = subjects;
  P.terrainBlocks = terrainBlocks;
  P.blocks = blocks;
  P.frameVerdict = frameVerdict;
})(typeof window !== 'undefined' ? window : globalThis);
