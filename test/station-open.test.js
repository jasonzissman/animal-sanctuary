// AS-0543: the station inside is ONE open double-height room: no band, cornice, slab or ledge below the roof underside, and the indoor
// camera rises to 4 m with a wide, near-level view that shows the high ceiling (it used to sit low and stare at the floor).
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
  'game/poster-layout.js', 'game/hud.js', 'game/camera.js', 'game/camera-fit.js', 'game/render/block-text.js', 'game/render/station-board.js',
  'game/render/station.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
const SA = ctx.SA, THREE = ctx.THREE, C = SA.camera, F = SA.cameraFit, L = SA.station.layout(), R = SA.station.room(), D = C.DEFAULTS;
const station = SA.render.buildStation(THREE);
station.updateMatrixWorld(true);

const TOL = 0.05;   // anything thinner than this poking through an inner face is a flush window pane, not a ledge
const inner = (b) => ({ x0: Math.max(b.x0, R.x0), x1: Math.min(b.x1, R.x1), z0: Math.max(b.z0, R.z0), z1: Math.min(b.z1, R.z1) });

test('the wall dressing (band, cornice, window frames) sits on the outside faces and never reaches the room', () => {
  const boxes = station.userData.dressing;
  assert.ok(boxes.length >= 8 + 2 * 14, `band + cornice strips and the window frames/glass (${boxes.length})`);
  for (const b of boxes) {
    if (b.y1 > R.y1) continue;
    const i = inner(b);
    const depth = Math.min(i.x1 - i.x0, i.z1 - i.z0);   // how far into the room this box reaches (negative: it does not)
    assert.ok(depth < TOL, `dressing box ${JSON.stringify(b)} reaches ${depth.toFixed(2)} m into the room`);
  }
});

test('no mesh below the roof underside spans the room or hangs a wide ledge from the inner faces', () => {
  const box = new THREE.Box3(), roomW = R.x1 - R.x0, roomD = R.z1 - R.z0;
  let checked = 0;
  station.traverse((o) => {
    if (!o.isMesh) return;
    box.setFromObject(o);
    if (box.min.y >= R.y1 - 1e-6 || box.max.y <= R.y0 + 0.3) return;   // the roof and everything above it; the floor
    checked++;
    const w = Math.min(box.max.x, R.x1) - Math.max(box.min.x, R.x0), d = Math.min(box.max.z, R.z1) - Math.max(box.min.z, R.z0);
    if (Math.min(w, d) <= TOL) return;   // outside the room, or a window pane flush in the wall
    assert.ok(!(w > roomW * 0.6 && d > roomD * 0.6), `a ${w.toFixed(1)} x ${d.toFixed(1)} m slab at y ${box.min.y.toFixed(1)}..${box.max.y.toFixed(1)} spans the room`);
    const high = box.min.y > R.y0 + 3.2 && box.max.y < R.y1 - 0.05;   // above any board / poster: the open upper half
    if (high) assert.ok(false, `a mesh floats in the open upper room at y ${box.min.y.toFixed(1)}..${box.max.y.toFixed(1)}`);
  });
  assert.ok(checked > 10);
  assert.ok(R.y1 - R.y0 > 8.5, 'the ceiling (roof underside) is about 8.7 m up');
});

// The rig's pose indoors: the chase spot pulled in wall to wall, then the roomView height, look point and fov.
function pose(p, swing, dist) {
  const t = C.chaseTarget(p, swing), st = C.clampState({ x: t.x, z: t.z, dist, yaw: t.yaw, pitch: D.chasePitch }, { minX: -200, maxX: 200, minZ: -200, maxZ: 200 });
  const want = C.chasePosition(st, p), full = Math.hypot(want.x - p.x, want.z - p.z);
  const kept = Math.min(C.clearPath(p, want, [], null, L.walls), C.roomClear(p, want, R)) / full;
  const eye = { x: p.x + (want.x - p.x) * kept, z: p.z + (want.z - p.z) * kept };
  const rv = C.roomView(p, R, eye, { x: st.x, z: st.z });
  return { rv, pose: { eye: { x: eye.x, y: rv.eyeY, z: eye.z }, look: { x: st.x, y: rv.lookY, z: st.z }, fovDeg: rv.fovDeg }, eye };
}
const SIZE = { width: 1024, height: 768 };
const spots = {
  centre: { x: L.cx, z: L.cz }, 'back-west corner': { x: R.x0 + 0.8, z: R.z1 - 0.8 }, 'back-east corner': { x: R.x1 - 0.8, z: R.z1 - 0.8 },
  'front-west corner': { x: R.x0 + 0.8, z: R.z0 + 0.8 }, 'front-east corner': { x: R.x1 - 0.8, z: R.z0 + 0.8 }, 'by the door': { x: L.door.x, z: R.z0 + 0.6 },
};
