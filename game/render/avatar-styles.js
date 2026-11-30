/* SA.render.createAvatarStyles(THREE, c) -> { apply(look) }: the hair, top, bottom, shoe, accessory and boy/girl-build variants of the kid avatar
 * (AS-0432, slice 3 of AS-0144). Squashed spheres and tapered tubes for the body and clothes (rounded, AS-0593); a few boxes remain for hair and glasses (to be rounded, AS-0522). The data's option ids pick the part (SA.avatar.style(look)):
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
    function box(w, h, d, col, x, y, z, parent) { return c.mesh(new THREE.BoxGeometry(w, h, d), col, x, y, z, parent); }   // only hair, glasses and trims: limbs and clothes are round (AS-0593)
    function sleeves(len, rb) {   // a round sleeve over each arm: a capsule from the shoulder (the top's colour)
      return eachArm(function (a) { c.ball(0.072, 0.072, 0.072, TOP, 0, -0.01, 0, a); c.tube(0.072, rb, len, TOP, 0, -0.01 - len / 2, 0, a); });
    }
    function grp(parent) { var g = new THREE.Group(); parent.add(g); return g; }
    function eachLeg(fn) { return c.legs.map(function (l) { var g = grp(l); fn(g); return g; }); }
    function eachArm(fn) { return c.arms.map(function (a) { var g = grp(a); fn(g); return g; }); }
    function cap(g) {   // the soft cap over the top and back, a fringe and two tufts (kept clear of the face)
      c.ball(0.28, 0.24, 0.29, HAIR, 0, 1.43, -0.05, g);
      c.ball(0.2, 0.07, 0.1, HAIR, 0, 1.55, 0.12, g);
      c.ball(0.07, 0.1, 0.07, HAIR, -0.2, 1.52, -0.02, g); c.ball(0.07, 0.1, 0.07, HAIR, 0.2, 1.52, -0.02, g);
      return g;
    }
    function hair(fn) { return function () { var g = grp(c.body); fn(g); return [g]; }; }

    var BUILD = {
      hair: {
        short: hair(cap),
        long: hair(function (g) {   // a curtain down the back and a lock at each side
          cap(g);
          box(0.5, 0.36, 0.1, HAIR, 0, 1.27, -0.27, g);
          box(0.07, 0.26, 0.14, HAIR, -0.25, 1.24, 0, g); box(0.07, 0.26, 0.14, HAIR, 0.25, 1.24, 0, g);   // locks end above the shoulders (y 1.11)
        }),
        curly: hair(function (g) {   // a smaller cap under a fluffy ring of curls
          c.ball(0.27, 0.2, 0.28, HAIR, 0, 1.43, -0.05, g);
          for (var i = 0; i < 9; i++) {
            var a = Math.PI * (0.55 + 1.9 * i / 8);   // all round the head except straight ahead
            c.ball(0.1, 0.1, 0.1, HAIR, Math.sin(a) * 0.27, 1.5 + (i % 2) * 0.05, Math.cos(a) * 0.27 - 0.03, g);
          }
          c.ball(0.1, 0.1, 0.1, HAIR, -0.08, 1.64, 0, g); c.ball(0.1, 0.1, 0.1, HAIR, 0.1, 1.63, -0.07, g);
        }),
        ponytail: hair(function (g) {   // a pink tie high at the back and a tail that hangs behind
          cap(g);
          c.ball(0.06, 0.06, 0.06, 0xf08bb0, 0, 1.52, -0.33, g);
          c.ball(0.09, 0.2, 0.09, HAIR, 0, 1.36, -0.38, g);
        }),
        braids: hair(function (g) {   // two plaits down from the sides, each a chain of knots with a bow
          cap(g);
          [-1, 1].forEach(function (s) {
            [1.25, 1.15, 1.05].forEach(function (y) { c.ball(0.065, 0.075, 0.065, HAIR, s * 0.235, y, -0.02, g); });   // tucked in beside the shoulder, not through it
            c.ball(0.05, 0.05, 0.05, 0xf08bb0, s * 0.235, 0.97, -0.02, g);
          });
        }),
        buzz: hair(function (g) { c.ball(0.265, 0.15, 0.265, HAIR, 0, 1.48, -0.03, g); })   // a thin shell on top, no fringe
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
        sudadera: function () {   // a longer, rounder hoodie: hood behind the neck, pocket, strings and long sleeves with cuffs
          var g = grp(c.torso);
          c.ball(0.29, 0.34, 0.21, TOP, 0, 0.79, 0, g);
          c.ball(0.2, 0.1, 0.12, TOP, 0, 1.12, -0.14, g);
          c.ball(0.16, 0.07, 0.04, TOP, 0, 0.66, 0.2, g);
          c.ball(0.012, 0.06, 0.012, 0xf5f0e6, -0.045, 1.02, 0.19, g); c.ball(0.012, 0.06, 0.012, 0xf5f0e6, 0.045, 1.02, 0.19, g);
          return [g].concat(eachArm(function (a) { c.ball(0.075, 0.075, 0.075, TOP, 0, -0.01, 0, a); c.tube(0.075, 0.066, 0.26, TOP, 0, -0.14, 0, a); c.ball(0.065, 0.03, 0.065, 0xf5f0e6, 0, -0.29, 0, a); }));
        }
      },
      bottom: {
        shorts: function () { return []; },   // the legs already carry them
        trousers: function () { return eachLeg(function (g) { c.tube(0.105, 0.09, 0.36, BOTTOM, 0, -0.17, 0, g); }); },
        skirt: function () {   // a flared skirt on the hips (it does not swing with the legs); bare thighs show below it
          var g = grp(c.body);
          c.ball(0.27, 0.1, 0.21, BOTTOM, 0, 0.53, 0, g); c.ball(0.33, 0.1, 0.26, BOTTOM, 0, 0.42, 0, g);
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
        gafas: hair(function (g) {   // square bright frames (they show on every skin tone) round each eye, a bridge and arms that run back to the ears
          // The head is a sphere (r 0.26): its surface is z ~0.25 beside the nose but only ~0.19 at the frame's outer corners (x 0.165), so a flat
          // frame at z 0.24 floated there (AS-0515). Each lens's top and bottom bars are two angled segments that follow the curve instead:
          // PATH = [x, z] at the inner edge, the lens centre and the outer edge (the centre is a little proud of the chord so it never sinks in).
          var PATH = [[0.015, 0.25], [0.09, 0.238], [0.165, 0.198]];
          function seg(s, a, b, y) {   // a bar from PATH point a to b (mirrored for the left lens)
            var dx = b[0] - a[0], dz = b[1] - a[1];
            box(Math.sqrt(dx * dx + dz * dz) + 0.01, 0.018, 0.02, FRAME, s * (a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2, g).rotation.y = s * Math.atan2(-dz, dx);
          }
          [-1, 1].forEach(function (s) {
            [1.43, 1.325].forEach(function (y) { seg(s, PATH[0], PATH[1], y); seg(s, PATH[1], PATH[2], y); });   // the top bar sits under the eyebrows (1.44+)
            box(0.018, 0.12, 0.02, FRAME, s * PATH[0][0], 1.38, PATH[0][1], g); box(0.018, 0.12, 0.02, FRAME, s * PATH[2][0], 1.38, PATH[2][1], g);   // inner and outer verticals
          });
          box(0.06, 0.018, 0.02, FRAME, 0, 1.39, 0.25, g);
          var ARM = [[0.165, 0.2], [0.205, 0.162], [0.245, 0.087], [0.257, 0.03]];   // from the frame's outer corner round the temple to the ear, on the head's curve
          [-1, 1].forEach(function (s) { for (var i = 0; i < ARM.length - 1; i++) seg(s, ARM[i], ARM[i + 1], 1.39); });
        })
      },
      gender: {
        boy: function () { return []; },
        girl: hair(function (g) {   // eyelashes at the outer corner of each eye
          [-1, 1].forEach(function (s) { [0, 1].forEach(function (i) { box(0.035, 0.012, 0.02, DARK, s * (0.12 + i * 0.01), 1.41 + i * 0.025, 0.24, g).rotation.z = s * (0.5 + i * 0.4); }); });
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
