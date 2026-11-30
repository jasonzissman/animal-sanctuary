import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

// AS-0399: the chase camera's closest distances are ~20% larger, and a friend that follows heels beside-and-behind, so it never
// sits between the camera and the player (the lower middle of the frame) and never shortens the camera's reach.
const BASE = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js', 'game/data/vocab.js',
  'game/save.js', 'game/map.js', 'game/camera.js', 'game/follow-unstick.js', 'game/follow.js', 'game/heel.js', 'game/sleep.js', 'game/data/names.js', 'game/names.js',
  'game/data/badges.js', 'game/badges.js', 'game/rescue-log.js', 'game/friend.js'];
const DT = 1 / 30;

function fakeStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
}
function setup(files = BASE) {
  const SA = loadGame(files, { localStorage: fakeStorage(), SAT: { track() {} }, setTimeout: (fn) => { fn(); return 1; }, clearTimeout() {} });
  if (SA.save) SA.save.load();
  SA.audio = { sfx() {}, say() {} };
  return SA;
}
function withFriend(SA) {
  ['conejo', 'tortuga', 'zorro'].forEach((animalId) => SA.rescueLog.record({ animalId, need: 'thorn', biome: 'bosque', night: false, date: '2026-11-01' }));
  assert.equal(SA.friend.choose('conejo'), true);
}
function walk(SA, p, seconds, speed) {
  let v = null;
  for (let t = 0; t < seconds; t += DT) {
    p.x += Math.sin(p.heading) * speed * DT;
    p.z += Math.cos(p.heading) * speed * DT;
    v = SA.friend.step(DT, p, []);
  }
  return v;
}

test('the closest the chase camera can get is 20% farther out than before (4 / 2 / 1.5)', () => {
  const SA = setup(['game/sa.js', 'game/map.js', 'game/camera.js']);
  const D = SA.camera.DEFAULTS, B = SA.map.BOUNDS;
  assert.ok(Math.abs(D.minDist - 4 * 1.2) < 1e-9);
  assert.ok(Math.abs(D.minBack - 2 * 1.2) < 1e-9);
  assert.ok(Math.abs(D.minClear - 1.5 * 1.2) < 1e-9);
  // zooming all the way in stops at the new minimum, and the camera never sits closer than minBack behind the player
  const s = SA.camera.zoomByWheel({ x: 0, z: 0, dist: 30, yaw: 0, pitch: D.chasePitch }, -1e6, B);
  assert.equal(s.dist, D.minDist);
  const p = SA.camera.chasePosition(s, { x: 0, z: D.lookAhead }, D);   // yaw 0: the camera is on +z; the player stands lookAhead behind the look point
  assert.ok(p.z - D.lookAhead >= D.minBack - 1e-9, `camera ${p.z - D.lookAhead} behind the player`);
  // collision pull-in never goes below minClear
  assert.equal(SA.camera.clearPath({ x: 0, z: 0 }, { x: 0, z: 7 }, [[0, 1.2, 1]]), D.minClear);
});

test('the camera pulls in the same with or without a friend: followers are not in the collision list', () => {
  const SA = setup();
  withFriend(SA);
  const p = { x: 0, z: 0, heading: 0, lift: 0 }, want = { x: 0, z: -6 };
  const alone = SA.camera.clearPath(p, want, []);
  walk(SA, p, 1, 0);
  const f = SA.friend.view();
  assert.ok(f, 'the friend exists');
  // the only obstacle list the rig ever sees is scenery: the friend never appears in it, so its reach is the full distance
  assert.equal(SA.camera.clearPath(p, want, []), alone);
  assert.equal(alone, 6);
});

test('a friend heels beside-and-behind: it stays out of the middle of the frame while walking and standing', () => {
  const SA = setup();
  withFriend(SA);
  const p = { x: -10, z: 10, heading: Math.PI / 2, lift: 0 };
  walk(SA, p, 3, 4);                                   // walking
  let v = walk(SA, p, 4, 4);
  assert.ok(SA.heel.offscreen(p, v), `walking: friend at ${v.x.toFixed(2)},${v.z.toFixed(2)} is in the middle of the frame`);
  v = walk(SA, p, 4, 0);                               // standing still
  assert.ok(SA.heel.offscreen(p, v), 'standing: friend is out of the middle of the frame');
  assert.ok(Math.hypot(v.x - p.x, v.z - p.z) < 4, 'but still close to the player');
});

test('without heeling, a follower trailing the footprints IS in the middle of the frame (the bug)', () => {
  const SA = setup();
  const p = { x: -10, z: 10, heading: Math.PI / 2, lift: 0 }, f = SA.follow.create({ x: p.x - 2.5, z: p.z, heading: p.heading });
  for (let t = 0; t < 6; t += DT) { p.x += 4 * DT; SA.follow.step(f, p, [], DT); }
  assert.equal(SA.heel.offscreen(p, f), false);
});

test('heel.leader: right side first, keeps the side, flips when blocked, falls back to the player', () => {
  const SA = setup();
  const p = { x: 0, z: 0, heading: 0, lift: 0.2 };       // facing +z: the player's right is +x
  let l = SA.heel.leader(p, [], 1);
  assert.ok(Math.abs(l.x - SA.heel.LANE) < 1e-9 && Math.abs(l.z) < 1e-9 && l.side === 1 && l.lift === 0.2);
  l = SA.heel.leader(p, [], -1);
  assert.ok(l.x < 0 && l.side === -1);
  l = SA.heel.leader(p, [[SA.heel.LANE, 0, 0.6]], 1);    // a tree on the right: heel on the left
  assert.ok(l.x < 0 && l.side === -1);
  l = SA.heel.leader(p, [[SA.heel.LANE, 0, 0.6], [-SA.heel.LANE, 0, 0.6]], 1);
  assert.deepEqual([l.x, l.z, l.side], [0, 0, 0]);
  l = SA.heel.leader(null, null);                          // junk in, valid out
  assert.ok(Number.isFinite(l.x) && Number.isFinite(l.z));
});

test('heel.offscreen: behind the camera and junk are safe; the centre line is not off-screen', () => {
  const SA = setup();
  const p = { x: 0, z: 0, heading: 0 };
  assert.equal(SA.heel.offscreen(p, { x: 0, z: 3 }), false, 'straight ahead');
  assert.equal(SA.heel.offscreen(p, { x: 0, z: -2 }), false, 'straight behind the player, in front of the camera');
  assert.equal(SA.heel.offscreen(p, { x: 0, z: -40 }), true, 'behind the camera');
  assert.equal(SA.heel.offscreen(p, { x: 3, z: -1 }, { half: 0.3 }), true);
  assert.ok(SA.heel.offscreen({}, {}, {}) === false);
});

test('heel.slot: sides alternate, every pair waits a row further back; leader(back) moves the spot behind the player', () => {
  const SA = setup();
  const s = [0, 1, 2, 3].map((i) => SA.heel.slot(i));
  assert.deepEqual(s.map((x) => x.side), [-1, 1, -1, 1]);
  assert.deepEqual(s.map((x) => x.back), [0, 0, SA.heel.ROW, SA.heel.ROW]);
  assert.equal(SA.heel.slot(0, 1).side, 1);
  assert.deepEqual({ ...SA.heel.slot(-3, NaN) }, { side: -1, back: 0 });
  const p = { x: 0, z: 3, heading: 0 };
  const l = SA.heel.leader(p, [], -1, 1.6);
  assert.ok(Math.abs(l.x + SA.heel.LANE) < 1e-9 && Math.abs(l.z - 1.4) < 1e-9, `beside and behind (${l.x}, ${l.z})`);
  const spots = [0, 1, 2, 3].map((i) => SA.heel.leader(p, [], s[i].side, s[i].back));
  for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) assert.ok(Math.hypot(spots[i].x - spots[j].x, spots[i].z - spots[j].z) > 1.5, `${i}/${j} apart`);
  spots.forEach((q) => assert.ok(Math.abs(q.x) >= SA.heel.LANE - 1e-9, 'every lane is off the back line'));
});

// AS-0582: water is walkable, so a lane over the river is a fine heel spot (no flip, no collapse onto the player).
test('heel.leader: a lane over water is kept (followers swim beside you); only solids and the map edge block it', () => {
  const SA = setup();
  const M = SA.map, z = 0, rx = M.riverX(z);
  const p = { x: rx + SA.heel.LANE * 0.5, z, heading: 0, lift: 0 };   // facing +z, right = +x; a lane spot is inside the river
  assert.ok(M.isWater(p.x + SA.heel.LANE, z) || M.isWater(p.x - SA.heel.LANE, z), 'fixture: a lane is wet');
  const r = SA.heel.leader(p, [], 1), l = SA.heel.leader(p, [], -1);
  assert.equal(r.side, 1);
  assert.equal(l.side, -1);
  assert.ok(Math.abs(r.x - (p.x + SA.heel.LANE)) < 1e-9);
  const edge = { x: M.BOUNDS.maxX - 0.6, z: 0, heading: 0 };   // the right lane would be off the map: flip left
  assert.equal(SA.heel.leader(edge, [], 1).side, -1);
});

test('a party of four heels through a narrow gap between trees: no clipping, no repeated flips, nobody lost', () => {
  const SA = setup();
  const trees = [[-11.4, 0, 0.7], [-8.6, 0, 0.7], [-11.4, 3.4, 0.7], [-8.6, 3.4, 0.7], [-12.2, 14, 0.7]];   // a 2.8-wide gap along x = -10, twice, then a tree by the path
  const p = { x: -10, z: -6, heading: 0, lift: 0 };
  const fs = [0, 1, 2, 3].map((k) => { const sl = SA.heel.slot(k); return SA.follow.create({ x: p.x + sl.side * 2, z: p.z - 3 - sl.back, heading: 0 }); });
  const sides = fs.map((_, k) => SA.heel.slot(k).side), flips = [0, 0, 0, 0];
  for (let t = 0; t < 9; t += DT) {
    p.z += 4 * DT;
    const leaders = fs.map((f, k) => {
      const l = SA.heel.leader(p, trees, sides[k], SA.heel.slot(k).back);
      if (l.side && l.side !== sides[k]) { flips[k]++; sides[k] = l.side; }
      return l;
    });
    SA.follow.stepGroup(fs, p, trees, DT, leaders);
    fs.forEach((f) => trees.forEach((s) => assert.ok(Math.hypot(f.x - s[0], f.z - s[1]) > s[2] + 0.2, `follower clipped a trunk at ${f.x.toFixed(2)},${f.z.toFixed(2)}`)));
  }
  flips.forEach((n, k) => assert.ok(n <= 2, `follower ${k} flipped ${n} times`));
  const far = fs.map((f) => Math.hypot(f.x - p.x, f.z - p.z).toFixed(1));
  assert.ok(far.every((d) => d < 8), `nobody was lost (distances ${far.join(', ')}; player ${p.z.toFixed(1)})`);
});
