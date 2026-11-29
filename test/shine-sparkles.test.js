import test from 'node:test';
import strict from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const assert = strict;

const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js',
  'game/data/vocab.js', 'game/data/clues.js', 'game/clues.js', 'game/save.js', 'game/picking.js', 'game/camera.js',
  'game/round.js', 'game/data/foods.js', 'game/data/items.js', 'game/inventory.js', 'game/data/actions.js', 'game/data/care.js',
  'game/shine.js', 'game/care.js', 'game/ui/care-flow.js'];

// ---- pure decision: brushing an already-shiny animal ----
test('shine: a brush on the whole animal that is already shiny is a re-brush; nothing else is', () => {
  const SA = loadGame(['game/sa.js', 'game/shine.js']);
  const s = SA.shine;
  const brush = { animalId: 'conejo', item: 'cepillo' };
  assert.equal(s.isRebrush(brush, null), false, 'not shiny yet: a normal brushing task');
  s.start('conejo');
  assert.equal(s.isRebrush(brush, null), true);
  assert.equal(s.isRebrush({ animalId: 'conejo', item: 'cepillo', part: 'pelo' }, null), false, 'a part pick belongs to a task');
  assert.equal(s.isRebrush({ animalId: 'conejo', item: 'fresa' }, null), false, 'another item');
  assert.equal(s.isRebrush({ animalId: 'conejo' }, null), false, 'empty hands');
  assert.equal(s.isRebrush({ animalId: 'pato', item: 'cepillo' }, null), false, 'another animal is not shiny');
  assert.equal(s.isRebrush({ item: 'cepillo' }, null), false);
  assert.equal(s.isRebrush(null, null), false);
  assert.equal(s.isRebrush(brush, { animalId: 'conejo', done: false }), false, 'a task running on it owns the pick');
  assert.equal(s.isRebrush(brush, { animalId: 'pato', done: false }), true, 'a task on another animal does not');
  assert.equal(s.isRebrush(brush, { animalId: 'conejo', done: true }), true);
  s.tick(s.DURATION + 1);
  assert.equal(s.isRebrush(brush, null), false, 'the shine ended');
});

test('shine: events say start vs sparkle, glints exist only while shiny and fade with the sheen', () => {
  const SA = loadGame(['game/sa.js', 'game/shine.js']);
  const s = SA.shine, seen = [];
  s.on((e) => seen.push(e.type + ':' + e.key));
  s.on(() => { throw new Error('a bad listener never breaks play'); });
  assert.equal(s.sparkle('conejo'), false, 'no sparkle for an animal that is not shiny');
  assert.equal(s.glintCount('conejo'), 0);
  s.start('conejo');
  assert.equal(s.sparkle('conejo'), true);
  assert.deepEqual(seen, ['start:conejo', 'sparkle:conejo']);
  assert.equal(s.glintCount('conejo'), s.GLINTS);
  assert.equal(s.glintAlpha('conejo'), 1);
  s.tick(s.DURATION - s.FADE / 2);
  assert.ok(s.glintAlpha('conejo') < 0.6, 'fading out');
  s.tick(s.FADE);
  assert.equal(s.glintCount('conejo'), 0, 'the glints stop when the shine ends');
  assert.equal(s.glintAlpha('conejo'), 0);
  assert.ok(s.BURST > s.SMALL, 'the finish burst is bigger than the re-brush sparkle');
});

// ---- care flow: the re-brush creates and completes no task ----
test('care-flow: brushing a shiny animal sparkles, hops and speaks the phrase, with no task and no star', () => {
  const SA = loadGame(FILES);
  SA.save.reset(); SA.shine.clear();
  const bunny = SA.data.all('animals').find((a) => !a.easterEgg && a.parts.some((p) => p.part === 'pelo'));
  const spoken = [], sfx = [], reacts = [], events = [];
  let clock = 10000;
  const care = SA.care.create({ rng: SA.clues.makeRng(3), now: () => 1000, level: 1, track: () => {} });
  const flow = SA.careFlow.create({ care, later: () => {}, now: () => clock,
    view: { showCare() {}, celebrate() {}, confetti() {}, toast() {} },
    audio: { say: (k) => spoken.push(k), sfx: (n) => sfx.push(n) }, react: (id, name) => reacts.push(id + ':' + name) });
  SA.shine.on((e) => events.push(e.type));
  const pick = { animalId: bunny.id, item: 'cepillo' };

  assert.equal(flow.rebrush(pick), false, 'not shiny: the normal flow handles it');
  assert.deepEqual(events, []);

  SA.shine.start(bunny.id);
  const stars = SA.save.get().stars, rounds = SA.save.get().rounds.completed;
  assert.equal(flow.rebrush(pick), true);
  assert.deepEqual(events, ['start', 'sparkle']);
  assert.deepEqual(reacts, [bunny.id + ':boing']);
  assert.ok(sfx.includes('chime'));
  assert.deepEqual(spoken, [bunny.name.gender === 'm' ? 'phrase:quebonito' : 'phrase:quebonita']);
  assert.equal(flow.active(), false, 'no care task was created');
  assert.equal(care.current(), null);
  assert.equal(SA.save.get().stars, stars, 'no star');
  assert.equal(SA.save.get().rounds.completed, rounds, 'no completed round');

  clock += 1000;                     // brushing again soon: the sparkle plays, the phrase does not repeat
  assert.equal(flow.rebrush(pick), true);
  assert.equal(spoken.length, 1);
  assert.equal(events.filter((t) => t === 'sparkle').length, 2);
  clock += 3000;
  flow.rebrush(pick);
  assert.equal(spoken.length, 2, 'spoken again after the pause');

  // a task running on this very animal owns the pick
  assert.equal(flow.offer(bunny.id, true, 'cepillar', true), true);
  assert.equal(flow.rebrush(pick), false);
  assert.equal(flow.rebrush({ animalId: bunny.id, item: 'cepillo', part: care.current().part }), false);
});

// ---- render: shared pool, burst, glints ----
function stubThree() {
  class V3 { constructor() { this.x = 0; this.y = 0; this.z = 0; } set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } }
  class Obj { constructor() { this.children = []; this.parent = null; this.position = new V3(); this.visible = true; this.scale = { setScalar: (k) => { this.s = k; } }; }
    add(c) { c.parent = this; this.children.push(c); } }
  class Group extends Obj {}
  class Sprite extends Obj { constructor(mat) { super(); this.material = mat; } }
  const created = { materials: 0, textures: 0 };
  class SpriteMaterial { constructor(o) { created.materials++; this.map = o.map; this.opacity = 1; this.color = { setHex: (h) => { this.hex = h; } }; } }
  class CanvasTexture { constructor() { created.textures++; } }
  class Box3 { setFromObject() { this.min = { x: -0.5, y: 0, z: -0.5 }; this.max = { x: 0.5, y: 1, z: 0.5 }; return this; } }
  return { THREE: { Group, Sprite, SpriteMaterial, CanvasTexture, Box3 }, created, Obj };
}

function renderWorld() {
  const { THREE, created, Obj } = stubThree();
  const SA = loadGame(['game/sa.js', 'game/shine.js', 'game/render/instances.js', 'game/render/shine-sparkles.js']);
  const scene = new Obj(), animals = new Obj();
  const doc = { createElement: () => ({ getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {}, beginPath() {},
    moveTo() {}, quadraticCurveTo() {}, fill() {} }) }) };
  const mk = (id, x) => { const g = new Obj(); g.name = id + '#1'; g.userData = { animalId: id }; g.position.set(x, 0, 0); animals.add(g); return g; };
  SA.render.instances.reset();
  const fx = SA.render.createShineSparkles(THREE, { scene, animals, doc });
  return { SA, fx, scene, animals, mk, created };
}

test('shine-sparkles: a finished brushing bursts, then a few glints linger and vanish with the shine; one shared texture and pool', () => {
  const { SA, fx, scene, mk, created } = renderWorld();
  mk('conejo', 0);
  fx.update(0.016);
  assert.deepEqual(JSON.parse(JSON.stringify(fx.counts())), { live: 0, glints: 0, free: 0 }, 'nothing is built until a first sparkle is needed');

  SA.shine.start('conejo');                       // brushing finished
  assert.equal(fx.counts().live, SA.shine.BURST);
  fx.update(0.016);
  assert.equal(fx.counts().glints, 1);
  const pool = scene.children[0].children;
  const shown = pool.filter((s) => s.visible);
  assert.ok(shown.length >= SA.shine.BURST, 'the burst is visible');
  assert.equal(created.textures, 1, 'one shared texture');
  assert.equal(pool.length, created.materials, 'a fixed pool: one material per pooled sprite, none per animal');

  for (let i = 0; i < 20; i++) fx.update(0.1);    // the burst is over, the glints stay
  assert.equal(fx.counts().live, 0);
  assert.equal(fx.counts().glints, 1);
  assert.equal(pool.filter((s) => s.visible && s.material.opacity > 0.02).length <= SA.shine.GLINTS, true, 'only a few glints');

  SA.shine.sparkle('conejo');                     // brushed again: a small sparkle
  assert.equal(fx.counts().live, SA.shine.SMALL);

  SA.shine.tick(SA.shine.DURATION);               // the shine ends: the glints go and the sprites return to the pool
  for (let i = 0; i < 12; i++) fx.update(0.1);
  assert.equal(fx.counts().glints, 0);
  assert.equal(fx.counts().live, 0);
  assert.equal(fx.counts().free, pool.length);
  assert.equal(pool.filter((s) => s.visible).length, 0);
});

test('shine-sparkles: several shiny animals cost a fixed handful of sprites, never more than the pool, and no allocation grows', () => {
  const { SA, fx, scene, mk, created } = renderWorld();
  const ids = ['conejo', 'pato', 'gato', 'perro', 'vaca', 'cerdo', 'oveja', 'caballo'];
  ids.forEach((id, i) => mk(id, i * 3));
  ids.forEach((id) => SA.shine.start(id));
  for (let i = 0; i < 100; i++) fx.update(0.016);
  const c = fx.counts();
  assert.equal(c.glints, ids.length);
  assert.equal(scene.children[0].children.length, created.materials);
  assert.ok(created.materials <= 64, 'the pool is capped');
  const visible = scene.children[0].children.filter((s) => s.visible).length;
  assert.ok(visible <= ids.length * SA.shine.GLINTS, 'only glints are on screen once the bursts are over: ' + visible);
  const matsBefore = created.materials;
  for (let i = 0; i < 300; i++) fx.update(0.016);
  assert.equal(created.materials, matsBefore, 'nothing is allocated while playing');
});

test('shine-sparkles: an animal that is not on screen shows nothing, and a missing canvas never throws', () => {
  const { SA, fx, scene } = renderWorld();
  SA.shine.start('conejo');
  fx.update(0.1);
  assert.equal(fx.counts().glints, 0);
  assert.equal(scene.children.length, 0, 'no holder was built for nobody');

  const { THREE } = stubThree();
  const SA2 = loadGame(['game/sa.js', 'game/shine.js', 'game/render/instances.js', 'game/render/shine-sparkles.js']);
  const fx2 = SA2.render.createShineSparkles(THREE, { scene: { add() { throw new Error('no holder without a texture'); } }, animals: { children: [] },
    doc: { createElement: () => { throw new Error('no canvas'); } } });
  SA2.shine.start('conejo');
  fx2.update(0.1);
  assert.deepEqual(JSON.parse(JSON.stringify(fx2.counts())), { live: 0, glints: 0, free: 0 });
});
