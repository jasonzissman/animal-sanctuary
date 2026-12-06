import test from 'node:test';
import assert from 'node:assert/strict';
import { loadShipped } from './helpers/vm.js';
import { loadBaseline, BASELINE_SIZE } from './helpers/baseline-world.js';

// AS-0736: placement counts are densities x area (SA.map.scaleCount), so a bigger map holds proportionally more at the same density.
// This test builds the world plan, reports the area and the counts per area, and pins today's densities as BASELINE so the slice that grows the
// map can assert "1.8-2.2x the area, density within +-10%" against them.
const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js', 'game/data/vocab.js',
  'game/data/foods.js', 'game/data/items.js', 'game/data/plants.js', 'game/data/decor.js', 'game/mountain-trail.js', 'game/map.js', 'game/peaks.js',
  'game/save.js', 'game/station.js', 'game/player.js', 'game/forest-paths.js', 'game/forest-streams.js', 'game/fallen-logs.js', 'game/desert-plan.js',
  'game/surfaces.js', 'game/lookouts.js', 'game/jungle-plan.js', 'game/jungle-undergrowth-plan.js', 'game/decor-plan.js', 'game/ground-cover-plan.js',
  'game/perch.js', 'game/inventory.js', 'game/data/pickups.js', 'game/pickups.js', 'game/animal-plan.js', 'game/spacing.js'];

const TREES = new Set(['pino', 'roble', 'abedul', 'jungle', 'palmera', 'ceiba', 'cactus', 'acacia', 'yuca', 'pinonieve', 'abeto']);
const ROCKS = new Set(['roca', 'rocaarena']);

/** The world plan's headline counts, each with its per-1000-m^2 density. Stub-friendly: only reads SA and its own BOUNDS. */
function census(SA) {
  const area = SA.map.area();
  const decor = SA.decorPlan.plan();
  const trees = decor.filter((e) => TREES.has(e.decor)).length;
  const rocks = decor.filter((e) => ROCKS.has(e.decor)).length;
  const streams = SA.forestStreams.layout().length;
  const animals = SA.animalPlan.herdPlacements(SA.data.all('animals').filter((a) => !a.easterEgg && !a.story)).length;
  const logs = SA.fallenLogs.layout().length;
  const giants = SA.junglePlan.layout().giants.length;
  const per = (n) => n / area * 1000;
  return { area, trees, rocks, streams, animals, logs, giants, density: { trees: per(trees), rocks: per(rocks), streams: per(streams), animals: per(animals) } };
}

// The pre-growth baseline world (SA.map.BASE), recorded by this test. The shipped map keeps each density within +-10% of these.
export const BASELINE = {
  area: BASELINE_SIZE.width * BASELINE_SIZE.depth,
  counts: { trees: 191, rocks: 67, streams: 1, animals: 78 },   // streams: 2 are asked for, the path-fed layout finds 1 on today's map
};

/** A fresh game with BOUNDS set to the baseline map (AS-0739 grew the shipped map; test/helpers/baseline-world.js). */
function baselineGame() { return loadBaseline(FILES); }
const now = census(baselineGame());   // the baseline
const grown = census(loadShipped(FILES));   // the shipped map

test('world density: reports the area and the counts per 1000 m^2', () => {
  console.log('world density', JSON.stringify(now));
  assert.equal(now.area, BASELINE.area, 'baseline BOUNDS are SA.map.BASE');
  const B = loadShipped(FILES).map.BOUNDS;
  assert.equal(grown.area, (B.maxX - B.minX) * (B.maxZ - B.minZ), 'the shipped BOUNDS');
});

test('the shipped map is ~2x the baseline area, with the same density of trees, rocks, streams and animals', () => {
  console.log('grown world', JSON.stringify(grown));
  const ratio = grown.area / BASELINE.area;
  assert.ok(ratio >= 1.8 && ratio <= 2.2, 'area ratio ' + ratio);
  for (const k of ['trees', 'rocks', 'animals']) {
    assert.ok(Math.abs(grown.density[k] / now.density[k] - 1) <= 0.1, `${k} density ${grown.density[k]} vs ${now.density[k]}`);
  }
  assert.ok(Math.abs(grown.density.streams / now.density.streams - 1) <= 0.1, `streams density ${grown.density.streams} vs ${now.density.streams}`);
});

test('world density: today\'s counts match the recorded baseline', () => {
  for (const k of Object.keys(BASELINE.counts)) assert.equal(now[k], BASELINE.counts[k], k);
  for (const k of Object.keys(BASELINE.counts)) {
    const density = BASELINE.counts[k] / BASELINE.area * 1000;
    assert.ok(Math.abs(now.density[k] - density) < 1e-9, `${k} density`);
  }
});

test('scaleCount: unchanged at the baseline area, proportional to the area otherwise', () => {
  const SA = baselineGame(), M = SA.map;
  assert.equal(M.areaScale(), 1);
  for (const s of M.STRIPS) assert.equal(M.areaScale(s.id), 1, s.id);
  for (const n of [1, 3, 20, 4000]) assert.equal(M.scaleCount(n), n);
  M.BOUNDS.minZ *= 2; M.BOUNDS.maxZ *= 2;   // twice the depth = twice the area
  assert.equal(M.areaScale(), 2);
  assert.equal(M.scaleCount(20), 40);
  assert.equal(M.scaleCount(3, 'selva'), 6);
  assert.equal(M.scaleCount(1), 2, 'a single animal becomes two');
});

test('a ~2x-area stub BOUNDS gives ~2x trees, rocks, streams and animals at the same density', () => {
  const SA = baselineGame();
  SA.map.BOUNDS.minZ *= 2; SA.map.BOUNDS.maxZ *= 2;
  const big = census(SA);
  assert.equal(big.area, 2 * now.area);
  for (const k of ['trees', 'rocks', 'animals']) {
    assert.ok(big[k] >= now[k] * 1.8 && big[k] <= now[k] * 2.2, `${k}: ${big[k]} vs ${now[k]} at 1x`);
    assert.ok(Math.abs(big.density[k] / now.density[k] - 1) <= 0.1, `${k} density stays within 10%`);
  }
  assert.ok(big.streams >= now.streams, 'streams: at least as many (a path-fed layout may fall short of the target)');
});
