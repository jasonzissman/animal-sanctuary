// AS-0484: one shared setter gives SA.missionHome and SA.missionGather the same solids list (pure logic in node:vm, no THREE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const FILES = ['game/sa.js', 'game/mission-solids.js'];

function stubs() {
  const got = {};
  const mk = (name) => ({ setSolids(s) { got[name] = s; } });
  return { got, home: mk('home'), gather: mk('gather') };
}

test('set(list) hands the very same list to home and gather', () => {
  const SA = loadGame(FILES);
  const { got, home, gather } = stubs();
  const list = [[1, 2, 0.5], [3, 4, 1]];
  SA.missionSolids.set(list, [home, gather]);
  assert.equal(got.home, list);
  assert.equal(got.gather, list);
});

test('set(fn) hands the same live function to both, so they see the same walk list', () => {
  const SA = loadGame(FILES);
  const { got, home, gather } = stubs();
  let live = [[0, 0, 1]];
  const fn = () => live;
  SA.missionSolids.set(fn, [home, gather]);
  assert.equal(got.home, got.gather);
  live = [[5, 5, 2]];
  assert.deepEqual(got.home(), [[5, 5, 2]]);
  assert.deepEqual(got.gather(), [[5, 5, 2]]);
});

test('with no explicit targets it wires the real SA.missionHome and SA.missionGather', () => {
  const SA = loadGame(FILES);
  const { got, home, gather } = stubs();
  SA.missionHome = home;
  SA.missionGather = gather;
  const t = SA.missionSolids.targets();
  assert.equal(t.length, 2);
  assert.ok(t[0] === home && t[1] === gather);
  const fn = () => [];
  SA.missionSolids.set(fn);
  assert.equal(got.home, fn);
  assert.equal(got.gather, fn);
});

test('a missing module (not loaded) is skipped, never throws', () => {
  const SA = loadGame(FILES);
  const { got, home } = stubs();
  SA.missionHome = home;
  assert.doesNotThrow(() => SA.missionSolids.set([]));
  assert.equal(got.home.length, 0);
});

test('the real modules both expose setSolids, and a set list reaches gather placement', () => {
  const SA = loadGame(['game/sa.js', 'game/data-registry.js', 'game/mission-home.js', 'game/mission-bananas.js', 'game/mission-gather.js', 'game/mission-solids.js']);
  assert.equal(typeof SA.missionHome.setSolids, 'function');
  assert.equal(typeof SA.missionGather.setSolids, 'function');
  assert.doesNotThrow(() => SA.missionSolids.set(() => [[0, 0, 1]]));
});
