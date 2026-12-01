// AS-0665: the chase camera must show the world ahead, not the station wall. Headless playtest: at the spawn the facade filled most of the
// screen. Pinned here with the pure camera math (SA.chaseCam + the rig's station-wall clamp SA.camera.clearPath), no THREE:
// the wall covers < 40% of the view at spawn, the camera is never flush against / inside a wall, and the avatar stays fully framed above
// the hotbar at spawn and while walking along the station.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';
import { wallCover as wallCoverOf } from './helpers/wall-cover.js';

const SA = loadGame(['game/sa.js', 'game/data-registry.js', 'game/map.js', 'game/peaks.js', 'game/station.js', 'game/camera.js', 'game/player.js',
  'game/hud.js', 'game/heel.js', 'game/camera-fit.js', 'game/chase-cam.js']);
const S = SA.station, L = S.layout(), C = SA.camera, CC = SA.chaseCam, CF = SA.cameraFit, FOV = 45;
const SIZES = [[1920, 1080], [1280, 800], [1024, 768], [812, 375]];
const BODY = [0, 0.28, 0.8, 1.45, 1.62];   // feet .. head top

// The rig's view for a player standing at p: wall clamp (share k of the full distance), then the pose it applies.
function viewAt(p, y = L.floorY) {
  const yaw = CC.yawFor(p.heading), a = yaw * Math.PI / 180, full = CC.DEFAULTS.back;
  const want = { x: p.x + Math.sin(a) * full, z: p.z + Math.cos(a) * full };
  const k = Math.max(0, Math.min(1, C.clearPath(p, want, [], null, L.walls) / full));
  return { k, pose: CC.pose(p, yaw, y, FOV, null, k) };
}

// Share of the screen (sampled rays) that hits a station wall box: a ray / AABB slab test (shared helper, AS-0669).
const wallCover = (pose, W, H) => wallCoverOf(pose, W, H, L.walls, FOV);

function boxDist(e, b) {
  return Math.hypot(Math.max(b.x0 - e.x, 0, e.x - b.x1), Math.max(b.y0 - e.y, 0, e.y - b.y1), Math.max(b.z0 - e.z, 0, e.z - b.z1));
}

function assertFramed(p, view, size, what) {
  const hud = CF.hudTop({ width: size[0], height: size[1] }) / size[1];
  const pose = { eye: view.pose.eye, look: view.pose.look, fovDeg: FOV };
  for (const h of BODY) {
    const s = CF.project(pose, { width: size[0], height: size[1] }, { x: p.x, y: L.floorY + h, z: p.z });
    assert.ok(s.on, `${what}: body at ${h} m is on screen at ${size}`);
    assert.ok(s.y / size[1] < hud, `${what}: body at ${h} m is above the hotbar at ${size}`);
    assert.ok(s.y / size[1] > 0.3, `${what}: the avatar is in the middle / lower screen, not the top quarter`);
  }
}

test('at spawn the camera is clear of the wall, the wall covers < 40% of the view and the avatar is framed above the hotbar', () => {
  const sp = S.spawn(), v = viewAt(sp);
  assert.ok(v.k > 0.99, `spawn does not pin the camera against anything (k=${v.k.toFixed(2)})`);
  for (const b of L.walls) assert.ok(boxDist(v.pose.eye, b) > 3, 'the camera is nowhere near a wall');
  for (const size of SIZES) {
    const cover = wallCover(v.pose, size[0], size[1]);
    assert.ok(cover < 0.4, `wall covers ${(cover * 100).toFixed(0)}% of the view at ${size}`);
    assertFramed(sp, v, size, 'spawn');
  }
});

test('the spawn looks along the facade, not at it: facing the wall from the old spot would fill the view', () => {
  const sp = S.spawn(), toward = { x: sp.x, z: sp.z, heading: 0 };   // heading 0 = straight at the front wall
  assert.ok(wallCover(viewAt(toward).pose, 1280, 800) > 0.5, 'facing the facade covers most of the view (the AS-0665 bug)');
  assert.ok(wallCover(viewAt(sp).pose, 1280, 800) < 0.4);
});

test('walking along the station: the wall clamp keeps the camera off every wall and the avatar framed above the hotbar', () => {
  const NEAR = 0.5;   // the scene's near plane
  let n = 0, pinned = 0;
  for (const heading of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    for (let t = -L.halfW - 4; t <= L.halfW + 4; t += 1.4) {
      // beside the front / back wall (walking along x) and beside the side walls (walking along z), 1.5 m off the wall
      for (const p0 of [{ x: L.cx + t, z: L.cz - L.halfD - 1.5 }, { x: L.cx + t, z: L.cz + L.halfD + 1.5 }, { x: L.cx - L.halfW - 1.5, z: L.cz + t * 0.7 }, { x: L.cx + L.halfW + 1.5, z: L.cz + t * 0.7 }]) {
        const p = { x: p0.x, z: p0.z, heading }, v = viewAt(p);
        n++; if (v.k < 0.99) pinned++;
        for (const b of L.walls) assert.ok(boxDist(v.pose.eye, b) >= NEAR || (v.pose.eye.y > b.y1), `camera within the near plane of a wall at ${p.x.toFixed(1)}, ${p.z.toFixed(1)} heading ${heading}`);
        assertFramed(p, v, [1280, 800], `walking at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`);
      }
    }
  }
  assert.ok(n > 100 && pinned > 0, `walked past the walls with the clamp engaging (${pinned}/${n})`);
});
