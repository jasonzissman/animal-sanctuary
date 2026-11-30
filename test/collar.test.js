// AS-0403: the golden collar on the animal friend: pure neck lookup (SA.collar) and the ring drawn by render/friend.js (real three.js, no WebGL).
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadGame } from './helpers/vm.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js', 'game/collar.js'];

test('neck height is derived from each animal\'s head and body data, below the head and finite for every animal', () => {
  const SA = loadGame(DATA);
  const all = SA.data.all('animals');
  assert.ok(all.length > 20);
  for (const a of all) {
    const head = a.parts.find((p) => p.part === 'cabeza');
    const plan = SA.collar.plan(a);
    if (!head) continue;
    assert.ok(plan, a.id);
    for (const k of ['y', 'z', 'r', 'tube', 'tilt']) assert.ok(Number.isFinite(plan[k]), a.id + '.' + k);
    assert.ok(plan.r > 0 && plan.tube > 0, a.id);
    assert.ok(plan.y <= head.offset[1] + 1e-9, a.id + ': the ring is not above the head centre');
  }
  const mono = SA.data.get('animals', 'mono');            // head y 1.45, scale 0.65, body y 0.8
  const p = SA.collar.plan(mono);
  assert.ok(p.y < 1.45 && p.y > 0.8);
  assert.equal(SA.collar.neckHeight(mono), p.y);
  assert.notEqual(SA.collar.neckHeight(SA.data.get('animals', 'camello')), SA.collar.neckHeight(mono));   // per-animal heights
});

test('an explicit collar in the data wins; bad collar data fails validation; no parts means no plan', () => {
  const SA = loadGame(DATA);
  const base = JSON.parse(JSON.stringify(SA.data.get('animals', 'conejo')));
  assert.equal(SA.collar.plan({ parts: [{ part: 'cuerpo', scale: 1, offset: [0, 1, 0] }] }), null);
  assert.equal(SA.collar.plan(null), null);
  const p = SA.collar.plan({ ...base, collar: { y: 2.5, z: 0.4, r: 0.3 } });
  assert.equal(p.y, 2.5); assert.equal(p.z, 0.4); assert.equal(p.r, 0.3);
  assert.throws(() => SA.data.register('animals', [{ ...base, id: 'cuello', collar: { y: 1, z: 0 } }]), /collar\.r/);
});

test('the camel\'s collar is a data override that wraps its leaning neck (AS-0509); an explicit tilt is validated', () => {
  const SA = loadGame(DATA);
  const camel = SA.data.get('animals', 'camello');
  assert.ok(camel.collar, 'the derived spot lands on the head, so the camel declares its own');
  const p = SA.collar.plan(camel);
  assert.equal(p.y, camel.collar.y); assert.equal(p.tilt, camel.collar.tilt);
  // The ring's normal (0, -sin t, cos t) follows the neck segment, which leans ~15 degrees from vertical (mostly y).
  assert.ok(-Math.sin(p.tilt) > 0.9 && Math.cos(p.tilt) > 0);
  // The ring centre lies on the middle neck segment ('cabeza' extra, a cylinder), within its half-length.
  const seg = camel.parts.find((e) => e.part === 'cabeza').also[2];
  assert.ok(Math.hypot(p.y - seg.offset[1], p.z - seg.offset[2]) < seg.scale[1] / 2);
  assert.equal(SA.collar.plan({ ...camel, collar: { y: 1, z: 0, r: 0.2 } }).tilt === camel.collar.tilt, false);   // no tilt given: derived
  const base = JSON.parse(JSON.stringify(SA.data.get('animals', 'conejo')));
  assert.throws(() => SA.data.register('animals', [{ ...base, id: 'cuellotorcido', collar: { y: 1, z: 0, r: 0.2, tilt: 'x' } }]), /collar\.tilt/);
});

test('the friend shows a gold ring at the neck only while collar-dorado is owned', () => {
  const ctx = vm.createContext({ console });
  ctx.window = ctx; ctx.self = ctx;
  for (const f of ['game/vendor/three.min.js', ...DATA, 'game/map.js', 'game/spacing.js', 'game/animal-plan.js', 'game/render/instances.js',
    'game/render/animals.js', 'game/render/friend.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  const SA = ctx.window.SA, THREE = ctx.THREE;
  let owned = false;
  SA.treasure = { has: (id) => owned && id === 'collar-dorado' };
  const view = { x: 3, z: 3, heading: 0, lift: 0, mode: 'sit', moving: false, pop: null };
  const thing = { current: () => ({ id: 'a', animalId: 'conejo' }), step: () => view };
  const scene = new THREE.Scene();
  const f = SA.render.createFriend(THREE, { scene, thing, getPlayer: () => ({ x: 0, z: 0 }), solids: [] });
  f.update(0.1);
  const ring = () => { let r = null; f.group.traverse((o) => { if (o.name === 'goldenCollar') r = o; }); return r; };
  assert.ok(ring(), 'built, hidden until owned');
  assert.equal(ring().visible, false);
  owned = true;
  f.update(0.6);
  assert.equal(ring().visible, true);
  assert.ok(Math.abs(ring().position.y - SA.collar.neckHeight(SA.data.get('animals', 'conejo'))) < 1e-9);
  owned = false;
  f.update(0.6);
  assert.equal(ring().visible, false);
});
