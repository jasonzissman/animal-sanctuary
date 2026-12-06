// AS-0350: Mission 9 core (Construir un hogar): the data row and the new `home` field's validation, the build spot with the rabbit family beside it,
// the goTo + photo step flow with the mission sticker, the compass target, the spoken lines and "nothing exists unless the mission runs". Pure logic
// in node:vm, no THREE.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadShipped } from './helpers/vm.js';
import { shutterShot } from './helpers/shutter-shot.js';
import { seededRng } from './helpers/rng.js';

const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/plants.js', 'game/data/animals.js',
  'game/data/vocab.js', 'game/data/props.js', 'game/data/foods.js', 'game/data/items.js', 'game/data/hand-models.js', 'game/save.js', 'game/mountain-trail.js', 'game/map.js', 'game/peaks.js',
  'game/station.js', 'game/player.js', 'game/npc.js', 'game/inventory.js', 'game/photo.js', 'game/data/step-kinds.js', 'game/mission-run.js',
  'game/data/missions.js', 'game/missions.js', 'game/focus.js', 'game/mission-pill.js', 'game/data/badges.js', 'game/album.js', 'game/badges.js',
  'game/rescue-log.js', 'game/mission-home.js', 'game/mission-runtime.js', 'game/photo-frame.js', 'game/photo-missions.js'];

function setup() {
  const SA = loadShipped(FILES);
  SA.save.reset();
  const said = [], tracked = [], cheers = [], photos = [];
  const missions = SA.missions.create({ rng: seededRng(37), track: (t, f) => tracked.push([t, f]) });
  let rt = null;
  const log = SA.rescueLog.create({});
  const home = SA.missionHome.create({ missions, audio: { say: (k) => said.push(k), sfx: (n) => said.push('sfx:' + n) }, track: (t, f) => tracked.push([t, f]),
    report: (e) => rt.report(e), photo: { record: (id) => photos.push(id) }, rescueLog: log });
  rt = SA.missionRuntime.create({ missions, thing: home, spawn: null, celebrate: (r) => cheers.push(r), track: (t, f) => tracked.push([t, f]) });
  SA.audio = { say: (k) => said.push(k) };
  const out = { SA, missions, home, rt, said, tracked, cheers, photos, log };
  home.onSticker = (e) => (out.sticker = e);
  return out;
}

function startHogar(ctx) {
  for (const id of ['mama', 'huevo', 'rio', 'fiesta', 'doctor', 'aguila', 'censo', 'ladrones']) { assert.equal(ctx.missions.start(id).ok, true, id); ctx.missions.complete(); }
  const r = ctx.missions.start('hogar');
  assert.equal(r.ok, true, JSON.stringify(r));
  ctx.home.sync();
  // AS-0351: the three collect steps come first (their pickups are tested in mission-gather.test.js); pass them here so these tests start at the goTo.
  while (step(ctx).kind === 'collect') ctx.rt.report({ type: 'collected', item: step(ctx).item });
  return ctx;
}
const step = (ctx) => ctx.missions.active().stepData;
// AS-0352: the three place steps come between the goTo and the photo (tested in mission-home-build.test.js); pass them here.
const buildAll = (ctx) => { while (step(ctx).kind === 'place') ctx.rt.report({ type: 'placed', item: step(ctx).item, place: step(ctx).place }); };
const frame = (ctx, p) => { ctx.home.update(p); return ctx.rt.update(p); };
const json = (v) => JSON.parse(JSON.stringify(v));

test('data: mission 9 follows mission 8, steps collect x3 -> goTo -> place x3 -> photo; it validates', () => {
  const { SA } = setup();
  const m = SA.data.all('missions')[8];
  assert.equal(m.n, 9);
  assert.equal(m.id, 'hogar');
  assert.deepEqual(Array.from(m.steps.map((s) => s.kind)), ['collect', 'collect', 'collect', 'goTo', 'place', 'place', 'place', 'photo']);
  assert.equal(m.steps[3].place, m.home.place);
  assert.equal(m.steps[7].target, m.home.place, 'a place, so a photo of some wild rabbit never completes it');
  m.steps.forEach((s) => assert.ok(s.line.es.split(/\s+/).length <= 4 && s.line.icon));
  SA.missionRun.validate(m.steps);
  const f = m.home.family;
  assert.equal(f.babies, 3);
  assert.equal(SA.data.get('animals', f.adult).story, undefined, 'the adult is an ordinary animal from the data');
  assert.equal(SA.data.get('animals', f.baby).story, true, 'the kits are a story animal');
  assert.equal(SA.data.get('animals', f.baby).baby.of, f.adult, 'the kits are the adult made small (babyParts)');
  assert.ok(SA.data.get('animals', f.baby).parts.length >= 8, 'built from the existing part system');
  for (const k of ['thing:casa', 'thing:familia', m.home.say.arrive, m.home.say.photo, 'animal:conejito']) assert.ok(SA.vocab.get(k), k);
  assert.ok(SA.data.get('badges', 'hogar-nuevo'));
});

test('vocab: el palo, la hoja, la hierba, la casa, abajo, encima, construir with their articles', () => {
  const { SA } = setup();
  const want = { 'thing:palo': 'el palo', 'thing:hoja': 'la hoja', 'thing:hierba': 'la hierba', 'thing:casa': 'la casa', 'phrase:abajo': 'abajo', 'phrase:encima': 'encima',
    'phrase:construir': 'construir', 'animal:conejito': 'el conejito' };
  for (const [k, es] of Object.entries(want)) assert.equal(SA.vocab.get(k).es, es, k);
});

test('data: the home field is validated with clear errors', () => {
  const { SA } = setup();
  const good = { place: 'hogar', biome: 'bosque', family: { adult: 'conejo', baby: 'conejito', babies: 3 } };
  let n = 0;
  const row = (home) => ({ id: 'x9' + (n++), n: 99, es: 'X', en: 'X', icon: '🏡', home,
    steps: [{ kind: 'photo', line: { es: 'Foto', key: 'phrase:vamos', icon: '📷' } }], reward: { stars: 1 } });
  assert.doesNotThrow(() => SA.data.register('missions', [row({ ...good, say: { arrive: 'thing:casa', photo: 'thing:familia' } })]));
  assert.doesNotThrow(() => SA.data.register('missions', [row({ place: 'hogar', family: good.family })]), 'biome and say are optional');
  assert.throws(() => SA.data.register('missions', [row({ ...good, place: 'Hogar' })]), /home\.place/);
  assert.throws(() => SA.data.register('missions', [row({ ...good, place: undefined })]), /home\.place/);
  assert.throws(() => SA.data.register('missions', [row({ ...good, biome: 3 })]), /home\.biome/);
  assert.throws(() => SA.data.register('missions', [row({ ...good, family: undefined })]), /home\.family/);
  assert.throws(() => SA.data.register('missions', [row({ ...good, family: { ...good.family, babies: 0 } })]), /babies/);
  assert.throws(() => SA.data.register('missions', [row({ ...good, family: { ...good.family, babies: 6 } })]), /babies/);
  assert.throws(() => SA.data.register('missions', [row({ ...good, family: { ...good.family, adult: 3 } })]), /home\.family\.adult/);
  assert.throws(() => SA.data.register('missions', [row({ ...good, family: { ...good.family, baby: 'Bebé' } })]), /home\.family\.baby/);
  assert.throws(() => SA.data.register('missions', [row({ ...good, say: { bad: 'x' } })]), /home\.say/);
  assert.throws(() => SA.data.register('missions', [row({ ...good, say: 'x' })]), /home\.say/);
  assert.throws(() => SA.data.register('missions', [row('x')]), /home/);
});

test('mission 9 is locked until mission 8 is done, then starts from the board like any other and can be replayed', () => {
  const { missions } = setup();
  assert.equal(missions.start('hogar').ok, false);
  for (const id of ['mama', 'huevo', 'rio', 'fiesta', 'doctor', 'aguila', 'censo']) { missions.start(id); missions.complete(); }
  assert.equal(missions.start('hogar').ok, false, 'still locked: mission 8 is not done');
  assert.equal(missions.status('hogar'), 'locked');
  missions.start('ladrones'); missions.complete();
  assert.equal(missions.status('hogar'), 'available');
  assert.equal(missions.next().id, 'hogar');
  assert.equal(missions.start('hogar').ok, true);
  missions.complete();
  assert.equal(missions.status('hogar'), 'done');
  const re = missions.start('hogar');
  assert.deepEqual([re.ok, re.replay], [true, true]);
});

test('place: a marked spot on flat dry bosque ground with an adult and 3 kits beside it, facing it; deterministic; nothing without the mission', () => {
  const ctx = setup();
  const { SA, home } = ctx;
  assert.equal(home.sync(), null);
  assert.equal(home.view(), null);
  assert.equal(home.locate('hogar'), null);
  assert.equal(home.target({ kind: 'goTo', place: 'hogar' }), null);
  startHogar(ctx);
  const cur = home.current(), s = cur.spot;
  assert.equal(SA.map.biomeAt(s.x), 'bosque');
  assert.equal(SA.map.isWater(s.x, s.z), false);
  const sp = SA.station.spawn();
  assert.ok(Math.hypot(s.x - sp.x, s.z - sp.z) >= 16, 'a walk away from the station');
  assert.equal(cur.family.length, 4);
  assert.deepEqual(Array.from(cur.family.map((f) => f.role)), ['adult', 'baby', 'baby', 'baby']);
  assert.deepEqual(Array.from(new Set(cur.family.map((f) => f.animal))).sort(), ['conejito', 'conejo']);
  for (const f of cur.family) {
    const d = Math.hypot(f.x - s.x, f.z - s.z);
    assert.ok(d > s.r * 0.6 && d < 7, 'beside the spot, not on top of it: ' + d);
    assert.ok(Math.abs(f.rotY - Math.atan2(s.x - f.x, s.z - f.z)) < 1e-9, 'facing the spot');
    assert.ok(Math.abs(f.y - SA.map.groundHeight(f.x, f.z)) < 1e-9, 'standing on the ground');
  }
  const again = SA.missionHome.place(cur.spec, ctx.missions.active().seed);
  assert.deepEqual([again.spot.x, again.spot.z], [s.x, s.z]);
  assert.equal(SA.missionHome.place({ ...cur.spec, family: { ...cur.spec.family, babies: 9 } }, 1), null);
  const avoided = SA.missionHome.place(cur.spec, ctx.missions.active().seed, { solids: [[s.x, s.z, 3]] });
  assert.ok(Math.hypot(avoided.spot.x - s.x, avoided.spot.z - s.z) >= 9, 'a solid at the first spot pushes the build spot elsewhere (r + gap)');
  ctx.missions.abandon && ctx.missions.abandon();
  home.sync();
  assert.equal(home.current(), null, 'no spot and no family once the mission is not running');
});

test('place: whatever the run seed (AS-0447), the build spot is on dry bosque ground, a walk from the station, with the family beside it, clear of solids', () => {
  const { SA } = setup();
  const spec = SA.data.get('missions', 'hogar').home, sp = SA.station.spawn();
  for (let seed = 1; seed <= 60; seed++) {
    const run = seed * 7919, r = SA.missionHome.place(spec, run), s = r && r.spot;
    assert.ok(r, 'seed ' + run);
    assert.equal(SA.map.biomeAt(s.x), 'bosque', 'seed ' + run);
    assert.equal(SA.map.isWater(s.x, s.z), false, 'seed ' + run);
    assert.ok(Math.hypot(s.x - sp.x, s.z - sp.z) >= 16, 'seed ' + run + ': a walk away from the station');
    assert.equal(r.family.length, 4, 'seed ' + run);
    for (const f of r.family) {
      const d = Math.hypot(f.x - s.x, f.z - s.z);
      assert.ok(d > s.r * 0.6 && d < 7, 'seed ' + run + ': beside the spot: ' + d);
    }
    assert.deepEqual(json(SA.missionHome.place(spec, run)), json(r), 'seed ' + run + ': deterministic');
    const avoided = SA.missionHome.place(spec, run, { solids: [[s.x, s.z, 3]] });
    assert.ok(avoided, 'seed ' + run + ': a spot is still found around a solid');
    assert.ok(Math.hypot(avoided.spot.x - s.x, avoided.spot.z - s.z) >= 9, 'seed ' + run + ': a solid at the first spot pushes the build spot elsewhere');
  }
});

// AS-0489: the same validity rules over many seeds, with a scatter of solids (trees, rocks, huts) to keep clear. Each seed builds the placement and checks it.
test('place: 80 seeds with a scatter of solids: the spot is dry, inside the map, clear of every solid, and the whole family is placed on dry ground', () => {
  const { SA } = setup();
  const spec = SA.data.get('missions', 'hogar').home, M = SA.map, B = M.BOUNDS, sp = SA.station.spawn();
  const solidRng = seededRng(489), solids = [], range = M.biomeRange(spec.biome || 'bosque');
  for (let i = 0; i < 30; i++) solids.push([range.lo + solidRng() * (range.hi - range.lo), B.minZ + solidRng() * (B.maxZ - B.minZ), 0.6 + solidRng() * 2.4]);
  const bad = [];
  for (let n = 1; n <= 80; n++) {
    const seed = n * 104729 + 489, r = SA.missionHome.place(spec, seed, { solids }), s = r && r.spot;
    if (!r) { bad.push(seed + ': no placement' + (SA.missionHome.place(spec, seed) ? ' (only with the solids)' : ' (even without solids)')); continue; }
    const why = [];
    if (M.biomeAt(s.x) !== (spec.biome || 'bosque')) why.push('wrong biome');
    if (s.x < B.minX || s.x > B.maxX || s.z < B.minZ || s.z > B.maxZ) why.push('outside the map');
    if (M.isWater(s.x, s.z) || M.nearWater(s.x, s.z, 4) || M.groundHeight(s.x, s.z) < M.WATER_LEVEL + 0.6) why.push('not dry');
    if (SA.station.inFootprint(s.x, s.z, 8)) why.push('in the station');
    if (Math.hypot(s.x - sp.x, s.z - sp.z) < 16) why.push('too near the start');
    for (const o of solids) if (Math.hypot(o[0] - s.x, o[1] - s.z) < o[2]) why.push('on a solid ' + o.join(','));
    if (r.family.length !== 1 + spec.family.babies) why.push('family size ' + r.family.length);
    for (const f of r.family) {
      if (!Number.isFinite(f.x) || !Number.isFinite(f.z) || f.x < B.minX || f.x > B.maxX || f.z < B.minZ || f.z > B.maxZ) why.push('family outside the map');
      else if (M.isWater(f.x, f.z)) why.push('family in water');
      for (const o of solids) if (Math.hypot(o[0] - f.x, o[1] - f.z) < o[2]) why.push('family on a solid');
    }
    if (why.length) bad.push(seed + ': ' + why.join(', '));
  }
  assert.deepEqual(bad, [], 'failing seeds');
});

// AS-0611: the relaxed-gap and free-placement tails (same pattern as mission-pantry.js) so place never returns null.
function scatter(SA, spec, seed, count, rad) {
  const M = SA.map, B = M.BOUNDS, range = M.biomeRange(spec.biome || 'bosque'), rng = seededRng(seed), solids = [];
  for (let i = 0; i < count; i++) solids.push([range.lo + rng() * (range.hi - range.lo), B.minZ + rng() * (B.maxZ - B.minZ), rad * (0.5 + rng())]);
  return solids;
}

test('place: seeds that placed before AS-0611 place at identical coordinates (the 30-solid scatter of AS-0489, incl. seed 733592)', () => {
  const { SA } = setup();
  const spec = SA.data.get('missions', 'hogar').home, M = SA.map, B = M.BOUNDS, solidRng = seededRng(489), solids = [], range = M.biomeRange('bosque');
  for (let i = 0; i < 30; i++) solids.push([range.lo + solidRng() * (range.hi - range.lo), B.minZ + solidRng() * (B.maxZ - B.minZ), 0.6 + solidRng() * 2.4]);
  // Pins for the shipped map (BOUNDS-derived scatter above): the spots the code before AS-0611 gave for these seeds, re-captured when AS-0757 moved this test off the 224 x 72 baseline
  // (the early full-gap tail is unchanged by AS-0611, so a drift here means the first tries moved). Re-capture them whenever BOUNDS changes.
  const expected = { 733592: [-61.149, 13.218], 105218: [-15.058, -22.218], 314676: [-8.721, -25.462], 628863: [-51.822, 36.713] };
  for (const [seed, [x, z]] of Object.entries(expected)) {
    const r = SA.missionHome.place(spec, Number(seed), { solids });
    assert.ok(r, 'seed ' + seed);
    assert.equal(r.spot.x.toFixed(3), x.toFixed(3), 'seed ' + seed + ' x');
    assert.equal(r.spot.z.toFixed(3), z.toFixed(3), 'seed ' + seed + ' z');
  }
});

test('place: a dense solid scatter never returns null (the free tail ignores the solids, the relaxed tail shrinks the gap), and stays deterministic and on dry ground', () => {
  const { SA } = setup();
  const spec = SA.data.get('missions', 'hogar').home, M = SA.map, sp = SA.station.spawn();
  for (const [count, rad] of [[150, 4], [400, 6]]) {
    const solids = scatter(SA, spec, 611, count, rad);
    for (let n = 1; n <= 12; n++) {
      const seed = n * 104729 + 611, r = SA.missionHome.place(spec, seed, { solids });
      assert.ok(r, 'seed ' + seed + ' with ' + count + ' solids');
      assert.equal(M.biomeAt(r.spot.x), 'bosque');
      assert.equal(M.isWater(r.spot.x, r.spot.z), false);
      assert.ok(Math.hypot(r.spot.x - sp.x, r.spot.z - sp.z) >= 16, 'a walk from the station');
      assert.equal(r.family.length, 1 + spec.family.babies);
      assert.deepEqual(json(SA.missionHome.place(spec, seed, { solids })), json(r), 'deterministic');
    }
  }
});

test('place: a solid covering the whole forest falls through to the free tail; a small solid still keeps the early full gap', () => {
  const { SA } = setup();
  const spec = SA.data.get('missions', 'hogar').home, free = SA.missionHome.place(spec, 5, {});
  assert.ok(free);
  // A solid on top of every free-placement candidate is not possible to build here, so cover the whole bosque with one giant solid: only the free tail can place.
  const range = SA.map.biomeRange('bosque'), B = SA.map.BOUNDS;
  const giant = [[(range.lo + range.hi) / 2, (B.minZ + B.maxZ) / 2, 1000]];
  const r = SA.missionHome.place(spec, 5, { solids: giant });
  assert.ok(r, 'the free tail places even when every spot is inside a solid');
  assert.equal(SA.map.biomeAt(r.spot.x), 'bosque');
  assert.equal(SA.map.isWater(r.spot.x, r.spot.z), false);
  // A solid of radius 3 at the first (full-gap) spot is skipped by the full gap (r + 6) but would still be fine with the gap shrunk: the early tries are untouched.
  const near = SA.missionHome.place(spec, 5, { solids: [[free.spot.x, free.spot.z, 3]] });
  assert.ok(Math.hypot(near.spot.x - free.spot.x, near.spot.z - free.spot.z) >= 9, 'early tries still keep the full gap');
});

test('the whole mission: walk to the spot (goTo), then photograph the family with la cámara: sticker, stars, album, spoken words', () => {
  const ctx = startHogar(setup());
  const { SA, home, said, cheers, photos, missions } = ctx, s = home.current().spot;
  assert.deepEqual(json(home.target(step(ctx))), { x: s.x, z: s.z, role: 'place', id: 'hogar' });
  assert.deepEqual(json(ctx.rt.target()), { x: s.x, z: s.z, role: 'place', id: 'hogar' }, 'the compass points at the spot');
  frame(ctx, { x: s.x + 30, z: s.z, y: 0 });
  assert.equal(step(ctx).kind, 'goTo', 'far away does nothing');
  assert.equal(home.snap({ x: s.x, z: s.z }).status, 'none', 'too early for the photo');
  assert.equal(home.view().photo, false);
  frame(ctx, { x: s.x + 1, z: s.z + 1, y: s.y });
  assert.equal(step(ctx).kind, 'place', 'reaching the spot completes the goTo step');
  assert.ok(said.includes('thing:casa'), 'la casa is spoken at the spot');
  assert.equal(home.view().photo, false);
  buildAll(ctx);
  assert.equal(step(ctx).kind, 'photo');
  assert.equal(home.view().photo, true);
  assert.deepEqual(json(ctx.rt.target()), { x: s.x, z: s.z, role: 'place', id: 'hogar' }, 'the compass keeps pointing at the family');
  assert.equal(home.snap({ x: s.x, z: s.z }).status, 'nocamera');
  assert.equal(SA.inventory.equip('camara'), true);
  assert.equal(home.snap({ x: s.x + 40, z: s.z }).status, 'far');
  assert.equal(missions.active().id, 'hogar', 'a wrong try loses nothing');
  const stars = SA.save.get().stars || 0;
  const r = home.snap({ x: s.x, z: s.z + 3 });
  assert.equal(r.status, 'complete');
  assert.equal(r.id, 'hogar');
  assert.equal(r.firstTime, true);
  assert.deepEqual(photos, ['conejo']);
  assert.equal(missions.status('hogar'), 'done');
  assert.equal(missions.active(), null);
  assert.equal(cheers.length, 1);
  assert.ok(said.includes('thing:familia') && said.includes('sfx:shutter'));
  assert.equal(ctx.sticker.mission, 'hogar');
  assert.equal(ctx.sticker.badges[ctx.sticker.badges.length - 1].id, 'hogar-nuevo');
  assert.ok(Array.from(SA.save.get().badges).includes('hogar-nuevo'));
  assert.equal(ctx.log.count('home'), 1);
  assert.ok(ctx.tracked.some(([n]) => n === 'home.arrived') && ctx.tracked.some(([n]) => n === 'home.photo'));
  assert.ok((SA.save.get().stars || 0) >= stars + 2, 'the mission reward');
  assert.equal(home.snap({ x: s.x, z: s.z }).status, 'none', 'no second photo');
  home.sync();
  assert.equal(home.current(), null, 'the spot and the family are gone when the mission ends');
});

// AS-0417: the shutter rule. The rabbit family framed in range at the build spot completes the photo step with the sticker.
test('shutter: the family at the new home framed in range completes the photo', () => {
  const ctx = startHogar(setup());
  const { SA, home, missions } = ctx, s = home.current().spot;
  const pm = SA.photoMissions.create({ modules: [home] });
  assert.equal(pm.ids().length, 0, 'no subject before the home is built');
  frame(ctx, { x: s.x + 1, z: s.z + 1, y: s.y });
  buildAll(ctx);
  assert.equal(step(ctx).kind, 'photo');
  assert.equal(SA.inventory.equip('camara'), true);
  assert.ok(Array.from(pm.ids()).includes('conejo'));
  assert.equal(shutterShot(SA, pm, { back: 40 }).result.status, 'far');
  assert.equal(missions.active().id, 'hogar', 'too far loses nothing');
  assert.equal(shutterShot(SA, pm, { back: 3.5 }).result.status, 'hit');
  assert.equal(missions.active(), null, 'the mission is complete');
  assert.equal(ctx.cheers.length, 1);
  assert.equal(ctx.sticker.badges[ctx.sticker.badges.length - 1].id, 'hogar-nuevo');
});

test('a photo of some wild rabbit (or any animal) never finishes the photo step; only the family at the spot does', () => {
  const ctx = startHogar(setup());
  const s = ctx.home.current().spot;
  frame(ctx, { x: s.x, z: s.z, y: s.y });
  buildAll(ctx);
  assert.equal(step(ctx).kind, 'photo');
  assert.equal(ctx.rt.report({ type: 'photo', target: 'conejo' }).status, 'ignored');
  assert.equal(ctx.rt.report({ type: 'photo', target: 'conejito' }).status, 'ignored');
  assert.equal(step(ctx).kind, 'photo');
});

test('a replay is a fresh run, pays no second sticker or stars', () => {
  const ctx = startHogar(setup());
  const { SA, home, missions } = ctx;
  const s = home.current().spot;
  frame(ctx, { x: s.x, z: s.z, y: s.y });
  buildAll(ctx);
  SA.inventory.equip('camara');
  assert.equal(home.snap({ x: s.x, z: s.z }).status, 'complete');
  const stars = SA.save.get().stars || 0;
  assert.equal(missions.start('hogar').replay, true);
  home.sync();
  while (step(ctx).kind === 'collect') ctx.rt.report({ type: 'collected', item: step(ctx).item });
  const s2 = home.current().spot;
  assert.equal(s2.r > 0, true);
  frame(ctx, { x: s2.x, z: s2.z, y: s2.y });
  buildAll(ctx);
  SA.inventory.equip('camara');
  const r = home.snap({ x: s2.x, z: s2.z });
  assert.equal(r.status, 'complete');
  assert.equal(r.firstTime, false);
  assert.equal(SA.save.get().stars || 0, stars, 'no second reward');
  assert.equal(ctx.log.count('home'), 1, 'the rescue log keeps one row per mission');
  assert.equal(Array.from(SA.save.get().badges).filter((b) => b === 'hogar-nuevo').length, 1);
});
