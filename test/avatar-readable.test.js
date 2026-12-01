import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadGame } from './helpers/vm.js';

// AS-0575: keep the avatar readable. (1) ground cover close to the player or the camera is hidden / shrunk (pure near-fade), (2) when a
// trunk pulls the chase camera in, the tight view keeps the avatar's head and torso on screen above the hotbar.
const SA = loadGame(['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/plants.js', 'game/data/decor.js', 'game/map.js', 'game/peaks.js',
  'game/save.js', 'game/station.js', 'game/player.js', 'game/decor-plan.js', 'game/ground-cover-plan.js', 'game/camera.js', 'game/hud.js', 'game/heel.js', 'game/camera-fit.js']);
const G = SA.groundCoverPlan, C = SA.camera, F = SA.cameraFit;

test('nearScale: hidden inside hide, full size from full, smooth and monotonic between, junk is full size', () => {
  const band = { hide: 1, full: 3 };
  assert.equal(G.nearScale(0, band), 0);
  assert.equal(G.nearScale(1, band), 0);
  assert.equal(G.nearScale(3, band), 1);
  assert.equal(G.nearScale(40, band), 1);
  let last = 0;
  for (let d = 1; d <= 3; d += 0.1) { const s = G.nearScale(d, band); assert.ok(s >= last - 1e-12 && s >= 0 && s <= 1); last = s; }
  assert.ok(Math.abs(G.nearScale(2, band) - 0.5) < 1e-9);
  for (const junk of [NaN, undefined, 'a', Infinity]) assert.equal(G.nearScale(junk, band), 1);
  assert.equal(G.nearScale(0.5, null), 1);
});

test('fadeAt: cover at the player\'s feet or under the lens is hidden, far cover is untouched, the camera is optional', () => {
  const N = G.NEAR;
  assert.equal(G.fadeAt(0.5, 0, 0, 0), 0);
  assert.equal(G.fadeAt(N.player.full + 0.1, 0, 0, 0), 1);
  assert.equal(G.fadeAt(10, 0, 0, 0, NaN, NaN), 1);
  assert.equal(G.fadeAt(10, 0, 0, 0, 10, 0.5), 0);                      // right under the camera
  assert.equal(G.fadeAt(10, 0, 0, 0, 10 + N.camera.full + 1, 0), 1);
  const both = G.fadeAt(2.5, 0, 0, 0, 2.5, 3);                           // between the player band and the camera band: the smaller wins
  assert.ok(both < 1 && both <= G.nearScale(2.5, N.player) && both <= G.nearScale(3, N.camera));
  assert.ok(N.camera.hide >= N.player.hide && N.camera.full > N.camera.hide && N.player.full > N.player.hide);
});

test('every planned tuft within the player hide radius would be hidden (no blade stays in the avatar\'s legs)', () => {
  const plan = G.plan();
  const e = plan[Math.floor(plan.length / 2)];
  const near = plan.filter((t) => Math.hypot(t.x - e.x, t.z - e.z) < G.NEAR.player.hide);
  assert.ok(near.length >= 1);
  near.forEach((t) => assert.equal(G.fadeAt(t.x, t.z, e.x, e.z), 0));
});

const SIZES = [{ width: 1920, height: 1080 }, { width: 1024, height: 768 }, { width: 812, height: 375 }, { width: 667, height: 375 }];
const BODY = (x = 0, z = 0) => [{ x, y: 1.45, z }, { x, y: 0.55, z }];
