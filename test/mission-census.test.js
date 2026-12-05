// AS-0341: Mission 7 (Censo de animales): the data row, the 'census' step kind, and SA.missionCensus (list on step start, fitting photos tick
// and speak the trait, a gentle reaction otherwise, the full list finishes the mission with its sticker, a replay draws a new list).
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';
import { seededRng } from './helpers/rng.js';

const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/plants.js', 'game/data/animals.js',
  'game/data/vocab.js', 'game/data/props.js', 'game/data/foods.js', 'game/data/items.js', 'game/save.js', 'game/album.js', 'game/photo.js',
  'game/data/step-kinds.js', 'game/mission-run.js', 'game/data/missions.js', 'game/missions.js', 'game/focus.js', 'game/data/badges.js', 'game/badges.js',
  'game/rescue-log.js', 'game/census.js', 'game/mission-census.js', 'game/mission-runtime.js', 'game/photo-frame.js', 'game/photo-shutter.js'];

function setup(seed = 7) {
  const SA = loadGame(FILES);
  SA.save.reset();
  const said = [], sfx = [], tracked = [], cheers = [], photos = [], misses = [], ticks = [];
  const missions = SA.missions.create({ rng: seededRng(37), track: (t, f) => tracked.push([t, f]) });
  const rt = SA.missionRuntime.create({ missions, spawn: null, celebrate: (r) => cheers.push(r), track: () => {} });
  const log = SA.rescueLog.create({});
  const rng = SA.census.makeRng(seed);
  const census = SA.missionCensus.create({ missions, audio: { say: (k) => said.push(k), sfx: (n) => sfx.push(n) }, report: (e) => rt.report(e),
    rescueLog: log, photo: { record: (id) => photos.push(id) }, rng, track: (t, f) => tracked.push([t, f]) });
  const out = { SA, missions, rt, census, log, said, sfx, tracked, cheers, photos, misses, ticks };
  census.onMiss = (m) => misses.push(m);
  census.onTick = (t) => ticks.push(t);
  census.onSticker = (e) => (out.sticker = e);
  return out;
}

function startCensus(ctx) {
  for (const id of ['mama', 'huevo', 'rio', 'fiesta', 'doctor', 'aguila']) { assert.equal(ctx.missions.start(id).ok, true); ctx.missions.complete(); }
  const r = ctx.missions.start('censo');
  assert.equal(r.ok, true, JSON.stringify(r));
  ctx.census.sync();
  return ctx;
}

const animals = (SA) => SA.data.all('animals').filter((a) => !a.story && !a.easterEgg);
const fitting = (SA, entry) => animals(SA).filter((a) => SA.census.matches(a, entry));
const misfit = (SA, list) => animals(SA).find((a) => !list.entries.some((e) => SA.census.matches(a, e)));

// Photograph distinct fitting animals until every entry is done; returns the last result.
function finishList(ctx) {
  let last = null;
  for (const e of ctx.census.view().list.entries) {
    for (const a of fitting(ctx.SA, e)) {
      if (last && last.status === 'done') break;
      last = ctx.census.photo(a.id);
    }
  }
  return last;
}

test('the Mission 7 row validates, follows Mission 6 and has a single short intro line', () => {
  const { SA, missions } = setup();
  const row = SA.data.get('missions', 'censo');
  assert.equal(row.n, 7);
  assert.equal(SA.data.all('missions').find((m) => m.n === 6).id, 'aguila');
  assert.ok(!Array.isArray(row.intro) && row.intro.es.split(/\s+/).length <= 4 && row.intro.icon);
  assert.equal(row.steps.map((s) => s.kind).join(), 'census');
  SA.missionRun.validate(row.steps);
  assert.equal(missions.status('censo'), 'locked');
  for (const id of ['mama', 'huevo', 'rio', 'fiesta', 'doctor']) { missions.start(id); missions.complete(); }
  assert.equal(missions.status('censo'), 'locked');
  missions.start('aguila'); missions.complete();
  assert.equal(missions.status('censo'), 'available');
  assert.ok(SA.data.get('badges', 'censo-completo'));
});

test('the census step only completes on its own event', () => {
  const { SA } = setup();
  const steps = SA.data.get('missions', 'censo').steps;
  const s0 = SA.missionRun.start(steps);
  assert.equal(SA.missionRun.step(s0, { type: 'photo', target: 'conejo' }).advanced, false);
  assert.equal(SA.missionRun.step(s0, { type: 'censused' }).done, true);
});

test('starting the step generates a list; with no census step running a photo does nothing', () => {
  const ctx = setup();
  assert.equal(ctx.census.view(), null);
  assert.equal(ctx.census.photo('conejo').status, 'none');
  startCensus(ctx);
  const v = ctx.census.view();
  assert.ok(v.list.entries.length >= 1 && v.progress.every((p) => !p.done));
  assert.equal(ctx.census.view().list, v.list, 'the list is stable while the step runs');
  assert.ok(ctx.tracked.some(([t]) => t === 'census.start'));
});

test('a fitting photo ticks its entry, speaks the trait word and plays a happy chime', () => {
  const ctx = setup();
  startCensus(ctx);
  const e = ctx.census.view().list.entries[0];
  const a = fitting(ctx.SA, e)[0];
  const r = ctx.census.photo(a.id);
  assert.ok(r.status === 'tick' || r.status === 'done');
  assert.equal(r.entry.value, e.value);
  assert.ok(ctx.said.includes(e.trait + ':' + e.value), ctx.said.join());
  assert.ok(ctx.SA.data.get('vocab', e.trait + ':' + e.value), 'the spoken key is real vocab');
  assert.ok(ctx.sfx.includes('chime'));
  assert.equal(ctx.photos.join(), a.id);
  assert.ok(ctx.census.view().progress[0].have >= 1);
  assert.equal(ctx.ticks.length, 1);
  assert.ok(ctx.tracked.some(([t]) => t === 'census.tick'));
});

test('a photo that fits nothing, or repeats a counted animal, is a gentle reaction and changes nothing', () => {
  const ctx = setup(3);
  startCensus(ctx);
  const list = ctx.census.view().list;
  const bad = misfit(ctx.SA, list);
  if (bad) {
    const r = ctx.census.photo(bad.id);
    assert.equal(r.status, 'miss');
    assert.ok(ctx.sfx.includes('boing'));
    assert.equal(ctx.misses.length, 1);
  }
  const before = JSON.stringify(ctx.census.view().progress);
  assert.equal(ctx.census.photo('no-such-animal').status, 'none');
  assert.equal(ctx.census.photo(undefined).status, 'none');
  assert.equal(JSON.stringify(ctx.census.view().progress), before);
  if (list.entries[0].n >= 2 || list.entries.length > 1) {
    const a = fitting(ctx.SA, list.entries[0])[0];
    ctx.census.photo(a.id);
    const again = ctx.census.photo(a.id);
    assert.equal(again.status, 'again');
    assert.ok(ctx.sfx.includes('pop'));
  }
  assert.equal(ctx.missions.active().id, 'censo', 'nothing ends or fails the mission');
});

test('finishing the list completes Mission 7, pays the reward once and awards the sticker', () => {
  const ctx = setup();
  startCensus(ctx);
  const stars = ctx.SA.save.get().stars || 0;
  const last = finishList(ctx);
  assert.equal(last.status, 'done');
  assert.equal(last.result.status, 'complete');
  assert.equal(ctx.missions.active(), null);
  assert.equal(ctx.missions.status('censo'), 'done');
  assert.equal(ctx.SA.save.get().stars, stars + 2);
  assert.equal(ctx.log.count('census'), 1);
  assert.ok(ctx.sticker.badges.map((b) => b.id).includes('censo-completo'));   // (the very first rescue also earns 'primer-rescate')
  assert.equal(ctx.sticker.mission, 'censo');
  assert.equal(ctx.cheers.length, 1);
  assert.ok(ctx.tracked.some(([t]) => t === 'census.done'));
  assert.equal(ctx.census.photo('conejo').status, 'none', 'no more census once finished');
});

test('replaying Mission 7 generates a new list and does not pay or re-award', () => {
  const ctx = setup();
  startCensus(ctx);
  const first = ctx.census.view().list.key;
  finishList(ctx);
  const stars = ctx.SA.save.get().stars;
  const r = ctx.missions.start('censo');
  assert.equal(r.replay, true);
  const second = ctx.census.view().list;
  assert.notEqual(second.key, first);
  assert.ok(ctx.census.view().progress.every((p) => p.have === 0), 'fresh progress');
  const last = finishList(ctx);
  assert.equal(last.result.status, 'complete');
  assert.equal(ctx.SA.save.get().stars, stars);
  assert.equal(ctx.log.count('census'), 1, 'the sticker is earned once');
  assert.equal(ctx.sticker.badges.length, 0, 'no new badge on the replay');
});

// AS-0417: one shutter photo ticks every listed animal that is in the frame, not only the nearest one.
test('shutter: one photo of two listed animals ticks both; one far away or off to the side does not tick', () => {
  const ctx = setup();
  startCensus(ctx);
  const { SA, census } = ctx;
  assert.equal(SA.photoShutter.census(ctx.missions), true, 'the census step is the many-animals photo');
  const list = census.view().list;
  // two animals that each tick something on a fresh list, plus a third that is only there to be too far away
  const sim = SA.census.newState(list), cands = animals(SA).filter((a) => list.entries.some((e) => SA.census.matches(a, e)));
  const a1 = cands.find((a) => SA.census.tick(sim, a));
  const a2 = cands.find((a) => a !== a1 && SA.census.tick(sim, a));
  const a3 = animals(SA).find((a) => a !== a1 && a !== a2);
  assert.ok(a1 && a2 && a3);
  // the camera at the origin looks along +z: a1 dead ahead, a2 beside it, a3 far beyond the photo range
  const cam = { position: { x: 0, y: 0.6, z: 0 }, forward: { x: 0, y: 0, z: 1 }, fov: 60, aspect: 16 / 9 };
  const world = [{ id: a2.id, position: { x: 1.5, y: 0.6, z: 4 } }, { id: a1.id, position: { x: 0, y: 0.6, z: 3 } }, { id: a3.id, position: { x: 0, y: 0.6, z: 60 } }];
  const emitted = [];
  const res = SA.photo.shoot({ many: true, record: () => {}, emit: (p) => { emitted.push(p.animalId); census.photo(p.animalId, { recorded: p.recorded === true }); } },
    SA.photo.subjects(cam, world));
  assert.equal(res.status, 'shot');
  assert.deepEqual(Array.from(emitted), [a1.id, a2.id], 'nearest the centre first, the far one is out of range');
  assert.deepEqual(Array.from(res.animalIds), [a1.id, a2.id]);
  assert.ok(ctx.ticks.length >= 2, 'both animals ticked');
  assert.deepEqual(Array.from(new Set(ctx.ticks.map((t) => t.animal))), [a1.id, a2.id]);
  assert.deepEqual(ctx.photos, [a2.id], 'the album keeps the centre animal through the shutter, the other through the census');
  const one = SA.photo.shoot({ record: () => {}, emit: (p) => emitted.push(p.animalId) }, SA.photo.subjects(cam, world));
  assert.deepEqual(Array.from(one.animalIds || []), [], 'without `many` only the nearest one is delivered');
});

test('the runtime asks the census piece to sync each frame (update hook)', () => {
  const ctx = setup();
  startCensus(ctx);
  assert.equal(ctx.census.update({ x: 0, z: 0 }).status, 'none');
});

// AS-0344: the list and its ticks survive a reload (a fresh page = fresh modules over the same localStorage).
function memoryStorage() {
  const m = {};
  return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: (k) => { delete m[k]; } };
}
function boot(ls, rngSeed) {
  const SA = loadGame(FILES, { localStorage: ls });
  const missions = SA.missions.create({ rng: seededRng(37), track: () => {} });
  const rt = SA.missionRuntime.create({ missions, spawn: null, celebrate: () => {}, track: () => {} });
  const census = SA.missionCensus.create({ missions, audio: { say: () => {}, sfx: () => {} }, report: (e) => rt.report(e), photo: { record: () => {} },
    rescueLog: SA.rescueLog.create({}), rng: SA.census.makeRng(rngSeed), track: () => {} });
  return { SA, missions, census };
}
function reachCensus(b) {
  for (const id of ['mama', 'huevo', 'rio', 'fiesta', 'doctor', 'aguila']) { b.missions.start(id); b.missions.complete(); }
  assert.equal(b.missions.start('censo').ok, true);
}
const sig = (v) => JSON.stringify(v.progress.map((p) => [p.entry.trait, p.entry.value, p.have, p.need]));

test('a reload mid-census restores the same list and the same ticks', () => {
  const ls = memoryStorage();
  const a = boot(ls, 11);
  reachCensus(a);
  const list = a.census.view().list;
  const first = fitting(a.SA, list.entries[0])[0];
  assert.equal(a.census.photo(first.id).status, 'tick');
  const before = sig(a.census.view());
  a.SA.save.flush();
  const b = boot(ls, 999);                       // another rng: a regenerated list would differ
  const v = b.census.view();
  assert.equal(v.list.key, list.key);
  assert.equal(v.list.es, list.es);
  assert.deepEqual(Array.from(v.list.vocabKeys), Array.from(list.vocabKeys));
  assert.equal(sig(v), before);
  assert.ok(v.progress.some((p) => p.have > 0), 'the tick is still there');
  assert.equal(b.census.photo(first.id).status, 'again', 'the same animal does not tick twice after the reload');
  // finishing from the restored run completes the mission, and the saved run is cleared
  let last = null;
  for (const e of b.census.view().list.entries) for (const an of fitting(b.SA, e)) if (!(last && last.status === 'done')) last = b.census.photo(an.id);
  assert.equal(last.status, 'done');
  b.census.update();
  assert.equal(b.SA.save.get().missions.census, undefined);
});

test('an old save without census data loads without errors and draws a fresh list', () => {
  const ls = memoryStorage();
  const a = boot(ls, 5);
  reachCensus(a);
  a.SA.save.flush();
  assert.equal(JSON.parse(ls.getItem('santuario_save_v1')).missions.census, undefined);
  const b = boot(ls, 5);
  const v = b.census.view();
  assert.ok(v && v.list.entries.length >= 2);
  assert.ok(v.progress.every((p) => p.have === 0));
});

test('a bad saved census (unknown value, wrong key, bad counts) is ignored and a fresh list is drawn', () => {
  const ls = memoryStorage();
  const a = boot(ls, 5);
  reachCensus(a);
  const act = a.missions.active();
  const put = (key, entries) => { a.SA.save.update({ missions: { census: { key, entries, ticked: [['nope']] } } }); a.SA.save.flush(); return boot(ls, 5).census.view(); };
  assert.ok(put(act.id + ':' + act.seed, [{ trait: 'color', value: 'plaid', n: 2 }]).list.entries.every((e) => e.value !== 'plaid'));
  const other = put('censo:1', [{ trait: 'color', value: 'gris', n: 2 }]);
  assert.ok(other.progress.every((p) => p.have === 0));
  assert.equal(a.SA.census.fromEntries([{ trait: 'size', value: 'grande', n: 9 }]), null);
  assert.equal(a.SA.census.fromEntries([]), null);
});

test('bogus or off-list animals in the saved ticks are dropped on restore', () => {
  const a = boot(memoryStorage(), 6);
  reachCensus(a);
  const list = a.census.view().list;
  const misfitAnimal = misfit(a.SA, list);
  const st = a.SA.census.restoreState(list, [['not-an-animal', misfitAnimal ? misfitAnimal.id : 'x'], 'junk']);
  assert.ok(a.SA.census.progress(st).every((p) => p.have === 0));
  assert.equal(a.SA.census.progress(a.SA.census.restoreState(list, null)).length, list.entries.length);
});

test('the run is restored with the in-memory fallback too (no localStorage)', () => {
  const a = boot(undefined, 3);
  reachCensus(a);
  assert.equal(a.SA.save.isPersistent(), false);
  const list = a.census.view().list;
  a.census.photo(fitting(a.SA, list.entries[0])[0].id);
  const census2 = a.SA.missionCensus.create({ missions: a.missions, audio: {}, photo: { record: () => {} }, rng: a.SA.census.makeRng(77), track: () => {} });
  const v = census2.view();                      // fresh module state over the page's own in-memory save
  assert.equal(v.list.key, list.key);
  assert.ok(v.progress.some((p) => p.have > 0));
});

test('leaving the census step (abandon) clears the saved run', () => {
  const a = boot(memoryStorage(), 4);
  reachCensus(a);
  a.census.view();
  assert.ok(a.SA.save.get().missions.census);
  a.missions.abandon();
  a.census.update();
  assert.equal(a.SA.save.get().missions.census, undefined);
});
