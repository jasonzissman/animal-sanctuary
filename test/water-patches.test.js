import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

// AS-0512: every point SA.map.isWater calls water gets a drawn surface (river, pond or a patch), notably the basin north of the spawn.
const SA = loadGame(['game/sa.js', 'game/data-registry.js', 'game/mountain-trail.js', 'game/map.js', 'game/peaks.js', 'game/station.js', 'game/water-patches.js']);
const M = SA.map, W = SA.waterPatches;

test('the basin north of the station spawn is shallow water and is covered by a drawn patch', () => {
  const spawn = SA.station.spawn();
  const basin = [[-8, -7], [-6, -8], [-10, -8], [-4, -8], [-12, -7]];
  for (const [x, z] of basin) {
    assert.ok(z < spawn.z && M.isWater(x, z), `${x}, ${z} is wet`);
    assert.ok(!W.covered(x, z), `${x}, ${z} is neither river nor pond`);
    assert.ok(W.contains(x, z), `${x}, ${z} has a water surface`);
  }
});

test('visuals and logic agree: every wet point on the map is under the river, the pond or a patch', () => {
  const B = M.BOUNDS;
  let wet = 0;
  for (let x = B.minX; x <= B.maxX; x += 0.5) {
    for (let z = B.minZ; z <= B.maxZ; z += 0.5) {
      if (!M.isWater(x, z)) continue;
      wet++;
      assert.ok(W.covered(x, z) || W.contains(x, z), `wet point ${x}, ${z} has no water surface`);
    }
  }
  assert.ok(wet > 1000);
});

test('patch cells are real (a wet corner), unique, on the map and never already under the river or pond', () => {
  const cells = W.cells(), seen = new Set(), B = M.BOUNDS, S = W.STEP;
  assert.ok(cells.length > 20);
  assert.equal(W.cells(), cells, 'computed once');
  for (const [x, z] of cells) {
    assert.ok(!seen.has(x + ',' + z)); seen.add(x + ',' + z);
    assert.ok(x >= B.minX && x + S <= B.maxX && z >= B.minZ && z + S <= B.maxZ);
    assert.ok([[0, 0], [S, 0], [0, S], [S, S]].some(([dx, dz]) => M.isWater(x + dx, z + dz)), `cell ${x}, ${z} has a wet corner`);
  }
  assert.ok(!W.contains(-6.8, -1.45), 'dry ground at the spawn has no patch');
  assert.ok(!W.contains(-8, 10), 'no patch inside the station');
});

// AS-0613: nothing is placed on a drawn water patch. Loads the real placement modules (decor plan, jungle giants, pickups) over the real map.
const PLACE = loadGame(['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/plants.js', 'game/data/animals.js',
  'game/data/vocab.js', 'game/data/foods.js', 'game/data/items.js', 'game/mountain-trail.js', 'game/map.js', 'game/peaks.js', 'game/save.js', 'game/station.js',
  'game/player.js', 'game/forest-streams.js', 'game/surfaces.js', 'game/lookouts.js', 'game/perch.js', 'game/climb.js', 'game/jungle-plan.js', 'game/inventory.js',
  'game/data/pickups.js', 'game/pickups.js', 'game/decor-plan.js', 'game/water-patches.js']);
const TREE_DECOR = new Set(PLACE.decorPlan.RULES.filter((r) => r.size === 'tree').map((r) => r.decor));

// On a patch cell, or on any wet ground (a patch only exists where the ground is wet and not river/pond).
function wet(p) { return PLACE.waterPatches.contains(p.x, p.z) || PLACE.map.isWater(p.x, p.z); }

test('no decor tree stands on a water patch cell', () => {
  const trees = PLACE.decorPlan.plan().filter((e) => TREE_DECOR.has(e.decor));
  assert.ok(trees.length > 100, 'decor trees were planned');
  for (const t of trees) assert.ok(!wet(t), `${t.decor} at ${t.x}, ${t.z} is on water`);
});

test('no giant tree stands on a water patch cell', () => {
  const giants = PLACE.junglePlan.get().giants;
  assert.ok(giants.length >= 3);
  for (const g of giants) assert.ok(!wet(g), `${g.id} at ${g.x}, ${g.z} is on water`);
});

test('no pickup lies on a water patch cell', () => {
  const plan = PLACE.decorPlan.plan();
  const trees = plan.filter((e) => e.decor === 'pino' || e.decor === 'jungle')
    .map((e) => ({ x: e.x, z: e.z, y: e.y, scale: e.size, kind: e.decor === 'pino' ? 'pine' : 'jungle' }))
    .concat(PLACE.junglePlan.canopyTrees());
  const avoid = plan.map((e) => [e.x, e.z]).concat(PLACE.station.avoidPoints());
  const spots = PLACE.pickups.layout({ trees, avoid, seed: 80 });
  assert.ok(spots.length > 20, 'pickups were laid out');
  for (const s of spots) assert.ok(!wet(s), `${s.id} at ${s.x}, ${s.z} is on water`);
});
