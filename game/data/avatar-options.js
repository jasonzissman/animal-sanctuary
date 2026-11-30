/* Avatar options (AS-0430, slice 1 of the character customizer AS-0144): registers kind "avatar" (SA.data), one item per category,
 * plus the vocab entries (group `avatar`, and `adj:` colour forms that are not there yet) that say each option in Spanish.
 * Pure data; no THREE, no DOM. Load after game/data/vocab.js.
 *
 * Category item: { id, label: { es, key }, options: [option], default: '<option id>' }, id one of
 *   gender, skin, hairStyle, hairColor, topStyle, topColor, bottomStyle, bottomColor, shoes, accessory.
 * Option: { id (unique over all categories), key: 'avatar:<id>' (its vocab key), es (its Spanish phrase),
 *   g: 'm'|'f', n: 'sg'|'pl' (grammatical gender and number of `es`), hex? (a colour, 0xRRGGBB),
 *   noun?: { key, es, g, n } (styles: the noun its colour agrees with, so camisa + rojo = "camisa roja"),
 *   forms?: [m.sg, m.pl, f.sg, f.pl] (colour options: the agreeing adjective, e.g. rojo, rojos, roja, rojas),
 *   icon?: the emoji fallback on the wardrobe button (required for hairStyle, topStyle, bottomStyle, shoes and accessory); the wardrobe normally shows a rendered picture instead (AS-0598),
 *   shape?: 'sneaker' | 'boot' (required for shoes: the model's shoe shape; the colour is `hex`) }.
 * Colour categories (hairColor, topColor, bottomColor) are phrased by SA.avatar.phrase() from the matching style's noun.
 * gender is a real character choice (niño / niña), not only a look: the game can use it for how the kid is addressed.
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  var fail = SA.data.fail;
  var IDS = ['gender', 'skin', 'hairStyle', 'hairColor', 'topStyle', 'topColor', 'bottomStyle', 'bottomColor', 'shoes', 'accessory'];
  var COLOR_CATS = { hairColor: true, topColor: true, bottomColor: true };
  var MIN = { gender: 2, skin: 6, hairStyle: 6, hairColor: 4, topStyle: 2, topColor: 4, bottomStyle: 3, bottomColor: 4, shoes: 2, accessory: 3 };
  var usedIds = {};   // option ids are vocab keys, so they are unique across all categories (checked when the data below is built)

  function validNoun(x) { return !!x && typeof x.key === 'string' && /^avatar:\S+$/.test(x.key) && typeof x.es === 'string' && !!x.es && (x.g === 'm' || x.g === 'f') && (x.n === 'sg' || x.n === 'pl'); }

  function validateOption(o, catId) {
    if (!o || typeof o !== 'object' || typeof o.id !== 'string' || !/^[a-z][a-z0-9]*$/.test(o.id)) fail('options', 'every option needs a lowercase alphanumeric id');
    var at = 'options.' + o.id;
    if (o.key !== 'avatar:' + o.id) fail(at + '.key', 'must be "avatar:' + o.id + '"');
    if (typeof o.es !== 'string' || !o.es.trim()) fail(at + '.es', 'must be a non-empty Spanish phrase');
    if (o.g !== 'm' && o.g !== 'f') fail(at + '.g', 'must be "m" or "f"');
    if (o.n !== 'sg' && o.n !== 'pl') fail(at + '.n', 'must be "sg" or "pl"');
    var needsHex = catId === 'skin' || catId === 'shoes' || COLOR_CATS[catId];
    if (o.hex !== undefined || needsHex) {
      if (typeof o.hex !== 'number' || o.hex !== Math.floor(o.hex) || o.hex < 0 || o.hex > 0xffffff) fail(at + '.hex', 'must be a whole number 0..0xffffff');
    }
    if ((/Style$/.test(catId) || catId === 'shoes' || catId === 'accessory') && (typeof o.icon !== 'string' || !o.icon)) fail(at + '.icon', 'needs an emoji icon for its wardrobe button');
    if (catId === 'shoes' && o.shape !== 'sneaker' && o.shape !== 'boot') fail(at + '.shape', 'shoes need a shape: "sneaker" or "boot"');
    if (/Style$/.test(catId) && !validNoun(o.noun)) fail(at + '.noun', 'a style needs a noun { key, es, g, n } for its colour phrase');
    if (COLOR_CATS[catId] && !(Array.isArray(o.forms) && o.forms.length === 4 && o.forms.every(function (w) { return typeof w === 'string' && !!w; }))) {
      fail(at + '.forms', 'a colour needs 4 agreeing forms [m.sg, m.pl, f.sg, f.pl]');
    }
  }

  function validateAvatarCategory(c) {
    if (IDS.indexOf(c.id) < 0) fail('id', 'must be one of ' + IDS.join(', '));
    if (!c.label || typeof c.label.es !== 'string' || typeof c.label.key !== 'string') fail('label', 'must be { es, key }');
    if (!Array.isArray(c.options) || c.options.length < MIN[c.id]) fail('options', 'needs at least ' + MIN[c.id] + ' options');
    var seen = {};
    c.options.forEach(function (o) { validateOption(o, c.id); seen[o.id] = true; });
    if (!seen[c['default']]) fail('default', 'must be the id of one of the options');
  }
  SA.data.defineKind('avatar', validateAvatarCategory);

  var vocab = [], queued = {};
  function say(key, es) {
    if (!queued[key] && !SA.data.get('vocab', key)) { queued[key] = true; vocab.push({ id: key, key: key, es: es, clip: null }); }
  }

  function opt(id, es, g, n, extra) {
    var o = { id: id, key: 'avatar:' + id, es: es, g: g, n: n };
    Object.keys(extra || {}).forEach(function (k) { o[k] = extra[k]; });
    return o;
  }
  function noun(id, es, g, n) { return { key: 'avatar:' + id, es: es, g: g, n: n }; }
  function style(id, es, g, n, nn) { return opt(id, es, g, n, { noun: nn || noun(id, es, g, n) }); }
  function skin(id, es, hex) { return opt(id, es, 'f', 'sg', { hex: hex }); }
  function colour(id, hex, ms, mp, fs, fp) { return opt(id, ms, 'm', 'sg', { hex: hex, forms: [ms, mp, fs, fp] }); }
  function pair(prefix, id, hex, word) {   // a colour option whose id is prefix + id, from a base word with the usual four forms
    var f = { rojo: ['rojo', 'rojos', 'roja', 'rojas'], azul: ['azul', 'azules', 'azul', 'azules'], verde: ['verde', 'verdes', 'verde', 'verdes'],
      amarillo: ['amarillo', 'amarillos', 'amarilla', 'amarillas'], rosa: ['rosa', 'rosas', 'rosa', 'rosas'], naranja: ['naranja', 'naranjas', 'naranja', 'naranjas'],
      blanco: ['blanco', 'blancos', 'blanca', 'blancas'], negro: ['negro', 'negros', 'negra', 'negras'], gris: ['gris', 'grises', 'gris', 'grises'],
      marron: ['marrón', 'marrones', 'marrón', 'marrones'], rubio: ['rubio', 'rubios', 'rubia', 'rubias'],
      pelirrojo: ['pelirrojo', 'pelirrojos', 'pelirroja', 'pelirrojas'] }[word];
    return colour(prefix + id, hex, f[0], f[1], f[2], f[3]);
  }
  var PELO = noun('pelo', 'pelo', 'm', 'sg');
  var hairStyle = function (id, es) { return opt(id, es, 'm', 'sg', { noun: PELO }); };

  var DATA = {
    gender: [opt('boy', 'el niño', 'm', 'sg'), opt('girl', 'la niña', 'f', 'sg')],
    skin: [skin('piel1', 'piel muy clara', 0xfbe0c8), skin('piel2', 'piel clara', 0xf2c9a0), skin('piel3', 'piel dorada', 0xdba974),
      skin('piel4', 'piel canela', 0xb9784a), skin('piel5', 'piel morena', 0x8a5233), skin('piel6', 'piel oscura', 0x5a3422)],
    hairStyle: [hairStyle('short', 'pelo corto'), hairStyle('long', 'pelo largo'), hairStyle('curly', 'pelo rizado'),
      style('ponytail', 'una coleta', 'f', 'sg', noun('coleta', 'coleta', 'f', 'sg')), style('braids', 'trenzas', 'f', 'pl'), hairStyle('buzz', 'pelo rapado')],
    hairColor: [pair('hair', 'negro', 0x1f1a17, 'negro'), pair('hair', 'marron', 0x5a3a22, 'marron'), pair('hair', 'rubio', 0xe0b84a, 'rubio'),
      pair('hair', 'pelirrojo', 0xb5502a, 'pelirrojo'), pair('hair', 'gris', 0x9a9a9a, 'gris'), pair('hair', 'azul', 0x3a6fd8, 'azul')],
    topStyle: [style('camisa', 'camisa', 'f', 'sg'), style('camiseta', 'camiseta', 'f', 'sg'), style('sudadera', 'sudadera', 'f', 'sg')],
    topColor: [pair('top', 'rojo', 0xe8553d, 'rojo'), pair('top', 'azul', 0x3a6fd8, 'azul'), pair('top', 'verde', 0x3fa56b, 'verde'),
      pair('top', 'amarillo', 0xf2c230, 'amarillo'), pair('top', 'rosa', 0xf08bb0, 'rosa'), pair('top', 'naranja', 0xf08a2c, 'naranja'),
      pair('top', 'blanco', 0xf5f0e6, 'blanco'), pair('top', 'negro', 0x2a2a30, 'negro')],
    bottomStyle: [style('shorts', 'pantalones cortos', 'm', 'pl'), style('trousers', 'pantalones', 'm', 'pl'), style('skirt', 'falda', 'f', 'sg')],
    bottomColor: [pair('bottom', 'azul', 0x3a5fa8, 'azul'), pair('bottom', 'negro', 0x2a2a30, 'negro'), pair('bottom', 'rojo', 0xc0392b, 'rojo'),
      pair('bottom', 'verde', 0x3d8a4f, 'verde'), pair('bottom', 'marron', 0x7a5230, 'marron'), pair('bottom', 'gris', 0x8a8a90, 'gris'),
      pair('bottom', 'rosa', 0xe87aa4, 'rosa'), pair('bottom', 'amarillo', 0xe3b82c, 'amarillo')],
    shoes: [opt('zapblancas', 'zapatillas blancas', 'f', 'pl', { hex: 0xf5f0e6, shape: 'sneaker' }), opt('zaprojas', 'zapatillas rojas', 'f', 'pl', { hex: 0xd0453a, shape: 'sneaker' }),
      opt('zapazules', 'zapatillas azules', 'f', 'pl', { hex: 0x3a6fd8, shape: 'sneaker' }), opt('botasmarrones', 'botas marrones', 'f', 'pl', { hex: 0x6a4428, shape: 'boot' }),
      opt('botasnegras', 'botas negras', 'f', 'pl', { hex: 0x2a2a30, shape: 'boot' })],
    accessory: [opt('nada', 'nada', 'm', 'sg'), opt('sombrero', 'un sombrero', 'm', 'sg'), opt('gafas', 'unas gafas', 'f', 'pl')]
  };
  // The default look is the kid the game has always shown (so nothing changes until the player customises).
  var DEFAULT = { gender: 'boy', skin: 'piel2', hairStyle: 'short', hairColor: 'hairmarron', topStyle: 'camisa', topColor: 'toprojo',
    bottomStyle: 'shorts', bottomColor: 'bottomazul', shoes: 'zapblancas', accessory: 'nada' };
  var LABEL = { gender: ['el personaje', 'personaje'], skin: ['la piel', 'piel'], hairStyle: ['el pelo', 'elpelo'], hairColor: ['el color del pelo', 'colorpelo'],
    topStyle: ['la ropa de arriba', 'ropaarriba'], topColor: ['el color de arriba', 'colorarriba'], bottomStyle: ['la ropa de abajo', 'ropaabajo'],
    bottomColor: ['el color de abajo', 'colorabajo'], shoes: ['los zapatos', 'zapatos'], accessory: ['el accesorio', 'accesorio'] };

  var ICON = { short: '🧒', long: '👩', curly: '👩‍🦱', ponytail: '💇‍♀️', braids: '👧', buzz: '🧑‍🦲', camisa: '👔', camiseta: '👕', sudadera: '🧥',
    shorts: '🩳', trousers: '👖', skirt: '👗', zapblancas: '👟', zaprojas: '👟', zapazules: '👟', botasmarrones: '🥾', botasnegras: '🥾',
    nada: '🚫', sombrero: '👒', gafas: '👓' };
  var cats = IDS.map(function (id) {
    DATA[id].forEach(function (o) {
      if (ICON[o.id]) o.icon = ICON[o.id];
      if (usedIds[o.id]) throw new Error('SA.data: kind "avatar", option id "' + o.id + '" is used twice');
      usedIds[o.id] = true;
      if (o.noun) say(o.noun.key, o.noun.es);
      if (o.forms) o.forms.forEach(function (w) { say('adj:' + w, w); });
      say(o.key, o.es);   // (a colour option is spoken in a sentence as its noun + agreeing adjective: SA.avatar.phrase)
    });
    say('avatar:' + LABEL[id][1], LABEL[id][0]);
    return { id: id, label: { es: LABEL[id][0], key: 'avatar:' + LABEL[id][1] }, options: DATA[id], 'default': DEFAULT[id] };
  });
  SA.data.register('avatar', cats);
  SA.data.register('vocab', vocab);
})(typeof window !== 'undefined' ? window : globalThis);
