/* SA.cameraFit (AS-0546): pure "is the avatar framed above the bottom HUD?" check for the chase camera. No THREE, no DOM; loadable in
 * node:vm. Load after game/camera.js and game/hud.js. It does the same perspective maths as a THREE.PerspectiveCamera.lookAt.
 *
 *   SA.cameraFit.project(pose, size, point) -> { x, y, depth, on }   pose { eye, look, fovDeg } (world { x, y, z }; fovDeg is the
 *       vertical fov); size { width, height } in px; point a world { x, y, z }. x/y are CSS px (y down); on = in front of the camera and
 *       inside the viewport.
 *   SA.cameraFit.chasePose(player, o?) -> pose   the pose the DEFAULT chase rig settles into for player { x, z, heading, y? } on flat
 *       ground (SA.camera.chaseStart + chasePosition, as game/render/camera-rig.js does). o.speed (units/s, default 0): while walking
 *       the look point trails the player's wanted spot by speed / followRate (the rig's exponential follow).
 *   SA.cameraFit.avatarPoints(player) -> [{ name, x, y, z }]  head, chest, hips and knees of the avatar (render/avatar.js proportions).
 *   SA.cameraFit.hudTop(size) -> px   the top edge of the bottom HUD zone in the middle of the screen (the hotbar; the joystick and
 *       buttons sit at the sides, where the avatar is not).
 *   SA.cameraFit.fit(pose, size, points, hudTop?) -> { ok, hudTop, items: [{ name, x, y, on, above }] }   ok when every point is on
 *       screen and above hudTop.
 *   SA.cameraFit.groundY(pose, size, ahead, player) -> px   screen y of the ground `ahead` units in front of the player.
 *   SA.cameraFit.horizonY(pose, size) -> px   screen y of the horizon (level view); negative when it is off the top.
 */
(function (root) {
  'use strict';
  var SA = root.SA, C = SA.camera, RAD = Math.PI / 180;

  // Heights (units above the avatar's feet) of the points that must stay in view (game/render/avatar.js: head centre 1.35, chest
  // ~0.95, waist 0.58, leg pivot 0.54, knee ~0.28).
  var BODY = { head: 1.45, chest: 0.95, hips: 0.55, knees: 0.28 };

  function sub(a, b) { return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }; }
  function dot(a, b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
  function norm(a) { var l = Math.sqrt(dot(a, a)) || 1; return { x: a.x / l, y: a.y / l, z: a.z / l }; }
  function cross(a, b) { return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x }; }

  function project(pose, size, p) {
    var f = norm(sub(pose.look, pose.eye)), r = norm(cross(f, { x: 0, y: 1, z: 0 })), u = cross(r, f);
    var d = sub(p, pose.eye), depth = dot(d, f), t = Math.tan(pose.fovDeg * RAD / 2);
    if (!(depth > 0.01)) return { x: NaN, y: NaN, depth: depth, on: false };
    var aspect = size.width / size.height;
    var x = (0.5 + dot(d, r) / (depth * t * aspect * 2)) * size.width, y = (0.5 - dot(d, u) / (depth * t * 2)) * size.height;
    return { x: x, y: y, depth: depth, on: x >= 0 && x <= size.width && y >= 0 && y <= size.height };
  }

  function chasePose(player, o) {
    o = o || {};
    var D = C.DEFAULTS, py = player.y || 0, bounds = { minX: -1e6, maxX: 1e6, minZ: -1e6, maxZ: 1e6 };
    var s = C.chaseStart(player, bounds), lag = (o.speed || 0) / D.followRate;
    var h = player.heading || 0;
    s = { x: s.x - Math.sin(h) * lag, z: s.z - Math.cos(h) * lag, dist: s.dist, yaw: s.yaw, pitch: s.pitch };
    var p = C.chasePosition(s, player);
    return { eye: { x: p.x, y: py + p.y, z: p.z }, look: { x: s.x, y: py + D.lookY, z: s.z }, fovDeg: D.fovDeg };
  }

  function avatarPoints(player) {
    var py = player.y || 0;
    return Object.keys(BODY).map(function (k) { return { name: k, x: player.x, y: py + BODY[k], z: player.z }; });
  }

  function hudTop(size) {
    var L = SA.hud.layout(size, SA.hud.IDS.filter(function (id) { return id !== 'feedTray'; }));
    return L.hotbar.top;
  }

  function fit(pose, size, points, top) {
    var ht = typeof top === 'number' ? top : hudTop(size), ok = true;
    var items = points.map(function (p) {
      var s = project(pose, size, p), above = s.y < ht;
      if (!s.on || !above) ok = false;
      return { name: p.name, x: s.x, y: s.y, on: s.on, above: above };
    });
    return { ok: ok, hudTop: ht, items: items };
  }

  function groundY(pose, size, ahead, player) {
    var h = player.heading || 0;
    return project(pose, size, { x: player.x + Math.sin(h) * ahead, y: player.y || 0, z: player.z + Math.cos(h) * ahead }).y;
  }

  function horizonY(pose, size) {
    var f = sub(pose.look, pose.eye), dip = Math.atan2(-f.y, Math.hypot(f.x, f.z));   // radians the view axis dips below level
    return (0.5 - Math.tan(dip) / (2 * Math.tan(pose.fovDeg * RAD / 2))) * size.height;
  }

  SA.cameraFit = { project: project, chasePose: chasePose, avatarPoints: avatarPoints, hudTop: hudTop, fit: fit, groundY: groundY, horizonY: horizonY, BODY: BODY };
})(typeof window !== 'undefined' ? window : globalThis);
