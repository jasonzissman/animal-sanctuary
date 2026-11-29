/* Encounter needs: registers kind "needs" (SA.data). Pure data + validator; no THREE, no DOM.
 * Load after game/data/actions.js, game/data/care.js and game/data/vocab.js. Used by game/encounters.js (AS-0179).
 *
 * A need is a small help an animal asks for as you pass. It reuses an existing care task/action; nothing here is per animal.
 *   id       lowercase ASCII key
 *   care     id of the care task (game/data/care.js) that fixes it; its action is the tool/verb
 *   icon     emoji floating over the animal while it waits
 *   hint     spoken after the animal's own vocab key ('animal:pato'): { m, f } vocab keys of the predicate agreeing with the
 *            animal's gender (the same key twice when it does not change). "el pato" + "tiene hambre" = "el pato tiene hambre"
 *   word     optional badge word the rescue log records as `need` ('thorn', 'hungry', 'tangled', 'scared', 'drink'; game/data/badges.js); default the id
 *   part     optional part key the animal must have (the wing for a tangled leaf)
 *   biomes   optional [biome id]: only animals living in one of these (warm or dry) biomes can have the need (thirst)
 *   help     { icon, why, key } (AS-0540, the bubble near the animal, SA.needHelp): `why` = vocab key of what is wrong ("Tiene hambre"),
 *            `key` = vocab key of how to help ("Dale comida"), `icon` = the food/tool/gesture (an emoji or a drawn "icon:..." token).
 *            Required on every need, so a new need always explains itself. Each line is at most ~4 Spanish words.
 *   eats     optional true: only animals whose diet has a food (a carnivore is never "hungry")
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  var fail = SA.data.fail;

  function validateNeed(n) {
    if (!/^[a-z]+$/.test(n.id)) fail('id', 'must be lowercase ASCII letters');
    if (!SA.data.get('careTasks', n.care)) fail('care', 'unknown care task ' + JSON.stringify(n.care));
    if (typeof n.icon !== 'string' || !n.icon) fail('icon', 'must be an emoji string');
    if (!n.hint || ['m', 'f'].some(function (g) { return !SA.vocab.get(n.hint[g]); })) fail('hint', 'needs vocab keys { m, f }');
    if (!n.help || typeof n.help.icon !== 'string' || !n.help.icon || !SA.vocab.get(n.help.key) || !SA.vocab.get(n.help.why)) fail('help', 'needs { icon, why, key } with known vocab keys');
    if (n.word !== undefined && !/^[a-z][a-z0-9-]*$/.test(n.word)) fail('word', 'must be a lowercase word');
    if (n.part !== undefined && !SA.data.get('parts', n.part)) fail('part', 'unknown part ' + JSON.stringify(n.part));
    if (n.biomes !== undefined && (!Array.isArray(n.biomes) || !n.biomes.length || n.biomes.some(function (b) { return !SA.data.get('biomes', b); }))) fail('biomes', 'must be a non-empty array of known biome ids');
    if (n.eats !== undefined && n.eats !== true) fail('eats', 'must be true when present');
  }

  SA.data.defineKind('needs', validateNeed);
  SA.data.register('needs', [
    { id: 'hambre', word: 'hungry', care: 'alimentar', icon: '🍓', eats: true, hint: { m: 'phrase:tienehambre', f: 'phrase:tienehambre' },
      help: { icon: '🍓', why: 'phrase:ayuda-hambre', key: 'phrase:ayuda-comida' } },
    { id: 'espina', word: 'thorn', care: 'quitarespina', icon: 'icon:pinzas', part: 'patas', hint: { m: 'phrase:tieneespina', f: 'phrase:tieneespina' },
      help: { icon: 'icon:pinzas', why: 'phrase:ayuda-espina', key: 'phrase:ayuda-pinzas' } },
    { id: 'hoja', word: 'tangled', care: 'desenredar', icon: '🍃', part: 'alas', hint: { m: 'phrase:tienehoja', f: 'phrase:tienehoja' },
      help: { icon: '🍃', why: 'phrase:ayuda-hoja', key: 'phrase:ayuda-quitahoja' } },
    // 💧 only ever means thirst. Warm or dry places: the desert and the jungle.
    { id: 'sed', word: 'drink', care: 'darbeber', icon: '💧', part: 'cabeza', biomes: ['desierto', 'selva'], hint: { m: 'phrase:tienesed', f: 'phrase:tienesed' },
      help: { icon: 'icon:botella', why: 'phrase:ayuda-sed', key: 'phrase:ayuda-agua' } },
    { id: 'susto', word: 'scared', care: 'acariciar', icon: '😨', part: 'barriga', hint: { m: 'phrase:asustadom', f: 'phrase:asustadaf' },
      help: { icon: '✋', why: 'phrase:ayuda-miedo', key: 'phrase:ayuda-barriga' } }
  ]);
})(typeof window !== 'undefined' ? window : globalThis);
