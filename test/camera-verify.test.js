// AS-0453: verify the default chase view (AS-0393 / AS-0399 / AS-0402 / AS-0546) at desktop and tablet size, outdoors and indoors in the
// station: the avatar stays clear of the bottom HUD (hotbar), and the view is neither too far back nor too high. (Treetops: camera-canopy.test.js.)
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ctx = vm.createContext({ console });
ctx.window = ctx; ctx.self = ctx;
for (const f of ['game/sa.js', 'game/data-registry.js', 'game/map.js', 'game/peaks.js', 'game/station.js', 'game/hud.js', 'game/camera.js',
  'game/camera-fit.js', 'game/camera-room.js', 'game/camera-tight.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
const SA = ctx.SA, C = SA.camera, F = SA.cameraFit, L = SA.station.layout(), R = SA.station.room(), D = C.DEFAULTS;
const SIZES = { desktop: { width: 1920, height: 1080 }, laptop: { width: 1366, height: 768 }, 'tablet 1024x768': { width: 1024, height: 768 },
  'tablet 768 wide (portrait)': { width: 768, height: 1024 } };

// The rig's indoor pose (same maths as test/station-open.test.js): the chase spot pulled in wall to wall, then the roomView height / look / fov.
function indoorPose(p, hudFrac) {
  const t = C.chaseTarget(p, 0), st = C.clampState({ x: t.x, z: t.z, dist: D.chaseDist, yaw: t.yaw, pitch: D.chasePitch },
    { minX: -200, maxX: 200, minZ: -200, maxZ: 200 });
  const want = C.chasePosition(st, p), full = Math.hypot(want.x - p.x, want.z - p.z);
  const kept = Math.min(C.clearPath(p, want, [], null, L.walls), C.roomClear(p, want, R)) / full;
  const eye = { x: p.x + (want.x - p.x) * kept, z: p.z + (want.z - p.z) * kept };
  const rv = C.roomView(p, R, eye, { x: st.x, z: st.z }, { hudTop: hudFrac });
  return { eye: { x: eye.x, y: rv.eyeY, z: eye.z }, look: { x: st.x, y: rv.lookY, z: st.z }, fovDeg: rv.fovDeg, back: Math.hypot(eye.x - p.x, eye.z - p.z) };
}

test('the default view stays within the AS-0393 envelope: shallow dip (7.5-12 deg), camera ~6 m behind, not too far or too high', () => {
  const pl = { x: 0, z: 0, y: 0, heading: 0 }, pose = F.chasePose(pl);
  const vp = C.viewPitch({ x: pose.look.x, z: pose.look.z, dist: D.chaseDist, yaw: 180, pitch: D.chasePitch }, D.lookY);
  assert.ok(vp >= 7.5 && vp <= 12, 'viewPitch ' + vp);
  const back = -pose.eye.z, height = pose.eye.y;
  assert.ok(back >= 5 && back <= 7.5, 'camera ' + back + ' m behind');
  assert.ok(height >= 2.5 && height <= 4.2, 'camera ' + height + ' m up');
});

test('outdoors at desktop and tablet size (about 768 px): head, chest, hips and knees sit above the hotbar', () => {
  for (const [name, size] of Object.entries(SIZES)) {
    for (const heading of [0, 1.2, 2.6, -2]) {
      const pl = { x: 30, z: -12, y: 0, heading }, r = F.fit(F.chasePose(pl, { speed: 4 }), size, F.avatarPoints(pl));
      assert.ok(r.ok, name + ' heading ' + heading + ': ' + JSON.stringify(r.items.map((i) => [i.name, Math.round(i.y)])) + ' hudTop ' + Math.round(r.hudTop));
      const knees = r.items.find((i) => i.name === 'knees');
      assert.ok(knees.y < r.hudTop - 4, name + ': the knees (' + Math.round(knees.y) + ') clear the hotbar top (' + Math.round(r.hudTop) + ')');
      assert.ok(r.items.find((i) => i.name === 'head').y > size.height * 0.1, name + ': the head is not jammed at the top edge');
    }
  }
});

test('indoors in the station (AS-0453): the avatar is above the hotbar however close a wall pins the camera (AS-0577)', () => {
  let checked = 0;
  for (const [sizeName, size] of Object.entries(SIZES)) {
    if (sizeName.includes('portrait')) continue;   // a portrait tablet is not a play layout (the game is landscape)
    const hudTop = F.hudTop(size);
    for (let k = 0; k < 8; k++) for (let j = 0; j < 6; j++) for (const heading of [0, Math.PI / 2, Math.PI, -Math.PI / 2, 2.4]) {
      const p = { x: R.x0 + 0.8 + k * (R.x1 - R.x0 - 1.6) / 7, z: R.z0 + 0.8 + j * (R.z1 - R.z0 - 1.6) / 5, y: L.floorY, heading };
      const ps = indoorPose(p, hudTop / size.height), r = F.fit(ps, size, F.avatarPoints(p), hudTop);
      if (ps.back >= 0.4) { checked++; assert.ok(r.ok, sizeName + ' at ' + p.x.toFixed(1) + ',' + p.z.toFixed(1) + ' heading ' + heading + ' (camera ' + ps.back.toFixed(1) + ' m behind): '
        + JSON.stringify(r.items.map((i) => [i.name, Math.round(i.y), i.on])) + ' hudTop ' + Math.round(r.hudTop)); }
      assert.ok(ps.eye.y - L.floorY >= C.ROOM.minEye - 1e-9 && ps.eye.y <= R.y1 - D.ceilMargin + 1e-9, 'eye height ' + ps.eye.y);
    }
  }
  assert.ok(checked > 300, 'checked ' + checked);
});

test('indoors with room to step back the camera still rises to 4 m; pinned close to the avatar it comes down so the body stays in view', () => {
  const far = C.roomView({ x: L.cx, z: L.cz }, R, { x: L.cx, z: L.cz - 6 }, { x: L.cx, z: L.cz + 7 }), near = C.roomView({ x: L.cx, z: L.cz }, R, { x: L.cx, z: L.cz - 2 }, { x: L.cx, z: L.cz + 7 });
  const pinned = C.roomView({ x: L.cx, z: L.cz }, R, { x: L.cx, z: L.cz - 0.3 }, { x: L.cx, z: L.cz + 7 });
  assert.ok(far.eyeY - R.y0 >= 4 - 1e-9);
  assert.ok(near.eyeY < far.eyeY && near.eyeY - R.y0 > C.ROOM.minEye);
  assert.ok(pinned.eyeY - R.y0 >= C.TIGHT.minCam - 1e-9 && pinned.eyeY <= R.y1 - D.ceilMargin + 1e-9, 'pinned eye ' + pinned.eyeY);
  assert.ok(C.ROOM.dipDeg >= 7 && C.ROOM.dipDeg <= 12 && Number.isFinite(C.roomView({ x: L.cx, z: L.cz }, R, null, null).eyeY));
});

test('AS-0577: pinned against a wall the pose is solved, farther than 1.7 m it is the plain indoor view, and outdoors there is none', () => {
  const P = { x: L.cx, z: L.cz }, look = { x: L.cx, z: L.cz + 7 }, W = C.roomPinWeight;
  assert.equal(W(1.7), 0); assert.equal(W(3), 0); assert.equal(W(1.2), 1); assert.equal(W(0.2), 1); assert.equal(W(NaN), 0);
  let last = 1; for (let b = 0.2; b <= 2; b += 0.05) { const w = W(b); assert.ok(w <= last + 1e-12, 'monotonic'); last = w; }
  const plain = C.roomView(P, R, { x: L.cx, z: L.cz - 2 }, look), plainOpts = C.roomView(P, R, { x: L.cx, z: L.cz - 2 }, look, { hudTop: 0.8 });
  assert.deepEqual(plainOpts, plain, 'beyond the pin distance the hudTop option changes nothing');
  assert.ok(Math.abs(plain.eyeY - R.y0 - (0.28 + C.ROOM.kneeRise * 2)) < 1e-9 && plain.fovDeg === C.ROOM.fovDeg);
  const size = { width: 1366, height: 768 }, hudTop = F.hudTop(size), pl = { x: R.x0 + 0.7, z: L.cz, y: L.floorY, heading: Math.PI / 2 };
  for (const back of [0.35, 0.6, 0.9, 1.2, 1.5]) {   // a camera this close behind the avatar (the wall is just behind it)
    const eye = { x: pl.x - back, z: pl.z }, lk = { x: pl.x + 7, z: pl.z }, rv = C.roomView(pl, R, eye, lk, { hudTop: hudTop / size.height });
    const r = F.fit({ eye: { x: eye.x, y: rv.eyeY, z: eye.z }, look: { x: lk.x, y: rv.lookY, z: lk.z }, fovDeg: rv.fovDeg }, size, F.avatarPoints(pl), hudTop);
    assert.ok(r.ok, 'pinned ' + back + ' m: ' + JSON.stringify(r.items.map((i) => [i.name, Math.round(i.y), i.on])));
    assert.ok(Number.isFinite(rv.eyeY + rv.lookY + rv.fovDeg) && rv.eyeY <= R.y1 - D.ceilMargin + 1e-9);
  }
  assert.equal(C.roomView({ x: R.x1 + 5, z: L.cz }, R, { x: R.x1 + 8, z: L.cz }, look, { hudTop: 0.8 }), null, 'outdoors: no indoor view at all');
});
