import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

// AS-0499: wander targets and steps never land on a climbable peak mound.
const BASE = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js',
  'game/map.js'];
const WITH_PEAKS = [...BASE, 'game/peaks.js', 'game/animal-plan.js', 'game/wander.js'];
const NO_PEAKS = [...BASE, 'game/animal-plan.js', 'game/wander.js'];

function walk(SA, movement, home, seed) {
  const w = SA.wander.create({ movement, biome: 'montana', home, seed });
  const out = [];
  for (let t = 0; t < 90; t += 1 / 20) { const p = w.update(1 / 20); out.push([p.x, p.z]); }
  return out;
}

test('a home just outside a peak never wanders onto the mound (many seeds, every movement style)', () => {
  const SA = loadGame(WITH_PEAKS);
  const P = SA.peaks;
  const reach = P.BASE_R + P.PAD + 1.2;   // as close as animal-plan keeps a home (pad 1), plus a little
  let moved = 0;
  for (const peak of P.LIST) {
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const home = { x: peak.x + dx * reach, z: peak.z + dz * reach };
      assert.ok(!SA.animalPlan.onPeak(home.x, home.z, 0), 'the home itself is off the mound');
      for (const movement of Object.keys(SA.wander.STYLES)) {
        for (let seed = 1; seed <= 6; seed++) {
          for (const [x, z] of walk(SA, movement, home, seed)) {
            assert.equal(P.moundY(x, z), -Infinity, `${peak.id}/${movement}/${seed}: on the mound at ${x},${z}`);
            assert.ok(!SA.animalPlan.onPeak(x, z, 0), `${peak.id}/${movement}/${seed}: inside the base footprint`);
            if (Math.hypot(x - home.x, z - home.z) > 0.5) moved++;
          }
        }
      }
    }
  }
  assert.ok(moved > 1000, 'animals still wander (moved away from home often)');
});

test('animals with homes far from every peak wander exactly as before', () => {
  const withPeaks = loadGame(WITH_PEAKS);
  const without = loadGame(NO_PEAKS);
  // Same montaña strip, 12+ units from every peak (reach is home + radius 3 + EDGE).
  const home = { x: -60, z: 0 };
  assert.ok(withPeaks.peaks.LIST.every((p) => Math.hypot(p.x - home.x, p.z - home.z) > 15));
  for (const movement of ['corre', 'salta', 'vuela']) {
    for (let seed = 1; seed <= 5; seed++) {
      assert.deepEqual(walk(withPeaks, movement, home, seed), walk(without, movement, home, seed), `${movement}/${seed}`);
    }
  }
});
