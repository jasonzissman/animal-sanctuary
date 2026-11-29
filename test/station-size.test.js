// AS-0425: the station is at least twice as long and twice as wide as before (6.4 x 5.2 between the wall centre lines), on a levelled pad,
// with every interior item, the roof gear, the walls' collisions and the placement keep-outs following the new walls. Pure, node:vm.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const SA = loadGame(['game/sa.js', 'game/data-registry.js', 'game/map.js', 'game/peaks.js', 'game/station.js', 'game/station-board.js', 'game/camera.js',
  'game/player.js', 'game/perch.js', 'game/jump.js', 'game/climb.js']);
const S = SA.station, L = S.layout(), M = SA.map, DT = 1 / 60;
const OLD_W = 6.4 + 0.5, OLD_D = 5.2 + 0.5;   // the old outer footprint: wall centre lines plus the wall thickness
const inRoom = (x, z, m = 0) => x > L.cx - L.halfW + L.wallT / 2 + m && x < L.cx + L.halfW - L.wallT / 2 - m && z > L.cz - L.halfD + L.wallT / 2 + m && z < L.cz + L.halfD - L.wallT / 2 - m;
const boxHit = (x, z, boxes = S.collisionBoxes()) => boxes.some((b) => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1);
const boxTouch = (x, z, boxes = S.collisionBoxes()) => boxes.some((b) => x >= b.x0 - 1e-9 && x <= b.x1 + 1e-9 && z >= b.z0 - 1e-9 && z <= b.z1 + 1e-9);

test('the outer footprint is at least 2x the old length and 2x the old width (about 4x the floor area)', () => {
  assert.equal(S.OLD_HALF_W * 2 + L.wallT, OLD_W);
  assert.equal(S.OLD_HALF_D * 2 + L.wallT, OLD_D);
  const w = 2 * L.halfW + L.wallT, d = 2 * L.halfD + L.wallT;
  assert.ok(w >= 2 * OLD_W && d >= 2 * OLD_D, `outer ${w} x ${d} vs old ${OLD_W} x ${OLD_D}`);
  const T = S.climbTarget();
  assert.equal(T.footprint.w, w);
  assert.equal(T.footprint.d, d);
  assert.ok(w * d >= 4 * OLD_W * OLD_D - 1e-9);
});

test('the site is a flat, dry, levelled pad on the bosque side of the border, blending into the hills', () => {
  assert.equal(M.biomeAt(L.cx + L.halfW + 1), 'bosque');
  assert.equal(M.biomeAt(S.spawn().x), 'bosque');
  for (let x = L.cx - L.halfW - 1; x <= L.cx + L.halfW + 2; x += 0.5) {
    for (let z = L.cz - L.halfD - 2.5; z <= L.cz + L.halfD; z += 0.5) {
      assert.ok(!M.isWater(x, z), `wet at ${x}, ${z}`);
      assert.ok(Math.abs(M.groundHeight(x, z) - L.floorY) < 1e-9, `pad is level at ${x}, ${z}`);
    }
  }
  assert.equal(L.spread, 0);
  // Far from the pad the terrain is untouched, and the blend never makes a cliff (no step bigger than 0.35 per 0.25 m).
  assert.equal(S.pad(L.cx + 40, L.cz, 1.234), 1.234);
  let prev = null;
  for (let x = L.cx + L.halfW; x < L.cx + L.halfW + 10; x += 0.25) {
    const h = M.groundHeight(x, L.cz);
    if (prev !== null) assert.ok(Math.abs(h - prev) < 0.35, `no cliff at x=${x}`);
    prev = h;
  }
});

test('the missions, Insignias and photo boards, the bed, door, bench and roof gear sit on the new walls', () => {
  const B = L.board, K = L.badgesBoard, P = L.photoBoard, bd = L.bed;
  assert.ok(Math.abs(B.z - (L.cz + L.halfD - L.wallT / 2 - B.depth / 2)) < 1e-9 && B.x === L.cx, 'missions board on the back wall, facing the door');
  assert.ok(B.facing.x === 0 && B.facing.z === -1);
  assert.ok(Math.abs(K.z - (L.cz - L.halfD + L.wallT / 2 + K.depth / 2)) < 1e-9, 'Insignias on the front wall inner face');
  assert.ok(K.x + K.width / 2 < L.door.x - L.door.width / 2, 'left of the doorway');
  assert.ok(K.x - K.width / 2 > L.cx - L.halfW + L.wallT / 2, 'inside the west wall');
  assert.ok(Math.abs(P.x - (L.cx - L.halfW + L.wallT / 2 + P.depth / 2)) < 1e-9 && P.z === L.cz, 'photo board on the west wall');
  assert.ok(P.z - P.width / 2 > L.cz - L.halfD && P.z + P.width / 2 < L.cz + L.halfD);
  // The bed is against the east wall, wholly inside the room, away from the doorway strip.
  assert.ok(Math.abs(bd.x + bd.w / 2 - (L.cx + L.halfW - L.wallT / 2)) < 0.1, 'against the east wall');
  assert.ok(inRoom(bd.x - bd.w / 2, bd.z - bd.d / 2) && inRoom(bd.x + bd.w / 2, bd.z + bd.d / 2));
  // The roof gear stands on the roof, inside its edge, apart from each other.
  const T = S.climbTarget(), half = { w: T.top.size.w / 2, d: T.top.size.d / 2 };
  const gear = [[L.dish.x, L.dish.z, L.dish.radius], [L.antenna.x, L.antenna.z, 0.4], [L.telescope.x, L.telescope.z, L.telescope.radius]];
  for (const [x, z, r] of gear) assert.ok(Math.abs(x - L.cx) + r <= half.w && Math.abs(z - L.cz) + r <= half.d, 'on the roof');
  for (let i = 0; i < gear.length; i++) for (let j = i + 1; j < gear.length; j++) assert.ok(Math.hypot(gear[i][0] - gear[j][0], gear[i][1] - gear[j][1]) > gear[i][2] + gear[j][2], 'gear apart');
  // Clear wall space for posters: the west and east walls have long free runs besides the photo board and the bed.
  assert.ok(2 * L.halfD - P.width >= 5.5, 'wall space beside the photo board (AS-0521: the board is 5.4 m long now)');
  assert.ok(L.window.x + L.window.width / 2 < L.cx + L.halfW - L.wallT / 2);
});

test('every board and the bed keep their Use reach: a player standing in front of each can use it, and the room is walkable', () => {
  const targets = [S.boardTarget(), S.badgesTarget(), S.bedTarget()];
  for (const t of targets) {
    assert.ok(inRoom(t.x, t.z, 0), `${t.id} is inside the room`);
    const spot = { x: t.x + (t.id === 'station-bed' ? -1.2 : 0), z: t.z + (t.id === 'station-board' ? -1.2 : t.id === 'station-badges' ? 1.2 : 0) };
    assert.ok(Math.hypot(spot.x - t.x, spot.z - t.z) <= t.reach, `${t.id} within reach of the spot in front of it`);
    assert.ok(inRoom(spot.x, spot.z, 0.3) && !boxHit(spot.x, spot.z), `${t.id}: the spot in front is free floor`);
    assert.ok(S.canTapBoard(spot, t), `${t.id} can be tapped from there`);
  }
  // Walkable: two straight legs from just inside the doorway (in, then sideways) to the free floor in front of every board and the bed
  // never meet a solid (with a player-sized margin round every box), so nothing in the bigger room is cramped or walled off.
  const margin = SA.player.RADIUS, boxes = S.collisionBoxes();
  const solid = (x, z) => boxes.some((bx) => x > bx.x0 - margin && x < bx.x1 + margin && z > bx.z0 - margin && z < bx.z1 + margin);
  for (const t of targets) {
    const from = { x: L.door.x, z: L.door.z + 1.5 };
    const to = { x: t.x + (t.id === 'station-bed' ? -1.2 : 0), z: t.z + (t.id === 'station-board' ? -1.2 : t.id === 'station-badges' ? 1.2 : 0) };
    const mid = { x: to.x, z: from.z };
    for (const [p, q] of [[from, mid], [mid, to]]) {
      for (let k = 0; k <= 40; k++) {
        const x = p.x + (q.x - p.x) * k / 40, z = p.z + (q.z - p.z) * k / 40;
        assert.ok(inRoom(x, z) && !solid(x, z), `${t.id}: walkable at ${x.toFixed(1)}, ${z.toFixed(1)}`);
      }
    }
  }
});

test('collisions: boxes and obstacle circles follow the new walls, and nothing blocks the doorway or sits in a corner', () => {
  const boxes = S.collisionBoxes(), hit = (x, z) => boxTouch(x, z, boxes);
  for (let x = L.cx - L.halfW; x <= L.cx + L.halfW; x += 0.25) assert.ok(hit(x, L.cz + L.halfD), `back wall at ${x}`);
  for (let z = L.cz - L.halfD; z <= L.cz + L.halfD; z += 0.25) assert.ok(hit(L.cx - L.halfW, z) && hit(L.cx + L.halfW, z), `side walls at ${z}`);
  for (let z = L.door.z - 2; z <= L.cz + L.halfD - 2; z += 0.25) assert.ok(!hit(L.door.x, z), `door line free at ${z}`);
  // Every wall box has obstacle circles covering it (a player on a wall's line is stopped).
  const obs = S.obstacles();
  for (const w of L.walls) {
    const cx = (w.x0 + w.x1) / 2, cz = (w.z0 + w.z1) / 2;
    assert.ok(obs.some(([x, z, r]) => Math.hypot(x - cx, z - cz) <= r + 0.8), 'a circle near the middle of each wall piece');
  }
  // Every interior corner has room to stand: a player-sized circle fits beside the walls and furniture.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = L.cx + sx * (L.halfW - L.wallT / 2 - 0.9), z = L.cz + sz * (L.halfD - L.wallT / 2 - 0.9);
    const A = S.spots().find((s) => s.id === 'armario').box;
    if (x > A.x0 - 1 && x < A.x1 + 1 && z > A.z0 - 1 && z < A.z1 + 1) continue;   // the wardrobe corner is the wardrobe (AS-0431)
    if (L.bed && Math.abs(x - L.bed.x) < L.bed.w / 2 + 1 && Math.abs(z - L.bed.z) < L.bed.d / 2 + 1) continue;   // the bed corner is the bed
    assert.ok(!hit(x, z), `corner ${sx},${sz} is free`);
  }
});

test('the chase camera clears the new walls indoors and outdoors', () => {
  const obs = S.obstacles(), C = SA.camera;
  const fromRoom = { x: L.cx - 3, z: L.cz };   // inside, camera wants to sit behind (west) of the player: the west wall is 4 away
  const want = { x: fromRoom.x - 6, z: fromRoom.z };
  const kept = C.clearPath(fromRoom, want, obs);
  assert.ok(kept < 6 && kept >= 0, 'pulled in before the west wall');
  const px = fromRoom.x - kept;
  assert.ok(px > L.cx - L.halfW - 0.5 / 2 + 0.01 && !boxHit(px, fromRoom.z), 'the camera stays inside the room');
  // Outside, behind the player at the spawn, the camera is free (the building is in front of them).
  const sp = S.spawn();
  assert.equal(C.clearPath(sp, { x: sp.x, z: sp.z - 6 }, obs), 6);
});

test('climbing: the roof is reachable from outside the walls, never from the doorway strip or the room', () => {
  const T = S.climbTarget(), K = SA.climb, obs = S.obstacles();
  const near = { x: L.cx - 4, z: L.cz - L.halfD - 1.5, heading: 0, y: L.floorY, climb: null };
  assert.equal(K.nearest(near, [T]), T);
  let s = K.start(near, T);
  for (let i = 0; i < 300 && s.climb && s.climb.mode === 'up'; i++) s = K.step(s, {}, DT, obs);
  assert.ok(K.onTop(s) && s.y === T.topY, 'stands on the roof');
  // noClimb: the doorway strip and the whole room (now much bigger) stay out.
  assert.equal(T.noClimb.length, 2);
  const [door, room] = T.noClimb;
  assert.ok(door.x0 < L.door.x - L.door.width / 2 && door.x1 > L.door.x + L.door.width / 2);
  assert.ok(room.x0 === L.cx - L.halfW && room.x1 === L.cx + L.halfW && room.z1 === L.cz + L.halfD, 'the room box matches the new walls');
  for (const t of [S.boardTarget(), S.badgesTarget(), S.bedTarget()]) assert.ok(t.x > room.x0 && t.x < room.x1 && t.z > room.z0 && t.z < room.z1);
  // The roof gear is solid on top and inside the (bigger) roof.
  assert.equal(T.top.solids.length, 3);
  for (const [x, z] of T.top.solids) assert.ok(Math.abs(x - L.cx) < T.top.size.w / 2 && Math.abs(z - L.cz) < T.top.size.d / 2);
  assert.ok(T.top.size.w >= 2 * OLD_W && T.top.size.d >= 2 * OLD_D);
});

test('placement keeps out of the bigger footprint: inFootprint and avoidPoints cover the whole building, spawn and post stay outside', () => {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) assert.ok(S.inFootprint(L.cx + sx * (L.halfW - 0.3), L.cz + sz * (L.halfD - 0.3)), 'every corner');
  assert.ok(S.inFootprint(L.cx, L.cz) && S.inFootprint(L.bed.x, L.bed.z) && S.inFootprint(L.board.x, L.board.z));
  const pts = S.avoidPoints();
  assert.ok(pts.length >= 35, `sparse points across the whole footprint (${pts.length})`);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const cx = L.cx + sx * (L.halfW - 0.5), cz = L.cz + sz * (L.halfD - 0.5);
    assert.ok(pts.some(([x, z]) => Math.hypot(x - cx, z - cz) <= 2), 'a point near each corner');
  }
  const sp = S.spawn(), sci = L.scientist;
  assert.ok(!boxHit(sp.x, sp.z) && !boxHit(sci.x, sci.z), 'spawn and scientist post are not inside a wall');
  assert.ok(sp.z < L.door.z && sci.z < L.door.z && Math.abs(sp.x - sci.x) < 1e-9, 'in front of the door');
  assert.ok(!S.inFootprint(sp.x, sp.z, 0), 'the spawn is outside the footprint');
});
