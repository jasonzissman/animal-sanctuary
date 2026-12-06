import test from 'node:test';
import assert from 'node:assert/strict';
import { loadShipped } from './helpers/vm.js';

// AS-0478: the 'fresa-arbol' rule asks for N canopy strawberries per biome, but they only fit on tree branch spots. This builds the REAL pickup
// plan (the real decor trees + the selva's giants, as scene.js derives them) over many seeds and checks bosque and selva get all N.
const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js', 'game/data/vocab.js',
  'game/data/foods.js', 'game/data/items.js', 'game/data/decor.js', 'game/map.js', 'game/peaks.js', 'game/save.js', 'game/station.js', 'game/player.js',
  'game/perch.js', 'game/inventory.js', 'game/data/pickups.js', 'game/pickups.js', 'game/jungle-plan.js', 'game/decor-plan.js'];

const SA = loadShipped(FILES);
const SEEDS = Array.from({ length: 40 }, (_, i) => 80 + i);   // 80 is the seed scene.js passes; the rest prove the count is not luck
const BIOMES = ['bosque', 'selva'];

// What scene.js hands SA.pickups: the decor trees (kind from the decor row) plus the giants' canopy trees.
function realTrees() {
  const decor = SA.decorPlan.plan({ seed: 42 }).filter((e) => { const row = SA.data.get('decor', e.decor); return row && row.kind; })
    .map((e) => ({ x: e.x, z: e.z, y: e.y, scale: e.size, kind: SA.data.get('decor', e.decor).kind }));
  return decor.concat(SA.junglePlan.canopyTrees());
}

test('the canopy fresa rule asks for tree pickups in bosque and selva', () => {
  const rule = SA.data.all('pickups').find((r) => r.id === 'fresa-arbol');
  assert.equal(rule.where, 'tree');
  for (const b of BIOMES) assert.ok(rule.biomes.includes(b), b);
});

test('every seed gives bosque and selva the full requested number of canopy fresas', () => {
  const rule = SA.data.all('pickups').find((r) => r.id === 'fresa-arbol');
  const trees = realTrees();
  const observed = { bosque: [], selva: [] };
  for (const seed of SEEDS) {
    const spots = SA.pickups.layout({ trees, seed });
    for (const biome of BIOMES) {
      const mine = spots.filter((s) => s.where === 'tree' && s.biome === biome && s.rule === 'fresa-arbol');
      const n = mine.filter((s) => !s.id.includes('#g')).length;   // the rule's own dealt count; the selva giants' declared fruit ('#g') is extra
      observed[biome].push(n);
      const want = SA.map.scaleCount(rule.count, biome);   // rule.count is per baseline strip; the shipped map's strips are bigger
      assert.ok(n >= want, `seed ${seed}: ${biome} has ${n} canopy fresas, wants ${want}`);
    }
  }
  for (const b of BIOMES) console.log(`dealt canopy fresas (excluding giant fruit) in ${b} over ${SEEDS.length} seeds: min ${Math.min(...observed[b])}, max ${Math.max(...observed[b])}`);
});

test('canopy fresas sit on distinct branch spots (no two share a place)', () => {
  const trees = realTrees();
  for (const seed of SEEDS.slice(0, 5)) {
    const spots = SA.pickups.layout({ trees, seed }).filter((s) => s.where === 'tree');
    const keys = spots.map((s) => [s.x, s.y, s.z].map((v) => v.toFixed(3)).join(','));
    assert.equal(new Set(keys).size, keys.length, `seed ${seed}`);
  }
});
