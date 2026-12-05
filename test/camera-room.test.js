// AS-0519: while the player is inside the (3x taller) station the chase camera stays under the ceiling and inside the side/back walls.
// AS-0670: ...and a player just inside the door is framed from OUT the door (the front wall goes see-through), so the missions board is on
// screen and the view is level, not a top-down shot of their hair. This uses the real rig maths (SA.chaseCam + wall/room clamps).
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const SA = loadGame(['game/sa.js', 'game/data-registry.js', 'game/map.js', 'game/peaks.js', 'game/station.js', 'game/station-board.js', 'game/camera.js',
  'game/chase-cam.js', 'game/wall-fade.js']);
const C = SA.camera, CC = SA.chaseCam, WF = SA.wallFade, S = SA.station, L = S.layout(), R = S.room(), D = C.DEFAULTS;
const FOV = 45, ASPECT = 1.6, RAD = Math.PI / 180, AVATAR_H = 1.6;

// The rig's maths (render/camera-rig.js wallKeep + view) for a player standing still, facing `heading`, with the camera settled behind them.
function view(p) {
  const yaw = CC.yawFor(p.heading), full = CC.DEFAULTS.back, y = yaw * RAD;
  const want = { x: p.x + Math.sin(y) * full, z: p.z + Math.cos(y) * full };
  let walls = L.walls;
  const inside = C.inRoom(p, R);
  if (inside && C.frontOpen(want, R)) walls = C.withoutFront(walls, R);
  let k = C.clearPath(p, want, [], null, walls) / full;
  if (inside) k = Math.min(k, C.roomClear(p, want, R) / full);
  k = Math.max(0, Math.min(1, k));
  const e = CC.pose(p, yaw, L.floorY, FOV, null, k).eye;
  const py = C.roomHeight(e.y, p, R);
  const v = CC.pose(p, yaw, L.floorY, FOV, null, k, py - L.floorY);
  return { eye: v.eye, look: v.look, k };
}
const dipDeg = (v) => Math.atan2(v.eye.y - v.look.y, Math.hypot(v.look.x - v.eye.x, v.look.z - v.eye.z)) / RAD;

// Normalised screen position (-1..1; null when behind the camera) of a world point.
function project(v, pt) {
  const n = (a) => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
  const f = n([v.look.x - v.eye.x, v.look.y - v.eye.y, v.look.z - v.eye.z]), r = n([f[2], 0, -f[0]]);
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const d = [pt.x - v.eye.x, pt.y - v.eye.y, pt.z - v.eye.z], depth = d[0] * f[0] + d[1] * f[1] + d[2] * f[2];
  if (depth <= 0.01) return null;
  const th = Math.tan(FOV * RAD / 2);
  return { x: (d[0] * r[0] + d[1] * r[1] + d[2] * r[2]) / depth / (th * ASPECT), y: (d[0] * u[0] + d[1] * u[1] + d[2] * u[2]) / depth / th };
}
const onScreen = (s) => !!s && Math.abs(s.x) <= 1 && Math.abs(s.y) <= 1;

const margin = D.roomMargin - 1e-9, t = L.wallT / 2;
const frontOuter = R.z0 - R.t;
// Inside the room box (margin from the side/back walls and under the ceiling), or out past the front wall's outer face (the open front).
const within = (c) => c.x >= R.x0 + margin && c.x <= R.x1 - margin && c.z <= R.z1 - margin && c.eye.y < R.y1 - D.ceilMargin + 1e-9 && c.eye.y >= R.y0
  && (c.z >= R.z0 + margin || c.z <= frontOuter - margin);

// Spots to stand: centre, the four corners (0.8 m in), in front of each board and the bed, the wardrobe corner and just inside the door.
const inset = 0.8;
const spots = {
  centre: { x: L.cx, z: L.cz },
  'corner back-west': { x: R.x0 + inset, z: R.z1 - inset }, 'corner back-east': { x: R.x1 - inset, z: R.z1 - inset },
  'corner front-west': { x: R.x0 + inset, z: R.z0 + inset }, 'corner front-east': { x: R.x1 - inset, z: R.z0 + inset },
  'back wall': { x: L.cx, z: R.z1 - 1.5 }, 'insignias board': { x: L.badgesBoard.x, z: L.badgesBoard.z + 1.5 },
  'photo board': { x: L.photoBoard.x + 1.5, z: L.photoBoard.z }, bed: { x: L.bed.x - 1.2, z: L.bed.z },
  armario: S.spots().find((s) => s.id === 'armario').stand, 'inside the door': { x: L.door.x, z: R.z0 + 0.6 },
};

test('the room is the walls\' inner faces up to the ceiling (the roof underside)', () => {
  assert.ok(Math.abs(R.x0 - (L.cx - L.halfW + t)) < 1e-9 && Math.abs(R.z1 - (L.cz + L.halfD - t)) < 1e-9);
  assert.equal(R.y0, L.floorY); assert.equal(R.y1, L.roof.y); assert.equal(R.t, L.wallT);
  for (const [name, p] of Object.entries(spots)) assert.ok(C.inRoom({ ...p, y: L.floorY }, R), `${name} is inside`);
});

test('the camera is in the room (or out the open front, never inside a wall) wherever the player stands and faces', () => {
  for (const [name, s] of Object.entries(spots)) {
    for (const heading of [0, 0.8, Math.PI / 2, 2.4, Math.PI, -2.4, -Math.PI / 2, -0.8]) {
      const p = { ...s, y: L.floorY, heading }, v = view(p), c = { x: v.eye.x, z: v.eye.z, eye: v.eye };
      assert.ok(within(c), `${name} heading ${heading}: ${JSON.stringify(v.eye)} is inside a wall or outside the room`);
    }
  }
});

test('walking in through the doorway: the camera is never inside the front wall, whichever way the player is off the door line', () => {
  for (let z = R.z0 - 1; z <= R.z1 - 0.5; z += 0.25) for (const dx of [-4, -2, 0, 2, 4]) for (const heading of [0, 0.5, -0.5]) {
    const p = { x: L.door.x + dx, z, y: L.floorY, heading }, v = view(p);
    if (!C.inRoom(p, R)) continue;
    assert.ok(within({ x: v.eye.x, z: v.eye.z, eye: v.eye }), `player (${dx}, ${z}) heading ${heading}: eye ${JSON.stringify(v.eye)}`);
  }
});

test('AS-0670: just inside the door the back of the room is on screen and the view is level, not a top-down shot of hair', () => {
  const board = { x: L.cx, y: L.floorY + 2.1, z: R.z1 - 0.2 };   // the back wall's middle (the missions board hung here until AS-0716)
  for (const dz of [0.2, 0.6, 1.2, 2]) {
    const p = { x: L.door.x, z: R.z0 + dz, y: L.floorY, heading: 0 }, v = view(p);
    assert.ok(C.inRoom(p, R) && v.k > 0.9, `dz ${dz}: the camera keeps (nearly) its full distance behind them, k=${v.k}`);
    assert.ok(v.eye.z < frontOuter, `dz ${dz}: the camera sits out the door`);
    assert.ok(dipDeg(v) < 20, `dz ${dz}: view dips ${dipDeg(v).toFixed(1)} deg, not steeply top-down`);
    assert.ok(onScreen(project(v, board)), `dz ${dz}: the back wall's middle is on screen ${JSON.stringify(project(v, board))}`);
    for (const [name, dy] of [['feet', 0.05], ['torso', AVATAR_H * 0.55], ['head', AVATAR_H]]) {
      assert.ok(onScreen(project(v, { x: p.x, y: L.floorY + dy, z: p.z })), `dz ${dz}: the avatar's ${name} is on screen`);
    }
    assert.ok(WF.frontTarget(p, v.eye, L) < 1, `dz ${dz}: the front wall is see-through while the camera is out the door`);
  }
});

test('AS-0670: the bed is on screen too from just inside the door, and the front wall is solid again once the camera is back inside', () => {
  const p = { x: L.door.x, z: R.z0 + 0.6, y: L.floorY, heading: 0 }, v = view(p);
  assert.ok(onScreen(project(v, { x: L.bed.x, y: L.floorY + L.bed.h, z: L.bed.z })), 'the bed is on screen');
  const deep = { x: L.door.x, z: L.cz + 2, y: L.floorY, heading: 0 }, dv = view(deep);
  assert.ok(dv.eye.z >= R.z0 + margin, 'deep inside the camera is inside the room');
  assert.equal(WF.frontTarget(deep, dv.eye, L), 1);
  assert.equal(WF.frontTarget({ x: L.door.x, z: R.z0 - 2 }, v.eye, L), 1, 'a player outside: the front wall is the outdoor fade\'s business');
  assert.equal(WF.frontTarget(null, v.eye, L), 1);
});

test('frontOpen / withoutFront: only a camera spot clear outside the front wall, and only the front pieces drop out', () => {
  assert.ok(C.frontOpen({ z: frontOuter - 1 }, R));
  assert.ok(!C.frontOpen({ z: R.z0 + 0.5 }, R) && !C.frontOpen({ z: frontOuter }, R) && !C.frontOpen({ z: NaN }, R));
  assert.ok(!C.frontOpen({ z: -99 }, { ...R, t: undefined }), 'a room without a wall thickness has no open front');
  const rest = C.withoutFront(L.walls, R);
  assert.equal(rest.length, L.walls.length - 2, 'the two front pieces drop out');
  assert.ok(rest.every((w) => w.z0 >= R.z0 - 1e-9));
  assert.equal(C.withoutFront(L.walls, null), L.walls);
  assert.equal(C.withoutFront(null, R).length, 0);
});

test('the camera can leave through the doorway (the front wall is see-through) but a player outside is not limited', () => {
  const p = { x: L.door.x, z: R.z0 + 1.2, y: L.floorY };
  assert.equal(C.roomClear(p, { x: p.x, z: p.z - 8 }, R), 8, 'camera spot out past the front wall: open');
  assert.ok(C.roomClear(p, { x: p.x, z: p.z - 1 }, R) <= 0.8 + 1e-9, 'a spot just behind them inside the wall line is still held by the room');
  const out = { ...p, z: R.z0 - 2 };
  assert.equal(C.roomClear(out, { x: out.x, z: out.z - 6 }, R), 6, 'a player outside the room is not limited');
});

test('outside the station (and on its roof) nothing changes', () => {
  const out = { ...S.spawn(), y: L.floorY };
  assert.ok(!C.inRoom(out, R));
  assert.equal(C.roomHeight(30, out, R), 30);
  assert.equal(C.roomClear(out, { x: out.x, z: out.z - 6 }, R), 6);
  const roof = { x: L.cx, z: L.cz, y: L.roof.y + 0.3 };
  assert.ok(!C.inRoom(roof, R));
  assert.equal(C.roomHeight(L.roof.y + 5, roof, R), L.roof.y + 5);
  assert.equal(C.roomClear(roof, { x: L.cx + 3, z: L.cz }, R), 3);
});

test('pure helpers are safe with junk and a missing room', () => {
  assert.equal(C.inRoom({ x: 0, z: 0 }, null), false);
  assert.equal(C.inRoom(null, R), false);
  assert.equal(C.roomClear(null, null, R), 0);
  assert.equal(C.roomClear({ x: L.cx, z: L.cz }, { x: L.cx, z: L.cz }, R), 0);
  assert.equal(C.roomClear({ x: 0, z: 0 }, { x: 0, z: 5 }, null), 5);
  assert.equal(C.roomHeight(99, { x: L.cx, z: L.cz }, R), R.y1 - D.ceilMargin, 'no player y: still capped');
  assert.equal(C.roomHeight(1, { x: L.cx, z: L.cz }, R), 1);
  const near = C.roomClear({ x: R.x0 + 0.1, z: L.cz }, { x: R.x0 - 5, z: L.cz }, R);
  assert.equal(near, 0, 'player hugging the wall: the camera sits on them, never behind the wall');
});
