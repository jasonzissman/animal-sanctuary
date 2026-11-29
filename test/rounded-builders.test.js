import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadGame } from './helpers/vm.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js', 'game/map.js', 'game/animal-plan.js'];
const NEW = ['capsule', 'ellipsoid', 'tube', 'curl', 'leaf'];

function renderCtx() {
  const ctx = vm.createContext({ console });
  ctx.window = ctx;
  ctx.self = ctx;
  for (const f of ['game/vendor/three.min.js', ...DATA, 'game/render/zigzag.js', 'game/render/instances.js', 'game/render/animals.js']) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  }
  return ctx;
}

test('AS-0533: the rounded builders are registered and a part accepts each one', () => {
  const SA = loadGame(DATA.slice(0, 3));
  for (const b of NEW) {
    assert.ok(SA.parts.BUILDERS.includes(b), b);
    const id = 'zz' + b;
    const p = { id, key: id, label: { es: 'las zz', en: 'zz' }, gender: 'f', number: 'pl', builder: b, anchor: 'top', reaction: 'wiggle' };
    assert.doesNotThrow(() => SA.data.register('parts', [p]), b);
  }
});

test('AS-0533: no default part builder is a box; wings, fins, feathers and fur are rounded', () => {
  const SA = loadGame(DATA.slice(0, 3));
  for (const p of SA.data.all('parts')) assert.notEqual(p.builder, 'box', p.key);
  const b = (k) => SA.data.get('parts', k).builder;
  assert.equal(b('alas'), 'leaf');
  assert.equal(b('aletas'), 'leaf');
  assert.equal(b('plumas'), 'leaf');
  assert.equal(b('pelo'), 'ellipsoid');
});

test('AS-0533: each rounded builder builds a unit-sized geometry with normals', () => {
  const { SA, THREE } = renderCtx();
  for (const b of NEW) {
    const geo = SA.render.unitGeometry(THREE, b);
    const pos = geo.attributes.position;
    assert.ok(pos.count > 20, b);
    assert.ok(geo.attributes.normal && geo.attributes.normal.count === pos.count, b + ' normals');
    for (let i = 0; i < pos.count; i++) {
      assert.ok(Number.isFinite(pos.getX(i) + pos.getY(i) + pos.getZ(i)), b + ' finite');
      assert.ok(Math.abs(pos.getX(i)) <= 0.51 && Math.abs(pos.getY(i)) <= 0.51, `${b} fits the unit box in x/y`);
    }
  }
  const tube = SA.render.unitGeometry(THREE, 'tube').attributes.position;
  let tipZ = -Infinity;
  for (let i = 0; i < tube.count; i++) tipZ = Math.max(tipZ, tube.getZ(i));
  assert.ok(tipZ > 0.3, 'a tube bends toward +z at its tip');
  assert.throws(() => SA.render.unitGeometry(THREE, 'torus'), /unknown builder/);
});

test('AS-0533: tube thins toward the tip and the leaf closes at both ends', () => {
  const { SA } = renderCtx();
  const tp = SA.render.tubeProfile(), lp = SA.render.leafProfile();
  assert.equal(tp[0][0], 0);
  assert.equal(tp[tp.length - 1][0] < 0.2, true);
  assert.ok(Math.max(...tp.slice(0, 4).map((p) => p[0])) > Math.max(...tp.slice(-4).map((p) => p[0])), 'thick base, thin tip');
  assert.ok(lp[0][0] < 1e-9 && lp[lp.length - 1][0] < 1e-9, 'a leaf closes at both ends');
  assert.ok(lp.every((p) => p[0] <= 0.5 + 1e-9));
});

test('AS-0533: the geometry cache shares one rounded geometry between animals (no extra geometries per animal)', () => {
  const { SA, THREE } = renderCtx();
  const group = SA.render.buildAnimals(THREE);
  const byGeo = new Map();
  for (const g of group.children) for (const m of g.children) {
    if (m.userData.pick || !m.geometry) continue;
    byGeo.set(m.geometry, (byGeo.get(m.geometry) || 0) + 1);
  }
  const wings = group.children.flatMap((g) => g.children).filter((m) => !m.userData.pick && m.userData.part === 'alas');
  assert.ok(wings.length > 2, 'animals have wings');
  assert.ok(wings.every((m) => m.geometry === wings[0].geometry || m.geometry.type === wings[0].geometry.type));
  const shared = new Set(wings.map((m) => m.geometry));
  assert.ok(shared.size <= 2, 'wings share a geometry (plain, or its shaded copy)');
  assert.ok(wings.every((m) => m.geometry.type === 'LatheGeometry'), 'wings are leaf lathes, not boxes');
});

test('AS-0533: a tube or curl tail lies back along z like a cone', () => {
  const SA = loadGame(DATA);
  const a = JSON.parse(JSON.stringify(SA.data.get('animals', 'conejo')));
  for (const b of ['tube', 'curl']) {
    a.parts.find((x) => x.part === 'cola').builder = b;
    const tail = SA.animalPlan.plan(a).find((s) => s.part === 'cola');
    assert.equal(tail.builder, b);
    assert.ok(tail.rotation[0] < 0, b + ' points its tip back');
  }
});
