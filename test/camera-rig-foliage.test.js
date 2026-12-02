import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';

// AS-0662 / AS-0677: the camera rig asks SA.groundCoverPlan.foliageNear for bushes under the wanted eye and lifts the eye over them by a
// bounded amount. It never pulls the camera in for foliage: that raised the eye toward the 8.6 m slant height almost straight above the
// avatar (a ~60 degree dip, no horizon in view: the AS-0677 playtest shot).
function make() {
  const ctx = vm.createContext({ console });
  ctx.window = ctx;
  ctx.addEventListener = () => {};
  const canvas = { style: {}, clientHeight: 600, addEventListener: () => {} };
  for (const f of ['game/sa.js', 'game/map.js', 'game/camera.js', 'game/player.js', 'game/perch.js', 'game/climb.js', 'game/turn.js', 'game/picking.js', 'game/footsteps.js', 'game/chase-cam.js', 'game/render/camera-rig.js']) {
    vm.runInContext(fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8'), ctx, { filename: f });
  }
  const placed = { pos: null, look: null };
  const camera = { fov: 45, position: { set: (x, y, z) => { placed.pos = { x, y, z }; } }, lookAt: (x, y, z) => { placed.look = { x, y, z }; } };
  const SA = ctx.window.SA;
  return { rig: SA.render.createCameraRig({}, canvas, camera, { chase: { obstacles: () => [] } }), placed, SA };
}
const frames = (rig, n) => { for (let i = 0; i < n; i++) rig.update(0.05); };
const eyeDist = (r) => { const p = r.rig.getPlayer(); return Math.hypot(r.placed.pos.x - p.x, r.placed.pos.z - p.z); };
// How far the view axis dips below the horizon, in degrees.
const dipOf = (r) => { const { pos, look } = r.placed; return Math.atan2(pos.y - look.y, Math.hypot(look.x - pos.x, look.z - pos.z)) * 180 / Math.PI; };
const HALF_FOV = 22.5;

test('a bush under the wanted eye lifts it a little at the same distance; the horizon stays in view', () => {
  const open = make();
  frames(open.rig, 40);
  const full = eyeDist(open);
  const p = open.rig.getPlayer(), yaw = open.SA.chaseCam.yawFor(p.heading) * Math.PI / 180;
  const behind = (top) => () => [[p.x + Math.sin(yaw) * 8, p.z + Math.cos(yaw) * 8, 1, top]];

  const tall = make();
  tall.SA.groundCoverPlan = { foliageNear: behind(50) };   // a (huge) bush right where the camera wants to be
  frames(tall.rig, 40);
  assert.ok(Math.abs(eyeDist(tall) - full) < 1e-6, `not pulled in: ${eyeDist(tall)} vs ${full}`);
  assert.ok(tall.placed.pos.y > open.placed.pos.y, 'raised');
  assert.ok(tall.placed.pos.y - open.placed.pos.y <= 1.2 + 1e-6, `by a bounded lift: ${tall.placed.pos.y - open.placed.pos.y}`);
  assert.ok(dipOf(tall) < HALF_FOV - 3, `the horizon is on screen: dip ${dipOf(tall)}`);
  assert.ok(dipOf(tall) <= open.SA.chaseCam.MAX_DIP + 1e-6, `dip ${dipOf(tall)}`);

  const low = make();
  low.SA.groundCoverPlan = { foliageNear: behind(0.5) };   // the eye (~3 m up) is above it
  frames(low.rig, 40);
  assert.ok(Math.abs(eyeDist(low) - full) < 1e-6, 'open-ground framing is unchanged');
  assert.ok(Math.abs(low.placed.pos.y - open.placed.pos.y) < 1e-6);
});

test('the old pull-in for a bush would have been a steep top-down shot (why foliage only lifts now)', () => {
  const { SA } = make();
  assert.ok(SA.chaseCam.axisDip(45, null, 0.3) > 45, `a 30% pull-in dips ${SA.chaseCam.axisDip(45, null, 0.3)} degrees`);
});
