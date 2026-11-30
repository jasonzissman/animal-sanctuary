/* SA.render.createAvatarStyles(THREE, c) -> { apply(look) }: the hair, top, bottom, shoe, accessory and boy/girl-build variants of the kid avatar
 * (AS-0432, slice 3 of AS-0144). Squashed spheres and tapered tubes for the body and clothes (rounded, AS-0593); hair and the girl's lashes are sphere segments, balls and tapered tubes (AS-0594); the glasses are torus rims and thin tubes (AS-0595), so nothing here is a box. The data's option ids pick the part (SA.avatar.style(look)):
 *   hair: short | long | curly | ponytail | braids | buzz     top: camisa | camiseta | sudadera     bottom: shorts | trousers | skirt
 *   shoes: sneaker | boot     accessory: nada | sombrero | gafas     gender: boy (broader) | girl (slimmer, eyelashes)
 * A variant is built the first time it is shown, then only hidden or shown (the model is never rebuilt, so setLook stays cheap).
 * c = the avatar's helpers, from game/render/avatar.js: { mat, box, ball, body, torso (a Group in body), legs [L, R], shorts [meshL, meshR] (the
 * default shorts, child 0 of each leg), arms [L, R], arm0 [x of the left arm for a boy, for a girl] }. Colour roles ('hair', 'top', 'bottom',
 * 'shoes', 'skin') are repainted by the avatar's setLook, so this file never touches colours after building.
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  SA.render = SA.render || {};

  var HAIR = 'hair', TOP = 'top', BOTTOM = 'bottom', SHOES = 'shoes', SKIN = 'skin', WHITE = 0xffffff, DARK = 0x222222, FRAME = 0x2f6fd0;   // FRAME: not dark, so glasses stand out against the darkest skin (0x5a3422) too

  SA.render.createAvatarStyles = function (THREE, c) {
    var built = { hair: {}, top: {}, bottom: {}, shoes: {}, accessory: {}, gender: {} };
    function sleeves(len, rb) {   // a round sleeve over each arm: a capsule from the shoulder (the top's colour)
      return eachArm(function (a) { c.ball(0.072, 0.072, 0.072, TOP, 0, -0.01, 0, a); c.tube(0.072, rb, len, TOP, 0, -0.01 - len / 2, 0, a); });
    }
    function grp(parent) { var g = new THREE.Group(); parent.add(g); return g; }
    function eachLeg(fn) { return c.legs.map(function (l) { var g = grp(l); fn(g); return g; }); }
    function eachArm(fn) { return c.arms.map(function (a) { var g = grp(a); fn(g); return g; }); }
    var shells = {}, HEM = null;
    function shell(t0, t1, p0, p1) {   // a unit sphere segment (theta t0..t1 from the top, phi p0..p1 round it): the sculpted cap of hair, shared by key
      var k = [t0, t1, p0, p1].join();
      return shells[k] || (shells[k] = new THREE.SphereGeometry(1, 20, 10, p0, p1 - p0, t0, t1 - t0));
    }
    var TOPCAP = 1.1, BACK = [Math.PI + 0.5, 2 * Math.PI - 0.5];   // the crown ends above the brows (y 1.48); the back shell skips the ears (they stay bare)
    function cap(g, R, nape, z) {   // hair as a sphere segment a little larger than the head (r 0.26): a crown over the top, then a shell down the back to the nape
      var r = R || 0.285, zz = z === undefined ? -0.01 : z;   // a shell thinner than 0.02 stays centred so its front never dips under the head (no z-fighting)
      c.mesh(shell(0, TOPCAP, 0, 2 * Math.PI), HAIR, 0, 1.35, zz, g).scale.set(r, r, r);
      c.mesh(shell(TOPCAP, nape || 1.85, BACK[0], BACK[1]), HAIR, 0, 1.35, zz, g).scale.set(r, r, r);
      return g;
    }
    function napeTufts(g, thick, R, nape) {   // AS-0596: the cap's lower edge is a level ring, so hang three rounded tufts below it: a low one at the centre, two higher at the sides (a soft scallop, not a straight line). Heights follow the cap's own edge (R, nape), so the tufts always overlap it
      var edge = 1.35 + (R || 0.285) * Math.cos(nape || 1.85);
      [[0, edge - 0.027, 0.075, 0.05], [-1, edge - 0.002, 0.055, 0.04], [1, edge - 0.002, 0.055, 0.04]].forEach(function (t) {
        var x = t[0] * 0.105, zz = -Math.sqrt(Math.max(0.0001, 0.2625 * 0.2625 - x * x - (t[1] - 1.35) * (t[1] - 1.35)));   // on the head's surface at that height
        c.ball(t[2], t[3], thick, HAIR, x, t[1], zz - thick * 0.4 + 0.02, g).rotation.y = -Math.atan2(x, -zz);   // AS-0614: turned to lie along the curve of the head, so a side tuft's outer end does not poke out past the cap from behind
      });
    }
    function strand(pts, g) {   // a curved, tapered lock: round joints [x, y, z, radius] joined by tapered tubes (no boxes, no flat ends)
      pts.forEach(function (p) { c.ball(p[3], p[3], p[3], HAIR, p[0], p[1], p[2], g); });
      for (var i = 1; i < pts.length; i++) {
        var p = pts[i - 1], q = pts[i], dx = q[0] - p[0], dy = q[1] - p[1], dz = q[2] - p[2], len = Math.sqrt(dx * dx + dy * dy + dz * dz);
        var m = c.tube(q[3], p[3], len, HAIR, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2, g);   // the cylinder's +y end (top radius) is q
        m.rotation.x = Math.atan2(dz, dy); m.rotation.z = Math.asin(-dx / len);
      }
    }
    function hair(fn) { return function () { var g = grp(c.body); fn(g); return [g]; }; }

    var BUILD = {
      hair: {
        short: hair(function (g) {   // the cap and a soft fringe of three rounded locks over the forehead, clear of the brows
          cap(g); napeTufts(g, 0.05);
          [-1, 0, 1].forEach(function (i) { c.ball(0.085, 0.035, 0.05, HAIR, i * 0.1, 1.51 - Math.abs(i) * 0.01, 0.205 - Math.abs(i) * 0.03, g).rotation.z = -i * 0.25; });
        }),
        long: hair(function (g) {   // a tapered curtain down the back and a soft lock at each side; it ends above the shoulders (y ~1.04)
          cap(g, 0.285, 1.7);
          c.ball(0.23, 0.13, 0.1, HAIR, 0, 1.33, -0.185, g);   // AS-0614: 0.23 wide (was 0.245) so its ends stay within the cap's silhouette
 c.ball(0.18, 0.15, 0.075, HAIR, 0, 1.22, -0.215, g);
          c.ball(0.1, 0.08, 0.06, HAIR, 0, 1.12, -0.215, g); [-1, 1].forEach(function (s) { c.ball(0.065, 0.08, 0.05, HAIR, s * 0.14, 1.17, -0.2, g); });   // AS-0596: a tapered, scalloped end: a low centre lock and two shorter ones, not one flat hem
          [-1, 1].forEach(function (s) { strand([[s * 0.245, 1.44, 0.07, 0.04], [s * 0.255, 1.34, 0.08, 0.04], [s * 0.25, 1.24, 0.06, 0.033], [s * 0.245, 1.17, 0.05, 0.02]], g); });
        }),
        curly: hair(function (g) {   // a thin cap under clusters of small spheres: a ring round the crown, a few at the nape and a tuft on top
          cap(g, 0.275, 1.6);
          for (var i = 0; i < 10; i++) {
            var a = Math.PI * (0.42 + 1.16 * i / 9);   // all round the head except straight ahead
            c.ball(0.085, 0.085, 0.085, HAIR, Math.sin(a) * 0.245, 1.5 + (i % 2) * 0.03, Math.cos(a) * 0.245 - 0.02, g);
          }
          for (var j = 0; j < 4; j++) { var b = Math.PI * (0.75 + 0.5 * j / 3); c.ball(0.075, 0.075, 0.075, HAIR, Math.sin(b) * 0.27, 1.38, Math.cos(b) * 0.27 - 0.02, g); }
          [[-0.1, 0.07], [0.1, 0.04], [0, -0.07], [-0.02, 0.05]].forEach(function (p) { c.ball(0.08, 0.08, 0.08, HAIR, p[0], 1.565, p[1], g); });
        }),
        ponytail: hair(function (g) {   // a pink tie high at the back and a tapered tail that curves out and hangs behind
          cap(g);
          strand([[0, 1.5, -0.27, 0.05], [0, 1.45, -0.34, 0.065], [0, 1.36, -0.385, 0.07], [0, 1.25, -0.395, 0.06], [0, 1.15, -0.37, 0.04], [0, 1.09, -0.345, 0.018]], g);
          c.ball(0.062, 0.062, 0.05, 0xf08bb0, 0, 1.485, -0.29, g);
        }),
        braids: hair(function (g) {   // two plaits behind the shoulders: tapered, curved, plump and slim twists in turn, tied with a bow
          cap(g);
          [-1, 1].forEach(function (s) {
            strand([[s * 0.2, 1.33, -0.14, 0.05], [s * 0.235, 1.23, -0.15, 0.04], [s * 0.24, 1.15, -0.15, 0.05], [s * 0.24, 1.07, -0.15, 0.038], [s * 0.237, 1.0, -0.15, 0.045], [s * 0.235, 0.95, -0.15, 0.03]], g);
            c.ball(0.045, 0.045, 0.045, 0xf08bb0, s * 0.235, 0.915, -0.15, g);
          });
        }),
        buzz: hair(function (g) { cap(g, 0.27, 1.85, 0); napeTufts(g, 0.03, 0.27, 1.85); })   // a thin smooth shell hugging the head: no fringe, no locks (just a scalloped nape)
      },
      top: {
        camisa: function () {   // a plain round shirt: short sleeves and a row of little buttons, no collar ruff and no badge
          var g = grp(c.torso);
          c.ball(0.27, 0.3, 0.19, TOP, 0, 0.82, 0, g);
          [[0.98, 0.163], [0.9, 0.185], [0.82, 0.192]].forEach(function (p) { c.ball(0.014, 0.014, 0.01, WHITE, 0, p[0], p[1], g); });
          return [g].concat(sleeves(0.15, 0.07));
        },
        camiseta: function () {   // a round neck, short sleeves and a big yellow star-spot
          var g = grp(c.torso);
          c.ball(0.27, 0.3, 0.19, TOP, 0, 0.82, 0, g);
          c.ball(0.12, 0.04, 0.12, WHITE, 0, 1.1, 0.03, g);
          c.ball(0.1, 0.1, 0.03, 0xffd447, 0, 0.88, 0.18, g);
          return [g].concat(sleeves(0.15, 0.07));
        },
        sudadera: function () {   // a rounder, roomier hoodie: hood behind the neck, pocket, strings and long sleeves with cuffs (its hem ends at the waistband, so no belly shows under it)
          var g = grp(c.torso);
          c.ball(0.29, 0.31, 0.215, TOP, 0, 0.82, 0, g);
          c.ball(0.2, 0.1, 0.12, TOP, 0, 1.12, -0.14, g);
          c.ball(0.16, 0.07, 0.04, TOP, 0, 0.68, 0.2, g);
          c.ball(0.012, 0.06, 0.012, 0xf5f0e6, -0.045, 1.02, 0.19, g); c.ball(0.012, 0.06, 0.012, 0xf5f0e6, 0.045, 1.02, 0.19, g);
          return [g].concat(eachArm(function (a) { c.ball(0.075, 0.075, 0.075, TOP, 0, -0.01, 0, a); c.tube(0.075, 0.066, 0.26, TOP, 0, -0.14, 0, a); c.ball(0.065, 0.03, 0.065, 0xf5f0e6, 0, -0.29, 0, a); }));
        }
      },
      bottom: {
        shorts: function () { return []; },   // the legs already carry them
        trousers: function () { return eachLeg(function (g) { c.tube(0.105, 0.09, 0.36, BOTTOM, 0, -0.17, 0, g); }); },
        skirt: function () {   // a flared skirt on the hips (it does not swing with the legs): a round waist, one smooth tapered flare and a rounded hem; bare thighs show below it
          var g = grp(c.body);
          c.ball(0.255, 0.07, 0.2, BOTTOM, 0, 0.6, 0, g);
          c.tube(0.24, 0.33, 0.22, BOTTOM, 0, 0.5, 0, g).scale.set(1, 1, 0.8);
          var hem = c.mesh(HEM || (HEM = new THREE.TorusGeometry(0.33, 0.022, 6, 20)), BOTTOM, 0, 0.39, 0, g); hem.rotation.x = Math.PI / 2; hem.scale.set(1, 0.8, 1);
          return [g].concat(eachLeg(function (l) { c.tube(0.065, 0.06, 0.2, SKIN, 0, -0.1, 0, l); }));
        }
      },
      shoes: {
        sneaker: function () { return eachLeg(function (g) { c.ball(0.05, 0.012, 0.05, WHITE, 0, -0.395, 0.08, g); }); },   // a lace patch over the toe
        boot: function () { return eachLeg(function (g) { c.tube(0.075, 0.08, 0.2, SHOES, 0, -0.34, 0, g); c.tube(0.085, 0.085, 0.04, 0xd9c7a0, 0, -0.25, 0, g); }); }
      },
      accessory: {
        nada: function () { return []; },
        sombrero: hair(function (g) {   // sits at y 1.61 so the tallest curls (top 1.65) stay inside the brim and the cap top (1.67) inside the crown
          c.ball(0.4, 0.035, 0.4, 0xc8913a, 0, 1.61, 0, g); c.ball(0.23, 0.14, 0.23, 0xd9a64a, 0, 1.69, 0, g); c.ball(0.235, 0.03, 0.235, 0xb4423a, 0, 1.63, 0, g);
        }),
        gafas: hair(function (g) {   // bright round frames (they show on every skin tone): a torus rim round each eye, a thin bridge and tube arms back to the ears
          // The head is a sphere (r 0.26): its surface is z ~0.25 beside the nose but only ~0.19 at the outer corners, so a flat frame floated there (AS-0515).
          // Each rim is turned to face along the curve (rotation.y) with its wire a hair under the skin (R 0.256), and the arms follow the same sphere.
          var RIM = 0.058, R = 0.256, EYE = 1.38;   // rim radius, the wire's distance from the head centre, the eyes' height
          function onHead(a, y) { var r = Math.sqrt(R * R - (y - 1.35) * (y - 1.35)); return [Math.sin(a) * r, Math.cos(a) * r]; }   // [x, z] on the wire's sphere at angle a (0 = straight ahead)
          var rim = new THREE.TorusGeometry(RIM, 0.0095, 6, 18), a0 = Math.asin(0.09 / R);
          [-1, 1].forEach(function (s) {
            var p = onHead(a0, EYE);
            c.mesh(rim, FRAME, s * p[0], EYE, p[1], g).rotation.y = s * a0;   // the rim faces along the curve of the head
            var from = a0 + RIM / R + 0.03, to = Math.PI / 2 - 0.07;   // the arm leaves the rim's outer edge and runs round the temple to the ear
            for (var i = 0; i < 3; i++) {
              var q0 = onHead(from + (to - from) * i / 3, 1.39), q1 = onHead(from + (to - from) * (i + 1) / 3, 1.39), dx = s * (q1[0] - q0[0]), dz = q1[1] - q0[1];
              var m = c.tube(0.0075, 0.0075, Math.sqrt(dx * dx + dz * dz) + 0.01, FRAME, s * (q0[0] + q1[0]) / 2, 1.39, (q0[1] + q1[1]) / 2, g);
              m.rotation.z = Math.PI / 2; m.rotation.y = Math.atan2(-dz, dx);   // a tube lying along the segment
            }
          });
          c.tube(0.008, 0.008, 0.07, FRAME, 0, 1.4, 0.254, g).rotation.z = Math.PI / 2;   // the bridge over the nose, between the rims
        })
      },
      gender: {
        boy: function () { return []; },
        girl: hair(function (g) {   // two thin tapered lashes at the outer corner of each eye, tipped out and lying along the curve of the face
          [-1, 1].forEach(function (s) {
            [0, 1].forEach(function (i) {
              var m = c.tube(0.003, 0.006, 0.04, DARK, s * (0.138 + i * 0.012), 1.415 + i * 0.027, 0.222 - i * 0.004, g);
              m.rotation.z = -s * (1.1 - i * 0.45); m.rotation.y = s * 0.55;
            });
          });
        })
      }
    };

    function show(slot, id) {
      var cur = built[slot];
      Object.keys(cur).forEach(function (k) { cur[k].forEach(function (n) { n.visible = k === id; }); });
      if (!cur[id] && BUILD[slot][id]) cur[id] = BUILD[slot][id]();
    }
    function apply(s) {
      if (!s) return;
      show('hair', s.hair); show('top', s.top); show('bottom', s.bottom); show('shoes', s.shoes); show('accessory', s.accessory); show('gender', s.gender);
      var girl = s.gender === 'girl';
      c.torso.scale.set(girl ? 0.86 : 1, 1, girl ? 0.92 : 1);   // the build: a boy is broader through the chest and shoulders, a girl slimmer
      c.arms[0].position.x = -(girl ? c.arm0[1] : c.arm0[0]); c.arms[1].position.x = girl ? c.arm0[1] : c.arm0[0];
      c.shorts.forEach(function (m) { m.visible = s.bottom !== 'skirt'; });
    }
    return { apply: apply };
  };
  SA.render.createAvatarStyles.OPTIONS = {   // the ids that have a model part (a test checks every id in the data is here)
    hair: ['short', 'long', 'curly', 'ponytail', 'braids', 'buzz'], top: ['camisa', 'camiseta', 'sudadera'], bottom: ['shorts', 'trousers', 'skirt'],
    shoes: ['sneaker', 'boot'], accessory: ['nada', 'sombrero', 'gafas'], gender: ['boy', 'girl']
  };
})(typeof window !== 'undefined' ? window : globalThis);
