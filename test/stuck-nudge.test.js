import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const DATA = ['game/sa.js', 'game/data-registry.js', 'game/data/stuck-nudge.js', 'game/stuck-nudge.js'];

test('AS-0513: levelFor is 0 before the first threshold, 1 after it and 2 after the second, read from data', () => {
  const SA = loadGame(DATA);
  const th = SA.stuckNudge.thresholds();
  assert.equal(th.level1Seconds, 8, 'AS-0680: highlight by about 8 s');
  assert.equal(th.level2Seconds, 15, 'AS-0680: stronger cue + replay by about 15 s');
  const L = SA.stuckNudge.levelFor;
  assert.equal(L(0), 0);
  assert.equal(L(7.9), 0);
  assert.equal(L(8), 1);
  assert.equal(L(14.9), 1);
  assert.equal(L(15), 2);
  assert.equal(L(500), 2);
  assert.equal(L(NaN), 0);
  assert.equal(L(5, { level1Seconds: 5, level2Seconds: 9 }), 1, 'explicit thresholds win');
});

test('AS-0513: the stuckNudge data validates (0 < level1 < level2)', () => {
  const SA = loadGame(DATA);
  assert.throws(() => SA.data.register('stuckNudge', [{ id: 'a', level1Seconds: 0, level2Seconds: 5 }]), /level1Seconds/);
  assert.throws(() => SA.data.register('stuckNudge', [{ id: 'b', level1Seconds: 9, level2Seconds: 9 }]), /level2Seconds/);
  SA.data.register('stuckNudge', [{ id: 'fast', level1Seconds: 3, level2Seconds: 6 }]);
  assert.equal(SA.data.get('stuckNudge', 'fast').level2Seconds, 6);
  const bare = loadGame(['game/sa.js', 'game/stuck-nudge.js']);   // no data kind loaded: documented fallback
  assert.equal(bare.stuckNudge.thresholds().level1Seconds, 8);
  assert.equal(bare.stuckNudge.thresholds().level2Seconds, 15);
});

test('AS-0513: the tracker returns each level once, restarts on a new key and resets on none', () => {
  const SA = loadGame(DATA);
  const t = SA.stuckNudge.create();
  const seen = [];
  for (let i = 0; i < 50; i++) { const l = t.update(0.5, 'r1'); if (l) seen.push([l, (i + 1) / 2]); }   // 0.5 is exact in binary floating point
  assert.deepEqual(seen, [[1, 8], [2, 15]]);
  assert.equal(t.level(), 2);
  assert.equal(t.update(0.1, 'r2'), 0, 'a new round starts over');
  assert.equal(t.level(), 0);
  for (let i = 0; i < 50; i++) t.update(0.1, 'r2');
  assert.equal(t.level(), 0);
  t.update(0.1, null);
  assert.equal(t.level(), 0);
  assert.equal(t.update(NaN, 'r3'), 0);
  assert.equal(t.update(-5, 'r3'), 0);
});

test('AS-0513: pickDimmed picks the nearest candidate that is not an answer, for any ids', () => {
  const SA = loadGame(DATA);
  const P = SA.stuckNudge.pickDimmed;
  assert.equal(P(['a', 'b'], [{ id: 'a', dist: 1 }, { id: 'c', dist: 9 }, { id: 'd', dist: 4 }]), 'd');
  assert.equal(P(['a'], [{ id: 'a', dist: 1 }]), null);
  assert.equal(P(['a'], []), null);
  assert.equal(P(null, null), null);
});

function flowSetup(over = {}) {
  const SA = loadGame([...DATA, 'game/ui/stuck-flow.js']);
  const log = { replay: 0, gameNudges: 0, careNudges: 0, tracked: [] };
  const round = { id: 'r1', step: 'find', done: false, answerIds: ['a', 'b'], answerId: 'a' };
  const state = { round, careTask: null, paused: false };
  const game = { current: () => state.round, nudge: () => { log.gameNudges++; } };
  const care = { active: () => !!state.careTask, current: () => state.careTask, nudge: () => { log.careNudges++; } };
  const flow = SA.stuckFlow.create({ game, care, replay: () => { log.replay++; }, paused: () => state.paused,
    track: (n, f) => log.tracked.push([n, { ...f }]), ...over });
  const run = (sec) => { let out = []; for (let i = 0; i < sec * 10; i++) { const l = flow.update(0.1); if (l) out.push(l); } return out; };
  return { SA, log, state, flow, run };
}

test('AS-0680: a clue round gets a silent glow by ~8 s, a stronger glow + one audio replay by ~15 s, and counts a hint each', () => {
  const { SA, log, run } = flowSetup();
  assert.deepEqual(run(7), []);
  assert.equal(SA.stuckNudge.active(), null, 'nothing before the threshold');
  assert.deepEqual(run(2), [1]);
  assert.equal(log.replay, 0, 'level 1 is a silent pulse');
  assert.deepEqual({ ...SA.stuckNudge.active(), animalIds: [...SA.stuckNudge.active().animalIds] }, { kind: 'clue', level: 1, animalIds: ['a', 'b'], part: null });
  assert.deepEqual(run(7), [2]);
  assert.equal(log.replay, 1, 'level 2 replays the prompt once');
  assert.equal(SA.stuckNudge.active().level, 2);
  assert.equal(log.gameNudges, 2);
  assert.equal(log.careNudges, 0);
  run(60);
  assert.equal(log.gameNudges, 2, 'never more than two nudges per round');
  assert.deepEqual(log.tracked.map(([n, f]) => [n, f.kind, f.level]), [['round.nudge', 'clue', 1], ['round.nudge', 'clue', 2]]);
});

test('AS-0513: a care task nudges its part, counts on the task, and the glow clears when it ends', () => {
  const { SA, log, state, run } = flowSetup();
  state.round = null;
  state.careTask = { id: 't1', animalId: 'tortuga', part: 'patas', done: false };
  assert.deepEqual(run(9), [1]);
  assert.equal(log.replay, 0);
  assert.equal(log.careNudges, 1);
  assert.equal(log.gameNudges, 0);
  assert.equal(SA.stuckNudge.active().part, 'patas');
  assert.equal(SA.stuckNudge.active().kind, 'care');
  state.careTask = null;
  run(0.2);
  assert.equal(SA.stuckNudge.active(), null);
});

test('AS-0513: no nudge in the help or photo steps, while paused, or with nothing on screen', () => {
  const { SA, log, state, run } = flowSetup();
  state.round = { ...state.round, step: 'photo' };
  assert.deepEqual(run(40), []);
  state.round = { ...state.round, step: 'help' };
  assert.deepEqual(run(40), []);
  state.round = { ...state.round, step: 'find', id: 'r2' };
  state.paused = true;
  assert.deepEqual(run(40), [], 'the clock waits while paused');
  state.paused = false;
  assert.deepEqual(run(9), [1]);
  state.round = null;
  assert.deepEqual(run(40), []);
  assert.equal(SA.stuckNudge.active(), null);
  assert.equal(log.replay, 0);
});

test('AS-0513: a plain round (no step) is nudged too, and a throwing replay never breaks play', () => {
  const { log, state, run } = flowSetup({ replay: () => { throw new Error('audio'); } });
  delete state.round.step;
  assert.deepEqual(run(16), [1, 2]);
  assert.equal(log.gameNudges, 2);
});

test('AS-0514: the level 2 replay waits for a voice that is playing (an animal\'s own call), then plays once', () => {
  const state = { busy: true };
  const { log, run } = flowSetup({ busy: () => state.busy });
  assert.deepEqual(run(15.5), [1, 2]);
  assert.equal(log.replay, 0, 'not talking over the call');
  assert.equal(log.gameNudges, 2, 'the glow and the hint still happen');
  run(1);
  assert.equal(log.replay, 0);
  state.busy = false;
  run(0.2);
  assert.equal(log.replay, 1, 'replays once the call is over');
  run(10);
  assert.equal(log.replay, 1);
});

test('AS-0514: a voice that never ends skips the replay after replayMaxWaitSeconds; a new round drops a waiting replay', () => {
  const a = flowSetup({ busy: () => true });
  assert.equal(a.SA.stuckNudge.thresholds().replayMaxWaitSeconds, 4);
  a.run(15.5);
  a.run(5);
  assert.equal(a.log.replay, 0, 'skipped, never punishing: the glow stays');
  assert.equal(a.SA.stuckNudge.active().level, 2);
  const b = flowSetup({ busy: () => true });
  b.run(15.5);
  b.state.round = { ...b.state.round, id: 'r9' };
  b.run(10);
  assert.equal(b.log.replay, 0);
});

test('AS-0514: replayMaxWaitSeconds is validated data with a fallback', () => {
  const SA = loadGame(DATA);
  assert.throws(() => SA.data.register('stuckNudge', [{ id: 'x', level1Seconds: 1, level2Seconds: 2, replayMaxWaitSeconds: -1 }]), /replayMaxWaitSeconds/);
  SA.data.register('stuckNudge', [{ id: 'y', level1Seconds: 1, level2Seconds: 2 }]);
  const bare = loadGame(['game/sa.js', 'game/stuck-nudge.js']);
  assert.equal(bare.stuckNudge.thresholds().replayMaxWaitSeconds, 4);
});

test('AS-0513: SA.round.nudge and SA.care.nudge count a hint reported by round.complete; no nudge leaves hints unchanged', () => {
  const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js',
    'game/data/vocab.js', 'game/data/clues.js', 'game/clues.js', 'game/save.js', 'game/picking.js', 'game/camera.js', 'game/round.js',
    'game/data/foods.js', 'game/data/items.js', 'game/inventory.js', 'game/data/actions.js', 'game/data/care.js', 'game/care.js'];
  const SA = loadGame(FILES);
  SA.save.reset();
  const events = [];
  const track = (type, f) => events.push({ type, ...f });
  const care = SA.care.create({ rng: SA.clues.makeRng(3), level: 1, track });
  assert.equal(care.nudge(), null, 'no task: nothing to nudge');
  const task = care.maybeStart('conejo', true, 'cepillar');
  care.nudge(); care.nudge();
  for (let i = 0; i < task.rubs; i++) care.tap({ animalId: 'conejo', part: task.part, item: 'cepillo' });
  assert.equal(events.filter((e) => e.type === 'round.complete')[0].hints, 2);
  assert.equal(care.nudge(), null, 'a finished task takes no more');

  const plain = SA.care.create({ rng: SA.clues.makeRng(3), level: 1, track });
  const t2 = plain.maybeStart('conejo', true, 'cepillar');
  for (let i = 0; i < t2.rubs; i++) plain.tap({ animalId: 'conejo', part: t2.part, item: 'cepillo' });
  assert.equal(events.filter((e) => e.type === 'round.complete')[1].hints, 0, 'answered before the threshold: unchanged');

  const game = SA.round.create({ rng: SA.clues.makeRng(5), level: 2, track });
  assert.equal(game.nudge(), null);
  const r = game.start();
  game.nudge();
  game.pick({ animalId: r.answerId, part: 'cuerpo' });
  assert.equal(events.filter((e) => e.type === 'round.complete')[2].hints, 1);
});

test('AS-0513: the renderer pulses the target, widens and dims at level 2, and restores everything', () => {
  class Mat { constructor(tag) { this.tag = tag; this.emissiveIntensity = 0; this.color = { v: 1, multiplyScalar(k) { this.v *= k; } }; }
    clone() { return new Mat(this.tag); } dispose() {} }
  class Color { constructor(c) { this.c = c; } }
  const added = [];
  class Mesh { constructor(g, m) { this.geometry = g; this.material = m; this.scale = { set() {} }; this.position = { set() {} }; this.rotation = {}; } }
  const THREE = { Color, Mesh, MeshBasicMaterial: Mat, RingGeometry: class {}, DoubleSide: 2,
    Box3: class { setFromObject() { return this; } getSize(v) { v.x = 2; v.z = 2; return v; } }, Vector3: class { } };
  const mk = (part) => ({ userData: { part }, material: new Mat(part), visible: true });
  const group = (id, x, parts) => ({ name: id + '#1', userData: { animalId: id }, visible: true, position: { x, y: 0, z: 0 }, children: parts.map(mk) });
  const target = group('conejo', 0, ['patas', 'cola', 'orejas']);
  const near = group('pato', 3, ['pico']);
  const far = group('oso', 9, ['cola']);
  const animals = { children: [target, near, far] };
  const SA = loadGame([...DATA, (S) => { S.render = { instances: { nearest: (a, ids) => a.children.find((g) => ids.includes(g.userData.animalId)) || null } }; },
    'game/render/stuck-nudge-fx.js']);
  const scene = { add: (o) => added.push(o) };
  const fx = SA.render.createStuckNudgeFx(THREE, { animals, scene });
  const own = (g) => g.children.map((m) => m.material);
  const targetOwn = own(target), nearOwn = own(near);
  fx.update(0.1);
  assert.equal(fx.active(), false, 'idle with no nudge');

  SA.stuckNudge.setActive({ kind: 'care', level: 1, animalIds: ['conejo'], part: 'patas' });
  fx.update(0.1);
  assert.notEqual(target.children[0].material, targetOwn[0], 'the asked-for part glows');
  assert.equal(target.children[1].material, targetOwn[1], 'other parts untouched at level 1');
  assert.ok(target.children[0].material.emissiveIntensity > 0);
  assert.equal(added.length, 0, 'no ring at level 1');

  SA.stuckNudge.setActive({ kind: 'care', level: 2, animalIds: ['conejo'], part: 'patas' });
  fx.update(0.1);
  assert.notEqual(target.children[1].material, targetOwn[1], 'level 2 widens to the whole animal');
  assert.equal(added.length, 1, 'a soft ring');
  assert.equal(near.children[0].material, nearOwn[0], 'a care task dims nothing');

  SA.stuckNudge.setActive({ kind: 'clue', level: 2, animalIds: ['conejo'], part: null });
  fx.update(0.1);
  assert.notEqual(near.children[0].material, nearOwn[0], 'clue level 2 dims the nearest wrong animal');
  assert.ok(near.children[0].material.color.v < 1);
  assert.equal(far.children[0].material.tag, 'cola');
  assert.equal(nearOwn[0].color.v, 1, 'the shared original is untouched');
  assert.equal(near.children[0].material.emissiveIntensity, 0, 'dimmed, not glowing');

  SA.stuckNudge.setActive(null);
  fx.update(0.1);
  assert.equal(fx.active(), false);
  assert.deepEqual([...own(target), ...own(near)], [...targetOwn, ...nearOwn], 'back to the originals');
});
