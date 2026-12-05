// AS-0743: how long a 7-year-old walks across the shipped 320 x 100 map. Straight-line distance from the station spawn at SA.player.SPEED (4 m/s; water never
// blocks, so straight is the real path), and the switchback trail's own length for the summit. Numbers measured at AS-0743: biome centres 8 / 12 / 28 / 32 s,
// montaña trail start 18 s, summit 52 s. The budget below is generous; a world that grows past it needs landmarks / a faster way across (AS-0734), not a silent pass.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadShipped } from './helpers/vm.js';

const SA = loadShipped(['game/sa.js', 'game/mountain-trail.js', 'game/map.js', 'game/peaks.js', 'game/station.js', 'game/player.js']);
const spawn = SA.player.spawn(), speed = SA.player.SPEED;
const seconds = (m) => m / speed;

test('the shipped map is 320 x 100 and the spawn is in the bosque', () => {
  assert.equal(SA.map.BOUNDS.maxX - SA.map.BOUNDS.minX, 320);
  assert.equal(SA.map.biomeAt(spawn.x), 'bosque');
});

test('every biome centre is within 40 s of the station on foot (about 13 s running)', (t) => {
  for (const id of ['montana', 'bosque', 'selva', 'desierto']) {
    const r = SA.map.biomeRange(id), d = Math.hypot(r.centerX - spawn.x, spawn.z);
    t.diagnostic(`${id} centre: ${d.toFixed(0)} m = ${seconds(d).toFixed(0)} s walk, ${(d / SA.player.RUN_SPEED).toFixed(0)} s run`);
    assert.ok(seconds(d) <= 40, `${id} centre ${seconds(d).toFixed(0)} s`);
  }
});

test('the mountain trail starts within 25 s of the station and the summit is under a minute away', (t) => {
  const T = SA.mountainTrail, toStart = Math.hypot(T.START[0] - spawn.x, T.START[1] - spawn.z);
  t.diagnostic(`trail start ${seconds(toStart).toFixed(0)} s, trail ${seconds(T.LENGTH).toFixed(0)} s, summit ${seconds(toStart + T.LENGTH).toFixed(0)} s`);
  assert.ok(seconds(toStart) <= 25, 'trail start');
  assert.ok(seconds(toStart + T.LENGTH) <= 60, 'summit');
});

test('the farthest corner of the map is under a minute away at a walk', () => {
  const B = SA.map.BOUNDS;
  for (const [x, z] of [[B.minX, B.minZ], [B.minX, B.maxZ], [B.maxX, B.minZ], [B.maxX, B.maxZ]]) {
    assert.ok(seconds(Math.hypot(x - spawn.x, z - spawn.z)) <= 60, `corner ${x},${z}`);
  }
});
