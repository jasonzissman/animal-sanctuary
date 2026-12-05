/* Props: registers kind "props" (SA.data) plus a vocab entry "prop:<id>" for each. Pure data; no THREE, no DOM.
 * Load after game/data/vocab.js and game/data/biomes.js.
 *
 * Prop shape (JSON-serialisable):
 *   id        lowercase ASCII key
 *   icon      emoji shown on the tray button
 *   name      { es: 'el árbol' (article + accents), en: 'tree' }
 *   cost      stars needed to place it (refunded in full when removed)
 *   builder   key of the procedural low-poly builder in game/render/props.js (data, not code)
 *   biomes    biome ids (see game/data/biomes.js) where it may be placed
 *   where     'land' (dry ground only) or 'shore' (on or beside water, e.g. a bridge)
 *   radius    keep-clear distance (world units) from the prop centre that wandering animals respect (SA.propAvoid)
 *   height    optional, solid only (AS-0176): top of the placed prop in world units; a jump above it clears it (rock only)
 *   mission   optional true (AS-0346): a story-mission prop (the hollow tree); the mission places it, so it is never a hotbar habitat item (likewise sombrilla, Mission 5's shade; AS-0450 dropped the placeable rock)
 *   occluder  solid props only (AS-0709), REQUIRED on a solid prop: { kind, height } what the photo line of sight sees (SA.photoOccluders):
 *             kind 'tree' (a trunk box + a crown ball, height = its top), 'rock' (a box of that height), 'canopy' (a thin slab on a pole: only the
 *             top 0.6 m, height = its top), 'none' (flat: a pond, nothing hides an animal). height in (0, 12]; 'none' has no height. A soft prop has none.
 *   solid     true = also blocks the walking player (same radius); false = soft, the player walks through (flores)
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  var fail = SA.data.fail;

  var WHERE = ['land', 'shore'];

  var OCCLUDERS = ['tree', 'rock', 'canopy', 'none'];

  function validateOccluder(p) {
    var o = p.occluder;
    if (o === undefined) { if (p.solid) fail('occluder', 'a solid prop must declare { kind, height } (kind "none" for a flat one)'); return; }
    if (!p.solid) fail('occluder', 'only a solid prop may have an occluder');
    if (!o || typeof o !== 'object' || OCCLUDERS.indexOf(o.kind) < 0) fail('occluder.kind', 'must be one of ' + OCCLUDERS.join(', '));
    if (o.kind === 'none') { if (o.height !== undefined) fail('occluder.height', 'a "none" occluder has no height'); return; }
    if (typeof o.height !== 'number' || !isFinite(o.height) || o.height <= 0 || o.height > 12) fail('occluder.height', 'must be a number in (0, 12]');
  }

  function validateProp(p) {
    if (!/^[a-z]+$/.test(p.id)) fail('id', 'must be lowercase ASCII letters');
    if (typeof p.icon !== 'string' || !p.icon) fail('icon', 'must be an emoji string');
    if (!p.name || typeof p.name.es !== 'string' || !/^(el|la|los|las) \S/.test(p.name.es)) fail('name.es', 'must start with an article (el/la/los/las)');
    if (typeof p.name.en !== 'string' || !p.name.en.trim()) fail('name.en', 'must be a non-empty string');
    if (typeof p.cost !== 'number' || p.cost < 1 || p.cost !== Math.floor(p.cost)) fail('cost', 'must be a whole number of stars >= 1');
    if (typeof p.builder !== 'string' || !p.builder) fail('builder', 'must be a builder key string');
    if (!Array.isArray(p.biomes) || !p.biomes.length) fail('biomes', 'must be a non-empty array of biome ids');
    p.biomes.forEach(function (b, i) {
      if (!SA.data.get('biomes', b)) fail('biomes[' + i + ']', 'unknown biome ' + JSON.stringify(b));
    });
    if (typeof p.radius !== 'number' || !isFinite(p.radius) || p.radius <= 0 || p.radius > 6) fail('radius', 'must be a number in (0, 6]');
    if (WHERE.indexOf(p.where) < 0) fail('where', 'must be one of ' + WHERE.join(', '));
    if (typeof p.solid !== 'boolean') fail('solid', 'must be true (blocks the walking player) or false (walk through)');
    if (p.mission !== undefined && p.mission !== true) fail('mission', 'must be true when present');
    if (p.height !== undefined && (!p.solid || typeof p.height !== 'number' || !isFinite(p.height) || p.height <= 0 || p.height > 3)) {
      fail('height', 'only a solid prop may have a height, a number in (0, 3]');
    }
    validateOccluder(p);
  }

  function prop(id, icon, es, en, cost, builder, biomes, where, radius, solid) {
    return { id: id, icon: icon, name: { es: es, en: en }, cost: cost, builder: builder, biomes: biomes, where: where, radius: radius, solid: solid };
  }

  var both = ['bosque', 'selva'];
  var props = [
    prop('flores', '🌼', 'las flores', 'flowers', 1, 'flowers', both, 'land', 1.2, false),
    prop('arbol', '🌳', 'el árbol', 'tree', 2, 'tree', both, 'land', 1.5, true),
    prop('charca', '💧', 'la charca', 'pond', 3, 'pond', both, 'land', 2.4, true),
    prop('sombrilla', '⛱️', 'la sombrilla', 'umbrella', 2, 'umbrella', ['desierto'], 'land', 0.9, true),   // AS-0332: also the shade Mission 5 puts by the camel
    prop('puente', '🌉', 'el puente', 'bridge', 3, 'bridge', ['bosque'], 'shore', 2.2, false),   // walkable (SA.surfaces, AS-0158): never a solid blocker
    // AS-0346: Mission 8's hidden hollow tree with the mice's strawberry pantry (builder in game/render/hollow-tree.js). Walk-in: not solid.
    prop('arbolhueco', '🌳', 'el árbol hueco', 'hollow tree', 1, 'hollowtree', ['bosque'], 'land', 2.4, false)
  ];
  props.forEach(function (p) { if (p.id === 'arbolhueco') p.mission = true; });
  // AS-0709: what the photo line of sight sees of a solid prop (builders in game/render/props.js: the tree's crown tops out at 4.5, the umbrella at 2.65).
  var OCC = { arbol: { kind: 'tree', height: 4.5 }, charca: { kind: 'none' }, sombrilla: { kind: 'canopy', height: 2.65 } };
  props.forEach(function (p) { if (OCC[p.id]) p.occluder = OCC[p.id]; });

  SA.data.defineKind('props', validateProp);
  SA.data.register('props', props);
  SA.data.register('vocab', props.map(function (p) {
    return { id: 'prop:' + p.id, key: 'prop:' + p.id, es: p.name.es, clip: null };
  }));
})(typeof window !== 'undefined' ? window : globalThis);
