/* SA.avatar (AS-0430, slice 1 of AS-0144): the pure core of the character customizer. No THREE, no DOM.
 * An avatar is a small plain object of option ids (see game/data/avatar-options.js, kind "avatar"):
 *   { v: 1, gender, skin, hairStyle, hairColor, topStyle, topColor, bottomStyle, bottomColor, shoes, accessory }
 * `v` is the avatar format version: normalize() upgrades older or partial objects (and fills anything missing or unknown with the
 * default look), so a save written by an older game, or a corrupt one, still gives a valid avatar.
 *   SA.avatar.defaults()               the default look (what the game always showed before customizing)
 *   SA.avatar.normalize(raw)           a valid avatar from anything (null, junk, old shape); never throws, never mutates raw
 *   SA.avatar.apply(avatar, cat, id)   a NEW valid avatar with that one choice changed; an unknown category or option changes nothing
 *   SA.avatar.colors(avatar)           { skin, hair, top, bottom, shoes } as 0xRRGGBB numbers, for the renderer
 *   SA.avatar.phrase(avatar, cat)      { es, keys } the Spanish phrase for the choice ("camisa roja") and the vocab keys to say it in order
 *   SA.avatar.style(avatar)            { gender, hair, top, bottom, shoes: 'sneaker'|'boot', accessory }: which model parts to show (render/avatar-styles.js)
 *   SA.avatar.categories()            category ids in picker order; SA.avatar.options(cat) its options
 * Load after game/data/avatar-options.js and before game/save.js (the save runs every avatar through normalize()).
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  var VERSION = 1;
  var COLOR_OF = { hairColor: 'hairStyle', topColor: 'topStyle', bottomColor: 'bottomStyle' };   // colour category -> the style it agrees with
  var FORM = { m: { sg: 0, pl: 1 }, f: { sg: 2, pl: 3 } };
  var order = SA.data.all('avatar').map(function (c) { return c.id; });

  function category(cat) { return typeof cat === 'string' ? SA.data.get('avatar', cat) : null; }
  function option(cat, id) {
    var c = category(cat);
    if (!c || typeof id !== 'string') return null;
    for (var i = 0; i < c.options.length; i++) if (c.options[i].id === id) return c.options[i];
    return null;
  }

  function defaults() {
    var out = { v: VERSION };
    order.forEach(function (id) { out[id] = category(id)['default']; });
    return out;
  }

  function normalize(raw) {
    var out = defaults();
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    order.forEach(function (id) { if (option(id, raw[id])) out[id] = raw[id]; });
    return out;
  }

  function apply(avatar, cat, id) {
    var out = normalize(avatar);
    if (option(cat, id)) out[cat] = id;
    return out;
  }

  function colors(avatar) {
    var a = normalize(avatar);
    function hex(cat) { return option(cat, a[cat]).hex; }
    return { skin: hex('skin'), hair: hex('hairColor'), top: hex('topColor'), bottom: hex('bottomColor'), shoes: hex('shoes') };
  }

  function phrase(avatar, cat) {
    var a = normalize(avatar), o = option(cat, a[cat]);
    if (!o) return null;
    var styleCat = COLOR_OF[cat];
    if (!styleCat) return { es: o.es, keys: [o.key] };
    var noun = option(styleCat, a[styleCat]).noun;   // "camisa" + "roja": the adjective agrees with the garment's gender and number
    var word = o.forms[FORM[noun.g][noun.n]];
    return { es: noun.es + ' ' + word, keys: [noun.key, 'adj:' + word] };
  }

  // The model's shape choices (AS-0432), for the renderer: { gender, hair, top, bottom, shoes, accessory }. The ids are the data's own
  // (hair: short|long|curly|ponytail|braids|buzz, top: camisa|camiseta|sudadera, bottom: shorts|trousers|skirt, accessory: nada|sombrero|gafas);
  // shoes is the option's `shape` ('sneaker' | 'boot'), because the shoe colours are painted separately (colors()).
  function style(avatar) {
    var a = normalize(avatar);
    return { gender: a.gender, hair: a.hairStyle, top: a.topStyle, bottom: a.bottomStyle, shoes: option('shoes', a.shoes).shape, accessory: a.accessory };
  }

  SA.avatar = {
    VERSION: VERSION,
    style: style,
    defaults: defaults,
    normalize: normalize,
    apply: apply,
    colors: colors,
    phrase: phrase,
    categories: function () { return order.slice(); },
    options: function (cat) { var c = category(cat); return c ? c.options.slice() : []; }
  };
})(typeof window !== 'undefined' ? window : globalThis);
