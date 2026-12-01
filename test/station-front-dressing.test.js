// AS-0671: the front wall's outside dressing (trim band, cornice, upper-window frames, Estación sign) fades with the front wall (m.wallFront),
// so no dark strip shows across the top of the doorway view when the camera is just inside the door looking out. Other walls' dressing is untouched.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ctx = vm.createContext({ console });
ctx.window = ctx; ctx.self = ctx;
for (const f of ['game/vendor/three.min.js', 'game/sa.js', 'game/data-registry.js', 'game/map.js', 'game/peaks.js', 'game/station.js', 'game/station-board.js',
  'game/poster-layout.js', 'game/hud.js', 'game/camera.js', 'game/camera-fit.js', 'game/wall-fade.js', 'game/render/block-text.js', 'game/render/station-board.js',
  'game/render/station.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
const SA = ctx.SA, THREE = ctx.THREE, L = SA.station.layout();

function frontMats(station) {   // the faded materials, each checked to be on real meshes (trim strips and frames, sign board, letters, atom icon)
  const mats = station.userData.frontDressing, used = new Map(mats.map((m) => [m, 0]));
  station.traverse((o) => { if (o.isMesh && used.has(o.material)) used.set(o.material, used.get(o.material) + 1); });
  for (const [m, n] of used) assert.ok(n > 0, `material ${m.color.getHex().toString(16)} is used by a mesh`);
  return mats;
}

test('the front-wall trim, window frames and sign fade with the front wall from inside, and return to opaque outside', () => {
  const station = SA.render.buildStation(THREE), fade = station.userData.wallFade;
  const mats = [...frontMats(station)];
  assert.equal(mats.length, 4, 'trim, sign board, letters and icon');
  const inside = { x: L.cx, z: L.cz - L.halfD + 1.2, heading: 0 };
  const cam = new THREE.PerspectiveCamera(45, 1.6, 0.1, 200);
  cam.position.set(L.cx, L.floorY + 2.5, L.cz - L.halfD - 3);   // out the door, looking back into the room
  cam.lookAt(L.cx, L.floorY + 2, L.cz);
  cam.updateMatrixWorld(true);
  for (let i = 0; i < 60; i++) fade.update(0.05, inside, cam);
  assert.ok(fade.front < 1, 'the front wall is see-through while the camera is out the door');
  for (const m of mats) { assert.ok(m.opacity < 1 && m.transparent, 'front dressing is see-through with the wall'); }
  // an indoor camera: opaque again, dressing included
  cam.position.set(L.cx, L.floorY + 3, L.cz); cam.lookAt(L.cx, L.floorY + 3, L.cz + 5); cam.updateMatrixWorld(true);
  for (let i = 0; i < 60; i++) fade.update(0.05, { x: L.cx, z: L.cz, heading: 0 }, cam);
  assert.equal(fade.front, 1);
  for (const m of mats) assert.ok(m.opacity === 1 && !m.transparent, 'front dressing is solid again');
});

test('the side and back walls\' dressing keeps the shared trim material (no change there)', () => {
  const station = SA.render.buildStation(THREE), fade = station.userData.wallFade;
  let trim = null;
  station.traverse((o) => { if (o.isMesh && o.material.color && o.material.color.getHex() === 0x8a6a4a && !trim && o.position.z > L.cz) trim = o.material; });
  assert.ok(trim, 'back wall trim found');
  const cam = new THREE.PerspectiveCamera(45, 1.6, 0.1, 200);
  cam.position.set(L.cx, L.floorY + 2.5, L.cz - L.halfD - 3); cam.lookAt(L.cx, L.floorY + 2, L.cz); cam.updateMatrixWorld(true);
  for (let i = 0; i < 60; i++) fade.update(0.05, { x: L.cx, z: L.cz - L.halfD + 1.2, heading: 0 }, cam);
  assert.equal(trim.opacity, 1);
});
