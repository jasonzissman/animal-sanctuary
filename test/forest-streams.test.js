import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { loadGame } from './helpers/vm.js';

// Forest streams (AS-0301): seeded pure layout that ends in the river, crosses a forest path at a stepping-stone ford, and animals keep out of it.
const BASE = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/plants.js', 'game/map.js', 'game/peaks.js', 'game/save.js',
  'game/station.js', 'game/player.js', 'game/forest-paths.js'];
const SA = loadGame([...BASE, 'game/forest-streams.js', 'game/wander.js', 'game/decor-plan.js', 'game/ground-cover-plan.js']);
const FS = SA.forestStreams, FP = SA.forestPaths, M = SA.map;
const bosque = M.biomeRange('bosque');

test('layout returns 1-2 streams that start dry in the bosque and end in the river', () => {
  const list = FS.layout();
  assert.ok(list.length >= 1 && list.length <= 2, `streams: ${list.length}`);
  for (const s of list) {
    assert.ok(s.points.length >= 12, s.id);
    s.points.forEach(([x, z], i) => {
      assert.ok(x > bosque.lo && x < bosque.hi && z > M.BOUNDS.minZ && z < M.BOUNDS.maxZ, `${s.id} outside the bosque at ${x},${z}`);
      if (i < s.points.length - 2) assert.ok(!M.isWater(x, z), `${s.id} point ${i} is in the river`);
      assert.ok(!SA.player.inSpawnZone(x, z) && !SA.station.inFootprint(x, z), `${s.id} on the spawn/station`);
    });
    const [lx, lz] = s.points[s.points.length - 1];
    assert.ok(M.isWater(lx, lz), `${s.id} does not end in the river`);
    assert.ok(Math.abs(lx - M.riverX(lz)) < M.RIVER.halfWidth, `${s.id} ends away from the river centre`);
  }
});

test('layout is deterministic per seed, and the seed changes it', () => {
  assert.deepEqual(FS.layout(), FS.layout());
  assert.deepEqual(FS.layout(FS.SEED), FS.streams());
  assert.notDeepEqual(FS.layout(FS.SEED + 1), FS.layout());
  for (const seed of [1, 2, 3, 4, 9, 21]) assert.ok(FS.layout(seed).length >= 1, `seed ${seed} gave no stream`);
});

test('each stream crosses a forest path at its ford, and stepping stones span the water there', () => {
  assert.ok(FP.paths().length >= 2);
  for (const s of FS.streams()) {
    assert.ok(FP.onPath(s.ford.x, s.ford.z, 0.3), `${s.id} ford is off every path`);
    assert.ok(FS.inWater(s.ford.x, s.ford.z), `${s.id} ford is not in the water`);
    const near = s.stones.filter((t) => Math.hypot(t.x - s.ford.x, t.z - s.ford.z) < 2);
    assert.ok(near.length >= 4, `${s.id} ford stones: ${near.length}`);
    assert.ok(s.stones.length > near.length, `${s.id} has no stones further along`);
    for (const t of s.stones) {
      assert.ok(FS.inWater(t.x, t.z, 0.2), `${s.id} stone beside the water at ${t.x},${t.z}`);
      assert.ok(t.r > 0.2 && t.r < 0.5 && t.h > 0.2 && t.h < 0.5);
    }
  }
});

test('stones are low solids [x, z, r, h]: a hop clears them and the player may stand on top', () => {
  const solids = FS.stoneSolids();
  assert.equal(solids.length, FS.streams().reduce((n, s) => n + s.stones.length, 0));
  const [x, z, r, h] = solids[0];
  assert.ok(h > 0);
  assert.equal(SA.player.floorAt(x, z, solids, 0), 0, 'a walker is not on top');
  const top = SA.player.floorAt(x, z, solids, h);
  assert.ok(top >= h && top < 0.4, 'a jumper at the stone top stands on it');
});

test('stream water: inWater matches the width, is false far away, and allocates a stable answer', () => {
  const s = FS.streams()[0], mid = s.points[Math.floor(s.points.length / 2)];
  assert.ok(FS.inWater(mid[0], mid[1]));
  assert.ok(FS.distance(mid[0], mid[1]) < 1e-6);
  assert.ok(!FS.inWater(mid[0], mid[1] + 8) || FS.distance(mid[0], mid[1] + 8) < FS.HALF_MAX);
  assert.equal(FS.distance(-100, 30), Infinity);
  assert.ok(!FS.inWater(-100, 30));
  assert.ok(FS.halfWidth(0) < FS.halfWidth(1));
});

test('wandering animals never pick a target (or step) inside stream water', () => {
  for (const s of FS.streams()) {
    const mid = s.points[Math.floor(s.points.length / 2)];
    // Home: a dry spot about 2.5 m from the water, so the 6 m wander circle covers the stream.
    let home = null;
    for (const r of [2.5, 3, 3.5, 4]) for (let a = 0; a < 6.28 && !home; a += 0.3) {   // widen the ring when low ground flanks the stream (AS-0739 map)
      const x = mid[0] + Math.cos(a) * r, z = mid[1] + Math.sin(a) * r;
      if (!FS.inWater(x, z, 0.5) && !M.isWater(x, z) && M.biomeAt(x) === 'bosque' && M.groundHeight(x, z) > M.WATER_LEVEL + 0.5) home = { x, z };
    }
    assert.ok(home, `${s.id}: no dry home beside the stream`);
    for (const seed of [1, 2, 3, 4]) {
      const w = SA.wander.create({ movement: 'corre', biome: 'bosque', home, radius: 6, seed });
      let travelled = 0, px = home.x, pz = home.z;
      for (let i = 0; i < 6000; i++) {
        const p = w.update(0.05);
        travelled += Math.hypot(p.x - px, p.z - pz); px = p.x; pz = p.z;
        assert.ok(!FS.inWater(p.x, p.z, 0), `${s.id} seed ${seed}: animal in stream at ${p.x.toFixed(2)},${p.z.toFixed(2)}`);
      }
      assert.ok(travelled > 5, `${s.id} seed ${seed}: the animal never moved (${travelled.toFixed(1)} m)`);
    }
  }
});

test('scenery planners skip the stream water', () => {
  for (const d of SA.decorPlan.plan()) assert.ok(!FS.inWater(d.x, d.z, 0.5), `decor in the stream at ${d.x},${d.z}`);
  for (const g of SA.groundCoverPlan.plan())assert.ok(!FS.inWater(g.x, g.z), `plant in the stream at ${g.x},${g.z}`);
});

test('scripts load in order and the renderer is wired in', () => {
  const html = fs.readFileSync('index.html', 'utf8'), man = fs.readFileSync('game/manifest.js', 'utf8');
  const at = (t, f) => t.indexOf(f);
  for (const t of [html, man]) {
    assert.ok(at(t, 'game/forest-paths.js') < at(t, 'game/forest-streams.js') && at(t, 'game/forest-streams.js') < at(t, 'game/decor-plan.js'));
    assert.ok(at(t, 'game/forest-streams.js') < at(t, 'game/wander.js') && at(t, 'game/render/world.js') < at(t, 'game/render/forest-streams.js'));
    assert.ok(at(t, 'game/render/forest-streams.js') < at(t, 'game/render/scene.js'));
  }
  const scene = fs.readFileSync('game/render/scene.js', 'utf8');
  assert.ok(scene.includes('createForestStreams') && scene.includes('stoneSolids'));
  const renderer = fs.readFileSync('game/render/forest-streams.js', 'utf8');
  assert.ok(renderer.includes('applyWaterWave') && renderer.includes('InstancedMesh'));
  assert.ok(fs.readFileSync('game/wander.js', 'utf8').includes('forestStreams'));
});

test('with the real three.js: one water ribbon on the wave shader and one InstancedMesh of stones build', () => {
  const ctx = vm.createContext({ console });
  ctx.window = ctx; ctx.self = ctx;
  for (const f of ['game/vendor/three.min.js', ...BASE, 'game/forest-streams.js', 'game/terrain-color.js', 'game/render/world.js', 'game/chunks.js', 'game/render/chunked-instances.js', 'game/render/forest-streams.js']) {
    vm.runInContext(fs.readFileSync(f, 'utf8'), ctx, { filename: f });
  }
  const { THREE } = ctx, world = ctx.SA.render.buildWorld(THREE), scene = new THREE.Scene();
  const r = ctx.SA.render.createForestStreams(THREE, { scene, world });
  const st = r.stats(), streams = ctx.SA.forestStreams.streams();
  assert.equal(st.streams, streams.length);
  assert.equal(st.stones, streams.reduce((n, s) => n + s.stones.length, 0));
  assert.ok(st.waterTriangles > 60);
  const water = r.meshes[0];
  assert.equal(water.name, 'forest-stream-water');
  // AS-0731: the stones are chunked per ground cell; the instance counts still add up and every mesh is culled by a real sphere.
  assert.ok(r.stoneMeshes.length >= 1 && r.stoneMeshes.every((m) => m.isInstancedMesh && m.frustumCulled === true && m.geometry.boundingSphere.radius > 0));
  assert.equal(r.stoneMeshes.reduce((n, m) => n + m.count, 0), st.stones);
  assert.ok(r.meshes.every((m) => m.frustumCulled !== false), 'nothing opts out of frustum culling');
  assert.ok(scene.children.includes(r.group));
  const shader = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>' };
  water.material.onBeforeCompile(shader);
  assert.ok(shader.uniforms.uTime === world.userData.uTime && /sin\(/.test(shader.vertexShader), 'the stream rides the shared water wave');
  // Every ribbon vertex floats just above the terrain (never under it, never high above it).
  const p = water.geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const lift = p.getY(i) - ctx.SA.map.groundHeight(p.getX(i), p.getZ(i));
    assert.ok(lift > 0.05 && lift < 0.2, `ribbon lift ${lift}`);
  }
});

// Wet bank tint and foam edge (AS-0304).
const TC = loadGame([...BASE, 'game/forest-streams.js', 'game/terrain-color.js']);

test('wetBank is a smooth 0..1 falloff of the distance to a stream', () => {
  const T = TC.terrain;
  assert.equal(T.wetBank(0), 1);
  assert.equal(T.wetBank(1), 1);
  assert.equal(T.wetBank(T.WET_REACH), 0);
  assert.equal(T.wetBank(Infinity), 0);
  assert.equal(T.wetBank(NaN), 0);
  let prev = 1;
  for (let d = 1; d <= T.WET_REACH; d += 0.1) { const s = T.wetBank(d); assert.ok(s <= prev + 1e-9 && s >= 0 && s <= 1, `d=${d}`); prev = s; }
  const o = { r: 0.5, g: 0.6, b: 0.4 };
  T.applyWet(o, 0);
  assert.deepEqual(o, { r: 0.5, g: 0.6, b: 0.4 });
  T.applyWet(o, 1);
  assert.ok(o.r < 0.5 && o.g < 0.6 && o.b < 0.4, 'wet ground is darker');
});

test('terrain vertex colours beside a stream are darker than the same spot without streams, and unchanged far away', () => {
  const T = TC.terrain, st = TC.forestStreams.streams()[0];
  const bare = loadGame([...BASE, 'game/terrain-color.js']).terrain;
  const m = Math.floor(st.points.length / 2), mid = st.points[m], a = st.points[m - 1];
  const dx = mid[0] - a[0], dz = mid[1] - a[1], l = Math.hypot(dx, dz), nx = -dz / l, nz = dx / l;
  const lum = (c) => c.r + c.g + c.b;
  for (const off of [0.3, 1.2, 2.0]) {
    const x = mid[0] + nx * off, z = mid[1] + nz * off;
    assert.ok(TC.forestStreams.distance(x, z) < T.WET_REACH);
    assert.ok(lum(T.groundColor(x, z, 0, 7)) < lum(bare.groundColor(x, z, 0, 7)), `offset ${off}`);
  }
  let checked = 0;
  for (let x = -50; x < -2; x += 3.7) for (let z = -20; z < 20; z += 3.1) {
    if (TC.forestStreams.distance(x, z, T.WET_REACH) >= T.WET_REACH) { assert.deepEqual({ ...T.groundColor(x, z, 0, 7) }, { ...bare.groundColor(x, z, 0, 7) }); checked++; }
  }
  assert.ok(checked > 10);
});

test('the wet-bank tint fades smoothly past a stream\'s bounding box and source tip (no abrupt cut-off)', () => {
  const T = TC.terrain, FS = TC.forestStreams;
  assert.equal(FS.distance(1e4, 1e4, T.WET_REACH), Infinity);
  for (const st of FS.streams()) {
    const ends = [st.points[0], st.points[st.points.length - 1]];
    for (const q of st.points) ends.push(q);   // every vertex: covers the bbox extremes in all four directions
    for (const q of ends) for (const [ux, uz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      let prev = null;
      for (let d = 0; d <= 4; d += 0.25) {
        const x = q[0] + ux * d, z = q[1] + uz * d, s = T.wetBank(FS.distance(x, z, T.WET_REACH));
        if (prev !== null) assert.ok(Math.abs(s - prev) < 0.45, `jump ${prev} -> ${s} at (${x}, ${z})`);
        prev = s;
      }
    }
  }
});

test('with the real three.js: a thin foam strip hugs both banks of every stream', () => {
  const ctx = vm.createContext({ console });
  ctx.window = ctx; ctx.self = ctx;
  for (const f of ['game/vendor/three.min.js', ...BASE, 'game/forest-streams.js', 'game/terrain-color.js', 'game/render/world.js', 'game/chunks.js', 'game/render/chunked-instances.js', 'game/render/forest-streams.js']) {
    vm.runInContext(fs.readFileSync(f, 'utf8'), ctx, { filename: f });
  }
  const { THREE } = ctx, world = ctx.SA.render.buildWorld(THREE), scene = new THREE.Scene();
  const r = ctx.SA.render.createForestStreams(THREE, { scene, world });
  const foam = r.meshes.find((m) => m.name === 'forest-stream-foam'), streams = ctx.SA.forestStreams.streams();
  assert.ok(foam && r.group.children.includes(foam));
  const segs = streams.reduce((n, s) => n + s.points.length - 1, 0);
  assert.equal(r.stats().foamTriangles, segs * 2 * 2, 'two triangles per segment on each of the two banks');
  const p = foam.geometry.attributes.position;
  for (let i = 0; i < p.count; i += 2) {   // (inner, outer) pairs: a thin strip just above the ground
    const wi = Math.hypot(p.getX(i) - p.getX(i + 1), p.getZ(i) - p.getZ(i + 1));
    assert.ok(wi > 0.1 && wi < 0.3, `strip width ${wi}`);
    const lift = p.getY(i) - ctx.SA.map.groundHeight(p.getX(i), p.getZ(i));
    assert.ok(lift > 0.05 && lift < 0.2, `foam lift ${lift}`);
  }
  // Both banks: foam vertices sit on both sides of a mid-stream centre line.
  const st = streams[0], m = Math.floor(st.points.length / 2), mid = st.points[m], a = st.points[m - 1];
  const nx = -(mid[1] - a[1]), nz = mid[0] - a[0], sides = new Set();
  for (let i = 0; i < p.count; i += 2) {
    if (Math.hypot(p.getX(i) - mid[0], p.getZ(i) - mid[1]) < 1.2) sides.add(Math.sign((p.getX(i) - mid[0]) * nx + (p.getZ(i) - mid[1]) * nz));
  }
  assert.ok(sides.has(1) && sides.has(-1), 'foam on both banks');
});
