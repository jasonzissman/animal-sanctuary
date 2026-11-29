import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadGame } from './helpers/vm.js';

const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js',
  'game/data/vocab.js', 'game/data/clues.js', 'game/clues.js', 'game/save.js', 'game/data/foods.js', 'game/data/items.js',
  'game/data/actions.js', 'game/data/care.js', 'game/data/missions.js', 'game/missions.js', 'game/focus.js',
  'game/nearby-task.js', 'game/data/needs.js', 'game/encounters.js'];

function setup(seed = 7, focus) {
  const SA = loadGame(FILES);
  SA.save.reset();
  const clock = { t: 1000 };
  const allowed = { v: true };
  const enc = SA.encounters.create({ rng: SA.clues.makeRng(seed), now: () => clock.t,
    focus: focus || { allowsSmall: () => allowed.v } });
  const animals = SA.data.all('animals');
  return { SA, enc, clock, allowed, animals };
}

test('needs data: every need names a care task, parts and speakable hints that agree in gender', () => {
  const { SA, animals } = setup();
  const needs = SA.data.all('needs');
  assert.ok(needs.length >= 4);
  for (const n of needs) {
    assert.ok(n.icon);
    assert.ok(SA.data.get('careTasks', n.care));
  }
  assert.notEqual(SA.vocab.get('phrase:asustadom').es, SA.vocab.get('phrase:asustadaf').es);
  assert.ok(animals.length >= 8);
});

test('about 1 in 4 animals gets a need, never above MAX, never on excluded (mission) animals', () => {
  const { SA, enc, animals } = setup();
  const eight = animals.slice(0, 8);
  enc.sync({ animals: eight, excludeIds: [] });
  assert.equal(enc.tasks().length, 2);
  const many = Array.from({ length: 40 }, (_, i) => ({ ...animals[i % animals.length], id: animals[i % animals.length].id + i }));
  const big = setup(3);
  big.enc.sync({ animals: many, excludeIds: [] });
  assert.equal(big.enc.tasks().length, SA.encounters.MAX);

  for (let seed = 1; seed <= 20; seed++) {
    const s = setup(seed);
    const excluded = s.animals.slice(0, 3).map((a) => a.id);
    s.enc.sync({ animals: s.animals, excludeIds: excluded });
    for (const t of s.enc.tasks()) assert.ok(!excluded.includes(t.animalId));
    assert.ok(s.enc.tasks().length <= SA.encounters.MAX);
  }
});

test('2x map (AS-0283): needs spread over every biome, and each biome can have one on its own', () => {
  const { SA, animals } = setup();
  const biomes = [...new Set(animals.map((a) => a.biome))];
  assert.ok(biomes.length >= 4);
  assert.ok(SA.encounters.MAX >= biomes.length, 'room for one need per biome');
  assert.ok(SA.encounters.COOLDOWN_MS <= 20000, 'refills quickly on the bigger map');
  for (let seed = 1; seed <= 20; seed++) {
    const s = setup(seed);
    s.enc.sync({ animals, excludeIds: [] });
    const got = new Set(s.enc.tasks().map((t) => animals.find((a) => a.id === t.animalId).biome));
    for (const b of biomes) assert.ok(got.has(b), `seed ${seed}: a need in ${b}`);
  }
  for (const b of biomes) {
    const here = animals.filter((a) => a.biome === b);
    const s = setup(5);
    s.enc.sync({ animals: here.slice(0, 4), excludeIds: [] });
    assert.ok(s.enc.tasks().length >= 1, 'a need can occur in ' + b);
  }
});

test('tasks are shaped for SA.nearbyTask and the need is data (icon, care task, hint)', () => {
  const { SA, enc, animals } = setup();
  enc.sync({ animals, excludeIds: [] });
  const tasks = enc.tasks();
  assert.ok(tasks.length >= 1);
  for (const t of tasks) {
    assert.equal(t.kind, 'encounter');
    assert.equal(typeof t.id, 'string');
    assert.equal(enc.need(t.animalId), t.need);
    assert.ok(SA.data.get('careTasks', t.need.care));
    const h = enc.hint(t.animalId);
    assert.ok(h.text.startsWith('¡') && h.text.endsWith('!'));
    assert.equal(h.icon, t.need.icon);
    h.keys.forEach((k) => assert.ok(SA.vocab.get(k), k));
  }
  assert.equal(new Set(tasks.map((t) => t.id)).size, tasks.length);
  const nt = SA.nearbyTask.create({ focus: { allowsSmall: () => true } });
  const a = animals.find((x) => x.id === tasks[0].animalId);
  const shown = nt.update({ player: { x: 0, z: 0, heading: 0 }, animals: [{ id: a.id, x: 0, z: 3 }], tasks });
  assert.equal(shown.kind, 'encounter');
  assert.equal(shown.taskId, tasks[0].id);
});

test('needs only go to animals that can have them (wings, paws, diet) and hints agree in gender', () => {
  const { SA, animals } = setup();
  for (let seed = 1; seed <= 30; seed++) {
    const s = setup(seed);
    s.enc.sync({ animals, excludeIds: [] });
    for (const t of s.enc.tasks()) {
      const a = animals.find((x) => x.id === t.animalId);
      if (t.need.part) assert.ok(a.parts.some((p) => p.part === t.need.part), `${a.id} lacks ${t.need.part}`);
      if (t.need.eats) assert.ok(SA.data.all('foods').some((f) => f.diets.includes(a.traits.diet)));
      const h = s.enc.hint(a.id);
      assert.ok(h.keys[1] === t.need.hint[a.name.gender]);
    }
  }
  assert.equal(SA.data.get('needs', 'susto').hint.f, 'phrase:asustadaf');
  assert.equal(SA.data.get('needs', 'susto').hint.m, 'phrase:asustadom');
  assert.deepEqual([...SA.data.all('needs').map((n) => n.id)], ['hambre', 'espina', 'hoja', 'sed', 'susto'], 'thirst (AS-0456), no stuck-in-mud need (AS-0454)');
});

test('resolving removes the need; after the cooldown a new need appears on a different animal', () => {
  const { SA, enc, clock, animals } = setup();
  const four = animals.slice(0, 4);
  enc.sync({ animals: four, excludeIds: [] });
  assert.equal(enc.tasks().length, 1);
  const first = enc.tasks()[0].animalId;
  assert.equal(enc.resolve(first), true);
  assert.equal(enc.resolve(first), false, 'already fixed');
  assert.equal(enc.need(first), null);
  assert.equal(enc.tasks().length, 0);
  enc.sync({ animals: four, excludeIds: [] });
  assert.equal(enc.tasks().length, 0, 'still cooling down');
  clock.t += SA.encounters.COOLDOWN_MS - 1;
  enc.sync({ animals: four, excludeIds: [] });
  assert.equal(enc.tasks().length, 0);
  clock.t += 1;
  enc.sync({ animals: four, excludeIds: [] });
  assert.equal(enc.tasks().length, 1);
  assert.notEqual(enc.tasks()[0].animalId, first);
});

test('a need on an animal that becomes a mission animal or leaves play is dropped', () => {
  const { enc, animals } = setup();
  enc.sync({ animals, excludeIds: [] });
  const id = enc.tasks()[0].animalId;
  enc.sync({ animals, excludeIds: [id] });
  assert.equal(enc.need(id), null);
  assert.ok(!enc.tasks().some((t) => t.animalId === id));
  enc.sync({ animals: [], excludeIds: [] });
  assert.equal(enc.tasks().length, 0);
});

test('shouldCall is true at most once per 20 s per animal, and only for a needy animal', () => {
  const { SA, enc, clock, animals } = setup();
  enc.sync({ animals, excludeIds: [] });
  const id = enc.tasks()[0].animalId;
  assert.equal(enc.shouldCall('nobody', clock.t), false);
  assert.equal(enc.shouldCall(id, clock.t), true);
  assert.equal(enc.shouldCall(id, clock.t + 1), false);
  assert.equal(enc.shouldCall(id, clock.t + SA.encounters.CALL_GAP_MS - 1), false);
  assert.equal(enc.shouldCall(id, clock.t + SA.encounters.CALL_GAP_MS), true);
  assert.equal(enc.shouldCall(id, clock.t + SA.encounters.CALL_GAP_MS + 5), false);
  const other = enc.tasks().map((t) => t.animalId).find((x) => x !== id);
  if (other) assert.equal(enc.shouldCall(other, clock.t + 5), true, 'each animal has its own gap');
  clock.t += 50000;
  assert.equal(enc.shouldCall(id), true, 'defaults to the clock');
});

test('paused while focus disallows small tasks: no new needs, no calls; they come back after', () => {
  const { enc, allowed, animals } = setup();
  allowed.v = false;
  enc.sync({ animals, excludeIds: [] });
  assert.equal(enc.tasks().length, 0, 'no new needs during a mission');
  allowed.v = true;
  enc.sync({ animals, excludeIds: [] });
  const id = enc.tasks()[0].animalId;
  allowed.v = false;
  assert.equal(enc.shouldCall(id, 5), false);
  allowed.v = true;
  assert.equal(enc.shouldCall(id, 5), true, 'a refused call does not use up the gap');
});

test('the real SA.focus is used by default and reset clears everything', () => {
  const SA = loadGame(FILES);
  SA.save.reset();
  const enc = SA.encounters.create({ rng: SA.clues.makeRng(2), now: () => 0 });
  const animals = SA.data.all('animals');
  enc.sync({ animals, excludeIds: [] });
  assert.ok(enc.tasks().length >= 1);
  SA.missions.start(SA.missions.list()[0].id);
  assert.equal(enc.shouldCall(enc.tasks()[0].animalId, 0), false);
  enc.reset();
  assert.equal(enc.tasks().length, 0);
  assert.equal(enc.hint('nobody'), null);
});

test('encounters.js has no THREE/DOM and the page and manifest load it after nearby-task.js', () => {
  const src = fs.readFileSync('game/encounters.js', 'utf8');
  assert.ok(!/THREE\.|document\./.test(src));
  const html = fs.readFileSync('index.html', 'utf8');
  const at = (f) => html.indexOf(`game/${f}`);
  assert.ok(at('nearby-task.js') < at('data/needs.js') && at('data/needs.js') < at('encounters.js'));
  assert.ok(at('data/actions.js') < at('data/needs.js') && at('data/care.js') < at('data/needs.js'));
});

// AS-0287: a herd species is several instances; a need belongs to ONE of them.
const herd = (id, n) => Array.from({ length: n }, (_, i) => ({ id, instanceId: `${id}#${i}`, x: i * 60, z: 0 }));

test('AS-0287: a need is keyed by instanceId, so the rest of the herd is unaffected', () => {
  const { enc, animals } = setup(7);
  const species = animals.find((a) => !a.easterEgg);
  enc.sync({ animals: herd(species.id, 4), excludeIds: [] });
  const tasks = enc.tasks();
  assert.equal(tasks.length, 1, 'about one animal in four');
  const t = tasks[0];
  assert.equal(t.animalId, species.id);
  assert.match(t.instanceId, new RegExp(`^${species.id}#\\d$`));
  assert.ok(enc.need(t.instanceId));
  const others = herd(species.id, 4).map((h) => h.instanceId).filter((k) => k !== t.instanceId);
  for (const k of others) assert.equal(enc.need(k), null, k + ' has no need');
  assert.equal(enc.hint(others[0]), null);
  assert.equal(enc.shouldCall(others[0]), false);
  assert.equal(enc.resolve(others[0]), false, 'resolving a herd-mate does nothing');
  assert.equal(enc.tasks().length, 1);
  assert.equal(enc.resolve(t.instanceId), true);
  assert.equal(enc.tasks().length, 0);
});

test('AS-0287: a species id resolves to the needy instance nearest the player; a left or excluded instance drops its need', () => {
  const { animals } = setup(7);
  const species = animals.find((a) => !a.easterEgg);
  let found = null;
  for (let seed = 1; seed < 30 && !found; seed++) {
    const s = setup(seed);
    s.enc.sync({ animals: herd(species.id, 8), excludeIds: [] });
    if (s.enc.tasks().length >= 2) found = s;
  }
  assert.ok(found, 'a herd of 8 gets two needs');
  const e = found.enc, keys = e.tasks().map((t) => t.instanceId);
  const places = herd(species.id, 8);
  const at = (k) => places.find((p) => p.instanceId === k);
  e.sync({ animals: places, excludeIds: [], near: { x: at(keys[1]).x + 1, z: 0 } });
  assert.equal(e.keyFor(species.id), keys[1], 'the needy instance closest to the player');
  e.sync({ animals: places, excludeIds: [], near: { x: at(keys[0]).x - 1, z: 0 } });
  assert.equal(e.keyFor(species.id), keys[0]);
  assert.equal(e.keyFor(keys[1]), keys[1], 'an instance key passes through');
  assert.equal(e.keyFor('nobody'), null);
  e.sync({ animals: places.filter((p) => p.instanceId !== keys[0]), excludeIds: [] });
  assert.equal(e.need(keys[0]), null, 'the instance left play: its need is dropped');
  e.sync({ animals: places, excludeIds: [species.id] });
  assert.equal(e.tasks().length, 0, 'an excluded species has no needs on any instance');
});

test('AS-0287: with far and near instances, the gate shows the need only beside its own instance', () => {
  const { SA, enc, animals } = setup(7);
  const species = animals.find((a) => !a.easterEgg);
  const list = herd(species.id, 4);
  enc.sync({ animals: list, excludeIds: [] });
  const t = enc.tasks()[0];
  const mine = list.find((p) => p.instanceId === t.instanceId);
  const nt = SA.nearbyTask.create({ focus: { allowsSmall: () => true } });
  const walk = (x) => nt.update({ player: { x, z: 0, heading: 0 }, animals: list, tasks: enc.tasks() });
  const other = list.find((p) => p.instanceId !== t.instanceId);
  assert.equal(walk(other.x), null, 'standing by a herd-mate that has no need shows nothing');
  const r = walk(mine.x + 2);
  assert.equal(r.instanceId, t.instanceId);
  assert.equal(r.animalId, species.id);
});

test('AS-0480: a herd instance that is asleep gets no need and loses one it had; awake herd-mates still get needs', () => {
  const species = loadGame(FILES).data.all('animals').find((a) => !a.easterEgg);
  const mk = (seed) => {
    const SA = loadGame([...FILES, 'game/sleep.js']);
    SA.save.reset();
    return { SA, enc: SA.encounters.create({ rng: SA.clues.makeRng(seed), now: () => 1000, focus: { allowsSmall: () => true } }) };
  };
  const list = herd(species.id, 8);
  const keys = list.map((h) => h.instanceId);

  // 1. Half the herd is in bed: only the awake half can hold a need.
  let { SA, enc } = mk(3);
  assert.ok(SA.sleep && SA.sleep.asleep, 'SA.sleep is loaded');
  const awakeKeys = keys.slice(4), asleepKeys = keys.slice(0, 4);
  asleepKeys.forEach((k) => SA.sleep.set(k, true));
  enc.sync({ animals: list, excludeIds: [] });
  const held = enc.tasks().map((t) => t.instanceId);
  assert.ok(held.length > 0 && held.every((k) => awakeKeys.includes(k)), 'only awake instances get a need: ' + held);
  asleepKeys.forEach((k) => assert.equal(enc.need(k), null, k + ' is asleep: no need'));

  // 2. A need on an instance that then falls asleep is dropped; an awake herd-mate gets one instead.
  ({ SA, enc } = mk(5));
  enc.sync({ animals: list, excludeIds: [] });
  const first = enc.tasks();
  assert.ok(first.length >= 1);
  const sleeper = first[0].instanceId;
  SA.sleep.set(sleeper, true);
  enc.sync({ animals: list, excludeIds: [] });
  assert.equal(enc.need(sleeper), null, 'the sleeper lost its need');
  assert.ok(enc.tasks().length >= 1, 'an awake herd-mate has a need');
  assert.ok(enc.tasks().every((t) => t.animalId === species.id && !SA.sleep.asleep(t.instanceId)));

  // 3. When it wakes it is a candidate again.
  SA.sleep.set(sleeper, false);
  enc.sync({ animals: list, excludeIds: [] });
  assert.ok(enc.tasks().length >= 1);
});
