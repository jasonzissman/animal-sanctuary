// AS-0737 (slice 2/4 of AS-0733): terrain features and biome strips are derived from BOUNDS. At today's 224 x 72 the world is the same as before
// (pinned below); with a stub 320 x 100 BOUNDS (map.js loaded from a patched temp copy) every feature follows its strip and the depth.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadShipped as loadGame } from './helpers/vm.js';   // map.js is passed as a patched temp copy or the real file (no baseline swap)

const CORE = ['game/sa.js', 'game/data-registry.js', 'game/mountain-trail.js'];
const FEATURES = ['game/peaks.js', 'game/forest-paths.js', 'game/forest-streams.js'];

/** The game with map.js's BOUNDS swapped for `b` ({ minX, maxX, minZ, maxZ }); null = the real file. */
function world(b) {
  let mapFile = 'game/map.js';
  if (b) {
    const src = fs.readFileSync(mapFile, 'utf8'), from = 'var BOUNDS = { minX: -160, maxX: 160, minZ: -50, maxZ: 50 };';
    assert.ok(src.includes(from), 'map.js BOUNDS line is where the test expects it');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sa-world-'));
    mapFile = path.join(dir, 'map.js');
    fs.writeFileSync(mapFile, src.replace(from, `var BOUNDS = ${JSON.stringify(b)};`));
  }
  return loadGame([...CORE, mapFile, ...FEATURES]);
}
// Arrays and objects built inside the vm context have another realm's prototypes, so compare them as JSON.
const same = (a, b) => assert.equal(JSON.stringify(a), JSON.stringify(b));
const BIG = { minX: -160, maxX: 160, minZ: -50, maxZ: 50 };
const BASE = { minX: -112, maxX: 112, minZ: -36, maxZ: 36 };   // the 224 x 72 map before AS-0739

test('the shipped map is 320 x 100', () => {
  const SA = world(null);
  same(SA.map.BOUNDS, BIG);
});

test('baseline (224 x 72): every derived feature sits exactly where the literals used to put it', () => {
  const SA = world(BASE), M = SA.map;
  same(M.STRIPS.map((s) => [s.id, s.lo, s.hi]), [['montana', -112, -56], ['bosque', -56, 0], ['selva', 0, 56], ['desierto', 56, 112]]);
  assert.equal(M.scaleX(), 1); assert.equal(M.scaleZ(), 1);
  same([M.RIVER.centerX, M.POND.x, M.POND.z, M.FORD.z, M.MOUNTAIN_EDGE, M.DUNE_EDGE], [-28, 31, 14, 27, -54, 54]);
  same({ ...SA.mountainTrail.DOME }, { x: -100, half: 46, h: 7, zFlat: 17, zFade: 17 });
  same([...SA.mountainTrail.START], [-54, 12]);
  same(SA.peaks.LIST.map((p) => [p.id, p.x, p.z, p.height]), [
    ['pico-n1', -98, -26, 6.5], ['pico-n2', -84, -22, 7.5], ['pico-n3', -70, -28, 6],
    ['pico-s1', -100, 26, 7], ['pico-s2', -86, 29, 6], ['pico-s3', -72, 24, 7.5]]);
  const t = SA.mountainTrail;
  assert.ok(Math.hypot(t.END[0] + 98, t.END[1] + 1) < 0.01, 'trail ends at the old summit waypoint');
});

test('a 320 x 100 map: strips tile BOUNDS and the river, pond and ford sit inside their strips', () => {
  const SA = world(BIG), M = SA.map, w = (BIG.maxX - BIG.minX) / 4;
  same(M.STRIPS.map((s) => [s.id, s.lo, s.hi]), [['montana', -160, -80], ['bosque', -80, 0], ['selva', 0, 80], ['desierto', 80, 160]]);
  M.STRIPS.forEach((s) => assert.equal(s.hi - s.lo, w));
  assert.equal(M.MOUNTAIN_EDGE, -78); assert.equal(M.DUNE_EDGE, 78);
  const bosque = M.biomeRange('bosque'), selva = M.biomeRange('selva');
  assert.equal(M.RIVER.centerX, bosque.centerX);
  assert.ok(M.RIVER.centerX - M.RIVER.wiggle - M.RIVER.halfWidth > bosque.lo && M.RIVER.centerX + M.RIVER.wiggle + M.RIVER.halfWidth < bosque.hi);
  assert.ok(M.POND.x - M.POND.radius > selva.lo && M.POND.x + M.POND.radius < selva.hi && M.POND.z + M.POND.radius < BIG.maxZ);
  assert.ok(M.FORD.z + M.FORD.halfLen < BIG.maxZ && M.FORD.z > BIG.maxZ / 2);
  assert.ok(M.isWater(M.riverX(0), 0) && M.isWater(M.POND.x, M.POND.z));
  assert.ok(!M.isWater(M.riverX(M.FORD.z), M.FORD.z), 'the ford is dry');
});

test('a 320 x 100 map: the dome trail climbs the montaña and the peaks stand on it', () => {
  const SA = world(BIG), M = SA.map, T = SA.mountainTrail, montana = M.biomeRange('montana');
  assert.ok(Math.abs(T.START[0] - M.MOUNTAIN_EDGE) < 0.01, 'starts where the mountain begins');
  for (const [x, z] of T.POINTS) assert.ok(x >= montana.lo && x <= M.MOUNTAIN_EDGE && Math.abs(z) < BIG.maxZ, `${x},${z}`);
  assert.ok(T.LENGTH > 90 * 1.2, 'the trail grows with the strip: ' + T.LENGTH);
  assert.ok(M.groundHeight(T.END[0], T.END[1]) > 6, 'the end is high on the mountain');
  const p = {}; let worst = 0, last = null;
  for (let s = 0; s <= T.LENGTH; s += 0.25) {
    T.pointAt(s, p); const y = M.groundHeight(p.x, p.z);
    if (last !== null) worst = Math.max(worst, Math.abs(y - last) / 0.25);
    last = y;
  }
  assert.ok(worst < M.MAX_WALK_SLOPE * 0.5, 'a gentle grade all the way up: ' + worst);
  assert.equal(T.DOME.x, montana.lo + 12 * M.scaleX());
  for (const k of SA.peaks.LIST) {
    assert.ok(k.x - SA.peaks.BASE_R > montana.lo && k.x + SA.peaks.BASE_R < montana.hi && Math.abs(k.z) + SA.peaks.BASE_R < BIG.maxZ, k.id + ' inside the montaña');
    assert.ok(!M.isWater(k.x, k.z), k.id + ' is dry');
  }
});

test('a 320 x 100 map: forest paths and streams stay inside the bosque', () => {
  const SA = world(BIG), bosque = SA.map.biomeRange('bosque');
  const paths = SA.forestPaths.paths();
  assert.equal(paths.length, 3, 'paths found: ' + paths.length);
  for (const p of paths) for (const [x, z] of p.points) assert.ok(x > bosque.lo && x < bosque.hi && Math.abs(z) < BIG.maxZ, `${p.id} ${x},${z}`);
  for (const s of SA.forestStreams.streams()) for (const q of s.points) assert.ok(q[0] > bosque.lo - 1 && q[0] < bosque.hi + 1, `stream ${q}`);
});

// AS-0740: every size builds all three forest paths (each start/end pair, or its `alt`, has a dry route) and none of them touches water.
for (const [name, b] of [['320 x 100', BIG], ['224 x 72', BASE]]) {
  test(`a ${name} map: all 3 forest paths are built and none crosses water`, () => {
    const SA = world(b), M = SA.map, paths = SA.forestPaths.paths();
    same(paths.map((p) => p.id), ['sendero1', 'sendero2', 'sendero3']);
    for (const p of paths) {
      assert.ok(p.points.length > 10, p.id);
      for (const [x, z] of p.points) assert.ok(!M.isWater(x, z) && M.groundHeight(x, z) > M.WATER_LEVEL + 0.15, `${p.id} wet at ${x},${z}`);
    }
  });
}
