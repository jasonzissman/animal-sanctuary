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
