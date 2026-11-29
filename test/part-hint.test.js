import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const FLOW = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js',
  'game/data/vocab.js', 'game/data/foods.js', 'game/data/clues.js', 'game/clues.js', 'game/save.js', 'game/audio.js', 'game/picking.js',
  'game/data/items.js', 'game/inventory.js', 'game/hotbar.js', 'game/tool-hint.js', 'game/part-hint.js', 'game/data/actions.js', 'game/data/care.js',
  'game/care.js', 'game/ui/care-flow.js'];

const TASK = { animalId: 'conejo', kind: 'espina', part: 'patas', done: false };

test('AS-0492: decide() hints the asked-for part only after a wrong tap on a different part', () => {
  const SA = loadGame(['game/sa.js', 'game/part-hint.js']);
  const D = SA.partHint.decide;
  assert.deepEqual({ ...D(TASK, { status: 'wrong', part: 'cola', reason: 'part' }) }, { animalId: 'conejo', part: 'patas' });
  assert.deepEqual({ ...D(TASK, { status: 'wrong', part: 'cola', reason: 'tool' }) }, { animalId: 'conejo', part: 'patas' }, 'wrong tool on a wrong part still points at the part');
  assert.equal(D(TASK, { status: 'wrong', part: 'patas', reason: 'tool' }), null, 'right part, wrong tool: that is the tool hint, not a part hint');
  assert.equal(D(TASK, { status: 'scrub', remaining: 1 }), null, 'correct tap');
  assert.equal(D(TASK, { status: 'done' }), null);
  assert.equal(D(TASK, { status: 'ignored' }), null);
  assert.equal(D(null, { status: 'wrong', part: 'cola' }), null, 'no task');
  assert.equal(D({ ...TASK, done: true }, { status: 'wrong', part: 'cola' }), null, 'finished task');
  assert.equal(D({ ...TASK, kind: 'alimentar', part: undefined }, { status: 'wrong', part: 'cola' }), null, 'feed task has no part');
  assert.equal(D(TASK, null), null);
});

test('AS-0492: a hint lasts about 1.5 s, pulses, tracks care.part_hint, and works for any animal id', () => {
  const SA = loadGame(['game/sa.js', 'game/part-hint.js']);
  const P = SA.partHint, tracked = [];
  let t = 5000;
  const o = { now: () => t, track: (n, f) => tracked.push([n, f]) };
  assert.equal(P.current(o), null, 'nothing before a wrong tap');
  assert.ok(P.trigger({ ...TASK, animalId: 'tortuga' }, { status: 'wrong', part: 'cola' }, o));
  assert.deepEqual(JSON.parse(JSON.stringify(tracked)), [['care.part_hint', { part: 'patas', tapped: 'cola' }]]);
  const phases = [];
  for (let i = 0; i < 1500; i += 100) { t = 5000 + i; const c = P.current(o); assert.equal(c.part, 'patas'); assert.equal(c.animalId, 'tortuga'); phases.push(c.phase); }
  assert.ok(Math.max(...phases) > 0.9 && Math.min(...phases) < 0.1, 'the glow pulses');
  assert.ok(phases.every((p) => p >= 0 && p <= 1));
  t = 5000 + P.HINT_MS;
  assert.equal(P.current(o), null, 'gone after 1.5 s');
  assert.equal(P.HINT_MS, 1500);
  assert.equal(P.trigger(TASK, { status: 'scrub' }, o), null);
  assert.equal(tracked.length, 1, 'no hint, no event');
  assert.equal(P.current({ now: () => 5000 }), null);
  P.trigger(TASK, { status: 'wrong', part: 'cola' }, { now: () => 1, track: () => { throw new Error('boom'); } });
  P.clear();
  assert.equal(P.current({ now: () => 2 }), null, 'a throwing tracker never breaks play; clear() works');
});

function flowSetup() {
  const tracked = [];
  const SA = loadGame(FLOW, { SAT: { track: (n, f) => tracked.push([n, f]) } });
  SA.save.reset();
  const care = SA.care.create({ rng: SA.clues.makeRng(7), level: 1, track: () => {} });
  const forced = { ...care, maybeStart: (id) => care.maybeStart(id, true, 'espina') };
  const calls = [];
  const view = { showCare() {}, celebrate() {}, confetti() {}, toast: (m) => calls.push(['toast', m]) };
  const flow = SA.careFlow.create({ care: forced, view, fx: { show() {}, scrub() {}, hide() {}, fly() {}, free() {} },
    audio: { say() {}, sfx() {} }, later: () => {}, react: (id, name) => calls.push(['react', id, name]) });
  const id = SA.data.all('animals').find((a) => !a.easterEgg && a.parts.some((p) => p.part === 'patas')).id;
  SA.partHint.clear();
  return { SA, flow, tracked, calls, id };
}

test('AS-0492: care-flow hints after a wrong part (after the funny reaction), never on a right tap', () => {
  const { SA, flow, tracked, calls, id } = flowSetup();
  assert.equal(flow.offer(id), true);
  assert.equal(SA.partHint.current(), null, 'no hint before any tap');
  const r = flow.onPick({ animalId: id, part: 'patas', item: 'pinzas' });
  assert.equal(r.status, 'scrub');
  assert.equal(SA.partHint.current(), null, 'correct tap: no hint');
  assert.equal(tracked.filter((e) => e[0] === 'care.part_hint').length, 0);
  const w = flow.onPick({ animalId: id, part: 'cola', item: 'pinzas' });
  assert.deepEqual([w.status, w.reason], ['wrong', 'part']);
  assert.ok(calls.some((c) => c[0] === 'react' && c[2] === 'wobble'), 'the funny reaction still plays');
  const h = SA.partHint.current();
  assert.deepEqual([h.animalId, h.part], [id, 'patas']);
  assert.deepEqual(tracked.filter((e) => e[0] === 'care.part_hint').map((e) => ({ ...e[1] })), [{ part: 'patas', tapped: 'cola' }]);
});

test('AS-0492: right part with the wrong tool is the tool hint, not a part hint', () => {
  const { SA, flow, id } = flowSetup();
  flow.offer(id);
  const wrong = SA.data.all('items').find((i) => i.id !== 'pinzas' && i.kind === 'tool');
  flow.onPick({ animalId: id, part: 'patas', item: wrong.id });
  assert.equal(SA.partHint.current(), null);
});

test('AS-0492: the renderer pulses every mesh of the asked-for part, then restores its own material', () => {
  const clones = [];
  class Mat { constructor() { this.uuid = 'm' + clones.length; this.emissiveIntensity = 0; clones.push(this); } clone() { return new Mat(); } }
  class Color { constructor(c) { this.c = c; } }
  const mk = (part, extra = {}) => ({ userData: { part }, material: new Mat(), visible: true, ...extra });
  const left = mk('patas'), right = mk('patas'), tail = mk('cola'), pick = mk('patas', { userData: { part: 'patas', pick: true } });
  const group = { children: [left, right, tail, pick] };
  const SA = loadGame(['game/sa.js', 'game/part-hint.js', (S) => { S.render = { instances: { get: () => group } }; }, 'game/render/part-hint-fx.js']);
  const fx = SA.render.createPartHintFx({ Color }, { animals: {} });
  const own = [left.material, right.material, tail.material];
  fx.update(0);
  assert.equal(fx.active(), false, 'idle with no hint');
  SA.partHint.trigger({ animalId: 'x', part: 'patas', kind: 'espina' }, { status: 'wrong', part: 'cola' });
  fx.update(0.016);
  assert.equal(fx.active(), true);
  assert.notEqual(left.material, own[0]);
  assert.notEqual(right.material, own[1]);
  assert.equal(tail.material, own[2], 'other parts are untouched');
  assert.equal(pick.userData.pick, true);
  assert.ok(left.material.emissiveIntensity > 0, 'glowing');
  SA.partHint.clear();
  fx.update(0.016);
  assert.equal(fx.active(), false);
  assert.deepEqual([left.material, right.material, tail.material], own, 'back to the originals');
});

test('AS-0492: the hint never writes into picking glow or base materials, and restores picking\'s expected glow', () => {
  class Mat { constructor() { this.emissiveIntensity = 0.28; } clone() { return new Mat(); } }
  class Color { constructor(c) { this.c = c; } }
  const base = new Mat(), hoverGlow = new Mat();
  const mesh = { userData: { part: 'patas', baseMaterial: base }, material: base, visible: true };
  const group = { children: [mesh] };
  let hovered = false;
  const picking = { restGlow: (m) => { m.material = hovered ? hoverGlow : base; } };
  const SA = loadGame(['game/sa.js', 'game/part-hint.js', (S) => { S.render = { instances: { get: () => group } }; }, 'game/render/part-hint-fx.js']);
  const fx = SA.render.createPartHintFx({ Color }, { animals: {}, picking });
  SA.partHint.trigger({ animalId: 'x', part: 'patas', kind: 'espina' }, { status: 'wrong', part: 'cola' });
  fx.update(0.016);
  hovered = true; mesh.material = hoverGlow;   // the child aims at the glowing part: picking swaps in its shared hover glow
  fx.update(0.016);
  assert.notEqual(mesh.material, hoverGlow, 'the hint wins while fresh');
  assert.equal(hoverGlow.emissiveIntensity, 0.28, 'shared hover glow untouched');
  assert.equal(base.emissiveIntensity, 0.28, 'shared base untouched');
  SA.partHint.clear();
  fx.update(0.016);
  assert.equal(mesh.material, hoverGlow, 'back to the hover glow picking expects');
  assert.equal(hoverGlow.emissiveIntensity, 0.28);
});
