// AS-0519: while the player is inside the (3x taller) station the chase camera stays inside the room: below the ceiling and within the walls.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const SA = loadGame(['game/sa.js', 'game/data-registry.js', 'game/map.js', 'game/peaks.js', 'game/station.js', 'game/station-board.js', 'game/camera.js']);
const C = SA.camera, S = SA.station, L = S.layout(), R = S.room(), D = C.DEFAULTS, OBS = S.obstacles();
const B = { minX: -200, maxX: 200, minZ: -200, maxZ: 200 };

// The rig's maths in one place: the wanted chase spot, pulled in by obstacles/walls AND the room, at a height under the ceiling.
function camera(p, yawOffset, pitch, dist) {
  const t = C.chaseTarget(p, yawOffset), st = C.clampState({ x: t.x, z: t.z, dist, yaw: t.yaw, pitch }, B);
  const want = C.chasePosition(st, p), full = Math.hypot(want.x - p.x, want.z - p.z);
  const kept = Math.min(C.clearPath(p, want, OBS, null, L.walls), C.roomClear(p, want, R)) / full;
  const x = p.x + (want.x - p.x) * kept, z = p.z + (want.z - p.z) * kept;
  const y = C.roomHeight(L.floorY + C.pulledHeight(st, want, x, z, D.lookY), p, R);
  return { x, y, z };
}
const margin = D.roomMargin - 1e-9;
const within = (c) => c.x >= R.x0 + margin && c.x <= R.x1 - margin && c.z >= R.z0 + margin && c.z <= R.z1 - margin && c.y < R.y1 - D.ceilMargin + 1e-9 && c.y >= R.y0;

// Spots to stand: centre, the four corners (0.8 m in), in front of each board and the bed, the wardrobe corner and just inside the door.
const inset = 0.8, t = L.wallT / 2;
const spots = {
  centre: { x: L.cx, z: L.cz },
  'corner back-west': { x: R.x0 + inset, z: R.z1 - inset }, 'corner back-east': { x: R.x1 - inset, z: R.z1 - inset },
  'corner front-west': { x: R.x0 + inset, z: R.z0 + inset }, 'corner front-east': { x: R.x1 - inset, z: R.z0 + inset },
  'missions board': { x: L.board.x, z: L.board.z - 1.5 }, 'insignias board': { x: L.badgesBoard.x, z: L.badgesBoard.z + 1.5 },
  'photo board': { x: L.photoBoard.x + 1.5, z: L.photoBoard.z }, bed: { x: L.bed.x - 1.2, z: L.bed.z },
  armario: S.spots().find((s) => s.id === 'armario').stand, 'inside the door': { x: L.door.x, z: R.z0 + 0.6 },
};

test('the room is the walls\' inner faces up to the ceiling (the roof underside)', () => {
  assert.ok(Math.abs(R.x0 - (L.cx - L.halfW + t)) < 1e-9 && Math.abs(R.z1 - (L.cz + L.halfD - t)) < 1e-9);
  assert.equal(R.y0, L.floorY); assert.equal(R.y1, L.roof.y);
  for (const [name, p] of Object.entries(spots)) assert.ok(C.inRoom({ ...p, y: L.floorY }, R), `${name} is inside`);
});

test('the camera is inside the room box with a margin wherever the player stands, whichever way it is swung or tilted', () => {
  for (const [name, s] of Object.entries(spots)) {
    for (const heading of [0, 0.8, Math.PI / 2, 2.4, Math.PI, -2.4, -Math.PI / 2, -0.8]) {
      for (const swing of [0, 60, -120, 180]) for (const pitch of [D.minPitch, D.chasePitch, 55, D.maxPitch]) for (const dist of [D.minDist, D.chaseDist, 30, D.maxDist]) {
        const c = camera({ ...s, y: L.floorY, heading }, swing, pitch, dist);
        assert.ok(within(c), `${name} heading ${heading} swing ${swing} pitch ${pitch} dist ${dist}: ${JSON.stringify(c)} outside the room`);
      }
    }
  }
});

test('the camera cannot leave through the doorway while the player is inside', () => {
  const p = { x: L.door.x, z: R.z0 + 1.2, y: L.floorY, heading: 0 };   // facing in, the camera wants to sit behind them, out the door
  const c = camera(p, 0, D.chasePitch, D.chaseDist);
  assert.ok(c.z >= R.z0 + margin, `inside the front wall: ${c.z}`);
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
