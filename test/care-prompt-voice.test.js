import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

// AS-0650: every care task prompt (all kinds x parts x animals) and every generated clue is spoken as registered vocab keys,
// and the words heard are the words shown, so nothing falls back to speechSynthesis in normal play.
const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js',
  'game/data/vocab.js', 'game/data/clues.js', 'game/clues.js', 'game/data/clue-levels.js', 'game/clue-levels.js', 'game/save.js',
  'game/data/foods.js', 'game/data/items.js', 'game/data/actions.js', 'game/data/care.js', 'game/care.js'];

const norm = (s) => s.toLowerCase().replace(/[¡!¿?.,]/g, '').replace(/\s+/g, ' ').trim();
const heard = (SA, keys) => norm(keys.map((k) => {
  const v = SA.data.get('vocab', k);
  assert.ok(v && v.es, 'registered vocab key ' + k);
  return v.es;
}).join(' '));

test('every care task prompt resolves to registered keys that speak the shown text (every kind, part and animal)', () => {
  const SA = loadGame(FILES);
  SA.save.reset();
  const animals = SA.data.all('animals');
  const kinds = new Set();
  let n = 0;
  for (const def of SA.data.all('careTasks')) {
    const parts = def.kind === 'alimentar' ? [null] : def.parts;
    for (const part of parts) {
      for (const a of animals) {
        if (part && !a.parts.some((p) => p.part === part)) continue;
        const care = SA.care.create({ rng: SA.clues.makeRng(n + 1), now: () => 1000, level: 3 });
        const task = care.maybeStart(a.id, true, def.kind);
        if (!task || task.kind !== def.kind) continue;
        assert.ok(Array.isArray(task.words) && task.words.length, def.id + ' has words');
        assert.equal(heard(SA, task.words), norm(task.text), def.id + ' on ' + a.id);
        kinds.add(def.kind);
        n++;
      }
    }
  }
  assert.deepEqual([...kinds].sort(), ['acariciar', 'alimentar', 'beber', 'cepillar', 'desenredar', 'espina']);
  assert.ok(n > 20, 'enough tasks checked: ' + n);
});

test('every generated clue has vocabKeys entries that are registered', () => {
  const SA = loadGame(FILES);
  const animals = SA.data.all('animals');
  const clues = [...SA.clues.candidates(animals)];
  for (const level of [1, 2, 3]) clues.push(...SA.clues.leveled(animals, level));
  assert.ok(clues.length > 50);
  for (const c of clues) {
    assert.ok(Array.isArray(c.vocabKeys) && c.vocabKeys.length > 0, 'vocabKeys for ' + c.key);
    c.vocabKeys.forEach((k) => assert.ok(SA.data.get('vocab', k), c.key + ' -> ' + k));
  }
});
