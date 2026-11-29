// AS-0426: named wall anchors in the enlarged station: free poster spots, the friends board ('amigos') and the wardrobe corner ('armario').
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const SA = loadGame(['game/sa.js', 'game/data-registry.js', 'game/map.js', 'game/peaks.js', 'game/station.js', 'game/station-board.js', 'game/camera.js', 'game/player.js']);
const S = SA.station, L = S.layout();
const t = L.wallT / 2, X0 = L.cx - L.halfW + t, X1 = L.cx + L.halfW - t, Z0 = L.cz - L.halfD + t, Z1 = L.cz + L.halfD - t;

// A wall anchor's plan footprint: width along the wall, a thin slab out from it.
const foot = (s) => {
  const alongX = s.facing.z !== 0, w = s.width / 2, d = 0.02;
  return alongX ? { x0: s.x - w, x1: s.x + w, z0: s.z - d, z1: s.z + d } : { x0: s.x - d, x1: s.x + d, z0: s.z - w, z1: s.z + w };
};
const overlap = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0;
const box = (x, z, w, d) => ({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 });
const others = () => [
  { n: 'door', ...box(L.door.x, L.door.z, L.door.width, L.wallT) }, { n: 'window', ...box(L.window.x, L.window.z, L.window.width, L.wallT) },
  { n: 'board', ...box(L.board.x, L.board.z, L.board.width, L.board.depth) }, { n: 'badges', ...box(L.badgesBoard.x, L.badgesBoard.z, L.badgesBoard.width, L.badgesBoard.depth) },
  { n: 'photo', ...box(L.photoBoard.x, L.photoBoard.z, L.photoBoard.depth, L.photoBoard.width) }, { n: 'bed', ...box(L.bed.x, L.bed.z, L.bed.w, L.bed.d) },
];
const onWall = (s) => Math.abs(s.x - X0) < 0.1 || Math.abs(s.x - X1) < 0.1 || Math.abs(s.z - Z0) < 0.1 || Math.abs(s.z - Z1) < 0.1;
const inside = (b) => b.x0 >= X0 - 1e-9 && b.x1 <= X1 + 1e-9 && b.z0 >= Z0 - 1e-9 && b.z1 <= Z1 + 1e-9;

test('posterSpots: at least 3 free spots at eye height on the inner wall faces, facing into the room', () => {
  const ps = S.posterSpots();
  assert.ok(ps.length >= 3, `${ps.length} poster spots`);
  for (const s of ps) {
    assert.ok(s.width >= 1.5 && s.height > 0, `${s.id} fits a 1.5 m poster`);
    assert.ok(Math.abs(s.y - s.height / 2 - L.floorY - 0.85) < 1e-9, `${s.id} bottom edge stays 0.85 m above the floor (AS-0520: Use works from the floor)`);
    assert.ok(onWall(s), `${s.id} is on an inner wall face`);
    assert.equal(Math.hypot(s.facing.x, s.facing.z), 1);
    assert.ok((L.cx - s.x) * s.facing.x + (L.cz - s.z) * s.facing.z > 0, `${s.id} faces the room centre`);
    assert.ok(inside(foot(s)), `${s.id} stays on its wall (inside the corners)`);
  }
  assert.equal(new Set(ps.map((s) => s.id)).size, ps.length, 'unique ids');
  assert.equal(new Set(ps.map((s) => s.wall)).size >= 2, true, 'spread over more than one wall');
});

test('no spot overlaps the door, window, boards, bed, the wardrobe or another spot', () => {
  const all = S.spots(), wall = all.filter((s) => s.id !== 'armario'), arm = all.find((s) => s.id === 'armario');
  for (const s of wall) {
    for (const o of others()) assert.ok(!overlap(foot(s), o), `${s.id} overlaps ${o.n}`);
    assert.ok(!overlap(foot(s), arm.box), `${s.id} overlaps the armario`);
  }
  for (let i = 0; i < wall.length; i++) for (let j = i + 1; j < wall.length; j++) assert.ok(!overlap(foot(wall[i]), foot(wall[j])), `${wall[i].id} overlaps ${wall[j].id}`);
});

test('spots(): the poster spots plus amigos (wall, eye height) and armario (floor corner)', () => {
  const all = S.spots(), ids = all.map((s) => s.id), ps = S.posterSpots();
  for (const p of ps) assert.ok(ids.includes(p.id), `${p.id} is in spots()`);
  assert.equal(all.length, ps.length + 2);
  assert.equal(new Set(ids).size, ids.length);
  const am = all.find((s) => s.id === 'amigos');
  assert.ok(am && onWall(am) && Math.abs(am.y - am.height / 2 - L.floorY - 0.85) < 1e-9 && am.width >= 2.3, 'amigos on a wall, bottom edge at 0.85 m, 1.5x bigger (AS-0521)');
  assert.ok(!ps.some((p) => p.id === 'amigos'), 'amigos is not a poster');
  assert.equal(JSON.stringify(S.spots()), JSON.stringify(all), 'deterministic');
});

test('armario: a reachable floor corner inside the walls, clear of collision boxes, with room to stand and a working chase camera', () => {
  const a = S.spots().find((s) => s.id === 'armario'), b = a.box;
  assert.equal(a.y, L.floorY);
  assert.ok(inside(b), 'inside the walls');
  assert.ok(Math.abs(b.x0 - X0) < 1e-9 && Math.abs(b.z1 - Z1) < 1e-9, 'in the back-west corner');
  assert.equal(Math.hypot(a.facing.x, a.facing.z), 1);
  assert.ok((L.cx - a.x) * a.facing.x + (L.cz - a.z) * a.facing.z > 0, 'faces into the room');
  const R = SA.player.RADIUS, boxes = S.collisionBoxes();
  const own = (c) => Math.abs(c.x0 - b.x0) < 1e-9 && Math.abs(c.z0 - b.z0) < 1e-9 && Math.abs(c.x1 - b.x1) < 1e-9 && Math.abs(c.z1 - b.z1) < 1e-9;   // the cabinet's own solid (AS-0431)
  assert.ok(boxes.some(own), 'the cabinet is solid');
  for (const c of boxes) if (!own(c)) assert.ok(!overlap(b, c), 'clear of every other collision box');
  // Standing room: the stand point and a player-sized margin around it are free and inside the room, in front of the cabinet.
  const p = a.stand;
  assert.ok(p.z < b.z0 && p.x > b.x0 && p.x < b.x1, 'in front of the cabinet');
  assert.ok(Math.abs(p.z - b.z0) >= 0.8, 'at least 0.8 m from it');
  assert.ok(inside({ x0: p.x - R, x1: p.x + R, z0: p.z - R, z1: p.z + R }));
  for (const c of boxes) assert.ok(!overlap({ x0: p.x - R, x1: p.x + R, z0: p.z - R, z1: p.z + R }, c), 'standing room is free');
  // Reachable: a straight run from just inside the doorway to the standing point, then sideways, never meets a solid (player-sized margin).
  const solid = (x, z) => boxes.some((c) => x > c.x0 - R && x < c.x1 + R && z > c.z0 - R && z < c.z1 + R) || (x > b.x0 - R && x < b.x1 + R && z > b.z0 - R && z < b.z1 + R);
  const from = { x: L.door.x, z: L.door.z + 1.5 }, mid = { x: from.x, z: p.z };
  for (const [u, v] of [[from, mid], [mid, p]]) for (let k = 0; k <= 40; k++) {
    const x = u.x + (v.x - u.x) * k / 40, z = u.z + (v.z - u.z) * k / 40;
    assert.ok(!solid(x, z), `walkable at ${x.toFixed(1)}, ${z.toFixed(1)}`);
  }
  // The chase camera, behind the kid (who faces the cabinet, +z), has the whole room to back into.
  const obs = S.obstacles(), C = SA.camera;
  assert.equal(C.clearPath(p, { x: p.x, z: p.z - 3 }, obs), 3, 'camera free behind the kid');
  assert.ok(Math.abs(C.clearPath(p, { x: p.x + 3, z: p.z - 3 }, obs) - Math.hypot(3, 3)) < 1e-9, 'and swung round towards the room');
});
