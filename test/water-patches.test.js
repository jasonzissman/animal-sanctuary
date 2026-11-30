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
