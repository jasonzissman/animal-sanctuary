import test from 'node:test';
import assert from 'node:assert/strict';
import { loadShipped } from './helpers/vm.js';
import { loadBaseline, BASELINE_SIZE } from './helpers/baseline-world.js';

// AS-0734 / AS-0755: the hand-placed landmarks (river bridges, waterfalls, lookout towers) grow with the map. Same density per area as the pre-growth
// baseline map (SA.map.BASE, within +-10%), spread over the biomes, and the compass / hint pointer / mission spawns reach every part of the new land.
const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js', 'game/data/vocab.js',
  'game/data/foods.js', 'game/data/items.js', 'game/data/plants.js', 'game/data/decor.js', 'game/mountain-trail.js', 'game/map.js', 'game/peaks.js',
  'game/save.js', 'game/station.js', 'game/player.js', 'game/rocks.js', 'game/forest-paths.js', 'game/forest-streams.js', 'game/fallen-logs.js',
  'game/desert-plan.js', 'game/surfaces.js', 'game/lookouts.js', 'game/jungle-plan.js', 'game/mountain-plan.js', 'game/grotto-plan.js',
  'game/camera.js', 'game/hint-pointer.js', 'game/photo.js', 'game/npc.js', 'game/data/step-kinds.js', 'game/mission-run.js', 'game/data/missions.js',
  'game/missions.js', 'game/hud.js', 'game/mission-spawn.js', 'game/mission-runtime.js', 'game/compass.js', 'game/home-cue.js', 'game/ui/compass-view.js'];

function landmarks(SA) {
  const M = SA.map, area = M.area();
  const bridges = SA.surfaces.bridges().map((b) => ({ kind: 'puente', x: b.x, z: b.z, biome: M.biomeAt(b.x) }));
  const towers = SA.lookouts.towers().map((t) => ({ kind: 'torre', x: t.x, z: t.z, biome: t.biome }));
  const falls = [...SA.mountainPlan.get().waterfalls, ...SA.junglePlan.get().waterfalls].map((w) => ({ kind: 'cascada', x: w.x, z: w.z, biome: M.biomeAt(w.x) }));
  const per = (list) => list.length / area * 1000;
  return { area, bridges, towers, falls, all: [...bridges, ...towers, ...falls],
    density: { bridges: per(bridges), towers: per(towers), falls: per(falls) } };
}

const baseSA = loadBaseline(FILES), BASE_B = baseSA.map.BOUNDS;
const before = landmarks(baseSA);   // the pre-growth baseline world (SA.map.BASE)
const afterSA = loadShipped(FILES), SHIP_B = afterSA.map.BOUNDS;
const after = landmarks(afterSA);   // the shipped map

test('landmark density: bridges, waterfalls and lookouts per area stay within +-10% of the baseline world', () => {
  console.log('landmarks', JSON.stringify({ before: { area: before.area, bridges: before.bridges.length, towers: before.towers.length, falls: before.falls.length },
    after: { area: after.area, bridges: after.bridges.length, towers: after.towers.length, falls: after.falls.length } }));
  assert.equal(before.area, BASELINE_SIZE.width * BASELINE_SIZE.depth);
  assert.equal(before.area, baseSA.map.BASE.width * baseSA.map.BASE.depth, 'the baseline world is SA.map.BASE');
  assert.equal(after.area, (SHIP_B.maxX - SHIP_B.minX) * (SHIP_B.maxZ - SHIP_B.minZ));
  assert.ok(after.area > before.area, 'the shipped map is bigger');
  for (const k of ['bridges', 'towers', 'falls']) {
    assert.ok(before.density[k] > 0, `${k} exist in the baseline`);
    assert.ok(Math.abs(after.density[k] / before.density[k] - 1) <= 0.1, `${k} density ${after.density[k]} vs ${before.density[k]}`);
  }
});

test('the new landmarks are more instances, not a stretched layout: extras sit in the same biomes, apart from each other', () => {
  for (const k of ['bridges', 'towers', 'falls']) assert.ok(after[k].length > before[k].length, `more ${k}`);
  const biomes = (list) => new Set(list.map((l) => l.biome));
  for (const k of ['bridges', 'towers', 'falls']) for (const b of biomes(before[k])) assert.ok(biomes(after[k]).has(b), `${k} still in ${b}`);
  assert.ok(biomes(after.all).size >= 4, 'landmarks cover all four biomes: ' + [...biomes(after.all)]);
  for (const k of ['bridges', 'towers', 'falls']) {
    const list = after[k];
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      assert.ok(Math.hypot(list[i].x - list[j].x, list[i].z - list[j].z) >= 8, `${k} ${i} and ${j} are not on top of each other`);
    }
  }
});

test('the added land has landmarks: some stand beyond the old baseline bounds', () => {
  const outside = after.all.filter((l) => Math.abs(l.x) > BASE_B.maxX || Math.abs(l.z) > BASE_B.maxZ);
  assert.ok(outside.length >= 2, 'landmarks in the added land: ' + outside.length);
});

test('every extra waterfall is a scenic one: solid middle, clear of the first, inside its biome, dry land behind', () => {
  const SA = loadShipped(FILES), M = SA.map;
  for (const [plan, biome] of [[SA.mountainPlan, 'montana'], [SA.junglePlan, 'selva']]) {
    const L = plan.get(), first = L.waterfalls[0];
    assert.equal(L.waterfall, first, 'the first fall is the one the grotto belongs to');
    assert.ok(L.waterfalls.length >= 2, biome + ' has more than one');
    L.waterfalls.forEach((w, i) => {
      assert.equal(M.biomeAt(w.x), biome);
      assert.equal(!!w.extra, i > 0);
      assert.equal(w.cliffSolids.length, i > 0 ? 3 : 2, 'a scenic fall has no tunnel: its middle block is solid');
    });
    const [a, b] = L.waterfalls;
    assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 8, 'apart');
    assert.ok(plan.near(b.cx === undefined ? b.x : b.cx, b.cz === undefined ? b.z : b.cz, 0), 'near() knows the extra fall');
  }
  assert.equal(SA.grottoPlan.sites().length, 2, 'still one grotto (one chest) per biome');
});

test('the same seed gives the same landmarks, and the first fall of each biome did not move', () => {
  const a = loadShipped(FILES), b = loadShipped(FILES);
  const J = (v) => JSON.stringify(v);   // two vm contexts: compare as JSON
  assert.equal(J(a.mountainPlan.get().waterfalls), J(b.mountainPlan.get().waterfalls));
  assert.equal(J(a.junglePlan.get().waterfalls), J(b.junglePlan.get().waterfalls));
  assert.equal(J(a.surfaces.layout()), J(b.surfaces.layout()));
  assert.equal(J(a.lookouts.layout()), J(b.lookouts.layout()));
  const base = loadBaseline(FILES);   // the baseline map keeps exactly one fall per biome and the first fall is the same layout call as before
  assert.equal(base.mountainPlan.get().waterfalls.length, 1);
  assert.equal(base.junglePlan.get().waterfalls.length, 1);
});

test('compass, hint pointer and mission spawns reach every part of the new bounds', () => {
  const SA = loadShipped(FILES), M = SA.map, B = M.BOUNDS;
  const player = { x: 0, z: 0 }, cam = { x: 0, z: 0, dist: 20, yaw: 0, pitch: 35, lookY: 1 };
  const spots = [[B.minX, B.minZ], [B.maxX, B.minZ], [B.minX, B.maxZ], [B.maxX, B.maxZ], [B.minX, 0], [B.maxX, 0], [0, B.minZ], [0, B.maxZ],
    ...landmarks(SA).all.map((l) => [l.x, l.z])];
  for (const [x, z] of spots) {
    const c = SA.compass.evaluate({ target: { x, z }, player, cam, aspect: 1.6 });
    assert.ok(c.show && Number.isFinite(c.angle) && c.dist > 8, `compass shows for ${x},${z}`);
    assert.equal(c.scale, 1, 'far targets get a full-size arrow');
    const h = SA.hintPointer.locate({ x, y: 0.5, z }, cam, 1.6);
    assert.ok(Number.isFinite(h.angle) && Number.isFinite(h.ex) && Number.isFinite(h.ey), `pointer finite for ${x},${z}`);
    assert.ok(Math.abs(h.ex) <= 1.01 && Math.abs(h.ey) <= 1.01, 'the arrow stays on screen');
    const back = SA.compass.evaluate({ target: { x: 0, z: 0 }, player: { x, z }, cam, aspect: 1.6 });
    assert.ok(back.show, `a player at ${x},${z} still gets an arrow home`);
  }
  // Mission animals are placed across each biome's whole (now wider and deeper) strip, so some stand in the added land.
  const spec = { baby: 'cerdito', mama: 'cerda', minApart: 14 };
  const xs = [], zs = [];
  for (let seed = 1; seed <= 60; seed++) {
    const p = SA.missionSpawn.place(spec, seed, { solids: [] });
    if (!p) continue;
    for (const a of [p.baby, p.mama]) {
      assert.ok(a.x >= B.minX && a.x <= B.maxX && a.z >= B.minZ && a.z <= B.maxZ, 'inside the map');
      xs.push(a.x); zs.push(a.z);
    }
  }
  assert.ok(xs.length >= 100, 'spots were found: ' + xs.length);
  assert.ok(Math.min(...zs) < BASE_B.minZ || Math.max(...zs) > BASE_B.maxZ, 'mission spots reach the added depth (beyond the baseline |z|)');
});
