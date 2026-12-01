import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';

// AS-0662: the camera rig asks SA.groundCoverPlan.foliageNear for bushes near the wanted eye and pulls in like it does for a wall.
function make() {
  const ctx = vm.createContext({ console });
  ctx.window = ctx;
  ctx.addEventListener = () => {};
  const canvas = { style: {}, clientHeight: 600, addEventListener: () => {} };
  for (const f of ['game/sa.js', 'game/map.js', 'game/camera.js', 'game/player.js', 'game/perch.js', 'game/climb.js', 'game/turn.js', 'game/picking.js', 'game/footsteps.js', 'game/chase-cam.js', 'game/render/camera-rig.js']) {
    vm.runInContext(fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8'), ctx, { filename: f });
  }
  const placed = { pos: null };
  const camera = { position: { set: (x, y, z) => { placed.pos = { x, y, z }; } }, lookAt: () => {} };
  const SA = ctx.window.SA;
  return { rig: SA.render.createCameraRig({}, canvas, camera, { chase: { obstacles: () => [] } }), placed, SA };
}
const frames = (rig, n) => { for (let i = 0; i < n; i++) rig.update(0.05); };
const eyeDist = (r) => { const p = r.rig.getPlayer(); return Math.hypot(r.placed.pos.x - p.x, r.placed.pos.z - p.z); };

test('a bush volume at the wanted camera spot pulls the camera in and up; a low bush under a high eye changes nothing', () => {
  const open = make();
  frames(open.rig, 40);
  const full = eyeDist(open);
  const p = open.rig.getPlayer(), yaw = open.SA.chaseCam.yawFor(p.heading) * Math.PI / 180;
  const behind = (top) => () => [[p.x + Math.sin(yaw) * 8, p.z + Math.cos(yaw) * 8, 1, top]];

  const tall = make();
  tall.SA.groundCoverPlan = { foliageNear: behind(50) };   // a tall bush right where the camera wants to be
  frames(tall.rig, 40);
  assert.ok(eyeDist(tall) < full - 1, `pulled in just short of the bush (radius 1 + margin 0.6): ${eyeDist(tall)} vs ${full}`);
  assert.ok(tall.placed.pos.y >= open.placed.pos.y, 'raised, never lowered');

  const low = make();
  low.SA.groundCoverPlan = { foliageNear: behind(0.5) };   // the eye (~3 m up) is above it
  frames(low.rig, 40);
  assert.ok(Math.abs(eyeDist(low) - full) < 1e-6, 'open-ground framing is unchanged');
});
