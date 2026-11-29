import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

// AS-0546: the default chase camera shows the avatar's head, chest, hips and knees above the bottom HUD (hotbar) while walking and
// standing, on a desktop, a 4:3 tablet and a phone in landscape, with and without a friend following; the ground ahead stays visible.
const SA = loadGame(['game/sa.js', 'game/camera.js', 'game/hud.js', 'game/heel.js', 'game/camera-fit.js']);
const F = SA.cameraFit, D = SA.camera.DEFAULTS;
const SIZES = { '1920x1080': { width: 1920, height: 1080 }, 'tablet 1024x768': { width: 1024, height: 768 }, 'phone 812x375': { width: 812, height: 375 },
  'small phone 667x375': { width: 667, height: 375 } };
const STAND = 0, WALK = 4, RUN = 10;   // SA.player speeds (units/s)
const player = (heading = 0) => ({ x: 0, z: 0, y: 0, heading });
test('project: the look point is the screen centre; points to the right / above land right / above; behind the camera is off', () => {
  const pose = { eye: { x: 0, y: 2, z: -10 }, look: { x: 0, y: 2, z: 0 }, fovDeg: 45 };
  const size = { width: 1000, height: 500 };
  const c = F.project(pose, size, { x: 0, y: 2, z: 0 });
  assert.ok(Math.abs(c.x - 500) < 1e-6 && Math.abs(c.y - 250) < 1e-6 && c.on);
  const right = F.project(pose, size, { x: -1, y: 2, z: 0 }), up = F.project(pose, size, { x: 0, y: 3, z: 0 });   // looking +z: screen-right is -x
  assert.ok(right.x > 500 && up.y < 250);
  assert.equal(F.project(pose, size, { x: 0, y: 2, z: -20 }).on, false);
  assert.equal(F.project(pose, size, { x: 0, y: 40, z: 0 }).on, false);
  // vertical fov 45: a point 10 away at +tan(22.5) * 10 above the axis sits on the top edge
  assert.ok(Math.abs(F.project(pose, size, { x: 0, y: 2 + 10 * Math.tan(22.5 * Math.PI / 180), z: 0 }).y) < 1e-6);
});

test('hudTop: the hotbar top in every tested viewport, and it stays on screen', () => {
  for (const s of Object.values(SIZES)) { const t = F.hudTop(s); assert.ok(t > s.height * 0.6 && t < s.height, 'hudTop ' + t); }
});

test('default chase camera frames head, chest, hips and knees above the HUD (every size, walking, running, standing, any heading)', () => {
  for (const [name, size] of Object.entries(SIZES)) {
    for (const speed of [STAND, WALK, RUN]) {
      for (const heading of [0, 1, 2.5, -2]) {
        const pl = { x: 12, z: -7, y: 0, heading }, r = F.fit(F.chasePose(pl, { speed }), size, F.avatarPoints(pl));
        assert.ok(r.ok, name + ' speed ' + speed + ': ' + JSON.stringify(r.items.map((i) => [i.name, Math.round(i.y), i.on, i.above])) + ' hudTop ' + r.hudTop);
      }
    }
  }
});

test('with a friend following (it heels beside-and-behind): the pose is the same, the avatar is framed and the friend is off to the side', () => {
  for (const [name, size] of Object.entries(SIZES)) {
    const pl = player(), pose = F.chasePose(pl, { speed: WALK });
    const heel = SA.heel.leader({ x: 0, z: 0, heading: 0 }, [], 1);   // the spot the friend follows
    const friend = F.project(pose, size, { x: heel.x, y: 0.5, z: heel.z }), me = F.project(pose, size, { x: 0, y: 0.95, z: 0 });
    assert.ok(F.fit(pose, size, F.avatarPoints(pl)).ok, name);
    assert.ok(Math.abs(friend.x - me.x) > size.height * 0.04, name + ': friend ' + Math.round(friend.x) + ' vs avatar ' + Math.round(me.x));
  }
});

test('the ground ahead stays visible and the horizon is in the upper half (AS-0393)', () => {
  for (const [name, size] of Object.entries(SIZES)) {
    for (const speed of [STAND, WALK, RUN]) {
      const pl = player(), pose = F.chasePose(pl, { speed });
      const horizon = F.horizonY(pose, size), g15 = F.groundY(pose, size, 15, pl), g8 = F.groundY(pose, size, 8, pl);
      assert.ok(horizon > 0 && horizon < size.height * 0.5, name + ' horizon at ' + horizon);
      assert.ok(g15 > horizon + size.height * 0.03 && g15 < F.hudTop(size), name + ' speed ' + speed + ': 15 m ahead at ' + g15 + ' (horizon ' + horizon + ')');
      assert.ok(g8 > g15 && g8 < F.hudTop(size), name + ': 8 m ahead at ' + g8);
    }
  }
});

test('the avatar is not tiny: head-to-knees spans a useful part of the frame', () => {
  for (const [name, size] of Object.entries(SIZES)) {
    const pl = player(), r = F.fit(F.chasePose(pl, { speed: WALK }), size, F.avatarPoints(pl)), ys = r.items.map((i) => i.y);
    assert.ok((Math.max(...ys) - Math.min(...ys)) / size.height > 0.14, name + ' spans ' + (Math.max(...ys) - Math.min(...ys)));
  }
});

test('the framing check fails for a camera that hides the legs (the old look point at the frame bottom)', () => {
  const pl = player(), size = SIZES['1920x1080'], pose = F.chasePose(pl);
  const low = { eye: { x: pose.eye.x, y: pose.eye.y, z: pose.eye.z }, look: { x: pose.look.x, y: pose.look.y + 2.2, z: pose.look.z }, fovDeg: pose.fovDeg };
  assert.equal(F.fit(low, size, F.avatarPoints(pl)).ok, false);
  assert.ok(D.chaseDist > 0);
});
