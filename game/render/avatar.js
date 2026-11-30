/* SA.render.createAvatar(THREE) -> { group, update(dt, player) }: the procedural low-poly kid the player walks around as.
 * Built from squashed spheres, tapered cylinders and a thin torus arc with flat-coloured materials, never boxes (AS-0593, the living-things art
 * pillar): round head with a simple face and hair, neck, rounded shirt, round limbs, small hands, shoes, rounded backpack. update() puts it at player { x, z, heading, moving, running? } (heading in
 * radians, forward = (sin, cos) on x/z), and while `moving` plays a run bob and an opposite arm/leg swing; it eases
 * back to a standing pose when stopped. player.lift (SA.jump, height above y) raises it for a hop, with a squash-and-stretch
 * (crouch at takeoff and landing, stretch while rising) on the body. The group sits at player.y (terrain height) with feet at its origin.
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  SA.render = SA.render || {};

  var CLIMB_RATE = 7;   // climb animation: hand-over-hand cycles per second ~1
  var RUN_GAIT = 2.2;   // stride speed multiplier while player.running
  var SWING = 0.9, STRIDE = 9, BOB = 0.07;   // arm/leg swing (rad), steps per second, body bob height

  // The look when no avatar object is given (the same as SA.avatar.defaults(); kept here so this file runs without the avatar module).
  var FALLBACK = { skin: 0xf2c9a0, hair: 0x5a3a22, top: 0xe8553d, bottom: 0x3a5fa8, shoes: 0xf5f0e6 };

  // look: the saved avatar object (SA.avatar, AS-0430). Its skin, hair, top, bottom and shoe colours paint the model;
  // setLook(avatar) repaints it live and swaps its styles (hair, top, bottom, shoe shape, accessory, build: avatar-styles.js, AS-0432).
  function paletteOf(look) {
    var c = SA.avatar ? SA.avatar.colors(look) : FALLBACK;
    return { skin: c.skin, hair: c.hair, top: c.top, bottom: c.bottom, shoes: c.shoes };
  }

  SA.render.createAvatar = function (THREE, look) {
    var group = new THREE.Group();
    group.name = 'avatar';
    var mats = [];   // every material, so a cactus prick (player.hurt) can flash them red (AS-0156)
    var cache = {};   // one flat material per colour, or per paintable role ('skin', 'hair', 'top', 'bottom', 'shoes')
    var palette = paletteOf(look), styles = null;
    function mat(c) {
      if (!cache[c]) { cache[c] = new THREE.MeshLambertMaterial({ color: typeof c === 'string' ? palette[c] : c }); mats.push(cache[c]); }
      return cache[c];
    }
    function setLook(next) {
      palette = paletteOf(next);
      if (styles) styles.apply(SA.avatar ? SA.avatar.style(next) : STANDARD);   // hair, top, bottom, shoes, accessory and the boy/girl build
      Object.keys(palette).forEach(function (role) {
        var m = cache[role];
        if (!m) return;
        if (m.color && typeof m.color.set === 'function') m.color.set(palette[role]); else m.color = palette[role];
      });
    }
    var UNIT = null, geos = {};   // geometries are shared: one unit sphere for every ball, and one cylinder per size
    function unitSphere() { return UNIT || (UNIT = new THREE.SphereGeometry(1, 14, 10)); }
    function cylinder(rt, rb, h) { var k = rt + ',' + rb + ',' + h; return geos[k] || (geos[k] = new THREE.CylinderGeometry(rt, rb, h, 14, 1)); }
    function place(m, x, y, z, parent) { m.position.set(x, y, z); (parent || body).add(m); return m; }
    function mesh(geometry, c, x, y, z, parent) { return place(new THREE.Mesh(geometry, mat(c)), x, y, z, parent); }   // for avatar-styles.js (its own boxes for hair and glasses)
    function ball(rx, ry, rz, c, x, y, z, parent) {   // a rounded blob: a sphere squashed into an ellipsoid
      var m = mesh(unitSphere(), c, x, y, z, parent);
      m.scale.set(rx, ry, rz);
      return m;
    }
    function tube(rt, rb, h, c, x, y, z, parent) { return mesh(cylinder(rt, rb, h), c, x, y, z, parent); }   // a round tapered limb or sleeve segment (top radius rt, bottom rb)
    function limb(x, y, z) {   // pivots at its top so rotation.x swings it from the hip / shoulder
      var pivot = new THREE.Group();
      pivot.position.set(x, y, z);
      body.add(pivot);
      return pivot;
    }
    var SKIN = 'skin', SHORTS = 'bottom', HAIR = 'hair', SHOE = 'shoes', SOLE = 0x8a2f2f, PACK = 0x3fa56b, STRAP = 0x2f8556;
    var body = new THREE.Group();   // everything that bobs
    group.add(body);
    // Torso: the top itself (shirt, t-shirt or hoodie, with its sleeves) comes from avatar-styles.js into `torso`, which a boy
    // keeps broad and a girl slims; a neck joins it to the head.
    var torso = new THREE.Group();
    body.add(torso);
    tube(0.055, 0.062, 0.12, SKIN, 0, 1.13, 0);                       // neck
    tube(1, 1, 0.07, SHORTS, 0, 0.58, 0).scale.set(0.235, 1, 0.17);   // waistband under the shirt: a round band, wider than deep
    ball(0.15, 0.05, 0.11, SHORTS, 0, 0.55, 0);                       // closes the gap between the legs so a long top never shows under the waistband
    // Head: round, with ears, a small nose, eyes with sparkles, soft eyebrows and a thin smile (no cheeks, no lips).
    var head = new THREE.Mesh(new THREE.SphereGeometry(0.26, 16, 12), mat(SKIN));
    head.position.set(0, 1.35, 0);
    body.add(head);
    ball(0.045, 0.06, 0.03, SKIN, -0.26, 1.35, 0); ball(0.045, 0.06, 0.03, SKIN, 0.26, 1.35, 0);   // ears
    ball(0.03, 0.026, 0.028, SKIN, 0, 1.305, 0.252);                  // nose: a small bump in the skin colour
    var eyeL = ball(0.04, 0.05, 0.025, 0x222222, -0.09, 1.38, 0.235), eyeR = ball(0.04, 0.05, 0.025, 0x222222, 0.09, 1.38, 0.235);
    ball(0.014, 0.014, 0.01, 0xffffff, -0.078, 1.395, 0.255); ball(0.014, 0.014, 0.01, 0xffffff, 0.102, 1.395, 0.255);   // sparkles
    ball(0.05, 0.016, 0.016, HAIR, -0.09, 1.45, 0.226).rotation.z = 0.15;   // eyebrows: soft ovals
    ball(0.05, 0.016, 0.016, HAIR, 0.09, 1.45, 0.226).rotation.z = -0.15;
    var smile = mesh(new THREE.TorusGeometry(0.052, 0.009, 6, 16, 1.9), 0x6a3028, 0, 1.268, 0.244);   // a thin dark arc lying on the face
    smile.rotation.x = 0.5; smile.rotation.z = -Math.PI / 2 - 0.95;   // centred on the bottom of the ring, tilted to follow the head
    // (The hair, hat or glasses and the girl's lashes come from avatar-styles.js too.)
    // Small rounded backpack with a pocket and two straps that run over the shoulders.
    ball(0.17, 0.2, 0.09, PACK, 0, 0.85, -0.2);
    ball(0.1, 0.07, 0.03, STRAP, 0, 0.74, -0.285);
    [-1, 1].forEach(function (s) {
      ball(0.03, 0.022, 0.13, STRAP, s * 0.125, 1.068, 0);              // over the shoulder
      ball(0.03, 0.13, 0.022, STRAP, s * 0.123, 0.95, 0.142).rotation.x = -0.3;   // down the chest, leaning with the curve of the shirt
    });
    // Legs: round shorts, a bare shin, a sock and a round white shoe (0.5 long from the hip pivot, as before).
    function leg(x) {
      var l = limb(x, 0.54, 0);
      tube(0.105, 0.1, 0.24, SHORTS, 0, -0.1, 0, l);
      tube(0.055, 0.046, 0.16, SKIN, 0, -0.27, 0, l);
      tube(0.052, 0.058, 0.09, 0xffffff, 0, -0.37, 0, l);             // sock
      ball(0.095, 0.07, 0.15, SHOE, 0, -0.45, 0.04, l);               // shoe
      ball(0.08, 0.025, 0.12, SOLE, 0, -0.5, 0.045, l);               // sole
      return l;
    }
    var legL = leg(-0.13), legR = leg(0.13);
    var STANDARD = { gender: 'boy', hair: 'short', top: 'camisa', bottom: 'shorts', shoes: 'sneaker', accessory: 'nada' };   // = SA.avatar.style(defaults)
    // Arms: a rounded shoulder, a tapered bare arm and a small hand (the fist is ~0.43 below the shoulder; hand items attach to the pivot, hand-item.js).
    // The sleeves belong to the top style (avatar-styles.js).
    function arm(x, s) {
      var a = limb(x, 1.04, 0);
      ball(0.062, 0.062, 0.062, SKIN, 0, -0.01, 0, a);
      tube(0.06, 0.044, 0.36, SKIN, 0, -0.2, 0, a);
      ball(0.05, 0.065, 0.042, SKIN, 0, -0.43, 0, a);                 // hand
      ball(0.022, 0.03, 0.022, SKIN, -s * 0.045, -0.41, 0.025, a);    // thumb, on the inner side
      return a;
    }
    var armL = arm(-0.3, -1), armR = arm(0.3, 1);
    if (SA.render.createAvatarStyles) {
      styles = SA.render.createAvatarStyles(THREE, { mat: mat, mesh: mesh, ball: ball, tube: tube, body: body, torso: torso, legs: [legL, legR],
        shorts: [legL.children[0], legR.children[0]], arms: [armL, armR], arm0: [0.3, 0.27] });
      styles.apply(SA.avatar ? SA.avatar.style(look) : STANDARD);
    }
    var squash = 0, squashV = 0, prevAir = false, prevLift = 0;   // squash < 0 = squashed flat, > 0 = stretched tall (a spring toward 0)
    var phase = 0, amount = 0, climbPhase = 0, lift = 0;   // amount eases 0..1 so the swing blends in and out

    function update(dt, player) {
      if (!player) return;
      var hop = player.lift || 0, air = hop > 0;   // SA.jump lift above the standing height
      group.position.set(player.x, (player.y || 0) + hop, player.z);
      group.rotation.y = player.heading || 0;
      var hurt = player.hurt || 0;   // 1 -> 0 after a cactus prick: red flash and a quick side-to-side shake
      mats.forEach(function (m) { if (m.emissive && m.emissive.setRGB) m.emissive.setRGB(hurt * 0.75, 0, 0); });
      group.position.x += hurt * Math.sin(hurt * 40) * 0.08;
      dt = Math.max(0, Math.min(0.1, dt || 0));
      amount += ((player.moving ? 1 : 0) - amount) * Math.min(1, dt * 12);
      var gait = player.running ? RUN_GAIT : 1;   // running: quicker steps, bigger swing and bob
      if (player.moving) phase += dt * STRIDE * gait;
      var climbing = player.climb === 'up' || player.climb === 'down';
      if (climbing) climbPhase += dt * CLIMB_RATE;
      lift += ((climbing ? 1 : 0) - lift) * Math.min(1, dt * 10);
      var s = Math.sin(phase) * amount * (gait > 1 ? 1.2 : 1), c = Math.sin(climbPhase) * lift;
      // Climbing: arms reach up and alternate, knees pump, the body leans into the trunk.
      armL.rotation.x = s * SWING * (1 - lift) - (2.6 - c) * lift; armR.rotation.x = -s * SWING * (1 - lift) - (2.6 + c) * lift;
      legL.rotation.x = -s * SWING * (1 - lift) + c * 0.9; legR.rotation.x = s * SWING * (1 - lift) - c * 0.9;
      body.rotation.x = 0.25 * lift + (player.running ? 0.12 * amount : 0);   // leans into a run
      body.position.y = Math.abs(Math.cos(phase)) * BOB * amount;
      // Squash-and-stretch on a hop: a crouch kick at takeoff and at landing, a springy return, and a stretch while rising.
      if (air && !prevAir) squashV -= 7;
      if (!air && prevAir) squashV -= 9;
      var vy = dt > 0 ? (hop - prevLift) / dt : 0;
      var want = air ? Math.max(-0.1, Math.min(0.25, vy * 0.035)) : 0;
      squashV += (-160 * (squash - want) - 16 * squashV) * dt;
      squash = Math.max(-0.4, Math.min(0.3, squash + squashV * dt));
      body.scale.set(1 - squash * 0.5, 1 + squash, 1 - squash * 0.5);
      prevAir = air; prevLift = hop;
    }
    // AS-0658: opacity 1 = solid; below 1 the avatar is see-through (SA.camera.npcOpacity), so it never hides the scientist from the chase camera.
    var opacity = 1;
    function setOpacity(o) {
      o = typeof o === 'number' && isFinite(o) ? Math.max(0, Math.min(1, o)) : 1;
      if (Math.abs(o - opacity) < 0.004) return;
      opacity = o;
      mats.forEach(function (m) { m.transparent = o < 0.999; m.opacity = o; m.depthWrite = o >= 0.5; });
    }
    return { group: group, update: update, setLook: setLook, setOpacity: setOpacity, parts: { body: body, head: head, armL: armL, armR: armR, legL: legL, legR: legR, eyes: [eyeL, eyeR], hands: [armL.children[2], armR.children[2]], shoes: [legL.children[3], legR.children[3]] } };
  };
})(typeof window !== 'undefined' ? window : globalThis);
