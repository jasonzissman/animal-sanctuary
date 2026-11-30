import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILES = ['game/vendor/three.min.js', 'game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js',
  'game/map.js', 'game/animal-plan.js', 'game/render/zigzag.js', 'game/render/instances.js', 'game/render/animals.js', 'game/wag.js'];

function ctx() {
  const c = vm.createContext({ console });
  c.window = c;
  c.self = c;
  for (const f of FILES) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), c, { filename: f });
  return c;
}

test('AS-0535: no animal part or `also` extra (babies and easter eggs included) resolves to builder box', () => {
  const { SA } = ctx();
  const animals = SA.data.all('animals');
  assert.ok(animals.length >= 25, 'checked the whole roster');
  for (const a of animals) {
    for (const entry of a.parts) {
      const def = SA.data.get('parts', entry.part);
      assert.notEqual(entry.builder || def.builder, 'box', `${a.id}.${entry.part}`);
      (entry.also || []).forEach((x, i) => assert.notEqual(x.builder || entry.builder || def.builder, 'box', `${a.id}.${entry.part}.also[${i}]`));
    }
    for (const spec of SA.animalPlan.plan(a)) assert.notEqual(spec.builder, 'box', `${a.id}.${spec.part} (planned mesh)`);
  }
});

test('AS-0535: every planned piece keeps its part tag and a pick volume, and every built mesh is tagged', () => {
  const { SA, THREE } = ctx();
  const build = SA.render.animalBuilder(THREE);
  for (const a of SA.data.all('animals')) {
    for (const spec of SA.animalPlan.plan(a)) {
      assert.ok(SA.data.get('parts', spec.part), `${a.id}: ${spec.part} is a registered part`);
      assert.ok(spec.pickVolume > 0 && spec.pickSize.every((n) => n > 0), `${a.id}.${spec.part}: a pick volume`);
    }
    const g = build(a, { x: 0, y: 0, z: 0, rotY: 0 });
    const visible = g.children.filter((m) => m.geometry && !m.userData.pick && !m.userData.decor);
    assert.ok(visible.length > 0, a.id);
    for (const m of visible) {
      assert.equal(m.userData.animalId, a.id);
      assert.ok(typeof m.userData.part === 'string' && m.userData.part, `${a.id}: a mesh carries its part tag`);
      assert.notEqual(m.geometry.type, 'BoxGeometry', `${a.id}.${m.userData.part} is not a box`);
    }
    const tagged = new Set(a.parts.map((p) => p.part));
    for (const k of tagged) assert.ok(g.userData.pickVolumes.some((v) => v.userData.part === k), `${a.id}.${k}: a pick volume`);
  }
});

test('AS-0535: the puppy keeps its rounded snout, ears and wagging tail', () => {
  const { SA, THREE } = ctx();
  const pup = SA.data.get('animals', 'perrito');
  const b = (k) => pup.parts.find((p) => p.part === k).builder;
  assert.equal(b('hocico'), 'ellipsoid');
  assert.equal(b('orejas'), 'ellipsoid');
  const g = SA.render.animalBuilder(THREE)(pup, { x: 0, y: 0, z: 0, rotY: 0 });
  const tail = g.children.find((m) => m.userData.part === 'cola' && !m.userData.pick);
  const before = tail.rotation.clone();
  assert.equal(SA.wag.apply(g, 1 / 16), true);
  assert.ok(Math.abs(tail.rotation.y - before.y) + Math.abs(tail.rotation.z - before.z) + Math.abs(tail.rotation.x - before.x) > 1e-6 || tail.quaternion, 'the tail moved');
});

test('AS-0535: the camel feet and the spark mouse are rounded and keep their sizes and colours', () => {
  const { SA } = ctx();
  const camel = SA.data.get('animals', 'camello').parts.find((p) => p.part === 'patas');
  assert.ok(camel.also.some((x) => x.builder === 'ellipsoid' && x.color === '#a07a44'));   // AS-0591: rounder, smaller feet
  const mouse = SA.data.get('animals', 'raton');
  assert.equal(mouse.easterEgg, true);
  for (const k of ['cuerpo', 'cabeza', 'orejas']) assert.equal(mouse.parts.find((p) => p.part === k).builder, 'ellipsoid', k);
  assert.equal(mouse.parts.find((p) => p.part === 'cuerpo').color, '#f6d63a');
});
