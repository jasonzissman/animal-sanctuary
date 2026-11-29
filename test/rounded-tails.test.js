import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILES = ['game/vendor/three.min.js', 'game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js',
  'game/map.js', 'game/animal-plan.js', 'game/render/zigzag.js', 'game/render/instances.js', 'game/render/animals.js', 'game/wag.js'];
const ROUNDED = ['ellipsoid', 'tube', 'leaf', 'curl', 'zigzag'];   // zigzag (the spark mouse's bolt) is round bars and ball corners since AS-0534

function ctx() {
  const c = vm.createContext({ console });
  c.window = c;
  c.self = c;
  for (const f of FILES) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), c, { filename: f });
  return c;
}

test('AS-0534: every species (babies and easter eggs too) has exactly one tail mesh, a rounded builder and no `also` pieces', () => {
  const { SA } = ctx();
  let withTail = 0;
  for (const a of SA.data.all('animals')) {
    const entry = a.parts.find((p) => p.part === 'cola');
    if (!entry) continue;
    withTail++;
    assert.equal(entry.also, undefined, `${a.id}: the tail has no extra pieces`);
    assert.ok(ROUNDED.includes(entry.builder), `${a.id}: tail builder ${entry.builder} is rounded or tapered`);
    const specs = SA.animalPlan.plan(a).filter((s) => s.part === 'cola');
    assert.equal(specs.length, 1, `${a.id}: one tail mesh`);
    assert.notEqual(specs[0].builder, 'box');
    assert.ok(specs[0].pickVolume > 0 && specs[0].pickSize.every((n) => n > 0), `${a.id}: the tail keeps a pick volume`);
  }
  assert.ok(withTail >= 20, 'checked the whole roster, ' + withTail);
  for (const id of ['cerda', 'cerdito', 'patito', 'ratoncito', 'conejito', 'raton']) assert.ok(SA.data.get('animals', id).parts.some((p) => p.part === 'cola'), id);
});

test('AS-0534: the pig tail is a curl, fluffy tails are ellipsoids, long thin tails are tapered tubes', () => {
  const { SA } = ctx();
  const b = (id) => SA.data.get('animals', id).parts.find((p) => p.part === 'cola').builder;
  assert.equal(b('cerda'), 'curl');
  assert.equal(b('cerdito'), 'curl');
  for (const id of ['conejo', 'conejito', 'pato', 'patito', 'ardilla', 'zorrodesierto', 'oso']) assert.equal(b(id), 'ellipsoid', id);
  for (const id of ['perrito', 'ratoncampo', 'ratoncito', 'mono', 'serpiente', 'lagartija', 'camello', 'jaguar']) assert.equal(b(id), 'tube', id);
});

test('AS-0534: every tail mesh and pick volume carries its part tag, and the puppy wag still sweeps the one tube tail', () => {
  const c = ctx();
  const { SA, THREE } = c;
  const build = SA.render.animalBuilder(THREE);
  for (const a of SA.data.all('animals')) {
    if (!a.parts.some((p) => p.part === 'cola')) continue;
    const g = build(a, { x: 0, y: 0, z: 0, rotY: 0 });
    const tails = g.children.filter((m) => m.userData.part === 'cola' && !m.userData.pick);
    assert.equal(tails.length, 1, a.id + ': one visible tail mesh');
    assert.equal(tails[0].userData.animalId, a.id);
    assert.ok(g.userData.pickVolumes.some((v) => v.userData.part === 'cola'), a.id + ': a tail pick volume');
  }
  const pup = build(SA.data.get('animals', 'perrito'), { x: 0, y: 0, z: 0, rotY: 0 });
  const tail = pup.children.find((m) => m.userData.part === 'cola' && !m.userData.pick);
  const end = (y) => { tail.updateMatrix(); return new THREE.Vector3(0, y, 0).applyMatrix4(tail.matrix); };
  const base0 = end(-0.5);
  assert.equal(SA.wag.apply(pup, 1 / 16), true);
  const tipR = end(0.5);
  SA.wag.apply(pup, 3 / 16);
  assert.ok(Math.abs(tipR.x - end(0.5).x) > 0.2, 'the tube tip sweeps side to side');
  assert.ok(end(-0.5).distanceTo(base0) < 1e-6, 'the base stays on the body');
});
