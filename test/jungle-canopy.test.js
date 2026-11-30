// AS-0392: the selva's giant trees join the canopy list: seeded perch/fruit counts, spots on the standable top and off the trunks.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadGame } from './helpers/vm.js';

const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/plants.js', 'game/data/animals.js', 'game/data/vocab.js', 'game/data/foods.js', 'game/data/items.js',
  'game/mountain-trail.js', 'game/map.js', 'game/peaks.js', 'game/save.js', 'game/station.js', 'game/player.js', 'game/forest-streams.js', 'game/surfaces.js',
  'game/lookouts.js', 'game/perch.js', 'game/climb.js', 'game/jungle-plan.js', 'game/inventory.js', 'game/data/pickups.js', 'game/pickups.js'];
const SA = loadGame(FILES);
const JP = SA.junglePlan, giants = JP.get().giants;

test('canopyTrees: one entry per giant with seeded, deterministic perch and fruit counts', () => {
  const a = JP.canopyTrees();
  assert.equal(a.length, giants.length);
  assert.equal(JSON.stringify(a), JSON.stringify(loadGame(FILES).junglePlan.canopyTrees()), 'a fresh load gives the same counts');
  a.forEach((t, i) => {
    assert.equal(t.kind, 'giant');
    assert.equal(t.x, giants[i].x); assert.equal(t.z, giants[i].z);
    assert.ok(t.perches >= 3 && t.perches <= 5, 'perches ' + t.perches);
    assert.ok(t.fruit >= 1 && t.fruit <= t.perches && t.fruit <= 3, 'fruit ' + t.fruit);
  });
});

test('giant spots stand on the top, outside the trunk, inside the climbable circle', () => {
  const trees = JP.canopyTrees(), spots = SA.perch.spots(trees, 'selva', 7);
  assert.equal(spots.length, trees.reduce((n, t) => n + t.perches, 0));
  assert.deepEqual(spots, SA.perch.spots(trees, 'selva', 7), 'seeded');
  for (const s of spots) {
    const g = giants[s.tree], d = Math.hypot(s.x - g.x, s.z - g.z);
    assert.ok(d > g.solidR + 0.3, `${g.id} spot clear of the trunk (${d})`);
    assert.ok(d < g.topR - 0.3, `${g.id} spot on the standable top (${d})`);
    assert.ok(d <= g.topR * 0.82, `${g.id} spot on the rendered flat face, not over the sloped rim (${d}) (AS-0508)`);
    assert.ok(Math.abs(s.y - g.topY) < 1e-9, 'at the climb top height');
    assert.equal(typeof s.fruit, 'boolean');
  }
  trees.forEach((t, i) => assert.equal(spots.filter((s) => s.tree === i && s.fruit).length, t.fruit));
});

test('giant spots of one tree stay at least the 1.5 m animal gap apart for any seed, so perchers and fruit never overlap (AS-0508)', () => {
  const trees = JP.canopyTrees();
  for (let seed = 1; seed <= 60; seed++) {
    const spots = SA.perch.spots(trees, 'selva', seed);
    for (let i = 0; i < spots.length; i++) for (let j = i + 1; j < spots.length; j++) {
      if (spots[i].tree === spots[j].tree) assert.ok(Math.hypot(spots[i].x - spots[j].x, spots[i].z - spots[j].z) >= 1.5, `seed ${seed} spots ${i}/${j} too close`);
    }
  }
});

test('pickups: each giant grows exactly its fruit count, on its fruit spots; plain trees are unchanged', () => {
  SA.save.reset();
  const plain = [{ x: SA.map.biomeRange('selva').lo + 5, z: -10, scale: 1, kind: 'jungle' }];
  const base = SA.pickups.layout({ trees: plain, seed: 80 });
  const all = SA.pickups.layout({ trees: plain.concat(JP.canopyTrees()), seed: 80 });
  const baseIds = new Set(base.map((p) => p.id));
  const extra = all.filter((p) => !baseIds.has(p.id) && p.where === 'tree');
  const want = JP.canopyTrees().reduce((n, t) => n + t.fruit, 0);
  assert.equal(extra.length, want, 'only the declared giant fruit is added');
  assert.equal(new Set(all.map((p) => p.id)).size, all.length, 'unique ids');
  for (const p of extra) {
    const g = giants.find((q) => Math.hypot(p.x - q.x, p.z - q.z) < q.topR);
    assert.ok(g, 'on a giant');
    assert.ok(Math.hypot(p.x - g.x, p.z - g.z) > g.solidR, 'not inside the trunk');
    assert.ok(Math.abs(p.y - g.topY) < 1e-9, 'reachable from the climb top');
  }
  assert.deepEqual(SA.pickups.layout({ trees: plain.concat(JP.canopyTrees()), seed: 80 }), all, 'deterministic');
});

test('scene passes the giants to perch spots and pickups (no animal-id cases)', () => {
  const src = fs.readFileSync('game/render/scene.js', 'utf8');
  assert.match(src, /canopyTrees = trees\.concat\(SA\.junglePlan/);
  assert.match(src, /trees: canopyTrees, avoid: avoid, seed: 80/);
  assert.match(src, /trees: canopyTrees \}\);/);
});
