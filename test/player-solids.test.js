import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

// AS-0723 (slice 4/4 of AS-0704): the walking player's scenery list and the pickup layout read SA.solids, so footprints are defined once.
const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js', 'game/data/vocab.js',
  'game/data/foods.js', 'game/data/items.js', 'game/data/decor.js', 'game/mountain-trail.js', 'game/map.js', 'game/rocks.js', 'game/forest-paths.js', 'game/chase-cam.js', 'game/peaks.js', 'game/save.js', 'game/station.js', 'game/player.js', 'game/perch.js',
  'game/inventory.js', 'game/data/pickups.js', 'game/pickups.js', 'game/forest-streams.js', 'game/fallen-logs.js', 'game/desert-plan.js', 'game/surfaces.js',
  'game/rope-bridge.js', 'game/lookouts.js', 'game/jungle-plan.js', 'game/decor-plan.js', 'game/mountain-plan.js', 'game/grotto-plan.js',
  'game/animal-plan.js', 'game/solids.js', 'game/blocking.js'];
const SA = loadGame(FILES);
const DT = 1 / 30;

// Walk +z (heading 0) from `dist` metres before the footprint's centre for a few seconds; where does the player end up?
function walkInto(e, dist, obstacles) {
  let s = { x: e.x, z: e.z - dist, heading: 0 };
  for (let t = 0; t < 4; t += DT) s = SA.player.step(s, { forward: true }, DT, obstacles);
  return s;
}
const inBounds = (x, z) => x > SA.map.BOUNDS.minX + 1 && x < SA.map.BOUNDS.maxX - 1 && z > SA.map.BOUNDS.minZ + 1 && z < SA.map.BOUNDS.maxZ - 1;

test('SA.blocking.scenery is the circles of SA.solids (heights kept for low solids)', () => {
  const circles = SA.solids.list().filter((e) => e.shape === 'circle');
  const list = SA.blocking.scenery();
  assert.equal(list.length, circles.length);
  assert.equal(SA.blocking.scenery(), list, 'cached: the same list every call');
  circles.forEach((e, i) => {
    assert.deepEqual([...list[i]].slice(0, 3), [e.x, e.z, e.r]);
    assert.equal(list[i][3], e.h > 0 ? e.h : undefined);
  });
  const kinds = new Set(SA.solids.list().map((e) => e.kind));
  for (const k of ['giant', 'desert', 'bridge', 'tree', 'rock', 'peak', 'pool']) assert.ok(kinds.has(k), `${k} in the world list`);
  assert.ok(list.some((o) => o.length === 4), 'low rocks / logs / stones keep their jump height');
  assert.ok(circles.filter((e) => e.kind === 'tree').every((e) => e.h === undefined), 'trees always block');
});

test('the player cannot walk into a jungle-giant trunk, a desert arch pillar or a bridge post', () => {
  const obstacles = SA.blocking.obstacles({ scenery: true });
  let checked = 0;
  for (const kind of ['giant', 'desert', 'bridge']) {
    const entries = SA.solids.list().filter((e) => e.kind === kind && inBounds(e.x, e.z - 4));
    assert.ok(entries.length > 0, `${kind} entries exist`);
    for (const e of entries.slice(0, 12)) {
      const s = walkInto(e, e.r + 3, obstacles);
      assert.ok(Math.hypot(s.x - e.x, s.z - e.z) >= e.r - 1e-6, `${kind} at ${e.x.toFixed(1)},${e.z.toFixed(1)}: stopped outside the footprint`);
      checked++;
    }
  }
  assert.ok(checked >= 6);
  // and the same walk with no obstacles does go straight in: the list is what stops the player
  const g = SA.solids.list().find((e) => e.kind === 'giant' && inBounds(e.x, e.z - 4));
  assert.ok(walkInto(g, g.r + 3, []).z > g.z, 'control: an unobstructed walk goes straight through the trunk');});

test('a low rock still lets a jumping player pass over it; peaks always block', () => {
  const rock = SA.solids.list().find((e) => e.kind === 'rock' && e.h > 0 && inBounds(e.x, e.z - 4));
  const obstacles = SA.blocking.obstacles({ scenery: true });
  let s = { x: rock.x, z: rock.z - rock.r - 2, heading: 0 };
  for (let t = 0; t < 3; t += DT) s = SA.player.step(s, { forward: true, lift: rock.h + 1 }, DT, obstacles);
  assert.ok(s.z > rock.z, 'a jump above the rock top gets over it');
  const peak = SA.solids.list().find((e) => e.kind === 'peak' && inBounds(e.x, e.z - 4));
  assert.ok(peak, 'peaks are in the list');
  const p = walkInto(peak, peak.r + 3, obstacles);
  assert.ok(Math.hypot(p.x - peak.x, p.z - peak.z) >= peak.r - 1e-6, 'the player does not cross a peak');
});

test('obstacles(src, out) refills the given list and reads animal nodes in place', () => {
  const out = [], node = { position: { x: 3, z: 4 }, userData: { animalId: 'elefante' } };
  const perched = { position: { x: 9, z: 9 }, userData: { animalId: 'elefante', perched: true } };
  const a = SA.blocking.obstacles({ scenery: true, extra: [[[1, 2, 0.5]], null], propPoints: [[5, 5, 1]], animalNodes: [node, perched] }, out);
  assert.equal(a, out);
  const n = out.length;
  assert.deepEqual([...out[n - 1]], [3, 4, SA.blocking.animalRadius('elefante')]);
  assert.ok(out.some((o) => o[0] === 1 && o[1] === 2) && out.some((o) => o[0] === 5 && o[1] === 5), 'extra lists and props are appended');
  assert.ok(!out.some((o) => o[0] === 9), 'perched animals never block');
  node.position.x = 7;
  SA.blocking.obstacles({ scenery: true, extra: [[[1, 2, 0.5]], null], propPoints: [[5, 5, 1]], animalNodes: [node, perched] }, out);
  assert.equal(out.length, n);
  assert.equal(out[n - 1][0], 7, 'the node circle follows the animal');
});

test('pickups never spawn inside a solid scenery footprint (seeded)', () => {
  SA.save.reset();
  const trees = SA.decorPlan.plan({ seed: 42 }).filter((d) => SA.data.get('decor', d.decor).kind)
    .map((d) => ({ x: d.x, z: d.z, y: SA.map.groundHeight(d.x, d.z), scale: d.size, kind: SA.data.get('decor', d.decor).kind }));
  let checked = 0;
  for (const seed of [1, 7, 80, 123, 999]) {
    for (const s of SA.pickups.layout({ trees, seed }).filter((p) => p.where !== 'tree')) {
      assert.equal(SA.solids.blocked(s.x, s.z, 0), false, `seed ${seed}: ${s.id} is clear of every footprint`);
      assert.equal(SA.solids.blocked(s.x, s.z, 0.5), false, `seed ${seed}: ${s.id} keeps some room`);
      checked++;
    }
  }
  assert.ok(checked > 20, 'there were ground/water finds to check');
});
