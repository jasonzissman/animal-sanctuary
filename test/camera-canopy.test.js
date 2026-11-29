import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

// AS-0547: on a treetop the chase camera pulls back and up so the avatar AND an animal perched within ~4 m are on screen, above the HUD.
const SA = loadGame(['game/sa.js', 'game/camera.js', 'game/camera-canopy.js', 'game/camera-frame.js', 'game/hud.js', 'game/heel.js', 'game/camera-fit.js']);
const C = SA.camera, F = SA.cameraFit, D = C.DEFAULTS;
const SIZES = { '1920x1080': { width: 1920, height: 1080 }, 'tablet 1024x768': { width: 1024, height: 768 }, 'phone 812x375': { width: 812, height: 375 } };
const BOUNDS = { minX: -1e6, maxX: 1e6, minZ: -1e6, maxZ: 1e6 };
const top = (heading = 0) => ({ x: 20, z: -10, y: 8, heading, climb: { mode: 'canopy' } });

// The pose the rig settles into with `frame` applied (SA.camera.chaseStart + chasePosition, as game/render/camera-rig.js does).
function framedPose(pl, f) {
  const s = C.chaseStart(pl, BOUNDS), fs = { x: s.x, z: s.z, dist: s.dist + f.addDist, yaw: s.yaw, pitch: C.clampPitch(s.pitch + f.addPitch) };
  const p = C.chasePosition(fs, pl);
  return { eye: { x: p.x, y: pl.y + p.y, z: p.z }, look: { x: s.x, y: pl.y + D.lookY + f.addLookY, z: s.z }, fovDeg: D.fovDeg + f.addFov };
}
const ctxFor = (size) => ({ dist: D.chaseDist, pitch: D.chasePitch, fov: D.fovDeg, aspect: size.width / size.height, hudTop: F.hudTop(size) / size.height });
const animalAt = (pl, r, ang, dy = 0) => ({ x: pl.x + r * Math.sin(ang), y: pl.y + dy, z: pl.z + r * Math.cos(ang) });
const animalPts = (a) => [{ name: 'animal feet', x: a.x, y: a.y, z: a.z }, { name: 'animal back', x: a.x, y: a.y + 0.6, z: a.z }];

test('treetop with an animal beside you: avatar and animal are both on screen above the HUD (every size, any side, 1.5-4 m)', () => {
  for (const [name, size] of Object.entries(SIZES)) {
    for (const heading of [0, 2]) {
      for (const r of [1.5, 3, 4]) {
        for (let k = 0; k < 8; k++) {
          const pl = top(heading), a = animalAt(pl, r, k * Math.PI / 4), f = C.frameAbove(pl, [a], null, ctxFor(size));
          assert.equal(f.weight, 1);
          const res = F.fit(framedPose(pl, f), size, [...F.avatarPoints(pl), ...animalPts(a)]);
          assert.ok(res.ok, name + ' ' + JSON.stringify(f) + ' r' + r + ' side ' + k + ' ' + JSON.stringify(res.items.map((i) => [i.name, Math.round(i.x), Math.round(i.y)])) + ' hudTop ' + res.hudTop);
        }
      }
    }
  }
});

test('an animal a little higher on a branch (up to 2 m) is framed too', () => {
  for (const [name, size] of Object.entries(SIZES)) {
    const pl = top(1), a = animalAt(pl, 3, 0.7, 2), f = C.frameAbove(pl, [a], null, ctxFor(size));
    const res = F.fit(framedPose(pl, f), size, [...F.avatarPoints(pl), ...animalPts(a)]);
    assert.ok(res.ok, name + ' ' + JSON.stringify(res.items.map((i) => [i.name, Math.round(i.y)])));
  }
});

test('the pull-back stays sensible: farther than the chase view, never past the zoom limit, and an animal further than 4 m is not framed', () => {
  const size = SIZES['tablet 1024x768'], pl = top(), a = animalAt(pl, 4, 1), f = C.frameAbove(pl, [a], null, ctxFor(size));
  assert.ok(f.addDist >= 4 && f.addDist <= C.CANOPY_DEFAULTS.maxAdd && D.chaseDist + f.addDist < D.maxDist, JSON.stringify(f));
  const lone = C.canopyFrame(pl, [animalAt(pl, 6, 1)], ctxFor(size));
  assert.equal(C.canopyPoints(pl, [animalAt(pl, 6, 1)]).length, 2, 'the far animal is not kept in view');
  assert.ok(lone.fits && lone.addDist <= f.addDist);
  assert.equal(C.canopyFrame(pl, [null, { x: NaN, y: 1, z: 2 }, 'x'], {}).fits, true, 'junk animals are ignored');
  assert.equal(C.canopyFrame(null, null, null).fits, true, 'never throws');
});

test('with no perched animal near, the old canopy framing is unchanged; on the ground nothing changes', () => {
  const pl = top(), none = C.frameAbove(pl, [], null, {}), far = C.frameAbove(pl, [animalAt(pl, 8, 0)], null, {});
  assert.deepEqual(none, far);
  assert.equal(none.addDist, C.FRAME_DEFAULTS.addDist);
  assert.equal(C.frameAbove({ x: 0, z: 0, y: 0, heading: 0 }, [{ x: 1, y: 0, z: 1 }], null, { still: 5 }).weight, 0);
});

test('an unreachable fit still returns a bounded best effort', () => {
  const pl = top(), a = { x: pl.x + 3, y: pl.y + 40, z: pl.z };
  const f = C.canopyFrame(pl, [a], { aspect: 1.33, hudTop: 0.7 });
  assert.equal(f.fits, false);
  assert.ok(f.addDist <= C.CANOPY_DEFAULTS.maxAdd);
});

test('the default chase pose on the ground still frames the avatar (ground framing is untouched)', () => {
  for (const size of Object.values(SIZES)) { const pl = { x: 0, z: 0, y: 0, heading: 0 }; assert.ok(F.fit(F.chasePose(pl), size, F.avatarPoints(pl)).ok); }
});

// ---- the rig: leaves and branches never pull the camera into the player on a climb top ----
function rigOnTop(obstacles, above) {
  const SA2 = loadGame(['game/sa.js', 'game/map.js', 'game/camera.js', 'game/camera-canopy.js', 'game/camera-frame.js', 'game/player.js', 'game/perch.js',
    'game/climb.js', 'game/turn.js', 'game/picking.js', 'game/footsteps.js', 'game/render/camera-rig.js'], { addEventListener() {} });
  const placed = {}, camera = { fov: 45, updateProjectionMatrix() {}, position: { set: (x, y, z) => { placed.pos = { x, y, z }; } }, lookAt() {} };
  const canvas = { style: {}, clientHeight: 600, clientWidth: 800, addEventListener() {} };
  const rig = SA2.render.createCameraRig({}, canvas, camera, { chase: { obstacles: () => obstacles(rig.getPlayer()), above: () => above(rig.getPlayer()) } });
  const pl = rig.getPlayer();
  rig.climbTree({ x: pl.x + 2, z: pl.z, kind: 'oak', scale: 1 });
  for (let i = 0; i < 160; i++) rig.update(0.05);
  return { rig, placed };
}
const away = (r) => { const p = r.rig.getPlayer(); return Math.hypot(r.placed.pos.x - p.x, r.placed.pos.z - p.z); };

test('rig: on a treetop, obstacles (trunks, leaves) never pull the camera in; a perched animal beside you never brings it closer', () => {
  const open = rigOnTop(() => [], () => []);
  assert.ok(open.rig.getPlayer().climb, 'the player is up the tree');
  const boxed = rigOnTop((pl) => [[pl.x - 3, pl.z - 3, 6], [pl.x + 3, pl.z + 3, 6], [pl.x, pl.z + 7, 6], [pl.x, pl.z - 7, 6]], () => []);
  assert.ok(Math.abs(away(open) - away(boxed)) < 0.05 && away(open) > 6, 'open ' + away(open) + ' vs boxed in ' + away(boxed));
  const near = rigOnTop(() => [], (pl) => [{ x: pl.x + 3, y: pl.y, z: pl.z + 2 }]);
  assert.ok(away(near) >= away(open) - 0.05);
});

test('rig: a pull-in from the trunk on the ground is gone within half a second of climbing', () => {
  const SA2 = loadGame(['game/sa.js', 'game/map.js', 'game/camera.js', 'game/camera-canopy.js', 'game/camera-frame.js', 'game/player.js', 'game/perch.js',
    'game/climb.js', 'game/turn.js', 'game/picking.js', 'game/footsteps.js', 'game/render/camera-rig.js'], { addEventListener() {} });
  const placed = {}, camera = { fov: 45, updateProjectionMatrix() {}, position: { set: (x, y, z) => { placed.pos = { x, y, z }; } }, lookAt() {} };
  const canvas = { style: {}, clientHeight: 600, clientWidth: 800, addEventListener() {} };
  const rig = SA2.render.createCameraRig({}, canvas, camera, { chase: { obstacles: () => [[0, 12, 9]], above: () => [] } });
  for (let i = 0; i < 40; i++) rig.update(0.05);
  const p0 = rig.getPlayer(), squeezed = Math.hypot(placed.pos.x - p0.x, placed.pos.z - p0.z);
  const free = rigOnTop(() => [], () => []);
  rig.climbTree({ x: p0.x + 2, z: p0.z, kind: 'oak', scale: 1 });
  for (let i = 0; i < 10; i++) rig.update(0.05);
  const p1 = rig.getPlayer(), now = Math.hypot(placed.pos.x - p1.x, placed.pos.z - p1.z);
  assert.ok(squeezed < away(free) * 0.6, 'the trunk squeezed the camera on the ground: ' + squeezed + ' vs ' + away(free));
  assert.ok(now > away(free) * 0.9 - 2, 'half a second up the tree: ' + now + ' vs ' + away(free));
});
