import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import { loadGame } from './helpers/vm.js';

// AS-0682 (playtest 95f615f: an almost top-down chase view with a huge treetop animal filling the upper right and the avatar a small figure
// at bottom centre). Standing preference: the chase camera stays behind and slightly above the avatar, NEVER top-down. When terrain, a peak
// or a bush lifts the eye, the camera is pulled IN toward the avatar (pullFor) so it never looks down steeper than MAX_ELEV, and the view
// axis is capped at HARD_DIP. Animals never move the camera (docs/DIRECTION.md), so this is what keeps a big animal beside the avatar from
// pushing the view overhead.
const SA = loadGame(['game/sa.js', 'game/chase-cam.js']);
const CC = SA.chaseCam;
const FOV = 45, RAD = Math.PI / 180, BACK = CC.DEFAULTS.back;
const elev = (h, pull) => Math.atan2(h, BACK * pull) / RAD;
const NEAR = 4.85;
const hill = (lift) => (pull) => (BACK * pull > NEAR ? lift : CC.DEFAULTS.height * pull);   // pose's default pulled-in height scales with pull

// Scenarios: the eye height over the feet that the terrain / a peak / a tall treetop perch demands at full distance.
const LIFTS = { 'treetop animal beside a hill': 6, 'large animal on a mound': 9, 'peak behind the avatar': 14, 'cliff': 40 };

test('documented limits: a hard dip cap and a max eye elevation', () => {
  assert.equal(CC.HARD_DIP, 30);
  assert.equal(CC.MAX_ELEV, 35);
  assert.ok(CC.HARD_DIP < 45, 'never near top-down');
});

test('axisDip never exceeds HARD_DIP outside a wall pull-in, for any eye height or pull-in', () => {
  for (const h of [0.3, 3.2, 5, 5.5, 9, 14, 40, 200]) {
    for (const pull of [1, 0.8, 0.5, 0.3]) {
      const dip = CC.axisDip(FOV, null, 1, h, pull);
      assert.ok(dip <= CC.HARD_DIP + 1e-9, `h ${h} pull ${pull}: dip ${dip}`);
    }
  }
});

test('pullFor: every scenario ends with an eye no steeper than MAX_ELEV (the camera moves in, not over)', () => {
  for (const [name, lift] of Object.entries(LIFTS)) {
    // A hill that holds the eye `lift` m up while it is farther than 4.85 m behind; nearer than that the eye is at its usual (scaled) height.
    const heightAt = hill(lift);
    let pull = 1;
    for (let i = 0; i < 5; i++) pull = CC.pullFor(pull, heightAt, 0.05);
    assert.ok(pull < 1, `${name}: pulled in (${pull})`);
    assert.ok(pull >= CC.MIN_PULL - 1e-9, `${name}: never below MIN_PULL`);
    assert.ok(elev(heightAt(pull), pull) <= CC.MAX_ELEV + 1e-6, `${name}: elevation ${elev(heightAt(pull), pull)}`);
    assert.ok(BACK * pull >= 0.5 * BACK, `${name}: the avatar is not huge or lost: ${BACK * pull} m behind`);
  }
});

test('pullFor: an unobstructed view stays at full distance, and a pulled-in camera eases back out', () => {
  const flat = (pull) => CC.DEFAULTS.height * pull;
  assert.equal(CC.pullFor(1, flat, 0.05), 1);
  let p = 0.5;
  const first = CC.pullFor(p, flat, 0.05);
  assert.ok(first > p && first < 1, `eases out: ${first}`);
  for (let i = 0; i < 200; i++) p = CC.pullFor(p, flat, 0.05);
  assert.equal(p, 1);
});

test('pullFor: a wall of terrain even at the avatar falls back to MIN_PULL and the capped height keeps the pitch down', () => {
  const p = CC.pullFor(1, () => 50, 0.05);
  assert.equal(p, CC.MIN_PULL);
  const h = CC.maxHeight(p);
  assert.ok(!CC.tooSteep(h, p));
  const pose = CC.pose({ x: 0, z: 0 }, 0, 0, FOV, null, 1, h, p);
  const dip = Math.atan2(pose.eye.y - pose.look.y, Math.hypot(pose.look.x - pose.eye.x, pose.look.z - pose.eye.z)) / RAD;
  assert.ok(dip <= CC.HARD_DIP + 1e-9, `dip ${dip}`);
  assert.ok(Math.abs(Math.hypot(pose.eye.x, pose.eye.z) - BACK * p) < 1e-9, 'the eye sits at the pulled-in distance');
});

test('the avatar stays big and framed above the hotbar after a pull-in', () => {
  const half = Math.tan(FOV * RAD / 2);
  for (const lift of Object.values(LIFTS)) {
    const heightAt = hill(lift);
    let pull = 1;
    for (let i = 0; i < 5; i++) pull = CC.pullFor(pull, heightAt, 0.05);
    const h =heightAt(pull), dip = CC.axisDip(FOV, null, 1, h, pull);
    const feet = 0.5 + Math.tan(Math.atan2(h, BACK * pull) - dip * RAD) / (2 * half);   // from the top
    assert.ok(feet <= 0.97 + 1e-6, `feet on screen: ${feet}`);
    assert.ok(feet >= 0.5, 'the avatar is not shoved to the very top');
  }
});

// --- the real rig: a huge lift under the wanted eye pulls the camera in rather than tilting over ---
function makeRig(peaks) {
  const ctx = vm.createContext({ console });
  ctx.window = ctx;
  ctx.addEventListener = () => {};
  const canvas = { style: {}, clientHeight: 600, addEventListener: () => {} };
  for (const f of ['game/sa.js', 'game/map.js', 'game/camera.js', 'game/player.js', 'game/perch.js', 'game/climb.js', 'game/turn.js', 'game/picking.js', 'game/footsteps.js', 'game/chase-cam.js', 'game/render/camera-rig.js']) {
    vm.runInContext(fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8'), ctx, { filename: f });
  }
  const placed = {};
  const camera = { fov: 45, position: { set: (x, y, z) => { placed.pos = { x, y, z }; } }, lookAt: (x, y, z) => { placed.look = { x, y, z }; } };
  const S = ctx.window.SA;
  S.peaks = { cameraY: peaks, raise: (x, z, h) => h };
  const rig = S.render.createCameraRig({}, canvas, camera, { chase: { obstacles: () => [] } });
  return { rig, placed };
}
const measure = ({ rig, placed }) => {
  const p = rig.getPlayer(), { pos, look } = placed, run = Math.hypot(pos.x - p.x, pos.z - p.z);
  return { run, elevation: Math.atan2(pos.y - p.y, run) / RAD, dip: Math.atan2(pos.y - look.y, Math.hypot(look.x - pos.x, look.z - pos.z)) / RAD };
};

test('rig: a peak that demands a very high eye pulls the camera in; the view never goes near top-down', () => {
  const r = makeRig((cx, cy, cz, tx, ty, tz) => (Math.hypot(cx - tx, cz - tz) > NEAR ? Math.max(cy, ty + 12) : cy));
  for (let i = 0; i < 60; i++) r.rig.update(0.05);
  const m = measure(r);
  assert.ok(m.elevation <= CC.MAX_ELEV + 0.5, `eye elevation ${m.elevation}`);
  assert.ok(m.dip <= CC.HARD_DIP + 1e-6, `dip ${m.dip}`);
  assert.ok(m.run < BACK && m.run <= NEAR + 1e-6, `pulled in: ${m.run} m behind`);
});

test('rig: with no obstruction the usual 8 m view is untouched', () => {
  const r = makeRig((cx, cy) => cy);
  for (let i = 0; i < 60; i++) r.rig.update(0.05);
  const m = measure(r);
  assert.ok(Math.abs(m.run - BACK) < 1e-6, `run ${m.run}`);
  assert.ok(m.dip < CC.MAX_DIP);
});
