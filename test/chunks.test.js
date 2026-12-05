// AS-0730: chunked instancing. SA.chunks (pure cell maths) and SA.render.chunkedInstances (one InstancedMesh per ~32 m cell, culled by a real sphere).
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import { loadGame } from './helpers/vm.js';
import { seededRng as mulberry32 } from './helpers/rng.js';

const C = loadGame(['game/sa.js', 'game/chunks.js']).chunks;
const plain = (x) => JSON.parse(JSON.stringify(x));   // the vm context has its own Array/Object: compare across realms by value
const IDENT =[1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

test('assign: every point lands in exactly one cell, in input order, deterministically', () => {
  const rnd = mulberry32(7), pts = [];
  for (let i = 0; i < 500; i++) pts.push({ x: (rnd() - 0.5) * 400, z: (rnd() - 0.5) * 300 });
  const cells = C.assign(pts);
  const seen = new Array(pts.length).fill(0);
  for (const cell of cells) {
    for (const i of cell.indices) {
      seen[i]++;
      assert.equal(Math.floor(pts[i].x / C.CELL), cell.ix);
      assert.equal(Math.floor(pts[i].z / C.CELL), cell.iz);
    }
    assert.deepEqual(plain(cell.indices),[...cell.indices].sort((a, b) => a - b), 'input order kept inside a cell');
  }
  assert.ok(seen.every((n) => n === 1), 'each point in exactly one cell');
  assert.deepEqual(C.assign(pts), cells);
  assert.ok(cells.length > 20);
  assert.equal(C.assign(pts, 1e9).length, 4, 'a huge cell size gives only the four quadrants round the origin');
  assert.deepEqual(plain(C.assign([])), []);
});

test('boundaries: negative coordinates and exact multiples go to the cell that starts there', () => {
  const K = C.CELL, cells = C.assign([{ x: 0, z: 0 }, { x: K, z: 0 }, { x: -0.001, z: 0 }, { x: K - 0.001, z: -K }]);
  const at = (x, z) => cells.find((c) => c.ix === x && c.iz === z).indices;
  assert.deepEqual(plain(at(0, 0)), [0]);
  assert.deepEqual(plain(at(1, 0)), [1]);
  assert.deepEqual(plain(at(-1, 0)), [2]);
  assert.deepEqual(plain(at(0, -1)), [3]);
});

test('each cell sphere contains every instance sphere in it (random rotations, scales and positions)', () => {
  const rnd = mulberry32(11), box = { min: [-1, -0.5, -1], max: [1, 0.5, 1] }, pts = [], spheres = [];
  for (let i = 0; i < 400; i++) {
    const x = (rnd() - 0.5) * 300, z = (rnd() - 0.5) * 300, y = rnd() * 20, yaw = rnd() * 6.28, sx = 0.2 + rnd() * 5, sy = 0.2 + rnd() * 18;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const e = [c * sx, 0, -s * sx, 0, 0, sy, 0, 0, s * sx, 0, c * sx, 0, x, y, z, 1];   // column-major: yaw, then scale (sx, sy, sx), then translate
    pts.push({ x, z });
    spheres.push(C.boxSphere(box.min, box.max, e));
  }
  for (const cell of C.assign(pts)) {
    const u = C.union(cell.indices.map((i) => spheres[i]));
    for (const i of cell.indices) assert.ok(C.contains(u, spheres[i], 1e-6), `cell ${cell.key} contains instance ${i}`);
    assert.equal(C.union(cell.indices.map((i) => spheres[i]), 0.5).r, u.r + 0.5, 'pad grows the radius');
  }
  assert.equal(C.union([]), null);
});

test('boxSphere contains all eight transformed box corners', () => {
  const e = [0, 2, 0, 0, -3, 0, 0, 0, 0, 0, 1, 0, 5, 6, 7, 1];   // a 90 degree turn with scale
  const s = C.boxSphere([-1, -1, -1], [2, 3, 1], e);
  for (const a of [-1, 2]) for (const b of [-1, 3]) for (const c of [-1, 1]) {
    const p = [e[0] * a + e[4] * b + e[8] * c + e[12], e[1] * a + e[5] * b + e[9] * c + e[13], e[2] * a + e[6] * b + e[10] * c + e[14]];
    assert.ok(Math.hypot(p[0] - s.x, p[1] - s.y, p[2] - s.z) <= s.r + 1e-9);
  }
  assert.deepEqual(plain(C.boxSphere([0, 0, 0], [0, 0, 0], IDENT)),{ x: 0, y: 0, z: 0, r: 0 });
  assert.equal(C.contains({ x: 0, y: 0, z: 0, r: 1 }, { x: 2, y: 0, z: 0, r: 0.5 }), false);
});

function loadThree() {
  const ctx = vm.createContext({ console });
  ctx.window = ctx; ctx.self = ctx;
  for (const f of ['game/vendor/three.min.js', 'game/sa.js', 'game/chunks.js', 'game/render/chunked-instances.js']) vm.runInContext(fs.readFileSync(f, 'utf8'), ctx, { filename: f });
  return ctx;
}

test('with real THREE: cell meshes are culled by their own sphere and keep every instance', () => {
  const { THREE, SA } = loadThree();
  const rnd = mulberry32(3), items = [];
  for (let i = 0; i < 300; i++) items.push({ x: (rnd() - 0.5) * 200, z: (rnd() - 0.5) * 200, s: 0.5 + rnd() * 3 });
  const shared = new THREE.CylinderGeometry(1, 1, 1, 6), material = new THREE.MeshBasicMaterial();
  const group = new THREE.Group();
  const out = SA.render.chunkedInstances.build(THREE, { group, items, layers: [{ name: 'test', geometry: shared, material,
    place: (it, i, o) => { o.position.set(it.x, 0.5, it.z); o.scale.set(it.s, 1, it.s); },
    color: (it, i, c) => c.set(0x336699) }] });
  assert.equal(out.meshes.length, out.cells.length);
  assert.equal(out.meshes.reduce((n, m) => n + m.count, 0), items.length);
  assert.equal(group.children.length, out.meshes.length);
  group.updateMatrixWorld(true);
  const world = new THREE.Vector3(), m4 = new THREE.Matrix4();
  for (const mesh of out.meshes) {
    assert.notEqual(mesh.frustumCulled, false);
    assert.equal(mesh.geometry.attributes.position, shared.attributes.position, 'attribute buffers shared with the source geometry');
    const sph = mesh.geometry.boundingSphere;
    for (let j = 0; j < mesh.count; j++) {   // every instance's origin and rim are inside its mesh's sphere
      mesh.getMatrixAt(j, m4);
      world.setFromMatrixPosition(m4);
      const pos = shared.attributes.position, v = new THREE.Vector3();
      for (let k = 0; k < pos.count; k++) {   // every vertex of every instance, in world space, is inside the mesh's sphere
        v.fromBufferAttribute(pos, k).applyMatrix4(m4);
        assert.ok(v.distanceTo(sph.center) <= sph.radius + 1e-6, 'instance inside the cell sphere');
      }
    }
  }
  // A camera at the origin looking down +x sees the cells ahead, not the ones behind or far to the side.
  const cam = new THREE.PerspectiveCamera(60, 1.5, 0.1, 60);
  cam.position.set(0, 3, 0); cam.lookAt(50, 3, 0); cam.updateMatrixWorld(true);
  const fr = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  const visible = out.meshes.filter((m) => fr.intersectsObject(m));
  assert.ok(visible.length > 0 && visible.length < out.meshes.length, `${visible.length} of ${out.meshes.length} cells are in view`);
  for (const mesh of out.meshes) {
    if (visible.includes(mesh)) continue;
    for (let j = 0; j < mesh.count; j++) {   // a culled cell has no instance that is actually in view
      mesh.getMatrixAt(j, m4);
      world.setFromMatrixPosition(m4);
      assert.ok(!(world.x > 10 && world.x < 50 && Math.abs(world.z) < 5), 'nothing visible was culled');
    }
  }
});

test('setSphere gives a mesh its own geometry (shared buffers) with the given sphere', () => {
  const { THREE, SA } = loadThree();
  const geo = new THREE.BoxGeometry(1, 1, 1), mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial(), 4);
  SA.render.chunkedInstances.setSphere(THREE, mesh, { x: 5, y: 1, z: -2, r: 9 });
  assert.notEqual(mesh.geometry, geo);
  assert.equal(mesh.geometry.attributes.normal, geo.attributes.normal);
  assert.deepEqual([mesh.geometry.boundingSphere.center.x, mesh.geometry.boundingSphere.center.z, mesh.geometry.boundingSphere.radius], [5, -2, 9]);
  SA.render.chunkedInstances.setSphere(THREE, mesh, { x: 0, y: 0, z: 0, r: 1 });
  assert.equal(mesh.userData.chunkSource, geo, 'always rebuilt from the original geometry');
  assert.equal(SA.render.chunkedInstances.build(THREE, { items: [], layers: [] }).meshes.length, 0);
});

test('the scripts are wired in load order and the six world-spanning meshes no longer disable culling', () => {
  const html = fs.readFileSync('index.html', 'utf8'), man = fs.readFileSync('game/manifest.js', 'utf8');
  for (const t of [html, man]) {
    assert.ok(t.indexOf('game/chunks.js') > 0 && t.indexOf('game/chunks.js') < t.indexOf('game/render/chunked-instances.js'));
    assert.ok(t.indexOf('game/render/chunked-instances.js') < t.indexOf('game/render/ground-cover.js'));
  }
  for (const f of ['ground-cover', 'jungle-flowers', 'jungle-giants', 'jungle-undergrowth', 'jungle-clearing', 'mountain-boulders']) {
    assert.ok(!/frustumCulled\s*=\s*false/.test(fs.readFileSync(`game/render/${f}.js`, 'utf8')), f);
  }
});
