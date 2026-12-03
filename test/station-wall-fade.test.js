// AS-0669: the station wall must not fill the chase view when the avatar faces or turns toward it (headless playtest AS-0667: ~43% walking
// along the facade, ~65% turned 40 degrees into it, ~90% facing it from the door). SA.wallFade.target() makes the walls see-through (0.25)
// within ~7 m whenever they would cover > 25% of the view, and opaque (1) when further away. Pinned across headings 0..2pi with the shared
// wallCover helper (test/helpers/wall-cover.js, the AS-0665 ray test) as an independent oracle.
// AS-0683: from outside the walls are always opaque (a translucent facade showed the boards through it); they fade only when the camera is blocked.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';
import { wallCover } from './helpers/wall-cover.js';

const SA = loadGame(['game/sa.js', 'game/data-registry.js', 'game/map.js', 'game/peaks.js', 'game/station.js', 'game/camera.js', 'game/player.js',
  'game/hud.js', 'game/heel.js', 'game/camera-fit.js', 'game/chase-cam.js', 'game/wall-fade.js']);
const S = SA.station, L = S.layout(), C = SA.camera, CC = SA.chaseCam, WF = SA.wallFade, FOV = 45;
const SIZES = [[1280, 800], [1024, 768]];

function viewAt(p) {   // the rig's view for a player at p (wall clamp, then the chase pose)
  const yaw = CC.yawFor(p.heading), a = yaw * Math.PI / 180, full = CC.DEFAULTS.back;
  const want = { x: p.x + Math.sin(a) * full, z: p.z + Math.cos(a) * full };
  const k = Math.max(0, Math.min(1, C.clearPath(p, want, [], null, L.walls) / full));
  return CC.pose(p, yaw, L.floorY, FOV, null, k);
}

function spots() {   // beside the facade, the sides and back, and in / at the doorway: 1.5 m and 4 m off the walls
  const out = [{ x: L.cx, z: L.cz - L.halfD - 0.3 }, { x: L.cx, z: L.cz - L.halfD - 1.5 }];   // at the door
  for (let t = -L.halfW - 3; t <= L.halfW + 3; t += 2) for (const off of [1.5, 4]) {
    out.push({ x: L.cx + t, z: L.cz - L.halfD - off }, { x: L.cx + t, z: L.cz + L.halfD + off });
  }
  for (let t = -L.halfD; t <= L.halfD; t += 2) for (const off of [1.5, 4]) out.push({ x: L.cx - L.halfW - off, z: L.cz + t }, { x: L.cx + L.halfW + off, z: L.cz + t });
  return out;
}

test('seen from outside the walls stay opaque at every spot and heading the rig can frame (AS-0683)', () => {
  let n = 0;
  for (const size of SIZES) for (const s of spots()) for (let i = 0; i < 16; i++) {
    const p = { x: s.x, z: s.z, heading: i / 16 * Math.PI * 2 }, pose = viewAt(p);
    if (WF.inside(p, L)) continue;
    n++;
    assert.equal(WF.target(p, pose.eye, pose.look, FOV, size[0] / size[1], L), 1, `opaque at ${p.x.toFixed(1)}, ${p.z.toFixed(1)} heading ${p.heading.toFixed(2)}`);
  }
  assert.ok(n > 500, 'many views are exercised');
});

test('at the start position, and walking forward, the walls are opaque (opacity 1)', () => {
  const sp = S.spawn();
  for (const dz of [0, 0.5, 1, 1.5]) for (const heading of [sp.heading, 0, Math.PI / 2]) {
    const p = { x: sp.x, z: sp.z + dz, heading }, pose = viewAt(p);
    assert.equal(WF.target(p, pose.eye, pose.look, FOV, 1.6, L), 1, `dz ${dz} heading ${heading}`);
  }
});

test('outside, a wall fades only when the camera is blocked by it (touching it or between it and the avatar)', () => {
  const p = { x: L.cx - 4, z: L.cz - L.halfD - 1.5, heading: 0 };
  const touching = { x: p.x, y: 2, z: L.cz - L.halfD - 0.1 };          // the eye pressed against the facade
  assert.equal(WF.target(p, touching, { x: p.x, y: 2, z: p.z - 1 }, FOV, 1.6, L), WF.FADED);
  const behind = { x: p.x, y: 2, z: L.cz + L.halfD + 1 };              // the wall (and the room) between the eye and the avatar
  assert.equal(WF.target(p, behind, { x: p.x, y: 2, z: p.z - 1 }, FOV, 1.6, L), WF.FADED);
  const clear = { x: p.x, y: 2, z: p.z - 3 };                          // out in the open in front of the facade
  assert.equal(WF.target(p, clear, { x: p.x, y: 2, z: p.z + 1 }, FOV, 1.6, L), 1);
});

test('the wall is fully opaque again when the avatar is farther than ~7 m, and inside the room', () => {
  const far = { x: L.cx, z: L.cz - L.halfD - WF.NEAR - 3, heading: 0 }, pose = viewAt(far);
  assert.ok(WF.dist(far, L) > WF.NEAR);
  assert.equal(WF.target(far, pose.eye, pose.look, FOV, 1.6, L), 1);
  for (let i = 0; i < 12; i++) {
    const p = { x: L.cx + 30, z: L.cz - 20, heading: i / 12 * Math.PI * 2 }, v = viewAt(p);
    assert.equal(WF.target(p, v.eye, v.look, FOV, 1.6, L), 1, 'far away at any heading: opaque');
  }
  const room = { x: L.cx, z: L.cz, heading: 0 }, rv = viewAt(room);
  assert.ok(WF.inside(room, L));
  assert.equal(WF.target(room, rv.eye, rv.look, FOV, 1.6, L), 1, 'inside the room the walls are the room');
  assert.equal(WF.target(null, rv.eye, rv.look, FOV, 1.6, L), 1);
});

test('cover() agrees with the shared oracle', () => {
  const p = { x: L.cx, z: L.cz - L.halfD - 1.5, heading: 0 }, pose = viewAt(p);
  const a = WF.cover(pose.eye, pose.look, FOV, 1.6, L.walls), b = wallCover(pose, 1280, 800, L.walls, FOV);
  assert.ok(Math.abs(a - b) < 0.06, `${a} vs ${b}`);
});
