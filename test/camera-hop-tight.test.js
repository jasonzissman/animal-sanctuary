import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

// AS-0657: a hop lifts the avatar 1.2 m; in a tight (foliage / trunk) view the camera follows it so the head stays above the hotbar.
const FILES = ['game/sa.js', 'game/map.js', 'game/camera.js', 'game/camera-fit.js', 'game/camera-tight.js', 'game/camera-clear.js',
  'game/player.js', 'game/perch.js', 'game/climb.js', 'game/jump.js', 'game/picking.js', 'game/render/camera-rig.js'];

function make(obstaclesFor) {
  const keys = {}, placed = { pos: null, look: null };
  const SA = loadGame(FILES, { addEventListener: (t, f) => { keys[t] = f; } });
  const canvas = { style: {}, clientHeight: 600, addEventListener() {} };
  const camera = { position: { set: (x, y, z) => { placed.pos = { x, y, z }; } }, lookAt: (x, y, z) => { placed.look = { x, y, z }; } };
  let obs = [];
  const rig = SA.render.createCameraRig({}, canvas, camera, { chase: { obstacles: () => obs, trees: () => [] } });
  rig.update(0.016);
  const p = rig.getPlayer(), fwd = { x: Math.sin(p.heading), z: Math.cos(p.heading) };
  obs = obstaclesFor(p, fwd);
  for (let i = 0; i < 60; i++) rig.update(1 / 60);
  return { rig, keys, placed };
}

function peakRise(m) {
  const base = { cam: m.placed.pos.y, look: m.placed.look.y };
  m.keys.keydown({ key: ' ', code: 'Space', preventDefault() {} });
  let rise = 0, lookRise = 0, lift = 0;
  for (let i = 0; i < 20; i++) {
    m.rig.update(1 / 60);
    if (m.rig.getPlayer().lift > lift) { lift = m.rig.getPlayer().lift; rise = m.placed.pos.y - base.cam; lookRise = m.placed.look.y - base.look; }
  }
  return { rise, lookRise, lift };
}

test('in a tight view the chase camera follows a hop, so the head stays in frame', () => {
  const m = make((p, f) => [[p.x - f.x * 3, p.z - f.z * 3, 1.2]]);   // a trunk right behind: the camera is pulled in close
  const r = peakRise(m);
  assert.ok(r.lift > 0.3, `the avatar hopped (${r.lift})`);
  assert.ok(r.rise > r.lift * 0.5, `camera rose with the hop (${r.rise} for lift ${r.lift})`);
  assert.ok(r.lookRise > r.lift * 0.5, `look-at rose with the hop (${r.lookRise} for lift ${r.lift})`);
});

test('in the open the hop does not move the camera (unrelated behaviour unchanged)', () => {
  const m = make(() => []);
  const r = peakRise(m);
  assert.ok(r.lift > 0.3);
  assert.ok(Math.abs(r.rise) < 0.05 && Math.abs(r.lookRise) < 0.05, `no follow in the open (${r.rise}, ${r.lookRise})`);
});
