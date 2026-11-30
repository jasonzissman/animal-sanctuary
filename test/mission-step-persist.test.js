// AS-0506: a multi-count step's progress (collect n/total) is saved as missions.have and restored after a reload; it is cleared when the step
// completes, the mission is abandoned or restarted; old saves without the field load fine; stargaze (Mission 12) keeps saving its own count.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';
import { seededRng } from './helpers/rng.js';

const FILES = ['game/sa.js', 'game/data-registry.js', 'game/save.js', 'game/photo.js', 'game/data/step-kinds.js', 'game/mission-run.js',
  'game/data/missions.js', 'game/missions.js', 'game/mission-runtime.js'];
const line = (es, icon) => ({ es, key: 'phrase:vamos', icon });
const ROWS = [{ id: 'm1', n: 1, es: 'Uno', en: 'One', icon: '1', reward: { stars: 2 },
  steps: [{ kind: 'collect', item: 'palo', n: 3, line: line('Tres palos', '🪵') }, { kind: 'photo', line: line('Foto', '📷') }] },
{ id: 'm2', n: 2, es: 'Dos', en: 'Two', icon: '2', steps: [{ kind: 'photo', line: line('Foto', '📷') }] }];
const got = (rt) => rt.report({ type: 'collected', item: 'palo' });

// One "page load": fresh missions / runtime instances over the same (persisted) SA.save.
function boot(SA) {
  const missions = SA.missions.create({ rng: seededRng(5), missions: ROWS, track: () => {} });
  const rt = SA.missionRuntime.create({ missions, celebrate: () => {}, track: () => {}, grant: () => {} });
  return { missions, rt };
}
function fresh() {
  const SA = loadGame(FILES);
  SA.save.reset();
  return { SA, ...boot(SA) };
}
const have = (SA) => SA.save.get().missions.have;

test('a collect count resumes at the same n after a reload', () => {
  const { SA, missions, rt } = fresh();
  missions.start('m1');
  assert.equal(got(rt).have, 1);
  assert.equal(got(rt).have, 2);
  assert.deepEqual(JSON.parse(JSON.stringify(have(SA))), { key: 'm1:' + missions.active().seed, step: 0, n: 2 });
  const r = boot(SA);                                   // reload: new instances, same save
  assert.equal(r.missions.active().step, 0);
  const next = got(r.rt);
  assert.equal(next.status, 'step', 'the 3rd palo completes the step (2 were remembered)');
  assert.equal(r.missions.active().step, 1);
});

test('the count resumes mid-way, then continues counting up', () => {
  const { SA, missions, rt } = fresh();
  missions.start('m1');
  got(rt);
  const r = boot(SA);
  assert.equal(got(r.rt).have, 2);
  assert.equal(have(SA).n, 2);
});

test('progress is cleared when the step completes', () => {
  const { SA, missions, rt } = fresh();
  missions.start('m1');
  got(rt); got(rt);
  assert.equal(got(rt).status, 'step');
  assert.equal(have(SA), undefined);
});

test('progress is cleared when the mission is abandoned or restarted', () => {
  const { SA, missions, rt } = fresh();
  missions.start('m1');
  got(rt);
  assert.ok(have(SA));
  missions.abandon();
  assert.equal(have(SA), undefined);
  missions.start('m1');
  assert.equal(got(boot(SA).rt).have, 1, 'a restart counts from zero');
  assert.equal(have(SA).n, 1);
  missions.abandon();
  missions.start('m1');                                   // restarted with a new seed: the old count never applies
  assert.equal(have(SA), undefined);
  assert.equal(got(boot(SA).rt).have, 1);
});

test('a stale record (another seed or step) is ignored', () => {
  const { SA, missions } = fresh();
  missions.start('m1');
  SA.save.update({ missions: { have: { key: 'm1:999999999999', step: 0, n: 2 } } });
  assert.equal(got(boot(SA).rt).have, 1);
  SA.save.update({ missions: { have: { key: 'm1:' + missions.active().seed, step: 1, n: 2 } } });
  assert.equal(got(boot(SA).rt).have, 1);
});

test('old saves without the field load without error; malformed values are dropped', () => {
  const { SA, missions } = fresh();
  missions.start('m1');
  assert.equal(SA.save.get().missions.have, undefined);
  assert.doesNotThrow(() => boot(SA).rt.report({ type: 'found', target: 'x' }));
  assert.equal(SA.save.update({ missions: { have: 'junk' } }).missions.have, undefined);
  assert.equal(SA.save.update({ missions: { have: { key: '', step: 0, n: 2 } } }).missions.have, undefined);
  assert.equal(SA.save.update({ missions: { have: { key: 'm1:1', step: 0, n: -4 } } }).missions.have, undefined);
  assert.equal(SA.save.update({ missions: { have: { key: 'm1:1', step: 0, n: 99 } } }).missions.have.n, 99);
  assert.equal(got(boot(SA).rt).have, 1, 'an out-of-range n is ignored on restore, never throws');
});

test('a saved n at or above the total is ignored on restore', () => {
  const { SA, missions } = fresh();
  missions.start('m1');
  SA.save.update({ missions: { have: { key: 'm1:' + missions.active().seed, step: 0, n: 3 } } });
  assert.equal(got(boot(SA).rt).have, 1);
});

test('works without a usable save (in-memory fallback / failing store)', () => {
  const { SA, missions } = fresh();
  missions.start('m1');
  const bad = { get() { throw new Error('no save'); }, update() { throw new Error('no save'); } };
  const rt = SA.missionRuntime.create({ missions, save: bad, celebrate: () => {}, track: () => {} });
  assert.equal(got(rt).have, 1);
  assert.equal(got(rt).have, 2);
});

test('stargaze is saved by Mission 12 itself, not by the runtime', () => {
  const { SA } = fresh();
  assert.equal(SA.data.get('stepKinds', 'stargaze').ownSave, true);
  assert.equal(SA.data.get('stepKinds', 'collect').ownSave, undefined);
});
