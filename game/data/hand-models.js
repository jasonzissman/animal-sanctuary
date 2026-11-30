/* Hand models: registers kind "handmodels" (SA.data), one per item in game/data/items.js. Pure data; no THREE, no DOM.
 * Load after game/data/items.js. Built into low-poly meshes by game/render/hand-item.js (the only code that touches THREE).
 *
 * Spec shape (JSON-serialisable):
 *   id      an item id from items.js
 *   parts   1-8 primitives, authored in "grip space": origin = the fist, +y = up out of the fist, +z = forward, units = metres
 *     shape  'capsule' size [r,length] (rounded ends, length >= 2r; squash it with scale for a rounded slab) | 'cylinder' size [rTop,rBottom,h]
 *            | 'sphere' size [r] | 'cone' size [r,h].  There is no 'box': held things are rounded (AS-0597, the living-things art pillar)
 *     color  flat colour, integer 0x000000..0xffffff
 *     pos    [x,y,z] centre of the primitive
 *     rot    optional [x,y,z] radians
 *     scale  optional [x,y,z] > 0, squashes/stretches the primitive (a fish is a flattened sphere)
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  var fail = SA.data.fail;

  var SIZES = { capsule: 2, cylinder: 3, sphere: 1, cone: 2 };

  function vec3(v, name, positive) {
    if (!Array.isArray(v) || v.length !== 3 || !v.every(function (n) { return typeof n === 'number' && isFinite(n) && (!positive || n > 0); })) {
      fail(name, 'must be an array of 3 ' + (positive ? 'positive ' : '') + 'numbers');
    }
  }

  function validateHandModel(m) {
    if (!SA.data.get('items', m.id)) fail('id', 'must be an item id from items.js');
    if (!Array.isArray(m.parts) || m.parts.length < 1 || m.parts.length > 8) fail('parts', 'must be 1 to 8 primitives');
    m.parts.forEach(function (p, i) {
      var at = 'parts[' + i + ']';
      if (!p || typeof p !== 'object') fail(at, 'must be an object');
      if (!Object.prototype.hasOwnProperty.call(SIZES, p.shape)) fail(at + '.shape', 'must be one of ' + Object.keys(SIZES).join(', '));
      if (!Array.isArray(p.size) || p.size.length !== SIZES[p.shape] || !p.size.every(function (n) { return typeof n === 'number' && n > 0 && n <= 1; })) {
        fail(at + '.size', p.shape + ' needs ' + SIZES[p.shape] + ' positive numbers up to 1');
      }
      if (p.shape === 'capsule' && p.size[1] < 2 * p.size[0]) fail(at + '.size', 'a capsule is at least 2 x its radius long');
      if (typeof p.color !== 'number' || p.color !== Math.floor(p.color) || p.color < 0 || p.color > 0xffffff) fail(at + '.color', 'must be an integer 0..0xffffff');
      vec3(p.pos, at + '.pos');
      if (p.rot !== undefined) vec3(p.rot, at + '.rot');
      if (p.scale !== undefined) vec3(p.scale, at + '.scale', true);
    });
  }

  function clean(p) {   // drop undefined optionals so the data stays plain JSON
    Object.keys(p).forEach(function (k) { if (p[k] === undefined) delete p[k]; });
    return p;
  }
  function cap(r, len, color, x, y, z, rot, scale) { return clean({ shape: 'capsule', size: [r, len], color: color, pos: [x, y, z], rot: rot, scale: scale }); }
  function cyl(rt, rb, h, color, x, y, z, rot) { return clean({ shape: 'cylinder', size: [rt, rb, h], color: color, pos: [x, y, z], rot: rot }); }
  function ball(r, color, x, y, z, scale) { return clean({ shape: 'sphere', size: [r], color: color, pos: [x, y, z], scale: scale }); }
  function cone(r, h, color, x, y, z, rot) { return clean({ shape: 'cone', size: [r, h], color: color, pos: [x, y, z], rot: rot }); }
  function model(id, parts) { return { id: id, parts: parts }; }

  var HALF_PI = Math.PI / 2;
  var FLAT = [0, 0, HALF_PI];   // lays a capsule on its side (length along x); then scale[0] widens it up (y) and scale[2] front-to-back (z)
  var models = [
    // AS-0597: no box parts: flat things are squashed capsules (rounded slabs), small bits are squashed spheres
    model('camara', [cap(0.07, 0.22, 0x3b3f46, 0, 0.08, 0, FLAT, [1, 1, 0.64]), cyl(0.045, 0.045, 0.06, 0x4aa3df, 0, 0.08, 0.07, [HALF_PI, 0, 0]),
      ball(0.028, 0xe8553d, 0.07, 0.165, 0, [1, 0.6, 0.9])]),
    model('cepillo', [cap(0.022, 0.2, 0x8a5a2b, 0, 0.08, 0, undefined, [1, 1, 0.8]), cap(0.02, 0.14, 0xf2c94c, 0, 0.2, 0, FLAT, [1, 1, 1.75]),
      cap(0.02, 0.12, 0xfff4cc, 0, 0.24, 0, FLAT, [1, 1, 1.25])]),
    // AS-0455: a little blue water bottle: body, shoulder, neck and a white cap
    model('botella', [cap(0.045, 0.16, 0x6ec6ff, 0, 0.09, 0), cyl(0.02, 0.045, 0.04, 0x6ec6ff, 0, 0.19, 0), cyl(0.02, 0.02, 0.04, 0x6ec6ff, 0, 0.23, 0), cyl(0.026, 0.026, 0.025, 0xfafafa, 0, 0.265, 0)]),
    // AS-0459/AS-0461: las pinzas, like the drawn icon: a blue grip at the fist, two silver arms that spread, then meet at a point
    model('pinzas', [cap(0.025, 0.06, 0x4aa3df, 0, 0.03, 0, undefined, [1, 1, 0.9]),
      cap(0.007, 0.12, 0xc9ced6, -0.02, 0.1, 0, [0, 0, -0.18], [1, 1, 0.85]), cap(0.007, 0.12, 0xc9ced6, 0.02, 0.1, 0, [0, 0, 0.18], [1, 1, 0.85]),
      cap(0.006, 0.1, 0xc9ced6, -0.012, 0.2, 0, [0, 0, 0.12], [1, 1, 0.9]), cap(0.006, 0.1, 0xc9ced6, 0.012, 0.2, 0, [0, 0, -0.12], [1, 1, 0.9])]),
    // AS-0448: habitat items (the hotbar's building tools): a tiny version of the prop you are about to place
    model('arbol', [cyl(0.02, 0.025, 0.1, 0x8a5a2b, 0, 0.06, 0), cone(0.08, 0.16, 0x3f9b4a, 0, 0.18, 0)]),
    model('flores', [cyl(0.008, 0.008, 0.12, 0x4caf50, 0, 0.07, 0), ball(0.04, 0xf2c94c, 0, 0.15, 0), ball(0.03, 0xff6f91, 0.05, 0.1, 0)]),
    model('charca', [cyl(0.1, 0.1, 0.03, 0x4aa3df, 0, 0.03, 0), cyl(0.12, 0.12, 0.02, 0x8a5a2b, 0, 0.015, 0)]),
    model('puente', [cap(0.015, 0.22, 0x8a5a2b, 0, 0.06, 0, FLAT, [1, 1, 3]), cap(0.01, 0.07, 0x6b4423, -0.1, 0.04, 0), cap(0.01, 0.07, 0x6b4423, 0.1, 0.04, 0)]),
    model('fresa', [cone(0.07, 0.14, 0xe8553d, 0, 0.09, 0, [Math.PI, 0, 0]), ball(0.04, 0x4caf50, 0, 0.17, 0, [2, 0.35, 2])]),   // berry + a round green leafy cap
    model('pluma', [cyl(0.008, 0.01, 0.3, 0xc9b48a, 0, 0.15, 0), cone(0.05, 0.22, 0xf4f1ea, 0, 0.16, 0)]),   // AS-0336: a white quill (flat vane on a shaft)
    model('bellota', [ball(0.07, 0xf2c14e, 0, 0.1, 0, [1, 1.25, 1]), ball(0.075, 0x8a5a2b, 0, 0.19, 0, [1, 0.55, 1]), cyl(0.008, 0.012, 0.05, 0x5b3a1c, 0, 0.25, 0)]),   // AS-0348: a shiny golden acorn
    // AS-0351: Mission 9's building materials: a forked brown stick, a green leaf on its stalk, a tuft of soft grass
    model('palo', [cyl(0.02, 0.025, 0.34, 0x8a5a2b, 0, 0.17, 0), cyl(0.012, 0.016, 0.14, 0x8a5a2b, 0.05, 0.24, 0, [0, 0, -0.7])]),
    model('hoja', [ball(0.09, 0x59b04a, 0, 0.14, 0, [1, 0.12, 1.5]), cyl(0.008, 0.01, 0.1, 0x3f7f35, 0, 0.05, 0)]),
    model('hierba', [cone(0.035, 0.26, 0x8fcf5a, 0, 0.13, 0), cone(0.03, 0.2, 0x7bbf4a, 0.05, 0.1, 0, [0, 0, -0.3]), cone(0.03, 0.2, 0xa5db6a, -0.05, 0.1, 0, [0, 0, 0.3])]),
    // AS-0450: Mission 5's shade: a small parasol (pole + flat cone canopy)
    model('sombrilla', [cyl(0.01, 0.01, 0.3, 0x8a5a2b, 0, 0.15, 0), cone(0.16, 0.08, 0xe8553d, 0, 0.32, 0)]),
    // AS-0364: Mission 11's letter: a cream envelope (a flat rounded slab) with a red wax seal
    model('carta', [cap(0.0075, 0.2, 0xf7efd8, 0, 0.1, 0, FLAT, [8.67, 1, 1]), cap(0.006, 0.2, 0xd9c9a0, 0, 0.14, 0, FLAT, [1, 1, 1.5]), ball(0.025, 0xd2412f, 0, 0.1, 0.012, [1, 1, 0.4])])
  ];

  SA.data.defineKind('handmodels', validateHandModel);
  SA.data.register('handmodels', models);
})(typeof window !== 'undefined' ? window : globalThis);
