import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const load = () => loadGame(['game/sa.js', 'game/debug.js']).debug;

test('parseAt reads #at=x,z (negatives, decimals, other params)', () => {
  const D = load();
  assert.deepEqual({ ...D.parseAt('#at=10.4,9.2') }, { x: 10.4, z: 9.2 });
  assert.deepEqual({ ...D.parseAt('at=-5.6,-22.9') }, { x: -5.6, z: -22.9 });
  assert.deepEqual({ ...D.parseAt('#q=1&at=3,-4&r=2') }, { x: 3, z: -4 });
});

test('parseAt ignores malformed or missing input', () => {
  const D = load();
  for (const bad of [undefined, null, 42, '', '#', '#at=', '#at=1', '#at=a,b', '#at=1,2,3x', '#at=1;2', '#at=1e999,2', '#flat=1,2', '#at=NaN,1'])
    assert.equal(D.parseAt(bad), null, String(bad));
});

test('parseOpen maps #open=<board> to a board id and ignores unknown or missing values (AS-0600)', () => {
  const D = load();
  for (const id of ['grownup', 'missions', 'badges', 'friends', 'photos', 'seen', 'wardrobe']) assert.equal(D.parseOpen('#open=' + id), id);
  assert.equal(D.parseOpen('open=grownup'), 'grownup');
  assert.equal(D.parseOpen('#at=1,2&open=friends'), 'friends');
  assert.equal(D.parseOpen('#open=grownup&at=1,2'), 'grownup');
  for (const bad of [undefined, null, 7, '', '#', '#open=', '#open=nope', '#open=Grownup', '#open=grownup2', '#open=grownup;x', '#reopen=grownup', '#open=__proto__'])
    assert.equal(D.parseOpen(bad), null, String(bad));
});

test('#open=name is an accepted id, alone or combined, and nameAnimal picks the first non-story animal (AS-0618)', () => {
  const D = load();
  assert.ok(D.boards.includes('name'));
  assert.equal(D.parseOpen('#open=name'), 'name');
  assert.equal(D.parseOpen('#at=1,2&open=name'), 'name');
  assert.equal(D.parseOpen('#open=name&at=1,2'), 'name');
  for (const bad of ['#open=names', '#open=Name', '#open=name2', '#open=na me', '#open=&name', '#name', '#open=name;x'])
    assert.equal(D.parseOpen(bad), null, bad);
  const seen = [];
  assert.equal(D.applyOpen('#at=1,2&open=name', (id) => { seen.push(id); return true; }), true);
  assert.deepEqual(seen, ['name']);
  assert.equal(D.nameAnimal([{ id: 'piglet', story: true }, null, { id: '' }, { id: 'llama' }, { id: 'goat' }]), 'llama');
  for (const bad of [undefined, null, 'x', [], [{ id: 'p', story: true }], [{ id: 7 }]]) assert.equal(D.nameAnimal(bad), null, String(bad));
});

test('applyOpen calls the opener only for a known board and never throws (AS-0600)', () => {
  const D = load();
  const seen = [];
  assert.equal(D.applyOpen('#open=grownup', (id) => { seen.push(id); return true; }), true);
  assert.equal(D.applyOpen('#open=nope', (id) => { seen.push(id); return true; }), false);
  assert.equal(D.applyOpen('', (id) => { seen.push(id); return true; }), false);
  assert.equal(D.applyOpen('#open=seen', () => false), false);
  assert.equal(D.applyOpen('#open=seen', () => { throw new Error('boom'); }), false);
  assert.equal(D.applyOpen('#open=seen', null), false);
  assert.deepEqual(seen, ['grownup']);
});

test('teleport does nothing without a handler or with bad numbers', () => {
  const D = load();
  assert.equal(D.teleport(1, 2), false);
  assert.equal(D.applyHash('#at=1,2'), false);
  const calls = [];
  D.setHandler((x, z) => calls.push([x, z]));
  assert.equal(D.teleport(NaN, 2), false);
  assert.equal(D.teleport('1', 2), false);
  assert.equal(D.applyHash('#at=x,y'), false);
  assert.equal(D.applyHash(''), false);
  assert.deepEqual(calls, []);
  assert.equal(D.applyHash('#at=10.4,9.2'), true);
  assert.equal(D.teleport(-3, 4), true);
  assert.deepEqual(calls, [[10.4, 9.2], [-3, 4]]);
});
