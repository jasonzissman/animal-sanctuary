import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

// AS-0287: while an encounter helps one herd instance, a species id resolves to it.
test('instances.pin makes a species id resolve to the helped instance until unpinned', () => {
  const SA = loadGame(['game/sa.js', 'game/render/instances.js']);
  const I = SA.render.instances;
  const mk = (name, x) => ({ name, visible: true, position: { x, z: 0 }, userData: { animalId: 'conejo', instanceId: name } });
  const animals = { children: [mk('conejo#0', 0), mk('conejo#1', 50)] };
  I.setNear(1, 0);
  assert.equal(I.get(animals, 'conejo').name, 'conejo#0', 'nearest by default');
  I.pin('conejo', 'conejo#1');
  assert.equal(I.get(animals, 'conejo').name, 'conejo#1', 'pinned beats distance');
  assert.equal(I.get(animals, 'conejo#0').name, 'conejo#0', 'an instance key is always exact');
  I.unpin('conejo');
  assert.equal(I.get(animals, 'conejo').name, 'conejo#0');
  I.pin('conejo', 'conejo#1');
  I.reset();
  assert.equal(I.get(animals, 'conejo').name, 'conejo#0', 'reset forgets pins');
});

// AS-0479: task ring and care-fx follow the pinned herd instance (SA.picking.pinnedInstance()).
test('instances.forTask uses the picking pin when set, else the nearest instance', () => {
  const SA = loadGame(['game/sa.js', 'game/render/instances.js']);
  const I = SA.render.instances;
  const mk = (name, animalId, x) => ({ name, visible: true, position: { x, z: 0 }, userData: { animalId, instanceId: name } });
  const animals = { children: [mk('conejo#0', 'conejo', 0), mk('conejo#1', 'conejo', 50), mk('gato#0', 'gato', 51)] };
  I.setNear(1, 0);
  SA.picking = { pinnedInstance: () => null };
  assert.equal(I.forTask(animals, 'conejo').name, 'conejo#0', 'no pin: nearest, as inst.get');
  SA.picking = { pinnedInstance: () => 'conejo#1' };
  assert.equal(I.forTask(animals, 'conejo').name, 'conejo#1', 'pinned beats the nearest herd mate');
  assert.equal(I.forTask(animals, 'conejo#0').name, 'conejo#0', 'an instance key of another instance is still exact');
  assert.equal(I.forTask(animals, 'gato').name, 'gato#0', 'a pin of another species is ignored');
  SA.picking = { pinnedInstance: () => 'conejo#9' };
  assert.equal(I.forTask(animals, 'conejo').name, 'conejo#0', 'a pin that no longer exists falls back to nearest');
  delete SA.picking;
  assert.equal(I.forTask(animals, 'conejo').name, 'conejo#0', 'no picking module: nearest');
});
