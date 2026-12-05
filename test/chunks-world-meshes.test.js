// AS-0731 (slice 2/5 of AS-0698): the remaining world-spanning meshes (streams, bridges, rope bridge, lookouts, logs, water banks, desert, waterfall spray,
// animal markings) no longer opt out of frustum culling. Real three.js, no WebGL: the frustum test is the one the renderer runs.
// "Before" = every mesh drawn every frame (frustumCulled=false, one draw per original mesh/layer), "after" = the meshes in view now.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';

const FILES = ['game/vendor/three.min.js', 'game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/plants.js', 'game/map.js', 'game/peaks.js',
  'game/save.js', 'game/station.js', 'game/player.js', 'game/camera.js', 'game/jump.js', 'game/forest-paths.js', 'game/forest-streams.js', 'game/fallen-logs.js', 'game/surfaces.js',
  'game/rope-bridge.js', 'game/lookouts.js', 'game/water-banks-plan.js', 'game/desert-plan.js', 'game/chunks.js', 'game/render/chunked-instances.js', 'game/render/plant-shapes.js',
  'game/render/telescope.js', 'game/render/forest-streams.js', 'game/render/water-banks.js', 'game/render/bridges.js', 'game/render/rope-bridge.js', 'game/render/lookouts.js',
  'game/render/fallen-logs.js', 'game/render/desert-landmarks.js'];

const ctx = vm.createContext({ console });
ctx.window = ctx; ctx.self = ctx;
for (const f of FILES) vm.runInContext(fs.readFileSync(f, 'utf8'), ctx, { filename: f });
const { THREE, SA } = ctx;

const scene = new THREE.Scene();
const built = {
  streams: SA.render.createForestStreams(THREE, { scene }),
  banks: SA.render.createWaterBanks(THREE, { scene }),
  bridges: SA.render.createBridges(THREE, { scene }),
  rope: SA.render.createRopeBridge(THREE, { scene }),
  lookouts: SA.render.createLookouts(THREE, { scene }),
  logs: SA.render.createFallenLogs(THREE, { scene }),
  desert: SA.render.createDesertLandmarks(THREE, { scene }),
};
scene.updateMatrixWorld(true);
const meshes = [];
scene.traverse((o) => { if (o.isMesh && o.name !== 'lookout-telescope' && o.material && o.material.visible !== false) meshes.push(o); });

const trisOf = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
const chase = (px, pz, yaw) => [[px - Math.sin(yaw) * 8, 11.5, pz - Math.cos(yaw) * 8], [px, 0, pz]];
const VIEWS = [];
for (const id of ['bosque', 'selva', 'desierto', 'montana']) {
  const r = SA.map.biomeRange(id);
  VIEWS.push([`${id} centre, heading east`, ...chase(r.centerX, 0, Math.PI / 2)], [`${id} centre, heading north`, ...chase(r.centerX, 0, Math.PI)]);
}

function measure(pos, at) {
  const cam = new THREE.PerspectiveCamera(45, 16 / 10, 0.5, 230);
  cam.position.set(pos[0], pos[1], pos[2]); cam.lookAt(at[0], at[1], at[2]); cam.updateMatrixWorld(true);
  const fr = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  const before = { calls: 0, tris: 0 }, after = { calls: 0, tris: 0 }, seen = new Set();
  for (const m of meshes) {
    const n = m.isInstancedMesh ? m.count : 1, src = (m.userData && m.userData.chunkSource) || m.geometry, t = trisOf(src) * n;
    if (!seen.has(src.uuid)) { seen.add(src.uuid); before.calls++; }   // one never-culled draw per original mesh / layer
    before.tris += t;
    if (m.frustumCulled === false || fr.intersectsObject(m)) { after.calls++; after.tris += t; }
  }
  return { before, after };
}

test('nothing in the game opts out of frustum culling except the sky and the stars (daynight.js)', () => {
  const offenders = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { if (e.name !== 'vendor') walk(p); } else if (e.name.endsWith('.js') && /frustumCulled\s*=\s*false/.test(fs.readFileSync(p, 'utf8'))) offenders.push(p);
    }
  };
  walk('game');
  assert.deepEqual(offenders.map((p) => path.basename(p)), ['daynight.js']);
});

test('the chunked meshes keep their instance counts and every mesh is culled by a real sphere', () => {
  const plan = SA.waterBanks.plan(), sum = (a) => a.reduce((n, m) => n + m.count, 0), named = (re) => built.banks.meshes.filter((m) => re.test(m.name));
  assert.equal(sum(built.streams.stoneMeshes), built.streams.stats().stones);
  assert.ok(built.streams.stats().stones > 0);
  assert.equal(sum(named(/^water-pebbles/)), plan.pebbles.length);
  assert.equal(sum(named(/^water-reeds/)), plan.reeds.length);
  assert.equal(sum(built.desert.group.children.filter((m) => /palm-trunks/.test(m.name))), SA.desertPlan.get().oasis.palms.length);
  assert.equal(built.bridges.stats().bridges, SA.surfaces.bridges().length);
  assert.equal(built.lookouts.stats().towers, SA.lookouts.towers().length);
  assert.ok(meshes.length > 10);
  for (const m of meshes) {
    assert.notEqual(m.frustumCulled, false, m.name);
    const g = m.geometry;
    if (!g.boundingSphere) g.computeBoundingSphere();
    assert.ok(g.boundingSphere.radius > 0, m.name);
  }
  // Every stone, pebble and reed lies inside its cell mesh's sphere (so culling the cell can never hide one).
  const inside = (m, p) => m.geometry.boundingSphere.center.distanceTo(p) <= m.geometry.boundingSphere.radius + 1e-6;
  const e = new THREE.Matrix4(), p = new THREE.Vector3();
  for (const m of built.streams.stoneMeshes.concat(named(/^water-/).filter((x) => x.isInstancedMesh))) {
    for (let i = 0; i < m.count; i++) { m.getMatrixAt(i, e); p.setFromMatrixPosition(e); assert.ok(inside(m, p), `${m.name} #${i}`); }
  }
});

test('at fixed chase-camera viewpoints the meshes never need more draw calls or triangles than the never-culled originals', (t) => {
  for (const [name, pos, at] of VIEWS) {
    const r = measure(pos, at);
    t.diagnostic(`${name}: draw calls ${r.before.calls} -> ${r.after.calls}, triangles ${r.before.tris} -> ${r.after.tris}`);
    assert.ok(r.after.calls <= r.before.calls, `${name}: draw calls ${r.after.calls} <= ${r.before.calls}`);
    assert.ok(r.after.tris <= r.before.tris, `${name}: triangles`);
  }
});
