// AS-0688: playtest 03-turned-and-walked: the chase camera pointed almost straight down at the avatar's head and shoulders. Cause: with the
// avatar OUTSIDE the station hugging a wall and facing away from it, the wall behind it pulled the camera in (wallK < 1), and a wall pull-in
// raises the eye (heightFor) toward the slant height: a near top-down shot. Outside the walls the pull-in now keeps the usual slope (it never
// raises the eye) and stops at MIN_PULL; the wall fades and the station's inside boards hide so the avatar stays visible. This runs the REAL
// rig (render/camera-rig.js) against the REAL station layout.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';

function make() {
  const canvas = { style: {}, clientHeight: 600, addEventListener() {} };
  const ctx = vm.createContext({ console });
  ctx.window = ctx;
  ctx.addEventListener = () => {};
  for (const f of ['game/sa.js', 'game/data-registry.js', 'game/map.js', 'game/peaks.js', 'game/station.js', 'game/camera.js', 'game/player.js', 'game/perch.js',
    'game/climb.js', 'game/turn.js', 'game/picking.js', 'game/footsteps.js', 'game/chase-cam.js', 'game/wall-fade.js', 'game/render/camera-rig.js']) {
    vm.runInContext(fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8'), ctx, { filename: f });
  }
  const placed = {};
  const camera = { position: { set: (x, y, z) => { placed.pos = { x, y, z }; } }, lookAt: (x, y, z) => { placed.look = { x, y, z }; } };
  const SA = ctx.window.SA;
  return { rig: SA.render.createCameraRig({}, canvas, camera, { chase: { obstacles: () => [] } }), placed, SA };
}

const FOV = 45, ASPECT = 1.6, RAD = Math.PI / 180;
function project(v, pt) {   // -1..1 screen position (+y up) of a world point, null when behind the camera
  const n = (a) => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
  const f = n([v.look.x - v.pos.x, v.look.y - v.pos.y, v.look.z - v.pos.z]), r = n([f[2], 0, -f[0]]);
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const d = [pt.x - v.pos.x, pt.y - v.pos.y, pt.z - v.pos.z], depth = d[0] * f[0] + d[1] * f[1] + d[2] * f[2];
  if (depth <= 0.01) return null;
  const th = Math.tan(FOV * RAD / 2);
  return { x: (d[0] * r[0] + d[1] * r[1] + d[2] * r[2]) / depth / (th * ASPECT), y: (d[0] * u[0] + d[1] * u[1] + d[2] * u[2]) / depth / th };
}

// Stand at (x, z), turn toward (x + dx, z + dz) and let the camera settle.
function settle(x, z, dx, dz) {
  const h = make();
  h.rig.teleport(x, z);
  h.rig.glideTo(x + dx, z + dz);
  for (let i = 0; i < 90; i++) h.rig.update(0.05);
  return h;
}

function check(h, label) {
  const pl = h.rig.getPlayer(), { SA, placed } = h, CC = SA.chaseCam;
  const view = { pos: placed.pos, look: placed.look };
  const hd = Math.hypot(view.pos.x - pl.x, view.pos.z - pl.z), up = view.pos.y - pl.y;
  const elev = Math.atan2(up, hd) / RAD, axis = Math.atan2(view.pos.y - view.look.y, Math.hypot(view.look.x - view.pos.x, view.look.z - view.pos.z)) / RAD;
  assert.ok(elev <= CC.MAX_ELEV + 0.5, `${label}: eye looks down ${elev.toFixed(1)} deg at the feet (max ${CC.MAX_ELEV})`);
  assert.ok(axis <= CC.HARD_DIP + 0.5, `${label}: view axis dips ${axis.toFixed(1)} deg (max ${CC.HARD_DIP})`);
  const head = project(view, { x: pl.x, y: pl.y + 1.6, z: pl.z }), feet = project(view, { x: pl.x, y: pl.y, z: pl.z });
  assert.ok(head && feet, `${label}: the avatar is in front of the camera`);
  assert.ok(head.y <= 1 && head.y > -1, `${label}: the head is on screen (${head && head.y.toFixed(2)})`);
  assert.ok((1 - feet.y) / 2 <= 0.9, `${label}: the feet sit above the hotbar (${((1 - feet.y) / 2).toFixed(2)} from the top)`);
  assert.ok(hd >= CC.MIN_PULL * CC.DEFAULTS.back - 0.01, `${label}: the camera keeps at least MIN_PULL of its distance (${hd.toFixed(2)} m)`);
}

test('hugging the back wall from outside, facing away: pitch stays clamped, head to feet on screen', () => {
  const { SA } = make(), L = SA.station.layout();
  for (const off of [0.6, 1.2, 2, 3.5]) {
    const h = settle(L.cx, L.cz + L.halfD + off, 0, 1);   // facing +z, away from the station
    check(h, `back wall +${off}`);
  }
});

test('every outside wall of the real station, every heading: the pitch never exceeds the clamp', () => {
  const { SA } = make(), L = SA.station.layout();
  const spots = [[L.cx, L.cz + L.halfD + 1], [L.cx - L.halfW - 1, L.cz], [L.cx + L.halfW + 1, L.cz], [L.cx + 4, L.cz - L.halfD - 1]];
  const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0], [0.7, 0.7], [-0.7, -0.7]];
  let n = 0;
  for (const s of spots) for (const d of dirs) { check(settle(s[0], s[1], d[0], d[1]), `at ${s.map((v) => v.toFixed(1))} facing ${d}`); n++; }
  assert.equal(n, spots.length * dirs.length);
});

test('away from every wall the view is unchanged: the usual 8 m behind', () => {
  const { SA } = make(), L = SA.station.layout(), CC = SA.chaseCam;
  const h = settle(L.cx, L.cz + L.halfD + 14, 0, 1), pl = h.rig.getPlayer();
  assert.ok(Math.abs(Math.hypot(h.placed.pos.x - pl.x, h.placed.pos.z - pl.z) - CC.DEFAULTS.back) < 0.05);
});

test('wallFade.hideInside: only an avatar outside whose camera sits inside the walls hides the room dressing', () => {
  const { SA } = make(), L = SA.station.layout(), WF = SA.wallFade;
  const out = { x: L.cx, z: L.cz + L.halfD + 1 }, eyeIn = { x: L.cx, y: 2, z: L.cz + L.halfD - 1 }, eyeOut = { x: L.cx, y: 2, z: L.cz + L.halfD + 4 };
  assert.equal(WF.hideInside(out, eyeIn, L), true);
  assert.equal(WF.hideInside(out, eyeOut, L), false);
  assert.equal(WF.hideInside({ x: L.cx, z: L.cz }, eyeIn, L), false, 'inside the room nothing hides');
  assert.equal(WF.hideInside(null, eyeIn, L), false);
});
