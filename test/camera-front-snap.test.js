import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';

// AS-0672: when the wanted camera spot crosses the station's front wall line (~8.5 m from it) the pull-in used to be instant while the
// release was eased, so the camera popped ~1.5 m. The close is now eased (SA.camera.easeFrontClose) and capped by the open-front keep.
const FILES = ['game/sa.js', 'game/data-registry.js', 'game/map.js', 'game/peaks.js', 'game/station.js', 'game/station-board.js', 'game/camera.js',
  'game/player.js', 'game/perch.js', 'game/climb.js', 'game/turn.js', 'game/picking.js', 'game/footsteps.js', 'game/chase-cam.js', 'game/wall-fade.js',
  'game/render/camera-rig.js'];

function make() {
  const ctx = vm.createContext({ console });
  ctx.window = ctx;
  const handlers = {};
  ctx.addEventListener = (type, fn) => { handlers[type] = fn; };
  const canvas = { style: {}, clientHeight: 600, addEventListener: () => {} };
  for (const f of FILES) vm.runInContext(fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8'), ctx, { filename: f });
  const placed = { pos: null };
  const camera = { position: { set: (x, y, z) => { placed.pos = { x, y, z }; } }, lookAt: () => {} };
  const SA = ctx.window.SA;
  const rig = SA.render.createCameraRig({}, canvas, camera, { chase: { obstacles: () => [] } });
  const key = (type, k) => handlers[type]({ key: k, preventDefault() {}, target: {} });
  return { rig, placed, SA, key };
}

test('C.easeFrontClose: eases a drop in, never rises, snaps the last sliver, is safe with junk', () => {
  const { SA } = make();
  const C = SA.camera;
  const a = C.easeFrontClose(1, 0.2, 1 / 60);
  assert.ok(a < 1 && a > 0.85, `first frame moves only part of the way: ${a}`);
  assert.equal(C.easeFrontClose(0.3, 0.8, 0.016), 0.8, 'a rise is the caller\'s business (returns the target)');
  assert.equal(C.easeFrontClose(0.205, 0.2, 0.016), 0.2, 'the last sliver snaps');
  let k = 1; for (let i = 0; i < 200; i++) k = C.easeFrontClose(k, 0.2, 1 / 60);
  assert.equal(k, 0.2, 'ends exactly on the target');
  assert.equal(C.easeFrontClose(NaN, NaN, NaN), 1);
  assert.equal(C.easeFrontClose(1, 0.2, 0), 1, 'no time, no movement');
});

// Walk (forward, then back) along the door line through the ~8.5 m crossing; the camera relative to the avatar may not jump.
function walk(keyName) {
  const r = make(), L = r.SA.station.layout(), R = r.SA.station.room();
  r.rig.teleport(L.door.x, R.z0 - 14);
  r.rig.glideTo(L.door.x, R.z1);   // face into the station
  for (let i = 0; i < 40; i++) r.rig.update(1 / 60);
  r.key('keydown', keyName);
  let prev = null, maxJump = 0, minRel = Infinity, maxRel = 0, at = '';
  for (let i = 0; i < 900; i++) {
    r.rig.update(1 / 60);
    const p = r.rig.getPlayer(), c = r.placed.pos;
    if (p.z > R.z1 - 1) break;   // stop before the back wall (a player out past it is a different, real pull-in)
    const rel = { x: c.x - p.x, z: c.z - p.z };
    if (prev) { const j = Math.hypot(rel.x - prev.x, rel.z - prev.z); if (j > maxJump) { maxJump = j; at = `frame ${i} player z ${p.z.toFixed(2)} rel ${rel.x.toFixed(2)},${rel.z.toFixed(2)} prev ${prev.x.toFixed(2)},${prev.z.toFixed(2)} z0 ${R.z0} z1 ${R.z1}`; } }
    prev = rel;
    const d = Math.hypot(rel.x, rel.z); minRel = Math.min(minRel, d); maxRel = Math.max(maxRel, d);
  }
  return { maxJump, minRel, maxRel, at };
}

test('walking in through the front door (camera crossing the wall line): no single-frame camera jump over 0.3 m', () => {
  const w = walk('ArrowUp');
  assert.ok(w.maxRel > 6, `the camera was out at full distance at some point (${w.maxRel})`);
  assert.ok(w.maxJump <= 0.3, `max per-frame camera move relative to the avatar ${w.maxJump.toFixed(3)} m at ${w.at}`);
});

test('walking back out toward the front wall: no single-frame jump over 0.3 m either', () => {
  const r = make(), L = r.SA.station.layout(), R = r.SA.station.room();
  r.rig.teleport(L.door.x, R.z0 + 8);
  r.rig.glideTo(L.door.x, R.z0 - 10);   // face the door: the camera sits deep in the room behind them
  for (let i = 0; i < 60; i++) r.rig.update(1 / 60);
  r.key('keydown', 'ArrowUp');
  let prev = null, maxJump = 0;
  for (let i = 0; i < 600; i++) {
    r.rig.update(1 / 60);
    const p = r.rig.getPlayer(), c = r.placed.pos;
    const rel = { x: c.x - p.x, z: c.z - p.z };
    if (prev) maxJump = Math.max(maxJump, Math.hypot(rel.x - prev.x, rel.z - prev.z));
    prev = rel;
  }
  assert.ok(maxJump <= 0.3, `max per-frame camera move relative to the avatar ${maxJump.toFixed(3)} m`);
});

test('the doorway view is unchanged: just inside the door the camera still sits out the door at full distance', () => {
  const r = make(), L = r.SA.station.layout(), R = r.SA.station.room();
  r.rig.teleport(L.door.x, R.z0 + 0.6);
  r.rig.glideTo(L.door.x, R.z1);
  for (let i = 0; i < 120; i++) r.rig.update(1 / 60);
  const c = r.placed.pos, p = r.rig.getPlayer();
  assert.ok(c.z < R.z0 - R.t, `the eye is out past the front wall: ${c.z}`);
  assert.ok(Math.hypot(c.x - p.x, c.z - p.z) > r.SA.chaseCam.DEFAULTS.back * 0.9, 'at (nearly) the full chase distance');
});
