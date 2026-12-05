/* Care tasks: registers kind "careTasks" (SA.data). Pure data + validator; no THREE.
 *
 * Task shape (JSON-serialisable):
 *   id, kind    'beber' (tap the head with the bottle: a drink), 'cepillar' (brush
 *               el pelo), 'acariciar' (rub la barriga with empty hands), 'desenredar' (tug a stuck leaf off a wing), 'espina' (pull a thorn out of a paw) or 'alimentar' (feed with counts; has its own
 *               fields, see the entry below, and needs game/data/foods.js)
 *   action      id from game/data/actions.js: the tool (item) and verb that do it; parts must be ones the action works on;
 *               the prompt starts with the action's imperative ("Quita la espina de las patas", "Cepilla el pelo")
 *   parts       part keys the task may pick (the animal must actually have one of them)
 *   prompt      short Spanish prompt; "{part}" becomes the part's label with its article ("las patas")
 *   voice       (not 'alimentar') vocab key of the prompt's words before "{part}" ('phrase:cuida-cepilla'); the task is spoken as voice + 'part:<key>' (AS-0649)
 *   rubs        rubs/taps on the part needed to finish
 *   goalIcon    optional emoji at the full end of the multi-tap progress bar on the care card (AS-0694; a feed task shows its food instead)
 *   spotsPerRub spots drawn per rub (each rub clears this many)
 *   chance      0..1 probability that a care task follows a correct Scout & Spot pick
 *   biomes      optional [biome id]: only animals living in one of these biomes are offered the task (AS-0458); absent = every animal
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  var fail = SA.data.fail;

  var KINDS = ['beber', 'cepillar', 'acariciar', 'desenredar', 'espina', 'alimentar'];

  function validateCareTask(t) {
    if (KINDS.indexOf(t.kind) < 0) fail('kind', 'must be one of ' + KINDS.join(', ') + ' (got ' + JSON.stringify(t.kind) + ')');
    if (typeof t.chance !== 'number' || t.chance < 0 || t.chance > 1) fail('chance', 'must be a number from 0 to 1');
    var action = SA.data.get('actions', t.action);
    if (!action) fail('action', 'unknown action ' + JSON.stringify(t.action) + ' (see game/data/actions.js)');
    if (t.biomes !== undefined && (!Array.isArray(t.biomes) || !t.biomes.length || t.biomes.some(function (b) { return !SA.data.get('biomes', b); }))) {
      fail('biomes', 'must be a non-empty array of known biome ids');
    }
    if (t.kind === 'alimentar') {
      if (action.item !== 'food') fail('action', 'a feed task needs the "food" action');
      return validateFeed(t);
    }
    if (action.item === 'food') fail('action', 'only a feed task uses the "food" action');
    if (!Array.isArray(t.parts) || !t.parts.length) fail('parts', 'must be a non-empty array of part keys');
    t.parts.forEach(function (k, i) {
      if (!SA.data.get('parts', k)) fail('parts[' + i + ']', 'unknown part ' + JSON.stringify(k));
      if (action.parts.indexOf(k) < 0) fail('parts[' + i + ']', 'action ' + action.id + ' does not work on ' + k);
    });
    if (typeof t.prompt !== 'string' || t.prompt.indexOf('{part}') < 0) fail('prompt', 'must contain "{part}"');
    if (t.prompt.indexOf(action.verb.imperative + ' ') !== 0) fail('prompt', 'must start with the action verb "' + action.verb.imperative + '"');
    // AS-0649: `voice` = the vocab key of the prompt's words before "{part}" (the task is spoken as voice + the part's key, never raw text).
    var vo = typeof t.voice === 'string' ? SA.data.get('vocab', t.voice) : null;
    if (!vo) fail('voice', 'is required: the "phrase:" vocab key of ' + JSON.stringify(t.prompt.split('{part}')[0].trim()) + ' (game/data/vocab.js)');
    if (vo.es !== t.prompt.split('{part}')[0].trim()) fail('voice', 'speaks ' + JSON.stringify(vo.es) + ' but the prompt starts ' + JSON.stringify(t.prompt.split('{part}')[0].trim()));
    if (!Number.isInteger(t.rubs) || t.rubs < 1 || t.rubs > 10) fail('rubs', 'must be an integer from 1 to 10');
    if (t.kind === 'beber' && t.rubs !== 1) fail('rubs', 'a drink task is one tap on the part (rubs must be 1)');
    if (t.goalIcon !== undefined && (typeof t.goalIcon !== 'string' || !t.goalIcon)) fail('goalIcon', 'must be a non-empty emoji string');
    if (!Number.isInteger(t.spotsPerRub) || t.spotsPerRub < 1 || t.spotsPerRub > 4) fail('spotsPerRub', 'must be an integer from 1 to 4');
  }

  function validateFeed(t) {
    ['{count}', '{food}', '{animal}'].forEach(function (k) {
      if (typeof t.prompt !== 'string' || t.prompt.indexOf(k) < 0) fail('prompt', 'must contain "' + k + '"');
    });
    if (t.prompt.indexOf('{count} {food}') < 0) fail('prompt', 'must contain "{count} {food}" together');
    ['minCount', 'maxCount', 'easyMax'].forEach(function (f) {
      if (!Number.isInteger(t[f]) || t[f] < 1 || t[f] > 5) fail(f, 'must be an integer from 1 to 5');
    });
    if (t.minCount > t.easyMax || t.easyMax > t.maxCount) fail('easyMax', 'must be between minCount and maxCount');
    if (!Number.isInteger(t.challengeMax) || t.challengeMax < t.maxCount || t.challengeMax > 10) fail('challengeMax', 'must be an integer from maxCount to 10');
    if (!Number.isInteger(t.pairMax) || t.pairMax < t.minCount || t.pairMax > 5) fail('pairMax', 'must be an integer from minCount to 5');
    if (typeof t.pairChance !== 'number' || t.pairChance < 0 || t.pairChance > 1) fail('pairChance', 'must be a number from 0 to 1');
    ['trayMatching', 'trayOther'].forEach(function (f) {
      if (!Number.isInteger(t[f]) || t[f] < 0 || t[f] > 4) fail(f, 'must be an integer from 0 to 4');
    });
  }

  SA.data.defineKind('careTasks', validateCareTask);
  SA.data.register('careTasks', [
    // `action` names the tool action (game/data/actions.js) that does the task: the right item on the right part progresses it.
    // Thirst: la botella on the head gives one drink (a single tap); the need "sed" (game/data/needs.js) starts it.
    { id: 'darbeber', kind: 'beber', action: 'darbeber', prompt: 'Dale agua a {part}', voice: 'phrase:cuida-dale-agua-a', rubs: 1, spotsPerRub: 1, chance: 0.5, goalIcon: '💧',
      parts: ['cabeza'], biomes: ['desierto', 'selva'] },   // the 💧 appears only in warm/dry biomes (same list as the need "sed")
    { id: 'cepillar', kind: 'cepillar', action: 'cepillar', prompt: 'Cepilla {part}', voice: 'phrase:cuida-cepilla', rubs: 3, spotsPerRub: 2, chance: 0.5, goalIcon: '✨',
      parts: ['pelo'] },
    { id: 'acariciar', kind: 'acariciar', action: 'acariciar', prompt: 'Acaricia {part}', voice: 'phrase:cuida-acaricia', rubs: 3, spotsPerRub: 1, chance: 0.5, goalIcon: '💛',
      parts: ['barriga'] },
    // Tangled wing: a leaf is stuck on one of the bird's alas; a few tugs (Space on the wing, empty hands) pull it off.
    { id: 'desenredar', kind: 'desenredar', action: 'desenredar', prompt: 'Quita la hoja de {part}', voice: 'phrase:cuida-quita-la-hoja-de', rubs: 3, spotsPerRub: 1, chance: 0.5, goalIcon: '🐦',
      parts: ['alas'] },
    // Thorn in a paw: the animal limps; two tugs (Space on the paw, empty hands) pull the thorn out.
    { id: 'quitarespina', kind: 'espina', action: 'quitarespina', prompt: 'Quita la espina de {part}', voice: 'phrase:cuida-quita-la-espina-de', rubs: 2, spotsPerRub: 1, chance: 0.5, goalIcon: '🐾',
      parts: ['patas'] },
    // Feed: {count} is a number word (una/un for 1), {food} the plural noun, {animal} "al conejo" / "a la tortuga".
    // minCount..easyMax counts at scaffold level 1, minCount..maxCount from level 2. The tray holds the asked food,
    // trayMatching other foods the animal eats and trayOther foods it does not eat. Challenge level (scaffold 3+) counts
    // minCount..challengeMax, and with chance pairChance asks for two different foods ("dos fresas y una zanahoria"),
    // each minCount..pairMax.
    { id: 'alimentar', kind: 'alimentar', action: 'alimentar', prompt: 'Dale {count} {food} {animal}', chance: 0.5,
      minCount: 1, easyMax: 3, maxCount: 5, challengeMax: 8, pairMax: 4, pairChance: 0.5, trayMatching: 1, trayOther: 2 }
  ]);
})(typeof window !== 'undefined' ? window : globalThis);
