/* SA.render.createScientist(THREE) -> { group, update(dt, player), parts }: the station scientist NPC (AS-0203). Built from the same
 * kid avatar (SA.render.createAvatar: smooth face, no cheeks, a skin-colour nose, a thin smile) dressed in a white lab coat, round glasses,
 * grey-streaked hair and a clipboard. Like every living thing she is rounded (AS-0595, slice 3 of AS-0522): squashed spheres, tapered tubes
 * and torus rims with flat materials, never a BoxGeometry (the one exception is her invisible pick volume, which is never drawn).
 * She stands at SA.npc.scientist() on the porch, never walks, idles reading the clipboard (head bowed, pen
 * hand scribbling) and waves with her free arm when SA.npc says the player is near. Pure state lives in game/npc.js.
 * update(dt, player) takes the player's { x, z } (SA.npc decides idle or wave from the distance).
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  SA.render = SA.render || {};

  var COAT = 0xf7f7f2, COLLAR = 0xe3e3dc, GREY = 0xcfd2d6, RIM = 0x2a2a2a, LENS = 0xbfe6f2;

  SA.render.createScientist = function (THREE) {
    var av = SA.render.createAvatar(THREE), p = av.parts, post = SA.npc.scientist(), tracker = SA.npc.create();
    av.group.name = 'scientist';
    var mats = {}, sphere = null, geos = {};   // one flat material per colour, one unit sphere and one cylinder / torus per size, shared by every part
    function add(m, x, y, z, parent) { m.position.set(x, y, z); parent.add(m); return m; }
    function mat(c) { return mats[c] || (mats[c] = new THREE.MeshLambertMaterial({ color: c })); }
    function ball(rx, ry, rz, c, x, y, z, parent) {   // a squashed sphere
      var m = add(new THREE.Mesh(sphere || (sphere = new THREE.SphereGeometry(1, 14, 10)), mat(c)), x, y, z, parent);
      m.scale.set(rx, ry, rz);
      return m;
    }
    function tube(rt, rb, h, c, x, y, z, parent) {   // a round tapered cylinder (top radius rt, bottom rb)
      var k = rt + ',' + rb + ',' + h;
      return add(new THREE.Mesh(geos[k] || (geos[k] = new THREE.CylinderGeometry(rt, rb, h, 14, 1)), mat(c)), x, y, z, parent);
    }
    function ring(r, t, c, x, y, z, parent) {
      var k = 'r' + r + ',' + t;
      return add(new THREE.Mesh(geos[k] || (geos[k] = new THREE.TorusGeometry(r, t, 6, 18)), mat(c)), x, y, z, parent);
    }
    // Lab coat: a round chest over the shirt flaring into a knee-length skirt (it never swings: she stands still), a collar ring round the neck,
    // two buttons and long round sleeves with cuffs. The chest is a little larger than the avatar's shirt (0.27 x 0.3 x 0.19) so it never sinks into it.
    ball(0.3, 0.3, 0.25, COAT, 0, 0.83, 0, p.body);   // deep enough front to back to hide the backpack straps (z 0.16 on the chest, 0.13 over the shoulders)
    tube(0.2, 0.32, 0.5, COAT, 0, 0.55, 0, p.body).scale.set(1, 1, 0.8);
    ball(0.2, 0.09, 0.19, COAT, 0, 1.06, 0, p.body);   // a round yoke over the shoulders: it covers the backpack straps
    var collar =ring(0.1, 0.03, COLLAR, 0, 1.12, 0.005, p.body);
    collar.rotation.x = Math.PI / 2; collar.scale.set(1, 0.85, 1);
    ball(0.02, 0.02, 0.012, 0x555555, 0, 0.88, 0.245, p.body);
    ball(0.02, 0.02, 0.012, 0x555555, 0, 0.7, 0.222, p.body);
    [p.armL, p.armR].forEach(function (a) {
      ball(0.078, 0.078, 0.078, COAT, 0, -0.01, 0, a);
      tube(0.078, 0.068, 0.34, COAT, 0, -0.19, 0, a);
      ball(0.07, 0.03, 0.07, COLLAR, 0, -0.36, 0, a);   // cuff
    });
    // Grey streak: four long, thin ellipsoids laid end to end along the crown (turned to follow it), just proud of the hair cap (r 0.285 round the head centre).
    [-0.35, 0, 0.35, 0.7].forEach(function (t) {
      ball(0.03, 0.012, 0.075, GREY, 0.07, 1.35 + 0.275 * Math.cos(t), 0.275 * Math.sin(t), p.body).rotation.x = t;
    });
    // Glasses: a dark torus rim round each eye, turned to follow the curve of the head, a pale round lens inside it and a thin bridge.
    var A = Math.asin(0.09 / 0.256), RX = Math.sin(A) * 0.254, RZ = Math.cos(A) * 0.254;
    [-1, 1].forEach(function (s) {
      ring(0.058, 0.009, RIM, s * RX, 1.38, RZ, p.body).rotation.y = s * A;
      var lens = ball(0.05, 0.05, 0.004, LENS, s * RX, 1.38, RZ - 0.004, p.body);
      lens.rotation.y = s * A;
    });
    tube(0.008, 0.008, 0.07, RIM, 0, 1.4, 0.254, p.body).rotation.z = Math.PI / 2;
    // Clipboard in the left hand: a brown board, a white sheet, a clip and blue scribble lines, all with round edges (flat ellipse-section slabs).
    var clip = new THREE.Group();
    clip.position.set(0, -0.4, 0.1);
    clip.rotation.x = -0.5;
    p.armL.add(clip);
    tube(1, 1, 1, 0x8a5a33, 0, 0, 0, clip).scale.set(0.15, 0.38, 0.016);
    tube(1, 1, 1, 0xffffff, 0, -0.01, 0.014, clip).scale.set(0.125, 0.32, 0.008);
    ball(0.05, 0.025, 0.02, 0xb0b4b8, 0, 0.18, 0.025, clip);
    [0.08, 0, -0.08].forEach(function (y) { tube(0.008, 0.008, 0.17, 0x4a6fa5, 0, y, 0.026, clip).rotation.z = Math.PI / 2; });
    var pen = tube(0.013, 0.011, 0.14, 0xd23b3b, 0, -0.42, 0.04, p.armR);   // pen in the right hand
    ball(0.011, 0.016, 0.011, 0x333333, 0, -0.5, 0.04, p.armR);   // its tip
    pen.name = 'pen';

    // A generous invisible pick volume (AS-0204): a tap or click near her talks. Never drawn or outlined, but still raycast.
    var pick = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.6, 1.5), new THREE.MeshBasicMaterial({ visible: false }));
    pick.position.set(0, 1.2, 0);
    pick.visible = false;
    pick.userData = { scientist: true, pick: true };
    av.group.add(pick);

    // AS-0715: a small bobbing "!" over her head while a mission waits (thin view: render/scientist-cue.js).
    var cue = SA.render.createScientistCue ? SA.render.createScientistCue(THREE, av.group) : null;

    function update(dt, player) {
      var s = tracker.update(dt, player), w = s.wave, t = s.t, read = 1 - w;
      if (cue) cue.update();
      av.update(dt, { x: post.x, y: SA.map ? SA.map.groundHeight(post.x, post.z) : 0, z: post.z, heading: post.heading, moving: false });
      // Idle: the clipboard raised in front, the head bowed over it, the pen hand scribbling, a slow nod.
      p.armL.rotation.x = -1.15 * read - 0.4 * w;
      p.armR.rotation.x = (-1.0 + Math.sin(t * 9) * 0.06) * read - 2.7 * w;
      p.armR.rotation.z = (-0.35 + Math.sin(t * 11) * 0.45) * w;   // wave: the free arm goes up and swings side to side
      p.head.rotation.x = (0.35 + Math.sin(t * 1.3) * 0.05) * read;   // wave: the head lifts toward the kid
    }
    return { group: av.group, update: update, parts: p };
  };
})(typeof window !== 'undefined' ? window : globalThis);
