// AS-0391: the selva's sunny clearings: seeded plan free of trees and undergrowth, lighter ground, bright instanced flowers, walkable.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadShipped } from './helpers/vm.js';
import { ChunkObj, UnitGeom, BufferGeom, Sphere, Vec3 } from './helpers/chunk-stubs.js';

const BASE = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/plants.js', 'game/mountain-trail.js', 'game/map.js',
  'game/peaks.js', 'game/save.js', 'game/station.js', 'game/player.js', 'game/forest-streams.js', 'game/forest-paths.js', 'game/fallen-logs.js', 'game/surfaces.js',
  'game/lookouts.js', 'game/perch.js', 'game/climb.js', 'game/jungle-plan.js', 'game/jungle-undergrowth-plan.js', 'game/jungle-flowers-plan.js', 'game/decor-plan.js',
  'game/terrain-color.js'];
const SA = loadShipped(BASE);
const M = SA.map, JP = SA.junglePlan, L = JP.get(), clearings = L.clearings;

test('the selva has 1-2 sunny clearings: round, dry, deterministic, clear of everything', () => {
  assert.ok(clearings.length >= 1 && clearings.length <= 2, 'count ' + clearings.length);
  assert.deepEqual(JP.layout().clearings, clearings);
  assert.deepEqual(JP.layout(5).giants.length >= 3, true);
  assert.deepEqual(JP.layout().giants, L.giants, 'the trees and the waterfall are unchanged by the clearings');
  for (const c of clearings) {
    assert.equal(M.biomeAt(c.x), 'selva');
    assert.ok(c.r >= 5 && c.r <= 7);
    for (let a = 0; a < 16; a++) {
      const x = c.x + Math.cos(a * Math.PI / 8) * c.r, z = c.z + Math.sin(a * Math.PI / 8) * c.r;
      assert.equal(M.biomeAt(x), 'selva', 'rim in the selva');
      assert.ok(!M.isWater(x, z) && !M.nearWater(x, z, 0), 'rim dry');
      assert.ok(!SA.player.inSpawnZone(x, z) && !SA.station.inFootprint(x, z, 0) && !SA.lookouts.near(x, z, 0) && !SA.surfaces.near(x, z, 0));
    }
    for (const g of L.giants) assert.ok(Math.hypot(g.x - c.x, g.z - c.z) > c.r + g.solidR + 2, `${g.id} stays outside`);
    if (L.waterfall) assert.ok(Math.hypot(L.waterfall.cx - c.x, L.waterfall.cz - c.z) > c.r + L.waterfall.r);
    assert.ok(JP.inClearing(c.x, c.z) && !JP.inClearing(c.x + c.r + 1, c.z));
  }
});

test('no giant tree, decor tree or undergrowth plant stands in a clearing', () => {
  for (const d of SA.decorPlan.plan()) for (const c of clearings) assert.ok(Math.hypot(d.x - c.x, d.z - c.z) > c.r, `decor ${d.decor} inside ${c.id}`);
  for (const p of JP.undergrowthGet().plants) for (const c of clearings) assert.ok(Math.hypot(p.x - c.x, p.z - c.z) > c.r, 'undergrowth inside ' + c.id);
  for (const g of L.giants) assert.ok(!JP.inClearing(g.x, g.z));
  assert.ok(JP.undergrowthGet().plants.length >= 300, 'the undergrowth is still dense');
});

test('the ground is a lighter tint in the clearing and fades to the jungle soil beyond it', () => {
  const c = clearings[0], inside = SA.terrain.groundColor(c.x, c.z, c.y, 1), far = SA.terrain.groundColor(c.x + c.r + JP.TINT_FADE + 2, c.z, c.y, 1);
  assert.equal(JP.clearingStrength(c.x, c.z), 1);
  assert.equal(JP.clearingStrength(c.x + c.r + JP.TINT_FADE + 0.1, c.z), 0);
  assert.ok(JP.clearingStrength(c.x + c.r + 1, c.z) > 0 && JP.clearingStrength(c.x + c.r + 1, c.z) < 1);
  const lum = (o) => o.r + o.g + o.b;
  assert.ok(lum(inside) > lum(far) + 0.5, `lighter: ${lum(inside)} vs ${lum(far)}`);
  assert.ok(inside.g > inside.r && inside.g > inside.b, 'green grass');
});

test('bright flowers in several colours fill the clearings, ring them and edge the undergrowth, capped', () => {
  const F = JP.flowersGet();
  assert.deepEqual(JP.flowers(), F);
  assert.ok(F.length >= 40 && F.length <= JP.FLOWER_MAX, 'count ' + F.length);
  assert.ok(new Set(F.map((f) => f.color)).size >= 5, 'several colours');
  assert.ok(F.every((f) => f.color >= 0 && f.color < JP.FLOWER_COLORS.length && f.h > 0.3 && f.h < 0.7));
  for (const spot of ['claro', 'borde', 'maleza']) assert.ok(F.some((f) => f.spot === spot), spot);
  const inCl = F.filter((f) => f.spot === 'claro');
  assert.ok(inCl.every((f) => JP.inClearing(f.x, f.z)));
  assert.ok(inCl.length >= 40 * clearings.length / 2);
  for (const f of F) {
    assert.ok(!M.nearWater(f.x, f.z, 0) && !JP.near(f.x, f.z, 0) && JP.corridorDistance(f.x, f.z) >= JP.CORRIDOR_HALF, `${f.spot} flower somewhere blocked`);
    assert.ok(!SA.player.inSpawnZone(f.x, f.z) && !SA.station.inFootprint(f.x, f.z, 0));
    assert.ok(Math.abs(f.y - M.groundHeight(f.x, f.z)) < 1e-9);
  }
});

test('the clearing is walkable: the player crosses it with the real obstacle list, nothing blocks', () => {
  const c = clearings[0], solids = JP.solids();
  let s = { x: c.x - c.r * 0.8, z: c.z, heading: Math.PI / 2 };   // heading PI/2 walks toward +x
  for (let i = 0; i < 200 && s.x <= c.x; i++) s = SA.player.step(s, { forward: 1 }, 0.05, solids);   // until it is past the middle (the radius depends on the map size)
  s = SA.player.step(s, { forward: 1 }, 0.05, solids);
  assert.ok(s.x > c.x, `crossed the middle: ${s.x} vs ${c.x}`);
  assert.ok(Math.abs(s.z - c.z) < 0.01, 'never pushed aside');
  assert.ok(JP.solids().every(([x, z, r]) => Math.hypot(x - c.x, z - c.z) > c.r + r), 'no solid inside');
});

test('renderers: InstancedMesh flowers with shared materials and one shaft material, nothing allocated per frame (stub THREE)', () => {
  const log = { inst: [], meshes: [], allocs: 0 };
  class Obj extends ChunkObj { constructor() { super(); log.allocs++; } }
  class Color { set() { return this; } }
  class Inst extends Obj { constructor(g, m, n) { super(); Object.assign(this, { count: n, geometry: g, material: m, instanceMatrix: {} }); log.inst.push(this); } setMatrixAt() {} setColorAt() { this.instanceColor = {}; } }
  class Mesh extends Obj { constructor(g, m) { super(); Object.assign(this, { geometry: g, material: m }); log.meshes.push(this); } }
  const geo = class extends UnitGeom { constructor() { super(); log.allocs++; } };
  class BufGeo extends BufferGeom { constructor() { super(); this.attrs = this.attributes; } computeBoundingSphere() { this.boundingSphere = new Sphere(new Vec3(), 5); } }
  const T = { Group: Obj, Object3D: Obj, Color, InstancedMesh: Inst, Mesh, MeshPhongMaterial: class { constructor(o) { Object.assign(this, o); } },
    MeshBasicMaterial: class { constructor(o) { Object.assign(this, o); } }, CylinderGeometry: geo, SphereGeometry: geo, DoubleSide: 2, AdditiveBlending: 2,
    Vector3: Vec3, Sphere, BufferGeometry: BufGeo, BufferAttribute: class { constructor(a, n) { this.array = a; this.itemSize = n; } } };
  const R = loadShipped([...BASE, 'game/chunks.js', 'game/render/chunked-instances.js', 'game/render/jungle-flowers.js', 'game/render/jungle-clearing.js', 'game/daynight.js']);
  const scene = new Obj(), fv = R.render.createJungleFlowers(T, { scene }), cv = R.render.createJungleClearings(T, { scene });
  assert.equal(scene.children.length, 2);
  assert.ok(log.inst.length >= 3 && log.inst.length % 3 === 0, 'three looks per ground cell');
  const nFlowers = R.junglePlan.flowersGet().length;
  assert.equal(log.inst.filter((m) => m.name.startsWith('jungle-flower-stems')).reduce((s, m) => s + m.count, 0), nFlowers, 'every flower in exactly one cell');
  assert.ok(log.inst.every((m) => m.frustumCulled !== false && m.geometry.boundingSphere.radius > 0), 'culled by a real sphere');
  assert.equal(new Set(log.inst.map((m) => m.material)).size, 3, 'one shared material per look');
  assert.ok(log.inst.find((m) => m.name.startsWith('jungle-flower-blooms')).instanceColor, 'bloom colours per instance');
  const st = fv.stats();
  assert.equal(st.drawCalls, log.inst.length);
  assert.ok(log.meshes.every((m) => m.frustumCulled !== false && m.geometry.boundingSphere), 'shafts are culled by their own sphere');
  assert.ok(st.colors >= 5);
  assert.equal(log.meshes.length, clearings.length);
  assert.equal(new Set(log.meshes.map((m) => m.material)).size, 1, 'one shaft material');
  const before = log.allocs;
  for (let i = 0; i < 120; i++) cv.update(1 / 60);
  assert.equal(log.allocs, before, 'nothing allocated per frame');
  const op = log.meshes[0].material.opacity;
  assert.ok(op > 0 && op <= 0.25);
  assert.equal(cv.stats().shafts, clearings.length);
  assert.equal(cv.stats().drawCalls, clearings.length, 'still one draw call per clearing (all rays in one mesh)');
  assert.equal(log.meshes[0].material.vertexColors, true);
  assert.ok(log.meshes[0].geometry.attrs.color.array.length === log.meshes[0].geometry.attrs.position.array.length);
  // night fade: at full dark the shared material goes to zero
  const clock = R.daynight.instance(), real = clock.dark;
  clock.dark = () => 1; cv.update(1 / 60);
  assert.equal(log.meshes[0].material.opacity, 0, 'invisible at night');
  clock.dark = real; cv.update(1 / 60);
  assert.ok(log.meshes[0].material.opacity > 0);
});

test('sun rays: slanted toward the sun, fade to zero at the top and across the edges, under the canopy', () => {
  const R = loadShipped([...BASE, 'game/render/jungle-clearing.js']);
  const sun = { x: -30, y: 50, z: 20 };
  const giantH = Math.min(...R.junglePlan.get().giants.map((g) => g.height));
  for (const c of clearings) {
    const d = R.render.sunRays(c, sun), n = d.positions.length / 3;
    assert.equal(d.colors.length, d.positions.length);
    assert.ok(d.indices.length % 3 === 0 && d.indices.every((i) => i >= 0 && i < n));
    assert.ok(d.top > 4 && d.top <= giantH * 0.7, 'ends well under the canopy: ' + d.top);
    const vert = (i) => ({ x: d.positions[i * 3], y: d.positions[i * 3 + 1], z: d.positions[i * 3 + 2], k: Math.max(d.colors[i * 3], d.colors[i * 3 + 1], d.colors[i * 3 + 2]) });
    const vs = Array.from({ length: n }, (_, i) => vert(i));
    const maxY = Math.max(...vs.map((v) => v.y)), minY = Math.min(...vs.map((v) => v.y));
    assert.ok(minY >= c.y, 'never below the grass');
    assert.ok(vs.filter((v) => v.y > maxY - 1e-6).every((v) => v.k === 0), 'every vertex at the top is black (no visible top edge)');
    assert.ok(vs.filter((v) => v.y < minY + 0.1).every((v) => v.k <= 0.3), 'faint foot');
    assert.ok(Math.max(...vs.map((v) => v.k)) > 0.9, 'the body is bright');
    // each ray (12 vertices): the centre column leans toward the sun, the side columns are black
    assert.equal(n % 12, 0);
    for (let r = 0; r < n / 12; r++) {
      const base = vs[r * 12 + 1], tip = vs[r * 12 + 10];
      assert.ok(tip.x < base.x - 1 && tip.z > base.z + 0.5, 'leans toward the sun (-x, +z)');
      assert.ok(Math.abs((tip.x - base.x) / (tip.y - base.y) - sun.x / sun.y) < 1e-9);
      for (let row = 0; row < 4; row++) assert.ok(vs[r * 12 + row * 3].k === 0 && vs[r * 12 + row * 3 + 2].k === 0, 'soft side edges');
    }
  }
});

test('load order and scene wiring', () => {
  const html = fs.readFileSync('index.html', 'utf8'), man = fs.readFileSync('game/manifest.js', 'utf8');
  for (const t of [html, man]) {
    const at = (f) => t.indexOf(f);
    assert.ok(at('game/jungle-undergrowth-plan.js') < at('game/jungle-flowers-plan.js') && at('game/jungle-flowers-plan.js') < at('game/decor-plan.js'));
    assert.ok(at('game/render/jungle-flowers.js') > 0 && at('game/render/jungle-clearing.js') < at('game/render/scene.js'));
  }
  const scene = fs.readFileSync('game/render/scene.js', 'utf8');
  assert.ok(scene.includes('createJungleFlowers') && scene.includes('createJungleClearings') && scene.includes('clearings.update(dt)'));
  assert.ok(!/flower|clearing/i.test(scene.split('function obstacles()')[1].split('}))')[0]), 'never an obstacle');
});
