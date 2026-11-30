// AS-0560: the scene-level follower sim. The 120 s random walk in follow-unstick.test.js only sees the static real-map solids;
// here the obstacle list also holds what the scene adds every frame: the wandering animals (moving circles) and sandbox props the
// player keeps placing in front of them. Over many seeds a follower must never stay stuck beyond the pop-behind limit.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';
import { seededRng } from './helpers/rng.js';

const SA = loadGame(['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/plants.js', 'game/data/decor.js', 'game/data/vocab.js', 'game/data/animals.js', 'game/data/props.js',
  'game/map.js', 'game/peaks.js', 'game/save.js', 'game/station.js', 'game/spacing.js', 'game/surfaces.js', 'game/player.js', 'game/jump.js', 'game/wander.js', 'game/animal-plan.js',
  'game/decor-plan.js', 'game/forest-paths.js', 'game/forest-streams.js', 'game/fallen-logs.js', 'game/desert-plan.js', 'game/rocks.js', 'game/mountain-trail.js', 'game/mountain-plan.js',
  'game/jungle-plan.js', 'game/grotto-plan.js', 'game/lookouts.js', 'game/prop-avoid.js', 'game/blocking.js', 'game/follow-unstick.js', 'game/follow.js']);
const F = SA.follow;
const DT = 1 / 30, SECONDS = 45, SEEDS = [1, 2, 3, 4, 5, 6];
const LOST_LIMIT = 2 + 0.2;   // the follower's own "stuck" limit (pop behind the leader after ~2 s) plus one step of slack
const d = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const open = (solids, f) => solids.every((s) => Math.hypot(f.x - s[0], f.z - s[1]) >= s[2] + F.BODY - 0.01);

const decor = SA.decorPlan.plan().map((e) => ({ x: e.x, z: e.z, decor: e.decor, scale: e.size }));
const staticSolids = [].concat(SA.station.obstacles(), SA.forestStreams.stoneSolids(), SA.fallenLogs.solids(), SA.desertPlan.solids(), SA.mountainPlan.solids(),
  SA.junglePlan.solids(), SA.grottoPlan.solids(), SA.lookouts.solids());
const decorAvoid = decor.map((e) => [e.x, e.z]);
const solidIds = SA.data.all('props').filter((p) => p.solid).map((p) => p.id);
const herd = SA.animalPlan.herdPlacements(SA.data.all('animals').filter((a) => !a.story && !a.easterEgg), { avoid: decorAvoid });

// The scene's wanderers: one per ground herd instance, each from its own home, seeded and spaced like SA.render.createAmbient.
function makeWanderers(avoidPoints) {
  const byId = Object.fromEntries(SA.data.all('animals').map((a) => [a.id, a]));
  const rigs = [];
  herd.forEach((spot, i) => {
    const a = byId[spot.animalId];
    if (a.perch === 'tree') return;   // treetop animals never block (blocking.obstacles skips perched ones)
    const rig = { animalId: a.id, x: spot.x, z: spot.z, r: SA.spacing.bodyRadius(a) };
    rig.w = SA.wander.create({ movement: a.traits.movement, biome: a.biome, home: { x: spot.x, z: spot.z }, seed: 100 + i, radius: spot.radius, avoid: avoidPoints,
      bodyRadius: rig.r, others: () => rigs.filter((o) => o !== rig).map((o) => [o.x, o.z, o.r]) });
    rigs.push(rig);
  });
  return rigs;
}

test('the scene setup has real wandering animals and placeable solid props to put in the obstacle list', () => {
  assert.ok(makeWanderers(decorAvoid).length > 20, 'a herd of ground wanderers');
  assert.ok(solidIds.length >= 2, `solid props: ${solidIds}`);
});

test(`${SEEDS.length} seeds x ${SECONDS} s with wandering animals and placed props as obstacles: no follower stuck beyond the pop-behind limit`, () => {
  let animalsInList = 0, propsPlaced = 0, escapes = 0;
  for (const seed of SEEDS) {
    const rnd = seededRng(seed), sp = SA.station.spawn();
    const props = [], rigs = makeWanderers(decorAvoid);
    let me = { x: sp.x, z: sp.z, heading: sp.heading, lift: 0 };
    const fol = [F.create({ x: me.x - 2, z: me.z }), F.create({ x: me.x - 2.2, z: me.z + 1.4 })];
    const far = [0, 0];
    let turn = 0, run = false, travelled = 0, maxLost = 0;
    for (let t = 0; t < SECONDS; t += DT) {
      if (rnd() < 0.02) { turn = (rnd() - 0.5) * 2; run = rnd() < 0.3; }
      // the kid builds: every few seconds a solid prop lands 4-7 m ahead, on dry ground and not on a follower (the scene keeps these clear)
      if (rnd() < DT / 3 && props.length < 25) {
        const ang = me.heading + (rnd() - 0.5) * 1.2, dist = 4 + rnd() * 3;
        const x = me.x + Math.sin(ang) * dist, z = me.z + Math.cos(ang) * dist;
        if (!SA.map.isWater(x, z) && fol.every((f) => d(f, { x, z }) > 3.5)) { props.push({ prop: solidIds[Math.floor(rnd() * solidIds.length)], x, z }); propsPlaced++; }
      }
      rigs.forEach((r) => { const p = r.w.update(DT); r.x = p.x; r.z = p.z; });
      const propPoints = SA.blocking.solidProps(props);
      const animals = rigs.map((r) => ({ x: r.x, z: r.z, animalId: r.animalId }));
      const dynamic = SA.blocking.obstacles({ decor, propPoints, animals });
      const solids = staticSolids.concat(dynamic);
      animalsInList += animals.filter((a) => SA.blocking.animalRadius(a.animalId) > 0).length;
      const next = Object.assign(SA.player.step(me, { forward: 1, right: turn > 0.4 ? 1 : turn < -0.4 ? -1 : 0, run }, DT, solids), { lift: 0 });
      travelled += d(next, me); me = next;
      F.stepGroup(fol, me, solids, DT);
      fol.forEach((f, i) => {
        if (!f.hop && !f.ghost) assert.ok(open(propPoints, f), `follower ${i} inside a placed prop at ${f.x.toFixed(2)},${f.z.toFixed(2)} (seed ${seed} t ${t.toFixed(1)})`);
        maxLost = Math.max(maxLost, f.lost);
        far[i] = d(f, me) > 12 ? far[i] + DT : 0;
        assert.ok(far[i] <= 1, `follower ${i} more than 12 behind for ${far[i].toFixed(1)} s (seed ${seed})`);
        assert.ok(Number.isFinite(f.x) && Number.isFinite(f.z), `non-finite follower (seed ${seed})`);
        if (f.pop || f.ghost || f.hop) escapes++;
      });
    }
    assert.ok(maxLost <= LOST_LIMIT, `a follower was stuck ${maxLost.toFixed(2)} s (limit ${LOST_LIMIT}, seed ${seed})`);
    assert.ok(travelled > 50, `the leader walked ${travelled.toFixed(0)} (seed ${seed})`);
  }
  assert.ok(animalsInList > 0, 'animals really were in the obstacle list');
  assert.ok(propsPlaced >= SEEDS.length * 5, `${propsPlaced} props placed`);
  assert.ok(escapes > 0, 'the walks really ran into something');
});
