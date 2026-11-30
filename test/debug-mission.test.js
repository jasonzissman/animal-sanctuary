import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';
import { seededRng } from './helpers/rng.js';

// AS-0629: index.html#mission=<id>&step=<n> starts that mission at that step (debug only).
const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js', 'game/data/vocab.js',
  'game/data/foods.js', 'game/data/items.js', 'game/save.js', 'game/map.js', 'game/station.js', 'game/npc.js', 'game/inventory.js', 'game/photo.js',
  'game/data/step-kinds.js', 'game/mission-run.js', 'game/data/missions.js', 'game/missions.js', 'game/follow-unstick.js', 'game/follow.js', 'game/heel.js',
  'game/mission-friends.js', 'game/debug.js'];
const setup = () => { const SA = loadGame(FILES); SA.save.reset(); return SA; };
const kindOf = (id) => (id === 'pino' ? 'tree' : id === 'roca' ? 'rock' : null);
const plan = [{ decor: 'pino', x: 10, z: 10 }, { decor: 'roca', x: 12, z: 10 }];

test('parseMission: valid ids and steps (step defaults to 0, #at and #open may share the hash)', () => {
  const SA = setup(), D = SA.debug, n = SA.data.get('missions', 'fiesta').steps.length;
  assert.deepEqual({ ...D.parseMission('#mission=fiesta&step=3') }, { id: 'fiesta', step: 3 });
  assert.deepEqual({ ...D.parseMission('#mission=fiesta') }, { id: 'fiesta', step: 0 });
  assert.deepEqual({ ...D.parseMission('#at=1,2&step=1&mission=mama&open=missions') }, { id: 'mama', step: 1 });
  assert.deepEqual({ ...D.parseMission('mission=fiesta&step=' + (n - 1)) }, { id: 'fiesta', step: n - 1 });
  assert.deepEqual({ ...D.parseMission('#mission=zzz&step=2', (id) => (id === 'zzz' ? { steps: [1, 2, 3] } : null)) }, { id: 'zzz', step: 2 });
});

test('parseMission: unknown id, out-of-range or malformed step, and junk give null', () => {
  const SA = setup(), D = SA.debug, n = SA.data.get('missions', 'fiesta').steps.length;
  for (const bad of [undefined, null, 5, '', '#', '#mission=', '#mission=nope', '#mission=Fiesta', '#mission=__proto__', '#remission=fiesta', '#mission=fiesta;x',
    '#mission=fiesta&step=' + n, '#mission=fiesta&step=99', '#mission=fiesta&step=-1', '#mission=fiesta&step=1.5', '#mission=fiesta&step=', '#mission=fiesta&step=x', '#step=1'])
    assert.equal(D.parseMission(bad), null, String(bad));
  assert.equal(D.parseMission('#mission=fiesta', () => { throw new Error('boom'); }), null);
  assert.equal(loadGame(['game/sa.js', 'game/debug.js']).debug.parseMission('#mission=fiesta'), null);   // data not loaded
});

test('applyMission starts the mission at the step (even a locked one), keeping the save otherwise intact', () => {
  const SA = setup(), D = SA.debug, tp = [];
  const deps = { missions: SA.missions, plan, kindOf, ref: { x: 0, z: 0 }, teleport: (x, z) => tp.push([x, z]) };
  assert.equal(D.applyMission('', deps), false);
  assert.equal(D.applyMission('#mission=nope', deps), false);
  assert.equal(D.applyMission('#mission=fiesta&step=99', deps), false);
  assert.equal(SA.missions.active(), null);
  assert.equal(SA.missions.status('fiesta'), 'locked');
  assert.equal(D.applyMission('#mission=fiesta&step=2', deps), true);
  const a = SA.missions.active();
  assert.deepEqual([a.id, a.step], ['fiesta', 2]);
  assert.equal(tp.length, 1);
  assert.equal(SA.save.get().missions.done.length, 0);                // nothing is marked done
  assert.equal(D.applyMission('#at=5,5&mission=mama', deps), true);
  assert.equal(SA.missions.active().id, 'mama');
  assert.equal(SA.missions.active().step, 0);
  assert.equal(tp.length, 1);                                         // #at already placed the player
  assert.equal(D.applyMission('#mission=mama', null), false);
  assert.equal(D.applyMission('#mission=mama', { ...deps, missions: { debugStart() { throw new Error('boom'); } } }), false);
});

test('debugStart refuses unknown ids and bad steps without touching the save', () => {
  const SA = setup();
  assert.deepEqual({ ...SA.missions.debugStart('nope', 0) }, { ok: false, reason: 'unknown' });
  assert.equal(SA.missions.debugStart('mama', 99).reason, 'range');
  assert.equal(SA.missions.debugStart('mama', 0.5).reason, 'range');
  assert.equal(SA.missions.active(), null);
});

test('applyMission gathers the already-invited friends beside the tree wall; the others stay where they were placed', () => {
  const SA = setup(), D = SA.debug;
  const steps = SA.data.get('missions', 'fiesta').steps, inv = steps.map((s, i) => (s.kind === 'invite' ? i : -1)).filter((i) => i >= 0);
  assert.ok(inv.length >= 2);
  const missions = SA.missions.create({ rng: seededRng(5) });
  const friends = SA.missionFriends.create({ missions, later: (fn) => fn() });
  const dep = { missions, friends, plan, kindOf, ref: { x: 0, z: 0 }, teleport() {} };
  assert.equal(D.applyMission('#mission=fiesta&step=' + (inv[0] + 1), dep), true);   // the first invite is done
  const cur = friends.sync();
  assert.ok(cur, 'friends placed');
  const [f0, f1] = cur.friends;
  assert.ok(Math.hypot(f0.x - 11, f0.z - 10) < 4, 'invited friend stands by the tree and rock');
  assert.ok(Math.hypot(f1.x - 11, f1.z - 10) > 4, 'the other waits where it was placed');
});
