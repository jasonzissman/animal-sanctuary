/* Items: registers kind "items" (SA.data) plus a vocab entry "item:<id>" for each. Pure data; no THREE, no DOM.
 * Load after game/data/vocab.js and game/data/foods.js. Used by game/inventory.js.
 *
 * Item shape (JSON-serialisable):
 *   id         lowercase ASCII key; food items reuse the id from game/data/foods.js
 *   name       { es: 'la cámara' (article + accents), en: 'camera' }
 *   gender     'm' | 'f' (must agree with the article in name.es)
 *   icon       emoji shown on the hotbar
 *   kind       'tool' (starting kit, used on animals), 'habitat' (AS-0448: a building item, always on the hotbar, never saved; its id is a
 *              prop id from game/data/props.js: armed, a ground tap places it through SA.sandbox), 'food' (fed to animals) or 'find' (collected while exploring)
 *   stackable  true: you can hold many (count); false: you hold at most one
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  var fail = SA.data.fail;

  var KINDS = ['tool', 'habitat', 'food', 'find'];

  function validateItem(it) {
    if (!/^[a-z]+$/.test(it.id)) fail('id', 'must be lowercase ASCII letters');
    if (!it.name || typeof it.name.es !== 'string' || !/^(el|la|los|las) \S/.test(it.name.es)) fail('name.es', 'must start with an article (el/la/los/las)');
    if (typeof it.name.en !== 'string' || !it.name.en.trim()) fail('name.en', 'must be a non-empty string');
    if (it.gender !== 'm' && it.gender !== 'f') fail('gender', 'must be "m" or "f"');
    if ((it.gender === 'm') !== /^(el|los) /.test(it.name.es)) fail('gender', 'must agree with the article in name.es');
    if (typeof it.icon !== 'string' || !it.icon) fail('icon', 'must be an emoji string');
    if (KINDS.indexOf(it.kind) < 0) fail('kind', 'must be one of ' + KINDS.join(', '));
    if (typeof it.stackable !== 'boolean') fail('stackable', 'must be true or false');
    if ((it.kind === 'tool' || it.kind === 'habitat') && it.stackable) fail('stackable', 'tools and habitat items are not stackable');
    if (it.kind === 'food' && !SA.data.get('foods', it.id)) fail('id', 'food items must reuse a foods.js id');
  }

  function item(id, icon, es, en, gender, kind, stackable) {
    return { id: id, icon: icon, name: { es: es, en: en }, gender: gender, kind: kind, stackable: stackable };
  }

  var items = [
    item('camara', '📷', 'la cámara', 'camera', 'f', 'tool', false),
    item('cepillo', '🪮', 'el cepillo', 'brush', 'm', 'tool', false),
    item('botella', '🫗', 'la botella de agua', 'water bottle', 'f', 'tool', false),   // AS-0455: gives water only (no washing)
    // AS-0459: las pinzas (f, plural) replace la venda. 🥢 is a placeholder icon until the tweezers icon is drawn (never 🌵 or 🪡).
    item('pinzas', '🥢', 'las pinzas', 'tweezers', 'f', 'tool', false),
    // AS-0448: habitat building on the hotbar (ids and names match game/data/props.js; the star cost comes from the prop). Never in the save.
    item('arbol', '🌳', 'el árbol', 'tree', 'm', 'habitat', false),
    item('flores', '🌼', 'las flores', 'flowers', 'f', 'habitat', false),
    item('charca', '💧', 'la charca', 'pond', 'f', 'habitat', false),
    item('puente', '🌉', 'el puente', 'bridge', 'm', 'habitat', false),
    item('fresa', '🍓', 'la fresa', 'strawberry', 'f', 'food', true),
    item('espina', '🌵', 'la espina', 'thorn', 'f', 'find', true),      // pulled out of a paw (action quitarespina)
    item('pluma', '🪶', 'la pluma', 'feather', 'f', 'find', false),     // AS-0336: the feather Mission 6 finds near the mountain trail
    item('bellota', '🌰', 'la bellota', 'acorn', 'f', 'find', false),   // AS-0348: the shiny acorn the mouse family gives back in Mission 8
    // AS-0351: what Mission 9 gathers near the build spot before building the rabbit home (mission-only pickups, kept in the bag)
    item('palo', '🪵', 'el palo', 'stick', 'm', 'find', true),
    item('hoja', '🍃', 'la hoja', 'leaf', 'f', 'find', true),
    item('hierba', '🌾', 'la hierba', 'soft grass', 'f', 'find', true),
    // AS-0450: the shade Mission 5 carries to the camel; on the hotbar only while carried (the carry step adds it, the deliver drops it)
    item('sombrilla', '⛱️', 'la sombrilla', 'umbrella', 'f', 'find', false),
    item('carta', '✉️', 'la carta', 'letter', 'f', 'find', false)    // AS-0364: the scientist's letter Mission 11 carries to the lookout tower
  ];

  SA.data.defineKind('items', validateItem);
  SA.data.register('items', items);
  SA.data.register('vocab', items.map(function (it) {
    return { id: 'item:' + it.id, key: 'item:' + it.id, es: it.name.es, clip: null };
  }));
})(typeof window !== 'undefined' ? window : globalThis);
