import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

// AS-0677: the chase camera stays level while walking: the view axis never dips so far that the horizon leaves the screen, near trees,
// drops and water edges (where the eye is lifted by the terrain or a peak). A station wall pull-in is exempt (the avatar must stay framed).
const SA = loadGame(['game/sa.js', 'game/chase-cam.js']);
const CC = SA.chaseCam;
const FOV = 45, HALF = FOV / 2, RAD = Math.PI / 180;
const feetShare = (dip, up, back) => 0.5 + Math.tan(Math.atan2(up, back) - dip * RAD) / (2 * Math.tan(HALF * RAD));   // from the top

test('default view: a gentle dip, horizon on screen, feet above the hotbar', () => {
  const dip = CC.axisDip(FOV, null, 1);
  assert.ok(dip > 0 && dip < CC.MAX_DIP, `dip ${dip}`);
  assert.ok(feetShare(dip, CC.DEFAULTS.height, CC.DEFAULTS.back) <= CC.DEFAULTS.feetFrac + 1e-9);
});

test('a terrain / peak lift (eye 4.6 - 5.5 m over the feet) is clamped to MAX_DIP and keeps the horizon in view', () => {
  for (const h of [4.4, 4.6, 5, 5.5]) {
    const dip = CC.axisDip(FOV, null, 1, h);
    assert.ok(dip <= CC.MAX_DIP + 1e-9, `h ${h}: dip ${dip}`);
    assert.ok(dip < HALF, 'the horizon is on screen');
    assert.ok(feetShare(dip, h, CC.DEFAULTS.back) < 1, `h ${h}: the feet are still on screen`);
  }
  // Unclamped, the framing alone asks for a steeper dip at the top of that range.
  const up = 5.5, back = CC.DEFAULTS.back, half = Math.tan(HALF * RAD);
  const framing = (Math.atan2(up, back) - Math.atan((2 * CC.DEFAULTS.feetFrac - 1) * half)) / RAD;
  assert.ok(framing > CC.MAX_DIP, `framing alone would dip ${framing}`);
});

test('a very high eye (a mountain lift) relaxes the clamp just enough to keep the avatar on screen', () => {
  const dip = CC.axisDip(FOV, null, 1, 9);
  assert.ok(dip > CC.MAX_DIP, `dip ${dip}`);
  assert.ok(feetShare(dip, 9, CC.DEFAULTS.back) <= 0.97 + 1e-6, 'feet on screen');
});

test('a wall pull-in (k < 1) is exempt: the avatar stays framed', () => {
  const k = 0.3, dip = CC.axisDip(FOV, null, k);   // heightFor(k): the eye rises toward the slant height
  assert.ok(dip > 45, `pinned by a wall: dip ${dip}`);
  assert.ok(feetShare(dip, CC.heightFor(k), CC.DEFAULTS.back * k) <= CC.DEFAULTS.feetFrac + 1e-9);
});

test('pose: the look point follows the clamped dip', () => {
  const p = CC.pose({ x: 0, z: 0 }, 0, 0, FOV, null, 1, 5.5);
  const dip = Math.atan2(p.eye.y - p.look.y, Math.hypot(p.look.x - p.eye.x, p.look.z - p.eye.z)) / RAD;
  assert.ok(Math.abs(dip - CC.axisDip(FOV, null, 1, 5.5)) < 1e-9);
  assert.ok(dip <= CC.MAX_DIP + 1e-9);
});
