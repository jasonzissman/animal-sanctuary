import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';

// AS-0393: the default chase view is level and looks well ahead; collision never steepens it; a tilt is never saved.
const FILES = ['game/sa.js', 'game/map.js', 'game/camera.js', 'game/camera-frame.js', 'game/player.js', 'game/perch.js', 'game/climb.js',
  'game/turn.js', 'game/picking.js', 'game/footsteps.js', 'game/render/camera-rig.js'];

function make(obst = []) {
  const keys = {};
  const canvas = { style: {}, clientHeight: 600, addEventListener() {} };
  const ctx = vm.createContext({ console });   // no localStorage here: the rig must not need (or write) any storage
  ctx.window = ctx; ctx.addEventListener = (t, f) => { keys[t] = f; };
  for (const f of FILES) vm.runInContext(fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8'), ctx, { filename: f });
  const placed = {};
  const camera = { position: { set: (x, y, z) => { placed.pos = { x, y, z }; } }, lookAt: (x, y, z) => { placed.look = { x, y, z }; } };
  const rig = ctx.window.SA.render.createCameraRig({}, canvas, camera, { chase: { obstacles: () => obst } });
  return { rig, placed, keys, SA: ctx.window.SA };
}
const settle = (rig, n = 60) => { for (let i = 0; i < n; i++) rig.update(0.05); };
// Degrees the real camera -> look-at line dips below the horizon, and how far behind the player the camera sits.
const dip = (p) => Math.atan2(p.pos.y - p.look.y, Math.hypot(p.look.x - p.pos.x, p.look.z - p.pos.z)) * 180 / Math.PI;
const back = (p, pl) => Math.hypot(p.pos.x - pl.x, p.pos.z - pl.z);
const ahead = (p, pl) => Math.hypot(p.look.x - pl.x, p.look.z - pl.z);

test('fresh boot: effective chase pitch is 8-12 deg and the look point is well ahead of the player', () => {
  const { rig, placed, SA } = make();
  settle(rig);
  const pl = rig.getPlayer();
  assert.ok(dip(placed) >= 7.5 && dip(placed) <= 12, 'view axis dips ' + dip(placed));
  const D = SA.camera.DEFAULTS;
  assert.ok(D.lookAhead >= 6 && D.lookAhead <= 8 && D.lookY >= 1.3 && D.lookY <= 1.5);
  assert.ok(ahead(placed, pl) >= 5.5, 'look point ' + ahead(placed, pl) + ' m ahead');
  assert.ok(back(placed, pl) > 3 && back(placed, pl) < 5, 'camera sits over the shoulder: ' + back(placed, pl) + ' m behind');
  const vp = SA.camera.viewPitch(rig.getState(), D.lookY);
  assert.ok(vp >= 7.5 && vp <= 12, 'viewPitch ' + vp);
});

test('a manual tilt lasts for the session but is not saved: a new rig starts at the default', () => {
  const a = make();
  settle(a.rig);
  const start = a.rig.getState().pitch;
  a.rig.setOrbitAxes(0, 1); settle(a.rig, 20); a.rig.setOrbitAxes(0, 0); settle(a.rig, 5);
  assert.ok(a.rig.getState().pitch > start + 20, 'tilted up');
  settle(a.rig, 40);
  assert.ok(a.rig.getState().pitch > start + 20, 'the tilt stays for the session');
  const b = make();   // a reload / new session
  settle(b.rig);
  assert.equal(b.rig.getState().pitch, b.SA.camera.DEFAULTS.chasePitch);
  const src = ['game/camera.js', 'game/camera-frame.js', 'game/render/camera-rig.js'].map((f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8')).join('\n');
  assert.ok(!/localStorage|SA\.save|sessionStorage/.test(src), 'the camera never touches storage');
});

test('collision pull-in keeps the view angle: never steeper than open ground', () => {
  const open = make(); settle(open.rig);
  const pl = open.rig.getPlayer(), h = pl.heading;
  const wall = make([[pl.x - Math.sin(h) * 3.2, pl.z - Math.cos(h) * 3.2, 1]]); settle(wall.rig);
  assert.ok(back(wall.placed, pl) < back(open.placed, pl) - 1, 'the camera was pulled in');
  assert.ok(Math.abs(dip(wall.placed) - dip(open.placed)) < 1.5, 'open ' + dip(open.placed) + ' pulled ' + dip(wall.placed));
  assert.ok(dip(wall.placed) < 12);
});

test('pulledHeight: full reach gives the full height; none gives the look height; monotonic in between', () => {
  const { SA } = make(), C = SA.camera, D = C.DEFAULTS;
  const s = { x: 0, z: 0, dist: D.chaseDist, yaw: 0, pitch: D.chasePitch }, full = C.position(s);
  assert.ok(Math.abs(C.pulledHeight(s, full.x, full.z, D.lookY) - full.y) < 1e-9);
  assert.ok(Math.abs(C.pulledHeight(s, 0, 0, D.lookY) - D.lookY) < 1e-9);
  assert.ok(C.pulledHeight(s, full.x / 2, full.z / 2, D.lookY) < full.y);
  assert.ok(Number.isFinite(C.pulledHeight({ x: 0, z: 0, dist: 5, pitch: 89 }, NaN, NaN, NaN)));
});

test('look-up framing, climbing and the pitch limits still work from the new default', () => {
  const { rig, SA } = make();
  settle(rig);
  const base = rig.getState();
  assert.equal(base.lookY, SA.camera.DEFAULTS.lookY);
  assert.ok(base.pitch >= SA.camera.DEFAULTS.minPitch);
  const f = SA.camera.frameAbove({ x: 0, z: 0, y: 0, heading: 0 }, [{ x: 0, y: 6, z: 4 }], null, { still: 2, dist: base.dist, pitch: base.pitch, fov: SA.camera.DEFAULTS.fovDeg });
  assert.ok(f.weight > 0 && f.addLookY >= 0 && f.addPitch < 0, 'a perched animal ahead still frames');
  const pos = SA.camera.position({ x: 0, z: 0, dist: base.dist + f.addDist, yaw: 0, pitch: SA.camera.clampPitch(base.pitch + f.addPitch) });
  assert.ok(Number.isFinite(pos.y) && pos.y > 0);
});
