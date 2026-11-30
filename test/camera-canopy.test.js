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

// ---- AS-0608: a perched animal between the camera and the avatar: the camera slides sideways so the avatar stays visible ----
const behind = (pl, f) => { const p = framedPose(pl, f).eye; return { x: p.x - pl.x, z: p.z - pl.z }; };

test('AS-0608: an animal on the camera-avatar line makes the camera slide sideways until the avatar is clear', () => {
  for (const [name, size] of Object.entries(SIZES)) {
    const pl = top(0), f0 = C.frameAbove(pl, [], null, ctxFor(size));
    const cam = behind(pl, f0), l = Math.hypot(cam.x, cam.z);
    // a crow on the line, ~3 m from the avatar toward the camera, at about the height the line passes
    const crow = { x: pl.x + cam.x / l * 3, y: pl.y + 1.5, z: pl.z + cam.z / l * 3 };
    const f = C.frameAbove(pl, [crow], null, ctxFor(size));
    assert.ok(f.addSide !== 0 && Math.abs(f.addSide) <= C.CANOPY_DEFAULTS.maxSide, name + ' ' + JSON.stringify(f));
    // the pose the rig draws: pulled back by the frame, slid sideways by addSide
    const pose = framedPose(pl, f), dx = pose.eye.x - pl.x, dz = pose.eye.z - pl.z, dl = Math.hypot(dx, dz);
    const eye = { x: pose.eye.x - dz / dl * f.addSide, y: pose.eye.y, z: pose.eye.z + dx / dl * f.addSide };
    const chest = { x: pl.x, y: pl.y + 0.8, z: pl.z }, m = { x: crow.x, y: crow.y + 0.4, z: crow.z };
    const vx = eye.x - chest.x, vy = eye.y - chest.y, vz = eye.z - chest.z;
    const tt = Math.max(0, Math.min(1, ((m.x - chest.x) * vx + (m.y - chest.y) * vy + (m.z - chest.z) * vz) / (vx * vx + vy * vy + vz * vz)));
    const d = Math.hypot(m.x - chest.x - vx * tt, m.y - chest.y - vy * tt, m.z - chest.z - vz * tt);
    assert.ok(d >= C.CANOPY_DEFAULTS.blockRadius - 1e-6, name + ' the crow still hides the avatar: ' + d);
    const res = F.fit({ eye, look: pose.look, fovDeg: pose.fovDeg }, size, F.avatarPoints(pl));
    assert.ok(res.ok, name + ' the avatar stays on screen above the HUD after the slide ' + JSON.stringify(res.items.map((i) => [i.name, Math.round(i.x), Math.round(i.y)])));
    assert.equal(C.canopySide(pl, [crow], { dist: D.chaseDist + f.addDist, pitch: D.chasePitch + f.addPitch }), f.addSide);
  }
});

test('AS-0608: nothing blocking means no sideways shift, and the rest of the framing is unchanged', () => {
  const size = SIZES['tablet 1024x768'], pl = top(1);
  assert.equal(C.frameAbove(pl, [], null, ctxFor(size)).addSide || 0, 0);
  const beside = animalAt(pl, 3, Math.PI / 2 + 1), f = C.frameAbove(pl, [beside], null, ctxFor(size));
  assert.equal(f.addSide, 0, 'an animal off to the side does not move the camera');
  assert.equal(C.frameAbove(pl, [animalAt(pl, 9, 0)], null, ctxFor(size)).addSide || 0, 0);
  assert.equal(C.canopySide({ x: 0, z: 0, y: 0, heading: 0 }, [null, 'x'], { dist: 8, pitch: 20 }), 0, 'junk animals are ignored');
  assert.equal(C.easeFrame(C.NO_FRAME, { weight: 1, addSide: 2 }, 1, 6).addSide > 1.9, true, 'addSide eases like the other offsets');
  assert.equal(C.easeFrame(C.NO_FRAME, C.NO_FRAME, 1).addSide || 0, 0);
  assert.ok(Math.abs(C.easeFrame({ addSide: 2 }, C.NO_FRAME, 1, 6).addSide) < 0.1, 'and eases back to 0 when the animal leaves');
  // an animal far above the line (not between camera and avatar) does not shift the camera either
  const cam = behind(pl, f), high = { x: pl.x + cam.x * 0.4, y: pl.y + 6, z: pl.z + cam.z * 0.4 };
  assert.equal(C.canopySide(pl, [high], { dist: D.chaseDist + f.addDist, pitch: D.chasePitch + f.addPitch }), 0);
});

test('AS-0608: rig: the camera slides sideways when a perched animal is on the camera-avatar line', () => {
  const open = rigOnTop(() => [], () => []);
  const p = open.rig.getPlayer(), cx = open.placed.pos.x - p.x, cz = open.placed.pos.z - p.z, l = Math.hypot(cx, cz);
  const blocked = rigOnTop(() => [], (pl) => [{ x: pl.x + cx / l * 3, y: pl.y + 1.5, z: pl.z + cz / l * 3 }]), q = blocked.rig.getPlayer();
  const lateral = Math.abs(((blocked.placed.pos.x - q.x) * cz - (blocked.placed.pos.z - q.z) * cx) / l);
  assert.ok(lateral > 0.3, 'the camera slid sideways: ' + lateral);
});

// ---- AS-0619: hysteresis: an animal hopping on / off the camera-avatar line does not flicker the slide ----
test('AS-0619: addSide hysteresis: a slide under way holds until the animal is clearly off the line, and keeps its side', () => {
  const size = SIZES['tablet 1024x768'], pl = top(0), f0 = C.frameAbove(pl, [], null, ctxFor(size)), cam = behind(pl, f0), l = Math.hypot(cam.x, cam.z);
  const view = { dist: D.chaseDist + 8, pitch: D.chasePitch - 6 }, K = C.CANOPY_DEFAULTS;
  const ux = cam.x / l, uz = cam.z / l, rx = -uz, rz = ux;
  // a crow 3 m toward the camera, `off` metres to the side of the line, at the line's height
  const crow = (off) => ({ x: pl.x + ux * 3 + rx * off, y: pl.y + 1.5, z: pl.z + uz * 3 + rz * off });
  // the lateral offset where the slide just turns on (enter) and where it turns off again while already sliding (release)
  let enter = null, release = null;
  for (let off = 3; off >= 0; off -= 0.02) if (enter === null && C.canopySide(pl, [crow(off)], view, 0) !== 0) enter = off;
  for (let off = 0; off <= 3; off += 0.02) if (release === null && C.canopySide(pl, [crow(off)], view, 1) === 0) release = off;
  assert.ok(enter !== null && release !== null && release > enter + 0.1, 'enter at ' + enter + ', release at ' + release);
  // wobbling across the enter edge (a hop) while sliding never drops back to 0
  const hop = [enter - 0.1, enter + 0.05, enter - 0.05, enter + 0.1].map((o) => C.canopySide(pl, [crow(o)], view, 1));
  assert.ok(hop.every((s) => s !== 0), 'no flicker while sliding: ' + hop);
  // with nothing sliding the same position stays off until the animal really blocks the line
  assert.equal(C.canopySide(pl, [crow(enter + 0.1)], view, 0), 0);
  // a slide to the left keeps going left, and one to the right keeps going right
  const L = C.canopySide(pl, [crow(0)], view, -1), R = C.canopySide(pl, [crow(0)], view, 1);
  assert.ok(L < 0 && R > 0, 'keeps its side: ' + L + ' ' + R);
  // a tiny leftover (eased to ~0) counts as not sliding; junk prev is ignored
  assert.equal(C.canopySide(pl, [crow(enter + 0.1)], view, K.holdSide / 2), 0);
  assert.equal(C.canopySide(pl, [crow(enter + 0.1)], view, NaN), 0);
  // frameAbove forwards ctx.prevSide
  const f = C.frameAbove(pl, [crow(enter + 0.1)], null, Object.assign({ prevSide: 1 }, ctxFor(size)));
  assert.ok(f.addSide !== 0, 'ctx.prevSide reaches the solver: ' + f.addSide);
});
