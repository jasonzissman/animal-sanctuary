import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const POLICY = ['game/sa.js', 'game/quality.js', 'game/quality-detail.js', 'game/sim-lod.js'];
const AMBIENT = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js', 'game/data/vocab.js',
  'game/map.js', 'game/animal-plan.js', 'game/wander.js', 'game/gait.js', 'game/quality.js', 'game/quality-detail.js', 'game/sim-lod.js',
  'game/render/instances.js', 'game/render/ambient.js'];

test('period: every frame near the player, slower mid-range, slowest far; near follows the quality fog', () => {
  const { simLod: L, quality: q, qualityDetail: d } = loadGame(POLICY);
  const n = L.near();
  assert.equal(n, L.BASE_NEAR * d.fogScale(q.params()));
  assert.equal(L.period(0, n), 1);
  assert.equal(L.period(n, n), 1);
  assert.equal(L.period(n + 1, n), L.MID_PERIOD);
  assert.equal(L.period(n * 2.5, n), L.FAR_PERIOD);
  assert.ok(L.MID_PERIOD > 1 && L.FAR_PERIOD > L.MID_PERIOD);
  assert.ok(L.near(q.params('low')) < L.near(q.params('high')), 'a lower quality level shrinks the full-rate radius');
});

test('step: near runs every frame, far runs every Nth frame and hands back the collected dt', () => {
  const { simLod: L } = loadGame(POLICY);
  const n = L.near(), near = L.create(0), far = L.create(0);
  let nearRuns = 0, farRuns = 0, nearT = 0, farT = 0;
  for (let f = 1; f <= 120; f++) {
    const a = L.step(near, f, 5, n, false, 1 / 60), b = L.step(far, f, n * 3, n, false, 1 / 60);
    if (a > 0) nearRuns++;
    if (b > 0) farRuns++;
    nearT += a; farT += b;
  }
  assert.equal(nearRuns, 120);
  assert.equal(farRuns, 120 / L.FAR_PERIOD);
  assert.ok(Math.abs(nearT - 2) < 1e-9 && Math.abs(farT - 2) < 1e-9, 'far animals simulate the same total time: nothing is lost');
});

test('step: full rate (follower, mission target, need) overrides distance and flushes what a far spell collected', () => {
  const { simLod: L } = loadGame(POLICY);
  const n = L.near(), s = L.create(0);
  assert.equal(L.step(s, 1, n * 3, n, false, 0.016), 0);
  assert.equal(L.step(s, 2, n * 3, n, false, 0.016), 0);
  const out = L.step(s, 3, n * 3, n, true, 0.016);
  assert.ok(Math.abs(out - 0.048) < 1e-9);
  for (let f = 4; f < 20; f++) assert.ok(L.step(s, f, n * 3, n, true, 0.016) > 0);
});

test('step: phases spread far entities over different frames, and a long hitch is capped', () => {
  const { simLod: L } = loadGame(POLICY);
  const n = L.near(), ran = [];
  for (let i = 0; i < L.FAR_PERIOD; i++) { const s = L.create(i); ran.push([1, 2, 3, 4, 5, 6].filter((f) => L.step(s, f, n * 3, n, false, 0.016) > 0).join()); }
  assert.equal(new Set(ran).size, L.FAR_PERIOD, 'each phase runs on its own frame');
  const s = L.create(0);
  assert.equal(L.step(s, L.FAR_PERIOD, n * 3, n, false, 5), L.MAX_ACC);
});

test('isPriority: the friend and animals with a need (instance or species) stay full rate', () => {
  const { simLod: L } = loadGame(POLICY);
  assert.equal(L.isPriority('conejo#2', 'conejo', null, 'conejo#2'), true);
  assert.equal(L.isPriority('conejo#3', 'conejo', null, 'conejo'), true);
  assert.equal(L.isPriority('conejo#3', 'conejo', [], 'zorro#1'), false);
  assert.equal(L.isPriority('conejo#3', 'conejo', [{ animalId: 'conejo', instanceId: 'conejo#3' }], null), true);
  assert.equal(L.isPriority('conejo#2', 'conejo', [{ animalId: 'conejo', instanceId: 'conejo#3' }], null), false);
  assert.equal(L.isPriority('conejo#2', 'conejo', [{ animalId: 'conejo' }], null), true);
  assert.equal(L.isPriority('zorro#1', 'zorro', [{ animalId: 'conejo' }], null), false);
});

function fakeAnimal(id, name, x, z) {
  return { name, userData: { animalId: id }, position: { x, y: 0, z }, rotation: { x: 0, y: 0, z: 0 },
    scale: { x: 1, y: 1, z: 1, set(a, b, c) { this.x = a; this.y = b; this.z = c; } }, children: [] };
}

function ambientScene(priority, playerAt = { x: 0, z: 0 }) {
  const SA = loadGame(AMBIENT);
  SA.picking = { onPick() {} };
  const id = SA.data.all('animals').find((a) => !a.easterEgg && a.traits.movement !== 'vuela' && a.perch !== 'tree').id;
  const nearG = fakeAnimal(id, id + '#1', 4, 4), farG = fakeAnimal(id, id + '#2', 200, 4), needG = fakeAnimal(id, id + '#3', 200, 30);   // beyond 2 x near: the slowest tier
  const player = playerAt;
  const amb = SA.render.createAmbient({ animals: { children: [nearG, farG, needG] }, avoid: [], getPlayer: () => player, priority });
  // count real wander steps per animal
  const calls = {};
  amb.rigKeys.forEach((k) => { const w = amb.rigs[k].w, u = w.update; calls[k] = 0; w.update = (dt) => { calls[k]++; return u(dt); }; });
  return { SA, amb, calls, id, player, nearG, farG, needG };
}

test('ambient: per-frame wander over far animals runs less often (counted), near and need animals every frame', () => {
  const need = (key) => key.endsWith('#3');
  const { SA, amb, calls, id } = ambientScene(need);
  SA.simLod.resetStats();
  for (let i = 0; i < 120; i++) amb.update(1 / 60);
  assert.equal(calls[id + '#1'], 120, 'near');
  assert.equal(calls[id + '#3'], 120, 'has a need: full rate even far away');
  assert.ok(calls[id + '#2'] <= 120 / SA.simLod.FAR_PERIOD + 1 && calls[id + '#2'] >= 120 / SA.simLod.FAR_PERIOD - 1, 'far: every ' + SA.simLod.FAR_PERIOD + 'th frame, got ' + calls[id + '#2']);
  assert.ok(SA.simLod.stats.skipped > 90 && SA.simLod.stats.ran >= 240);
});

test('ambient: pinned, cued and looping far animals keep full rate; far animals travel as far as full-rate ones', () => {
  const { SA, amb, calls, id, farG } = ambientScene(null);
  amb.pin(id + '#2');
  for (let i = 0; i < 60; i++) amb.update(1 / 60);
  assert.equal(calls[id + '#2'], 60, 'pinned mission target');
  amb.unpin(id + '#2');
  amb.setCue(id + '#2', 'limp');
  calls[id + '#2'] = 0;
  for (let i = 0; i < 60; i++) amb.update(1 / 60);
  assert.equal(calls[id + '#2'], 60, 'care cue');
  amb.setCue(id + '#2', null);

  // accumulated dt: the same walk covers about the same ground at the far rate (step sizes are summed)
  // (the player stands 300 m from the herd's #1 animal here, so it is the far one)
  const a = ambientScene(null, { x: -300, z: 0 }), b = ambientScene((k) => true, { x: -300, z: 0 });
  const path = (s) => {   // total simulated seconds the walker was advanced by (a wander step is clamped to 0.1 s, so chunks are summed)
    const w = s.amb.rigs[s.id + '#1'].w, u = w.update; let simulated = 0;
    w.update = (dt) => { simulated += Math.min(dt, 0.1); return u(dt); };
    for (let i = 0; i < 600; i++) s.amb.update(1 / 60);
    return simulated;
  };
  const slow = path(a), full = path(b);
  assert.ok(a.calls[a.id + '#1'] < b.calls[b.id + '#1'] / 3, `${a.calls[a.id + '#1']} wander steps vs ${b.calls[b.id + '#1']}`);
  assert.ok(Math.abs(full - 10) < 0.01 && Math.abs(slow - 10) < 0.2, `far simulated ${slow.toFixed(2)} s vs full-rate ${full.toFixed(2)} s of 10 s`);
  assert.ok(SA.simLod, 'policy loaded');
  assert.ok(farG);
});

test('ambient: without a player every animal updates every frame (old behaviour)', () => {
  const SA = loadGame(AMBIENT);
  SA.picking = { onPick() {} };
  const id = SA.data.all('animals').find((a) => !a.easterEgg && a.traits.movement !== 'vuela' && a.perch !== 'tree').id;
  const amb = SA.render.createAmbient({ animals: { children: [fakeAnimal(id, id + '#1', 200, 200)] }, avoid: [] });
  let n = 0; const w = amb.rigs[id + '#1'].w, u = w.update; w.update = (dt) => { n++; return u(dt); };
  for (let i = 0; i < 30; i++) amb.update(1 / 60);
  assert.equal(n, 30);
});
