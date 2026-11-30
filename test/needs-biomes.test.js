import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js',
  'game/data/vocab.js', 'game/data/foods.js', 'game/data/items.js', 'game/data/actions.js', 'game/data/care.js', 'game/data/needs.js'];

const need = (SA, id, extra) => {
  const sed = SA.data.get('needs', 'sed');
  return { ...JSON.parse(JSON.stringify(sed)), id, ...extra };
};

test('AS-0579: the shipped need "sed" and care task "darbeber" list the same biomes', () => {
  const SA = loadGame(FILES);
  const sed = SA.data.get('needs', 'sed');
  const task = SA.data.get('careTasks', sed.care);
  assert.ok(task.biomes && task.biomes.length, 'darbeber is biome-limited');
  assert.deepEqual([...sed.biomes].sort(), [...task.biomes].sort());
});

test('AS-0579: a need with the same biomes as its care task (any order) is accepted', () => {
  const SA = loadGame(FILES);
  SA.data.register('needs', [need(SA, 'sedb', { biomes: ['selva', 'desierto'] })]);
  assert.ok(SA.data.get('needs', 'sedb'));
});

test('AS-0579: a need whose biomes differ from its care task is rejected with a clear error', () => {
  const SA = loadGame(FILES);
  assert.throws(() => SA.data.register('needs', [need(SA, 'sedc', { biomes: ['desierto'] })]),
    (e) => /kind "needs", id "sedc"/.test(e.message) && /biomes/.test(e.message) && /darbeber/.test(e.message) && /selva/.test(e.message));
  assert.throws(() => SA.data.register('needs', [need(SA, 'sedd', { biomes: undefined })]), /darbeber/);
  assert.equal(SA.data.get('needs', 'sedc'), null);
});

test('AS-0579: a need may carry biomes when its care task has none (the need is only narrower)', () => {
  const SA = loadGame(FILES);
  const hambre = JSON.parse(JSON.stringify(SA.data.get('needs', 'hambre')));
  SA.data.register('needs', [{ ...hambre, id: 'hambreb', biomes: ['desierto'] }]);
  assert.ok(SA.data.get('needs', 'hambreb'));
});

test('AS-0579: the mismatch is caught from the care task side too', () => {
  const SA = loadGame(FILES);
  const task = JSON.parse(JSON.stringify(SA.data.get('careTasks', 'darbeber')));
  SA.data.register('careTasks', [{ ...task, id: 'darbeberb', biomes: ['desierto'] }]);
  assert.throws(() => SA.data.register('needs', [need(SA, 'sede', { care: 'darbeberb' })]), /darbeberb/);
});
