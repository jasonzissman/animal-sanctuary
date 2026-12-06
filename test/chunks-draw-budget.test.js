// AS-0730: draw-call and triangle budget of the chunked world-spanning meshes, measured with REAL three.js (no WebGL needed: the frustum test is the one
// the renderer runs). "Before" = the same instances in one never-culled mesh per look (what frustumCulled=false drew), "after" = the cell meshes in view.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';

const FILES = ['game/vendor/three.min.js', 'game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/plants.js', 'game/mountain-trail.js',
  'game/map.js', 'game/peaks.js', 'game/save.js', 'game/station.js', 'game/player.js', 'game/forest-streams.js', 'game/forest-paths.js', 'game/fallen-logs.js', 'game/surfaces.js',
  'game/lookouts.js', 'game/perch.js', 'game/climb.js', 'game/rocks.js', 'game/jungle-plan.js', 'game/jungle-undergrowth-plan.js', 'game/jungle-flowers-plan.js', 'game/decor-plan.js',
  'game/terrain-color.js', 'game/mountain-plan.js', 'game/chunks.js', 'game/render/chunked-instances.js', 'game/render/plant-shapes.js', 'game/render/rocks.js',
  'game/render/jungle-giants.js', 'game/render/jungle-undergrowth.js', 'game/render/jungle-flowers.js', 'game/render/jungle-clearing.js', 'game/render/mountain-boulders.js'];

// Loads the real, shipped game/map.js (AS-0755: no baseline BOUNDS swap); the viewpoints below are relative to the biome ranges.
function load() {
  const c = vm.createContext({ console });
  c.window = c; c.self = c;
  for (const f of FILES) vm.runInContext(fs.readFileSync(f, 'utf8'), c, { filename: f });
  return c;
}
const ctx = load();
const { THREE, SA } = ctx;

function buildAll(c = ctx) {
  const scene = new c.THREE.Scene(), out = [], R = c.SA.render;
  R.createJungleGiants(c.THREE, { scene }); R.createJungleUndergrowth(c.THREE, { scene }); R.createJungleFlowers(c.THREE, { scene });
  R.createJungleClearings(c.THREE, { scene }); R.createMountainBoulders(c.THREE, { scene });
  scene.updateMatrixWorld(true);
  scene.traverse((o) => { if (o.isMesh) out.push(o); });
  return out;
}
let meshes = buildAll();

const trisOf = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
const sel = SA.map.biomeRange('selva'), mon = SA.map.biomeRange('montana');
// Chase-camera views: the avatar at `p` heading `yaw`, the camera 14 m behind and 11.5 m up (the default 55 degree tilt), fov 45, the high-quality far plane (230).
const chase = (px, pz, yaw) => [[px - Math.sin(yaw) * 8, 11.5, pz - Math.cos(yaw) * 8], [px, 0, pz]];
const VIEWS = [
  ['selva centre, heading east', ...chase(sel.centerX, 0, Math.PI / 2)],
  ['selva centre, heading north', ...chase(sel.centerX, 0, Math.PI)],
  ['montana centre, heading east', ...chase(mon.centerX, 0, Math.PI / 2)],
];

// On the 224 x 72 map a view never needed more draw calls than the never-culled originals. A 64 m cell is smaller than the grown strips (80 m), so a view can
// now touch a few more cells than there are unchunked draws (24 -> 27); AS-0743 accepted up to 36 calls in any view, so that is the draw-call bound here.
const MAX_CALLS = 36;

function measure(pos, at) {
  const cam = new THREE.PerspectiveCamera(45, 16 / 10, 0.5, 230);
  cam.position.set(pos[0], pos[1], pos[2]); cam.lookAt(at[0], at[1], at[2]); cam.updateMatrixWorld(true);
  const fr = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  const before = { calls: 0, tris: 0 }, after = { calls: 0, tris: 0 }, seen = new Set();
  for (const m of meshes) {
    const n = m.isInstancedMesh ? m.count : 1, src = (m.userData && m.userData.chunkSource) || m.geometry;
    const t = trisOf(src) * n;
    if (!seen.has(src.uuid)) { seen.add(src.uuid); before.calls++; }   // one never-culled draw per look
    before.tris += t;
    if (m.frustumCulled === false || fr.intersectsObject(m)) { after.calls++; after.tris += t; }
  }
  return { before, after };
}

test('at fixed chase-camera viewpoints the chunked meshes never need more triangles than the never-culled originals, and stay inside the draw-call budget', (t) => {
  assert.ok(meshes.length > 20, 'many cell meshes');
  assert.ok(meshes.every((m) => m.frustumCulled !== false), 'nothing opts out of culling');
  for (const [name, pos, at] of VIEWS) {
    const r = measure(pos, at);
    t.diagnostic(`${name}: draw calls ${r.before.calls} -> ${r.after.calls}, triangles ${r.before.tris} -> ${r.after.tris}`);
    assert.ok(r.after.calls <= MAX_CALLS, `${name}: draw calls ${r.after.calls} <= ${MAX_CALLS}`);
    assert.ok(r.after.tris <= r.before.tris, `${name}: triangles`);
  }
  const far = measure(VIEWS[2][1], VIEWS[2][2]);
  assert.ok(far.after.tris < far.before.tris / 10 && far.after.calls < far.before.calls, 'the montaña view culls the whole selva');
});

// AS-0743: the 64 m cell was tuned on the old 224 x 72 map. Walk the shipped map (BOUNDS) end to end (three rows, both headings, low-quality far plane 170)
// and pin the budget measured then: 24 draw calls / ~126k triangles for the whole world's chunked scenery, <= 36 calls in any view (cells 24..160 m all
// land in 23..42), p90 22 calls. Retuning CELL is only worth it when this walk gets clearly worse.
test('walking the shipped 320 x 100 map at the low-quality far plane stays inside the chunked-scenery draw budget', (t) => {
  const c = load(), S = c.SA, B = S.map.BOUNDS, all = buildAll(c);
  assert.ok(B.maxX - B.minX > 224 && B.maxZ - B.minZ > 72, 'the grown map, not the old baseline');
  const far = 170, calls = [], tris = [];   // low quality: fogFar 90 + 80 (SA.qualityDetail.cameraFar)
  let unchunkedTris = 0;
  for (const m of all) unchunkedTris += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3 * (m.isInstancedMesh ? m.count : 1);
  for (const z of [B.minZ * 0.6, 0, B.maxZ * 0.6]) for (const yaw of [Math.PI / 2, -Math.PI / 2]) for (let x = B.minX + 4; x <= B.maxX - 4; x += 4) {
    const cam = new c.THREE.PerspectiveCamera(45, 16 / 10, 0.5, far);
    cam.position.set(x - Math.sin(yaw) * 8, 11.5, z - Math.cos(yaw) * 8); cam.lookAt(x, 0, z); cam.updateMatrixWorld(true);
    const fr = new c.THREE.Frustum().setFromProjectionMatrix(new c.THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    let n = 0, tr = 0;
    for (const m of all) if (fr.intersectsObject(m)) { n++; tr += trisOf(m.geometry) * (m.isInstancedMesh ? m.count : 1); }
    calls.push(n); tris.push(tr);
  }
  const p90 = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length * 0.9)];
  t.diagnostic(`320 x 100 walk: ${all.length} cell meshes, calls p90 ${p90(calls)} max ${Math.max(...calls)}, triangles p90 ${p90(tris)} max ${Math.max(...tris)} (all ${Math.round(unchunkedTris)})`);
  assert.ok(Math.max(...calls) <= 40, 'no view needs more than 40 chunked draw calls');
  assert.ok(p90(calls) <= 26, 'p90 draw calls');
  assert.ok(Math.max(...tris) <= 140000, 'no view draws more than 140k chunked triangles');
});
