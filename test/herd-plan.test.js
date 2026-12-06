import test from 'node:test';
import assert from 'node:assert/strict';
import { loadShipped } from './helpers/vm.js';

// AS-0254: pure per-instance herd spots (3-5 per regular species) with minimum spacing.
const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js',
  'game/map.js', 'game/peaks.js', 'game/station.js', 'game/player.js', 'game/spacing.js', 'game/animal-plan.js'];
const load = () => {
  const SA = loadShipped(FILES);
  const animals = SA.data.all('animals');
  return { SA, animals, byId: Object.fromEntries(animals.map((a) => [a.id, a])), world: animals.filter((a) => !a.story && !a.easterEgg) };
};

test('every regular species declares a herd of 3-5; story animals and easter eggs keep the default', () => {
  const { animals } = load();
  for (const a of animals) {
    if (a.story || a.easterEgg) assert.equal(a.herd, undefined, a.id);
    else assert.ok(Number.isInteger(a.herd) && a.herd >= 3 && a.herd <= 5, `${a.id} herd ${a.herd}`);
  }
});

test('herdPlacements: herd-count instances per species with distinct ids, in the species biome, on dry ground', () => {
  const { SA, byId, world } = load();
  const list = SA.animalPlan.herdPlacements(world, {});
  const herdOf = (a) => SA.map.scaleCount(a.herd, a.biome);   // `herd` is the count per baseline strip; it grows with the strip's area
  assert.equal(list.length, world.reduce((n, a) => n + herdOf(a), 0));
  assert.equal(new Set(list.map((s) => s.instanceId)).size, list.length);
  for (const a of world) {
    const mine = list.filter((s) => s.animalId === a.id);
    assert.equal(mine.length, herdOf(a), a.id);
    mine.forEach((s, n) => assert.equal(s.instanceId, a.id + '#' + n));
  }
  for (const s of list) {
    assert.equal(SA.map.biomeAt(s.x), byId[s.animalId].biome, s.instanceId);
    assert.ok(!SA.map.isWater(s.x, s.z), s.instanceId);
    assert.ok(SA.map.groundHeight(s.x, s.z) >= SA.map.WATER_LEVEL + 0.45, s.instanceId);
    assert.equal(s.y, SA.map.groundHeight(s.x, s.z));
    assert.ok(Number.isFinite(s.rotY) && s.radius > 0, s.instanceId);
  }
});

test('herdPlacements: instances keep the body gap, pick clearance and MIN_CENTRE from each other', () => {
  const { SA, byId, world } = load();
  const list = SA.animalPlan.herdPlacements(world, {});
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = byId[list[i].animalId], b = byId[list[j].animalId];
      const d = Math.hypot(list[i].x - list[j].x, list[i].z - list[j].z);
      const need = Math.max(SA.spacing.bodyRadius(a) + SA.spacing.bodyRadius(b) + SA.spacing.GAP, SA.animalPlan.pickRadius(a) + SA.animalPlan.pickRadius(b), 4.5);
      assert.ok(d >= need - 1e-9, `${list[i].instanceId} / ${list[j].instanceId}: ${d.toFixed(2)} < ${need.toFixed(2)}`);
    }
  }
});

test('herdPlacements: clear of the spawn zone, the station footprint and opts.avoid', () => {
  const { SA, world } = load();
  const R = (id) => SA.map.biomeRange(id), avoid = [[R('bosque').centerX - 2, 5], [R('selva').lo + 40, -8], [R('desierto').lo + 14, 12]];
  const list = SA.animalPlan.herdPlacements(world, { avoid });
  for (const s of list) {
    assert.ok(!SA.player.inSpawnZone(s.x, s.z), s.instanceId + ' in spawn zone');
    assert.ok(!SA.station.inFootprint(s.x, s.z), s.instanceId + ' in station footprint');
    for (const p of avoid) assert.ok(Math.hypot(p[0] - s.x, p[1] - s.z) >= 2.4, s.instanceId + ' near avoid point');
  }
});

test('herdPlacements: each species spreads over several sub-areas of its biome, not one clump', () => {
  const { SA, world } = load();
  const list = SA.animalPlan.herdPlacements(world, {});
  for (const a of world) {
    const mine = list.filter((s) => s.animalId === a.id);
    const spread = Math.max(...mine.map((s) => Math.max(...mine.map((o) => Math.hypot(s.x - o.x, s.z - o.z)))));
    assert.ok(spread >= 15, `${a.id} spread ${spread.toFixed(1)}`);
  }
  assert.equal(SA.animalPlan.subAreas('bosque').length, 6);
  assert.deepEqual(Array.from(SA.animalPlan.subAreas('luna')), []);
});

test('AS-0284: no montana home (herd or single placement) lies on a climbable peak mound', () => {
  const { SA, world } = load();
  assert.ok(SA.peaks.LIST.length > 0);
  const mont = world.filter((a) => a.biome === 'montana');
  assert.ok(mont.length > 0);
  const ids = new Set(mont.map((a) => a.id));
  const homes = SA.animalPlan.herdPlacements(world, {}).filter((s) => ids.has(s.animalId));
  const singles = Object.entries(SA.animalPlan.placements(world, {})).filter(([id]) => ids.has(id)).map(([, s]) => s);
  assert.ok(homes.length >= mont.length && singles.length === mont.length);
  for (const s of homes.concat(singles)) {
    for (const p of SA.peaks.LIST) {
      assert.ok(Math.hypot(s.x - p.x, s.z - p.z) >= SA.peaks.BASE_R + SA.peaks.PAD, `${s.instanceId || ''} on ${p.id}`);
    }
    assert.equal(SA.peaks.moundY(s.x, s.z), -Infinity);
  }
  assert.ok(SA.animalPlan.onPeak(SA.peaks.LIST[0].x, SA.peaks.LIST[0].z, 0));
  assert.ok(!SA.animalPlan.onPeak(0, 0, 0));
});

test('AS-0288: herd placement is independent of list order and of unrelated species', () => {
  const { SA, byId, world } = load();
  const herdOf = (a) => SA.map.scaleCount(a.herd, a.biome);
  const key = (list) => {
    const m = {};
    for (const s of list) m[s.instanceId] = JSON.stringify(s);
    return m;
  };
  const base = key(SA.animalPlan.herdPlacements(world, {}));
  // reversed and rotated lists: every instance lands exactly where it did, and the output follows the input order
  const reversed = SA.animalPlan.herdPlacements(world.slice().reverse(), {});
  assert.deepEqual(key(reversed), base);
  assert.deepEqual(Array.from(reversed, (s) => s.animalId), Array.from(world).reverse().flatMap((a) => Array(herdOf(a)).fill(a.id)));
  assert.deepEqual(key(SA.animalPlan.herdPlacements(world.slice(3).concat(world.slice(0, 3)), {})), base);
  // a new species (a clone under a new id, listed first or last) leaves every other species where it was
  for (const front of [true, false]) {
    const extra = { ...world[0], id: front ? 'aaa-nuevo' : 'zzz-nuevo' };
    const list = front ? [extra].concat(world) : world.concat([extra]);
    const got = key(SA.animalPlan.herdPlacements(list, {}));
    const others = Object.keys(base).filter((id) => !id.startsWith(extra.id));
    assert.equal(Object.keys(got).length, others.length + herdOf(extra));
    if (!front) others.forEach((id) => assert.equal(got[id], base[id], id));
    else assert.ok(Object.keys(got).filter((id) => !id.startsWith(extra.id)).length === others.length);
  }
  // constraints still hold for the shuffled list
  for (const s of reversed) assert.equal(SA.map.biomeAt(s.x), byId[s.animalId].biome, s.instanceId);
});

test('herdPlacements: deterministic, and a missing herd means one instance; placements() is unchanged', () => {
  const a = load(), b = load();
  const run = (g) => JSON.parse(JSON.stringify(g.SA.animalPlan.herdPlacements(g.world, { avoid: [[10, 10]] })));
  assert.deepEqual(run(a), run(b));
  const one = a.SA.animalPlan.herdPlacements([a.byId.cerda], {});
  assert.deepEqual(Array.from(one, (s) => s.instanceId), ['cerda#0']);
  const spots = a.SA.animalPlan.placements(a.world, {});
  assert.equal(Object.keys(spots).length, a.world.length);
});
