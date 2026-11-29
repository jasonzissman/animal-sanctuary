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
  'game/poster-layout.js', 'game/hud.js', 'game/camera.js', 'game/camera-fit.js', 'game/camera-room.js', 'game/render/block-text.js', 'game/render/station-board.js',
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

test('indoors the camera rises to 4 m (under the ceiling) and its view reaches the ceiling high above', () => {
  assert.ok(C.ROOM.eyeAbove >= 4);
  for (const [name, s] of Object.entries(spots)) for (const heading of [0, Math.PI / 2, Math.PI, -Math.PI / 2, 0.8, 2.4]) {
    const { rv, pose: ps, eye } = pose({ ...s, y: L.floorY, heading }, 0, D.chaseDist);
    // AS-0453: 4 m with room to step back; a camera pinned close behind the avatar comes down (kneeRise m per metre) so the body stays in view.
    const want = Math.min(4, Math.max(C.ROOM.minEye, 0.28 + C.ROOM.kneeRise * Math.hypot(eye.x - s.x, eye.z - s.z)));
    assert.ok(rv.eyeY - L.floorY >= want - 1e-9 && rv.eyeY <= R.y1 - D.ceilMargin + 1e-9, `${name}: eye ${rv.eyeY}`);
    // The top edge of the frame hits the ceiling plane inside the room (within its longest span), so the ceiling is on screen.
    const fwd = { x: ps.look.x - ps.eye.x, z: ps.look.z - ps.eye.z }, hd = Math.hypot(fwd.x, fwd.z);
    const axisUp = Math.atan2(ps.look.y - ps.eye.y, hd), top = axisUp + (rv.fovDeg / 2) * Math.PI / 180;
    const reach = (R.y1 - rv.eyeY) / Math.tan(top);
    assert.ok(top > 0 && reach < (want >= 4 ? 12.5 : 15),`${name} heading ${heading}: the frame top meets the ceiling ${reach.toFixed(1)} m away`);
    assert.ok(axisUp < 0 && axisUp > -0.3, `${name}: a near-level view (${(axisUp * 57.3).toFixed(1)} deg)`);
  }
});

test('indoors with room to step back, the avatar and a point on the ceiling are both on screen', () => {
  const p = { x: L.cx, z: L.cz, y: L.floorY, heading: 0 };   // facing +z (the back wall), the camera behind at the centre
  const { pose: ps } = pose(p, 0, D.chaseDist);
  const head = F.project(ps, SIZE, { x: p.x, y: L.floorY + 1.45, z: p.z });
  assert.ok(head.on && head.y < F.hudTop(SIZE), `head on screen above the HUD (${JSON.stringify(head)})`);
  const ceil = F.project(ps, SIZE, { x: p.x, y: R.y1, z: R.z1 });   // where the back wall meets the ceiling
  assert.ok(ceil.on, `the back wall's top edge is in frame (${JSON.stringify(ceil)})`);
});

test('roomView is null outside the room (and on the roof) and safe with junk', () => {
  const out = { x: L.cx, z: L.cz - L.halfD - 4, y: L.floorY }, roof = { x: L.cx, z: L.cz, y: L.roof.y + 0.3 };
  assert.equal(C.roomView(out, R, { x: 0, z: 0 }, { x: 0, z: 5 }), null);
  assert.equal(C.roomView(roof, R, { x: 0, z: 0 }, { x: 0, z: 5 }), null);
  assert.equal(C.roomView({ x: L.cx, z: L.cz }, null, null, null), null);
  const rv = C.roomView({ x: L.cx, z: L.cz }, R, null, undefined);
  assert.ok(Number.isFinite(rv.eyeY) && Number.isFinite(rv.lookY) && rv.fovDeg > D.fovDeg);
  const low = C.roomView({ x: L.cx, z: L.cz }, { ...R, y1: R.y0 + 3 }, { x: 0, z: 0 }, { x: 0, z: 5 });
  assert.ok(low.eyeY <= R.y0 + 3 - D.ceilMargin + 1e-9, 'a lower ceiling still caps the camera');
});
