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
  'game/camera-fit.js', 'game/camera-room.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
const SA = ctx.SA, C = SA.camera, F = SA.cameraFit, L = SA.station.layout(), R = SA.station.room(), D = C.DEFAULTS;
const SIZES = { desktop: { width: 1920, height: 1080 }, laptop: { width: 1366, height: 768 }, 'tablet 1024x768': { width: 1024, height: 768 },
  'tablet 768 wide (portrait)': { width: 768, height: 1024 } };

// The rig's indoor pose (same maths as test/station-open.test.js): the chase spot pulled in wall to wall, then the roomView height / look / fov.
function indoorPose(p) {
  const t = C.chaseTarget(p, 0), st = C.clampState({ x: t.x, z: t.z, dist: D.chaseDist, yaw: t.yaw, pitch: D.chasePitch },
    { minX: -200, maxX: 200, minZ: -200, maxZ: 200 });
  const want = C.chasePosition(st, p), full = Math.hypot(want.x - p.x, want.z - p.z);
  const kept = Math.min(C.clearPath(p, want, [], null, L.walls), C.roomClear(p, want, R)) / full;
  const eye = { x: p.x + (want.x - p.x) * kept, z: p.z + (want.z - p.z) * kept };
  const rv = C.roomView(p, R, eye, { x: st.x, z: st.z });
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

test('indoors in the station (AS-0453): the avatar is above the hotbar whenever the camera is at least ~1.6 m behind it (walls pin it closer)', () => {
  let checked = 0;
  for (const [sizeName, size] of Object.entries(SIZES)) {
    if (sizeName.includes('portrait')) continue;   // a portrait tablet is not a play layout (the game is landscape)
    const hudTop = F.hudTop(size);
    for (let k = 0; k < 8; k++) for (let j = 0; j < 6; j++) for (const heading of [0, Math.PI / 2, Math.PI, -Math.PI / 2, 2.4]) {
      const p = { x: R.x0 + 0.8 + k * (R.x1 - R.x0 - 1.6) / 7, z: R.z0 + 0.8 + j * (R.z1 - R.z0 - 1.6) / 5, y: L.floorY, heading };
      const ps = indoorPose(p), r = F.fit(ps, size, F.avatarPoints(p), hudTop);
      if (ps.back >= 1.6) { checked++; assert.ok(r.ok, sizeName + ' at ' + p.x.toFixed(1) + ',' + p.z.toFixed(1) + ' heading ' + heading + ' (camera ' + ps.back.toFixed(1) + ' m behind): '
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
  assert.ok(Math.abs(pinned.eyeY - R.y0 - C.ROOM.minEye) < 1e-9);
  assert.ok(C.ROOM.dipDeg >= 7 && C.ROOM.dipDeg <= 12 && Number.isFinite(C.roomView({ x: L.cx, z: L.cz }, R, null, null).eyeY));
});
