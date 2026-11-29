import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

// AS-0570: the following friend's name pill shows only briefly (appear / rename / pet / standing still facing it).
const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js', 'game/data/vocab.js',
  'game/save.js', 'game/data/names.js', 'game/names.js', 'game/friend-label-timer.js', 'game/render/instances.js', 'game/render/name-labels.js'];

function setup() {
  const SA = loadGame(FILES, { localStorage: { getItem: () => null, setItem: () => {} }, SAT: { track() {} } });
  SA.save.reset();
  let t = 100;
  const clock = { now: () => t, tick: (s) => { t += s; } };
  return { SA, clock, timer: SA.friendLabelTimer.create({ now: clock.now }) };
}

test('appear, rename and pet each show ~3 s, fade over the last 0.5 s, then hide', () => {
  const { timer, clock } = setup();
  assert.equal(timer.opacity(), 0, 'hidden before anything happens');
  for (const trigger of [() => timer.sync('conejo#1', 'Luna la rápida'), () => timer.sync('conejo#1', 'Coco el valiente'), () => timer.trigger()]) {
    trigger();
    assert.equal(timer.opacity(), 1);
    clock.tick(2.4); assert.equal(timer.opacity(), 1, 'still fully shown at 2.4 s');
    clock.tick(0.25); const mid = timer.opacity(); assert.ok(mid > 0 && mid < 1, `fading at 2.65 s: ${mid}`);
    clock.tick(0.2); assert.ok(timer.opacity() < mid && timer.opacity() > 0, 'fading at 2.85 s');
    clock.tick(0.2); assert.equal(timer.opacity(), 0); assert.equal(timer.visible(), false, 'hidden after 3 s');
  }
});

test('the same friend and name does not retrigger; no friend resets so the next one appears', () => {
  const { timer, clock } = setup();
  timer.sync('conejo#1', 'Luna la rápida'); clock.tick(4);
  timer.sync('conejo#1', 'Luna la rápida'); assert.equal(timer.opacity(), 0);
  timer.sync(null); timer.sync('conejo#1', 'Luna la rápida'); assert.equal(timer.opacity(), 1);
  clock.tick(4); timer.sync('pato#1', 'Pipo el lento'); assert.equal(timer.opacity(), 1, 'a new friend appears');
});

test('standing still within 3 units facing the friend shows it; walking with it following keeps it hidden', () => {
  const { timer, clock } = setup();
  const friend = { x: 0, z: 2 };   // heading 0 faces +z
  // walking: the player moves every frame, the friend heels behind
  for (let i = 0; i < 60; i++) { clock.tick(0.1); timer.watch({ x: 0, z: -10 + i * 0.1, heading: 0 }, { x: 0, z: -11 + i * 0.1 }); assert.equal(timer.opacity(), 0); }
  // stand still, facing the friend 2 units ahead
  timer.watch({ x: 0, z: 0, heading: 0 }, friend);
  clock.tick(0.2); timer.watch({ x: 0, z: 0, heading: 0 }, friend); assert.equal(timer.opacity(), 0, 'not yet: still for under 0.4 s');
  clock.tick(0.3); assert.equal(timer.watch({ x: 0, z: 0, heading: 0 }, friend), true); assert.equal(timer.opacity(), 1);
  for (let i = 0; i < 40; i++) { clock.tick(0.1); timer.watch({ x: 0, z: 0, heading: 0 }, friend); }
  assert.equal(timer.opacity(), 1, 'stays while you keep standing and facing it');
  clock.tick(3.1); assert.equal(timer.opacity(), 0, 'hides once you leave or look away');
});

test('standing still but too far, or facing away, does not show', () => {
  const { timer, clock } = setup();
  const run = (player, friend) => { timer.watch(player, friend); clock.tick(0.5); return timer.watch(player, friend); };
  assert.equal(run({ x: 0, z: 0, heading: 0 }, { x: 0, z: 3.5 }), false, 'beyond 3 units');
  assert.equal(run({ x: 0, z: 0, heading: Math.PI }, { x: 0, z: 2 }), false, 'facing away');
  assert.equal(run({ x: 0, z: 0, heading: Math.PI / 2 }, { x: 2, z: 0 }), true, 'heading PI/2 faces +x');
  assert.equal(run({ x: 0, z: 0, heading: 0 }, null), false, 'no friend');
  assert.equal(run({ x: 0, z: 0, heading: 0 }, { x: 0, z: 0 }), true, 'standing on top of it counts');
});

// ---- the renderer: the friend's pill follows the timer, herd labels do not ----

function stubThree() {
  class Vec { constructor() { this.x = 0; this.y = 0; this.z = 0; } set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } }
  class Obj {
    constructor() { this.children = []; this.visible = true; this.position = new Vec(); this.scale = new Vec(); this.userData = {}; this.name = ''; }
    add(...o) { o.forEach((c) => this.children.push(c)); }
  }
  return { Group: Obj, Sprite: class extends Obj { constructor(m) { super(); this.material = m; } },
    SpriteMaterial: class { constructor(o) { Object.assign(this, o); } }, CanvasTexture: class {} };
}
const flatDoc = { createElement: () => ({ getContext: () => new Proxy({}, { get: () => () => {}, set: () => true }) }) };

test('name labels: the friend pill shows on appear, fades, hides while heeling, and herd labels stay proximity-based', () => {
  const { SA, clock } = setup();
  const THREE = stubThree();
  const scene = new THREE.Group(), animals = new THREE.Group(), friendGroup = new THREE.Group();
  const herd = new THREE.Group(); herd.name = 'pato#0'; herd.position.set(2, 0, 2); animals.add(herd);
  SA.names.give('pato#0', 'luna', 'rapido');
  let fr = { id: 'conejo#1', animalId: 'conejo', text: 'Coco el valiente' }, view = { id: 'conejo#1', x: 1, z: 1, lift: 0 };
  SA.friend = { current: () => fr, view: () => view };
  const timer = SA.friendLabelTimer.create({ now: clock.now });
  const labels = SA.render.createNameLabels(THREE, { scene, animals, doc: flatDoc, friend: friendGroup, friendTimer: timer });
  const sprites = () => labels.group.children;
  const friendSprite = () => sprites().find((s) => s.visible && s.material.opacity > 0 && s.position.x === view.x);
  const player = { x: 0, z: 0, heading: Math.PI };   // facing away, so only appear/rename/pet can show it

  labels.update(0.1, player);
  assert.equal(labels.count(), 2, 'friend (appeared) + the herd animal');
  assert.ok(friendSprite());
  clock.tick(2.75); labels.update(0.1, { ...player, x: 0.5 });
  const fading = sprites().find((s) => s.position.x === 1);
  assert.ok(fading.material.opacity > 0 && fading.material.opacity < 1, 'fading');
  clock.tick(0.5); labels.update(0.1, { ...player, x: 0.6 });
  assert.equal(labels.count(), 1, 'friend hidden while heeling; the herd label is untouched');
  assert.ok(sprites().find((s) => s.position.x === 2 && s.visible), 'herd label still shown');

  SA.names.give('conejo#1', 'luna', 'rapido'); fr = { ...fr, text: 'Luna la rápida' };   // rename
  labels.update(0.1, { ...player, x: 0.7 });
  assert.equal(labels.count(), 2, 'a rename shows it again');
  clock.tick(4); labels.update(0.1, { ...player, x: 0.8 });
  assert.equal(labels.count(), 1);
  timer.trigger(); labels.update(0.1, { ...player, x: 0.9 });   // a pet
  assert.equal(labels.count(), 2);
});
