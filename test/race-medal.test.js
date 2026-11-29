// AS-0363: Mission 10's medal sits inside the default chase camera's vertical view (the album picture's crop includes it: see photo-capture.test.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const SA = loadGame(['game/sa.js', 'game/camera.js', 'game/mission-race-medal.js']);
const M = SA.raceMedal;
const FOV = SA.camera.DEFAULTS.fovDeg;
const DEG = 180 / Math.PI;
const player = { x: 12, y: 0, z: -7 };

test('the medal height is a named data constant that clears the head and stays modest', () => {
  assert.equal(typeof M.LIFT, 'number');
  const s = M.span();
  assert.ok(s.bottom > 1.6, 'the disc hangs above the avatar head (about 1.55 tall)');
  assert.ok(s.top < 5, 'not floating far overhead');
});

test('the whole medal is inside the default chase camera view, whichever way the player faces', () => {
  for (const heading of [0, 1, 2.5, -1.7, Math.PI]) {
    const cam = M.chaseView(player, heading);
    const a = M.angles(cam, player);
    assert.ok(a.top < FOV / 2, `top ${a.top.toFixed(1)} deg is inside the half fov (${FOV / 2}) at heading ${heading}`);
    assert.ok(a.bottom > -FOV / 2, `bottom ${a.bottom.toFixed(1)} deg is inside the view`);
    assert.ok(M.fits(cam, FOV, player), 'inside the safety margin too');
  }
});

test('the default chase camera sits about 6 m behind the player, as the numbers assume', () => {
  const cam = M.chaseView({ x: 0, y: 0, z: 0 }, 0);
  assert.ok(Math.abs(cam.z + 6) < 0.3, 'camera z ' + cam.z);
  assert.ok(cam.y > 3 && cam.y < 3.5, 'camera height ' + cam.y);
});

test('the original 3.0 offset left the ribbon tips outside the safety margin (why the constant moved); a high-ground player still fits', () => {
  const cam = M.chaseView(player, 0);
  const depth = Math.hypot(player.x - cam.x, player.z - cam.z);
  const axis = Math.atan2(cam.lookY - cam.y, Math.hypot(cam.lookX - cam.x, cam.lookZ - cam.z));
  const oldTop = (Math.atan2(3.0 + M.BOB + M.ABOVE * M.SCALE - cam.y, depth) - axis) * DEG;
  assert.ok(oldTop > FOV / 2 * M.MARGIN, 'old top ' + oldTop.toFixed(1) + ' deg');
  const hill = { x: 0, y: 40, z: 0 };
  assert.ok(M.fits(M.chaseView(hill, 0), FOV, hill), 'the camera rises with the player');
});

test('a player right under the camera never throws', () => {
  assert.doesNotThrow(() => M.angles({ x: 0, y: 3, z: 0, lookX: 0, lookY: 1, lookZ: 7 }, { x: 0, z: 0 }));
});
