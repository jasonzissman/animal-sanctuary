import test from 'node:test';
import assert from 'node:assert/strict';
import { loadShipped } from './helpers/vm.js';

// AS-0727 (follow-up of AS-0722 / AS-0704): the composed mission arrangements (home and pantry family rings, the race rabbit, the log pup, the eagle
// nest, the hatch family) choose their spot against SA.solids footprints, so no animal starts inside a tree, rock, log or building.
const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js', 'game/data/vocab.js',
  'game/data/foods.js', 'game/data/items.js', 'game/data/decor.js', 'game/data/plants.js', 'game/data/props.js', 'game/mountain-trail.js', 'game/map.js', 'game/rocks.js', 'game/forest-paths.js', 'game/chase-cam.js', 'game/peaks.js',
  'game/save.js', 'game/station.js', 'game/player.js', 'game/perch.js', 'game/inventory.js', 'game/data/pickups.js', 'game/pickups.js', 'game/forest-streams.js',
  'game/fallen-logs.js', 'game/desert-plan.js', 'game/surfaces.js', 'game/rope-bridge.js', 'game/lookouts.js', 'game/jungle-plan.js', 'game/decor-plan.js',
  'game/mountain-plan.js', 'game/grotto-plan.js', 'game/animal-plan.js', 'game/solids.js', 'game/footprint.js', 'game/clear-spot.js', 'game/spacing.js', 'game/data/step-kinds.js',
  'game/mission-run.js', 'game/data/missions.js', 'game/missions.js', 'game/mission-bananas.js', 'game/mission-gather.js', 'game/carry.js', 'game/mission-carry.js',
  'game/mission-home.js', 'game/mission-pantry.js', 'game/mission-race.js', 'game/mission-log.js', 'game/mission-nest.js', 'game/mission-hatch.js'];
const SA = loadShipped(FILES);
const mission = (id) => SA.data.get('missions', id);
const clear = (id, x, z, h) => SA.clearSpot.isClear(SA.data.get('animals', id), x, z, h);
const SEEDS = Array.from({ length: 40 }, (_, i) => i * 7919 + 3);

test('allClear: a trunk under an animal fails, a clear spot passes, a missing world passes', () => {
  const S = loadShipped(FILES);
  S.solids.build({ entries: [{ kind: 'tree', shape: 'circle', x: 0, z: 0, r: 0.6 }] });
  assert.equal(S.clearSpot.allClear([{ animal: 'conejo', x: 30, z: 30, rotY: 0 }]), true);
  assert.equal(S.clearSpot.allClear([{ animal: 'conejo', x: 30, z: 30, rotY: 0 }, { animal: 'conejo', x: 0.1, z: 0.1, rotY: 0 }]), false);
  assert.equal(S.clearSpot.allClear([{ animal: 'no-such', x: 0, z: 0, rotY: 0 }]), true, 'unknown animal: nothing to check');
  const bare = loadShipped(['game/sa.js', 'game/clear-spot.js']);
  assert.equal(bare.clearSpot.allClear([{ animal: 'conejo', x: 0, z: 0, rotY: 0 }]), true);
});

test('missionHome: the whole family ring starts clear of solids on every seed', () => {
  const spec = mission('hogar').home;
  let placed = 0;
  for (const seed of SEEDS) {
    const p = SA.missionHome.place(spec, seed, { solids: [] });
    if (!p) continue;
    placed++;
    p.family.forEach((f) => assert.ok(clear(f.animal, f.x, f.z, f.rotY), `home ${f.role} seed ${seed}`));
  }
  assert.ok(placed >= 30, `placed ${placed}`);
});

test('missionPantry: the mouse family in the hollow starts clear of solids on every seed', () => {
  const spec = mission('ladrones').pantry;
  let placed = 0;
  for (const seed of SEEDS) {
    const p = SA.missionPantry.place(spec, seed, { solids: [] });
    if (!p) continue;
    placed++;
    p.family.forEach((f) => assert.ok(clear(f.animal, f.x, f.z, f.rotY), `pantry ${f.role} seed ${seed}`));
  }
  assert.ok(placed >= 30, `placed ${placed}`);
});

test('missionRace: the rabbit at the start flag starts clear of solids on every seed', () => {
  const spec = mission('carrera').race;
  let placed = 0;
  for (const seed of SEEDS) {
    const p = SA.missionRace.place(spec, seed, { solids: [] });
    if (!p) continue;
    placed++;
    assert.ok(clear(p.rabbit.animal, p.rabbit.x, p.rabbit.z, p.rabbit.rotY), `rabbit seed ${seed}`);
  }
  assert.ok(placed >= 30, `placed ${placed}`);
});

test('missionLog: the pup on its rock starts clear of solids on every seed', () => {
  const spec = mission('rio').river;
  let placed = 0;
  for (const seed of SEEDS) {
    const p = SA.missionLog.place(spec, seed, { solids: [] });
    if (!p) continue;
    placed++;
    assert.ok(clear(p.pup.id, p.pup.x, p.pup.z, p.pup.rotY), `pup seed ${seed}`);
  }
  assert.ok(placed >= 30, `placed ${placed}`);
});

test('missionNest: mamá and the chick in the bowl start clear of solids', () => {
  const spec = mission('aguila').nest;
  const p = SA.missionNest.place(spec, 1, { solids: [] });
  assert.ok(p, 'placed');
  const dx = p.nest.x - p.summit.x, dz = p.nest.z - p.summit.z, len = Math.hypot(dx, dz) || 1, bx = p.nest.x + dx / len * 0.55, bz = p.nest.z + dz / len * 0.55;
  const face = Math.atan2(-dx, -dz);
  // The bowl sits ON the peak top (fixed by game/peaks.js, nothing to nudge): the peak's own 'peak' solid is the ground they stand on, every other solid must be clear.
  const notPeak = (e) => e.kind === 'peak';
  const free = (id, x, z) => SA.footprint.depth(SA.footprint.of(SA.data.get('animals', id)), x, z, face, notPeak) === 0;
  assert.ok(free(spec.mama, bx - 0.18, bz + 0.05), 'mamá');
  assert.ok(free(spec.chick, bx + 0.2, bz - 0.05), 'chick');
});

test('missionHatch: mamá and the hatchling beside the nest start clear of solids, whatever the seed', () => {
  const spec = mission('huevo');
  let checked = 0;
  // Like the game, the nest is placed against the world's circular solids (on the shipped map an unchecked nest can land inside a thicket with no clear angle round it).
  const world = SA.solids.list().filter((e) => e.shape === 'circle').map((e) => [e.x, e.z, e.r]);
  for (const seed of SEEDS) {
    const c = SA.missionCarry.place(spec.carry, seed, { solids: world });
    if (!c) continue;
    const f = SA.missionHatch.family(c.to, seed * 31, spec.carry.hatch);
    checked++;
    assert.ok(clear(spec.carry.hatch.mama, f.mama.x, f.mama.z, f.mama.rotY), `mama seed ${seed}`);
    assert.ok(clear(spec.carry.hatch.baby, f.baby.x, f.baby.z, f.baby.rotY), `baby seed ${seed}`);
  }
  assert.ok(checked >= 30, `checked ${checked}`);
});

test('missionHatch.family keeps its ring radii, with or without the animal ids', () => {
  const nest = { x: 10, z: 10, y: 0 };
  for (const f of [SA.missionHatch.family(nest, 5), SA.missionHatch.family(nest, 5, { mama: 'pato', baby: 'patito' })]) {
    assert.ok(Math.abs(Math.hypot(f.mama.x - 10, f.mama.z - 10) - 1.9) < 1e-9);
    assert.ok(Math.abs(Math.hypot(f.baby.x - 10, f.baby.z - 10) - 1.1) < 1e-9);
  }
});
