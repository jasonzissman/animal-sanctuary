// AS-0518: the station walls are 3x taller (8.7 m): the roof, dish, antenna and telescope move up with them, the wall climb reaches the new roof,
// walking off it is a gentle no-damage fall, and Mission 12's telescope is still on the roof, outside any wall box.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const SA = loadGame(['game/sa.js', 'game/data-registry.js', 'game/map.js', 'game/peaks.js', 'game/station.js', 'game/station-board.js',
  'game/camera.js', 'game/player.js', 'game/perch.js', 'game/jump.js', 'game/climb.js']);
const S = SA.station, K = SA.climb, L = S.layout(), T = S.climbTarget();

test('WALL_H is about 8.7 m (3x the old 2.9) and the footprint is unchanged', () => {
  assert.ok(Math.abs(L.wallH - 8.7) < 0.05, `wallH ${L.wallH}`);
  assert.equal(L.halfW, 7.0);
  assert.equal(L.halfD, 5.6);
  for (const w of L.walls) assert.ok(Math.abs(w.y1 - w.y0 - L.wallH) < 1e-9, 'every wall piece is full height');
  assert.ok(L.door.height < 3 && L.sign.y < L.floorY + 4, 'the door and its sign stay person-sized');
});

test('the roof, dish, antenna and telescope sit on the new roof', () => {
  assert.ok(Math.abs(L.roof.y - (L.floorY + L.wallH)) < 1e-9, 'roof slab starts at the wall top');
  const surface = L.roof.y + L.roof.thickness;
  assert.ok(Math.abs(L.dish.y - surface) < 1e-9, 'dish stands on the roof surface');
  assert.ok(Math.abs(L.antenna.y - surface) < 1e-9);
  assert.ok(Math.abs(L.telescope.y - surface) < 1e-9);
  assert.ok(L.dish.y > L.floorY + 8 && L.telescope.y > L.floorY + 8);
  assert.ok(Math.abs(T.topY - surface) < 1e-9, 'SA.climb building topY is the new roof surface');
});

test('the rooftop things are over the room, clear of the roof edge and of each other', () => {
  const o = L.roof.overhang, hw = L.halfW + o, hd = L.halfD + o;
  const things = [[L.dish, L.dish.radius], [L.antenna, 0.35], [L.telescope, L.telescope.radius]];
  for (const [p, r] of things) assert.ok(Math.abs(p.x - L.cx) + r < hw && Math.abs(p.z - L.cz) + r < hd, 'on the roof');
  for (let i = 0; i < things.length; i++) for (let j = i + 1; j < things.length; j++) {
    const [a, ra] = things[i], [b, rb] = things[j];
    assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > ra + rb, 'no overlap');
  }
  // Every roof solid is also a collision circle of the climb target, so nobody walks through them.
  for (const t of things) assert.ok(T.top.solids.some(([x, z]) => x === t[0].x && z === t[0].z));
});

test('the wall climb reaches the new roof from every side except the door strip and the room', () => {
  const spots = [[L.cx - L.halfW + 1, L.cz - L.halfD - 1], [L.cx, L.cz + L.halfD + 1], [L.cx - L.halfW - 1, L.cz], [L.cx + L.halfW + 1, L.cz]];
  for (const [x, z] of spots) {
    let s = K.toggle({ x, z, heading: 0, y: L.floorY, climb: null }, [T]);
    assert.ok(s.climb && s.climb.mode === 'up', `climb starts at ${x}, ${z}`);
    for (let i = 0; i < 400 && s.climb && s.climb.mode === 'up'; i++) s = K.step(s, {}, 1 / 30, [], [T]);
    assert.equal(s.climb.mode, 'top');
    assert.ok(Math.abs(s.y - T.topY) < 1e-9, `standing on the roof (y ${s.y})`);
    assert.ok(s.y > L.floorY + 8);
  }
  assert.equal(K.prompt({ x: L.door.x, z: L.door.z - 1, heading: 0, y: L.floorY, climb: null }, [T]), null, 'door strip: no climb');
});

test('walking off the roof is a gentle fall to the ground, never damage, and never into a wall', () => {
  let s = K.toggle({ x: L.cx, z: L.cz + L.halfD + 1, heading: 0, y: L.floorY, climb: null }, [T]);
  for (let i = 0; i < 400 && s.climb.mode === 'up'; i++) s = K.step(s, {}, 1 / 30, [], [T]);
  // Walk toward the back (+z, heading 0) off the roof edge.
  let fell = false;
  for (let i = 0; i < 600 && !fell; i++) {
    s = K.step(s, { forward: true }, 1 / 30, [], [T]);
    if (s.climb && s.climb.mode === 'down') fell = true;
  }
  assert.ok(fell && s.climb.fall, 'walking off the edge starts a fall');
  assert.ok(s.climb.dur <= K.FALL.MAX, 'never longer than the cap');
  assert.ok(Math.abs(s.climb.dur - 1.1) < 0.1, `a roof fall lasts about 1.1 s (${s.climb.dur})`);
  for (let i = 0; i < 100 && s.climb; i++) s = K.step(s, {}, 1 / 30, [], [T]);
  assert.equal(s.climb, null, 'back on the ground');
  assert.ok(s.land && s.land.kind === 'building', 'a landing frame');
  assert.ok(!('damage' in s) && !('hurt' in s), 'no damage field on the player');
  assert.ok(s.y < L.floorY + 1, `on the ground (y ${s.y})`);
  const inWall = S.collisionBoxes().some((b) => s.x > b.x0 && s.x < b.x1 && s.z > b.z0 && s.z < b.z1);
  assert.ok(!inWall, 'landed outside the walls');
});

test('AS-0527: fall time scales with drop height: short drops unchanged, 9 m about 1.1 s, capped', () => {
  for (const h of [0, 0.5, 1, 1.5, 2]) assert.ok(Math.abs(K.fallTime(h) - (0.35 + 0.05 * h)) < 1e-9, `short drop ${h} m keeps the old time`);
  assert.ok(Math.abs(K.fallTime(9) - 1.1) < 0.01, `9 m = ${K.fallTime(9)}`);
  let prev = 0;
  for (const h of [0, 1, 2, 4, 6, 9, 12, 30, 100]) { const d = K.fallTime(h); assert.ok(d >= prev && d <= 1.1 + 1e-9); prev = d; }
  assert.equal(K.fallTime(100), K.FALL.MAX);
  assert.equal(K.fallTime(-3), 0.35);
  assert.equal(K.fallTime(NaN), 0.35);
});

test('Mission 12: the roof telescope is reachable from the roof and no wall box contains it', () => {
  const SK = loadGame(['game/sa.js', 'game/data-registry.js', 'game/map.js', 'game/station.js']);
  const t = SK.station.layout().telescope;
  assert.ok(t.y > L.floorY + 8, 'telescope on the new roof');
  for (const b of SK.station.collisionBoxes()) {
    const inside = t.x > b.x0 && t.x < b.x1 && t.z > b.z0 && t.z < b.z1;
    assert.ok(!inside || b.y1 < t.y, 'nothing solid blocks the telescope spot above the roof');
  }
  // The roof is over the room: the telescope's xz is inside the building footprint, reached only by climbing.
  assert.ok(Math.abs(t.x - L.cx) < L.halfW && Math.abs(t.z - L.cz) < L.halfD);
});
