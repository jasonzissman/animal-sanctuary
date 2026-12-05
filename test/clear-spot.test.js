import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

// AS-0722: every placed animal (herds, mission animals, friends, the station's neighbours) STARTS with its whole footprint clear of SA.solids,
// and a seeded soak test lets every species wander for minutes in every biome without a footprint ever touching scenery.
const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js', 'game/data/vocab.js',
  'game/data/foods.js', 'game/data/items.js', 'game/data/decor.js', 'game/mountain-trail.js', 'game/map.js', 'game/rocks.js', 'game/forest-paths.js', 'game/chase-cam.js', 'game/peaks.js', 'game/save.js', 'game/station.js', 'game/player.js', 'game/perch.js',
  'game/inventory.js', 'game/data/pickups.js', 'game/pickups.js', 'game/forest-streams.js', 'game/fallen-logs.js', 'game/desert-plan.js', 'game/surfaces.js',
  'game/rope-bridge.js', 'game/lookouts.js', 'game/jungle-plan.js', 'game/decor-plan.js', 'game/mountain-plan.js', 'game/grotto-plan.js',
  'game/animal-plan.js', 'game/solids.js', 'game/footprint.js', 'game/clear-spot.js', 'game/spacing.js', 'game/wander.js',
  'game/mission-spawn.js', 'game/mission-doctor.js', 'game/mission-friends.js'];
const SA = loadGame(FILES);
const animals = SA.data.all('animals').filter((a) => !a.story);
const ground = animals.filter((a) => a.perch !== 'tree');
const clear = (a, x, z, h) => SA.footprint.depth(SA.footprint.of(a), x, z, h) === 0;

test('fit: an overlapping start is nudged to the nearest clear spot (or turned), a clear one stays', () => {
  const S = loadGame(FILES);
  const a = S.data.get('animals', 'conejo');
  const fp = S.footprint.of(a);
  S.solids.build({ entries: [{ kind: 'tree', shape: 'circle', x: 0, z: 0, r: 0.6 }] });
  const free = S.clearSpot.fit(a, 20, 20, 0.3);
  assert.deepEqual([free.x, free.z, free.rotY, free.moved], [20, 20, 0.3, false]);
  const inTrunk = S.clearSpot.fit(a, 0.1, 0.1, 0, { ok: () => true });
  assert.equal(inTrunk.moved, true);
  assert.equal(S.footprint.depth(fp, inTrunk.x, inTrunk.z, inTrunk.rotY), 0);
  assert.ok(Math.hypot(inTrunk.x, inTrunk.z) < 3, 'nudged only a short way');
  // the head would poke into the trunk: turning on the spot is enough, the spot itself stays
  const gap = fp.zMax + 0.6 + 0.05, edge = S.clearSpot.fit(a, 0, -gap, 0);
  assert.equal(S.clearSpot.isClear(a, edge.x, edge.z, edge.rotY), true);
  assert.equal(S.clearSpot.fit(null, 1, 1, 0).moved, false, 'no animal row: unchanged');
});

test('fit without the world modules returns the spot unchanged', () => {
  const S = loadGame(['game/sa.js', 'game/clear-spot.js']);
  assert.deepEqual({ ...S.clearSpot.fit({ id: 'x' }, 3, 4, 1) }, { x: 3, z: 4, rotY: 1, moved: false });
  assert.equal(S.clearSpot.isClear({ id: 'x' }, 3, 4, 1), true);
});

test('herds: every instance of every species starts with its whole footprint clear (scenery, trees, station)', () => {
  const rows = SA.animalPlan.herdPlacements(animals);
  assert.ok(rows.length >= animals.length);
  const byId = Object.fromEntries(animals.map((a) => [a.id, a]));
  for (const r of rows) {
    const a = byId[r.animalId];
    if (a.perch === 'tree') continue;
    assert.ok(clear(a, r.x, r.z, r.rotY), `${r.instanceId} at ${r.x.toFixed(2)},${r.z.toFixed(2)} overlaps a solid`);
  }
  const single = SA.animalPlan.placements(animals);
  for (const a of ground) assert.ok(clear(a, single[a.id].x, single[a.id].z, single[a.id].rotY), `${a.id} (single placement) overlaps a solid`);
});

test('missions: spawned animals (mamá and baby, the sick animal, the invited friends) start clear of solids', () => {
  for (const a of ground) {
    for (let seed = 1; seed <= 6; seed++) {
      const p = SA.missionSpawn.place({ baby: a.id, mama: a.id, minApart: 10 }, seed, { solids: [] });
      if (!p) continue;
      for (const role of ['baby', 'mama']) assert.ok(clear(a, p[role].x, p[role].z, p[role].rotY), `spawn ${a.id} ${role} seed ${seed}`);
    }
  }
  for (const a of ground.filter((x) => x.biome === 'desierto')) {
    for (let seed = 1; seed <= 10; seed++) {
      const p = SA.missionDoctor.place({ animal: a.id, item: 'cubo', part: 'frente', medicine: 'medicina', shade: 'sombrilla' }, seed, { solids: [] });
      if (!p) continue;
      assert.ok(clear(a, p.animal.x, p.animal.z, p.animal.rotY), `doctor ${a.id} seed ${seed}`);
    }
  }
  const bosque = ground.filter((x) => x.biome === 'bosque').slice(0, 3).map((x) => x.id);
  for (let seed = 1; seed <= 12; seed++) {
    const p = SA.missionFriends.place({ animals: bosque, tree: 'arbol-mono', monkey: 'mono', biome: 'selva', friendBiome: 'bosque' }, seed, { solids: [] });
    assert.ok(p, 'friends placed');
    p.friends.forEach((f) => assert.ok(clear(SA.data.get('animals', f.id), f.x, f.z, f.rotY), `friend ${f.id} seed ${seed}`));
  }
});

// Soak: every herd instance wanders for SOAK_SECONDS of simulated time with the real SA.wander (footprint on), exactly as render/ambient.js builds it.
const SOAK_SECONDS = 300, DT = 0.1;
for (const seedBase of [100, 7100]) {
  test(`soak: all biomes, all species, ${SOAK_SECONDS} s of wandering (seed ${seedBase}): no footprint ever overlaps a solid`, () => {
    const rows = SA.animalPlan.herdPlacements(animals).filter((r) => SA.data.get('animals', r.animalId).perch !== 'tree');
    const biomes = new Set(rows.map((r) => SA.data.get('animals', r.animalId).biome));
    assert.ok(biomes.size >= 4, 'several biomes are covered');
    const live = rows.map((r) => ({ x: r.x, z: r.z, r: SA.spacing.bodyRadius(SA.data.get('animals', r.animalId)) }));
    const rigs = rows.map((r, i) => {
      const a = SA.data.get('animals', r.animalId);
      return { a, fp: SA.footprint.of(a), w: SA.wander.create({
        movement: a.traits.movement, biome: a.biome, home: { x: r.x, z: r.z }, seed: seedBase + i, radius: r.radius, bodyRadius: live[i].r, footprint: SA.footprint.of(a),
        others: () => live.filter((_, j) => j !== i).map((o) => [o.x, o.z, o.r]) }), id: r.instanceId };
    });
    const bridge = (x, z) => (e) => e.kind === 'bridge' && SA.surfaces.walkable(x, z, 0.9);
    const bad = [];
    for (let t = 0; t < SOAK_SECONDS; t += DT) {
      rigs.forEach((g, i) => {
        const s = g.w.update(DT);
        live[i].x = s.x; live[i].z = s.z;
        const d = SA.footprint.depth(g.fp, s.x, s.z, s.heading, bridge(s.x, s.z));
        if (d > 1e-9 && bad.length < 5) bad.push(`${g.id} t=${t.toFixed(1)} depth ${d.toFixed(3)} at ${s.x.toFixed(2)},${s.z.toFixed(2)}`);
      });
      if (bad.length) break;
    }
    assert.deepEqual(bad, []);
  });
}
