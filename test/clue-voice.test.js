import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

// AS-0649: a clue is spoken as its vocab keys. The words heard must be the words shown (clue.text), so the audio never
// says "cuatro las patas" while the screen shows "cuatro patas".
const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js',
  'game/data/vocab.js', 'game/data/clues.js', 'game/clues.js', 'game/data/clue-levels.js', 'game/clue-levels.js'];

const norm = (s) => s.toLowerCase().replace(/[¡!¿?.,]/g, '').replace(/\s+/g, ' ').trim();

function spoken(SA, clue) {
  return norm(clue.vocabKeys.map((k) => {
    const v = SA.data.get('vocab', k);
    assert.ok(v, 'vocab entry for ' + k);
    return v.es;
  }).join(' '));
}

test('every clue speaks exactly the text it shows (single-fact and multi-trait levels)', () => {
  const SA = loadGame(FILES);
  const animals = SA.data.all('animals');
  const clues = [...SA.clues.candidates(animals)];
  for (const level of [2, 3]) clues.push(...SA.clues.leveled(animals, level));
  assert.ok(clues.length > 50, 'enough clues to be meaningful');
  for (const c of clues) assert.equal(spoken(SA, c), norm(c.text), c.key);
});

test('bare part keys drop the article: "cuatro patas", "con orejas largas"', () => {
  const SA = loadGame(FILES);
  assert.equal(SA.data.get('vocab', 'partbare:patas').es, 'patas');
  assert.equal(SA.data.get('vocab', 'partbare:caparazon').es, 'caparazón');
  assert.equal(SA.data.get('vocab', 'part:patas').es, 'las patas');
  const adj = SA.clues.candidates(SA.data.all('animals')).find((c) => c.type === 'partAdjective');
  assert.ok(adj.vocabKeys.includes('partbare:' + adj.key.split(':')[1]), adj.key);
  const count = SA.clues.leveled(SA.data.all('animals'), 3).find((c) => /cuatro patas/.test(c.text));
  assert.ok(count.vocabKeys.includes('partbare:patas') && !count.vocabKeys.includes('part:patas'));
});
