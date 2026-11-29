import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

// AS-0384: in the dark, clues, mission rescues and encounters favour the awake night animals (data `nightWeight`);
// by day nothing changes and sleepers stay excluded. No animal id appears in engine code.
const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js',
  'game/data/vocab.js', 'game/data/clues.js', 'game/clues.js', 'game/save.js', 'game/daynight.js', 'game/sleep.js',
  'game/data/foods.js', 'game/data/items.js', 'game/data/actions.js', 'game/data/care.js', 'game/care.js', 'game/scaffold.js',
  'game/round.js', 'game/mission.js', 'game/data/missions.js', 'game/missions.js', 'game/focus.js', 'game/nearby-task.js',
  'game/data/needs.js', 'game/encounters.js'];
const NIGHT = ['buho', 'murcielago'];
const SEEDS = 400;
// Never-sleeping animals (easter-egg flagged clones of real ones) to stand beside the owl and bat in the dark.
const eggsOf = (SA, n) => SA.data.all('animals').filter((a) => !a.story && !a.easterEgg && NIGHT.indexOf(a.id) < 0).slice(0, n)
  .map((a) => ({ ...a, id: a.id + 'egg', easterEgg: true }));

function load(phase) {
  const SA = loadGame(FILES);
  SA.save.reset();
  const clock = SA.daynight.instance();
  const target = phase === 'night' ? 'night' : 'day';
  for (let i = 0; i < 80 && clock.phase() !== target; i++) clock.update(10);
  assert.equal(clock.phase(), target);
  return SA;
}

const real = (SA) => SA.data.all('animals').filter((a) => !a.story && !a.easterEgg);

test('weight(): the data constant applies only to an awake night animal in the dark', () => {
  const SA = load('day');
  const owl = SA.data.get('animals', 'buho'), rabbit = SA.data.get('animals', 'conejo');
  assert.ok(owl.nightWeight > 1 && owl.nightWeight === SA.data.get('animals', 'murcielago').nightWeight);
  assert.equal(SA.sleep.weight(owl, 'night'), owl.nightWeight);
  assert.equal(SA.sleep.weight('buho', 'dusk'), owl.nightWeight, 'ids work too');
  for (const ph of ['day', 'dawn']) assert.equal(SA.sleep.weight(owl, ph), 1, ph + ': the owl is asleep');
  for (const ph of ['day', 'dusk', 'night', 'dawn']) assert.equal(SA.sleep.weight(rabbit, ph), 1, 'day animals never get a boost');
  assert.equal(SA.sleep.weight(null, 'night'), 1);
  assert.equal(SA.sleep.weight({ id: 'x', active: 'night' }, 'night'), 1, 'no nightWeight in the data = 1');
  assert.throws(() => SA.data.register('animals', [{ ...owl, id: 'buhoz', nightWeight: 0.5 }]), /nightWeight/);
  assert.throws(() => SA.data.register('animals', [{ ...owl, id: 'buhoy', nightWeight: 'mucho' }]), /nightWeight/);
});

test('pickAt(): equal weights are exactly floor(r * n); bigger weights take a bigger slice', () => {
  const SA = load('day');
  for (const r of [0, 0.1, 0.25, 0.5, 0.74, 0.999]) {
    const a = SA.sleep.pickAt([1, 1, 1, 1], r);
    assert.equal(a.at, Math.floor(r * 4));
    assert.ok(Math.abs(a.frac - (r * 4 - a.at)) < 1e-9);
  }
  let hits = 0;
  for (let i = 0; i < 1000; i++) if (SA.sleep.pickAt([1, 4], (i + 0.5) / 1000).at === 1) hits++;
  assert.equal(hits, 800);
  assert.equal(SA.sleep.pickAt([1, 4], 1).at, 1, 'r = 1 stays in range');
});

function share(SA, make) {
  let night = 0, total = 0;
  for (let s = 1; s <= SEEDS; s++) {
    const r = make(s);
    if (!r) continue;
    total++;
    if (NIGHT.indexOf(r.answerId) >= 0) night++;
  }
  return night / total;
}

test('clues: at night the owl and bat are asked for far more often than a fair share; by day they never are', () => {
  const night = load('night');
  const list = real(night);
  const fair = NIGHT.length / list.length;
  const round = (SA) => (s) => SA.round.create({ rng: SA.clues.makeRng(s), now: () => 0, track: () => {}, level: 1, animals: list }).start();
  const boosted = share(night, round(night));
  const flat = loadGame(FILES); flat.save.reset();
  const base = share(flat, (s) => flat.round.create({ rng: flat.clues.makeRng(s), now: () => 0, track: () => {}, level: 1, animals: real(flat) }).start());
  assert.ok(boosted > base * 1.5, 'night ' + boosted + ' vs day ' + base + ' (fair ' + fair.toFixed(2) + ')');
  assert.equal(base < fair * 1.2, true);
});

test('clues and missions by day: sleeping night animals are excluded and the pick is unchanged by the weighting', () => {
  const SA = load('day');
  for (const make of [
    (s) => SA.round.create({ rng: SA.clues.makeRng(s), now: () => 0, track: () => {}, level: 1 }).start(),
    (s) => SA.mission.create({ rng: SA.clues.makeRng(s), now: () => 0, track: () => {}, level: 1 }).start()]) {
    for (let s = 1; s <= SEEDS; s++) {
      const r = make(s);
      for (const id of r.answerIds) assert.ok(NIGHT.indexOf(id) < 0, 'asleep by day: ' + id);
    }
  }
  // with weights all 1 the clue picker is exactly the old uniform pick
  const list = real(SA);
  const state = (weigh) => ({ animals: list, recent: [], types: ['partAdjective', 'trait'], level: 1, weigh });
  for (let s = 1; s <= 50; s++) {
    const a = SA.clues.pickClue(state(null), SA.clues.makeRng(s));
    const b = SA.clues.pickClue(state(() => 1), SA.clues.makeRng(s));
    assert.deepEqual(a, b);
  }
});

test('missions: at night the rescue animal is an awake night animal, favoured over the never-sleeping eggs', () => {
  const SA = load('night');
  const list = real(SA).filter((a) => NIGHT.indexOf(a.id) >= 0).concat(eggsOf(SA, 6));
  const fair = NIGHT.length / list.length;
  const s1 = share(SA, (s) => SA.mission.create({ rng: SA.clues.makeRng(s), now: () => 0, track: () => {}, level: 1, animals: list }).start());
  assert.ok(s1 > fair * 1.5, 'share ' + s1 + ' vs fair ' + fair.toFixed(2));
  for (let s = 1; s <= 60; s++) {   // with no list given, only awake animals are chosen
    const m = SA.mission.create({ rng: SA.clues.makeRng(s), now: () => 0, track: () => {}, level: 1 }).start();
    for (const id of m.answerIds) assert.ok(NIGHT.indexOf(id) >= 0, id);
  }
});

function firstNeed(SA, seed, list) {
  const enc = SA.encounters.create({ rng: SA.clues.makeRng(seed), now: () => 1000, focus: { allowsSmall: () => true } });
  enc.sync({ animals: list, excludeIds: [] });
  const t = enc.tasks();
  return t.length ? t[0].animalId : null;
}

test('encounters: at night the awake night animals get needs more often than the eggs; by day they get none', () => {
  const night = load('night');
  const list = night.data.all('animals').filter((a) => NIGHT.indexOf(a.id) >= 0).concat(eggsOf(night, 6));
  const fair = NIGHT.length / list.length;
  let hit = 0, total = 0;
  for (let s = 1; s <= SEEDS; s++) {
    const id = firstNeed(night, s, list);
    if (!id) continue;
    total++;
    if (NIGHT.indexOf(id) >= 0) hit++;
  }
  assert.ok(total > SEEDS / 2);
  assert.ok(hit / total > fair * 1.5, 'share ' + hit / total + ' vs fair ' + fair.toFixed(2));

  const day = load('day');
  const dayList = day.data.all('animals').filter((a) => NIGHT.indexOf(a.id) >= 0).concat(eggsOf(day, 6));
  for (let s = 1; s <= 100; s++) {
    const id = firstNeed(day, s, dayList);
    assert.ok(!id || NIGHT.indexOf(id) < 0, 'the sleeping owl and bat get no need by day');
  }
});
