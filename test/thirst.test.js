import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

// AS-0456: the thirst need "sed" 💧, the "darbeber" bottle action, the "Héroe del agua" badge.
const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js',
  'game/data/vocab.js', 'game/data/foods.js', 'game/data/clues.js', 'game/clues.js', 'game/save.js', 'game/data/items.js',
  'game/data/actions.js', 'game/data/care.js', 'game/care.js', 'game/data/missions.js', 'game/missions.js', 'game/focus.js',
  'game/data/needs.js', 'game/encounters.js', 'game/ui/encounter-flow.js', 'game/album.js', 'game/data/badges.js', 'game/badges.js',
  'game/rescue-log.js'];
const WARM = ['desierto', 'selva'];

function setup(seed = 7) {
  const SA = loadGame(FILES);
  SA.save.reset();
  const events = [];
  const care = SA.care.create({ rng: SA.clues.makeRng(seed), level: 1, track: (type, f) => events.push({ type, ...f }) });
  return { SA, care, events };
}
const realAnimals = (SA) => SA.data.all('animals').filter((a) => !a.easterEgg && !a.story);

test('the sed need is data: 💧, the darbeber care task, tiene sed, warm/dry biomes only', () => {
  const { SA } = setup();
  const n = SA.data.get('needs', 'sed');
  assert.deepEqual([n.icon, n.care, n.part, n.word, [...n.biomes]], ['💧', 'darbeber', 'cabeza', 'drink', WARM]);
  assert.equal(SA.vocab.get(n.hint.m).es, 'tiene sed');
  assert.equal(SA.vocab.get('thing:agua').es, 'el agua');
  assert.throws(() => SA.data.register('needs', [{ ...n, id: 'otra', icon: '💧', biomes: ['luna'] }]), /biomes/);
});

test('thirsty animals show up in warm or dry biomes only, and a drink clears the need', () => {
  const animals = (SA) => realAnimals(SA);
  let seen = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const { SA } = setup(seed);
    const list = animals(SA);
    const enc = SA.encounters.create({ rng: SA.clues.makeRng(seed), now: () => 1000, focus: { allowsSmall: () => true } });
    enc.sync({ animals: list, excludeIds: [] });
    for (const t of enc.tasks()) {
      if (t.need.id !== 'sed') continue;
      seen += 1;
      const a = list.find((x) => x.id === t.animalId);
      assert.ok(WARM.includes(a.biome), a.id + ' lives in ' + a.biome);
      assert.ok(a.parts.some((p) => p.part === 'cabeza'));
      assert.equal(enc.hint(a.id).icon, '💧');
      assert.ok(/ tiene sed!$/.test(enc.hint(a.id).text));
      assert.equal(enc.resolve(a.id), true);
      assert.equal(enc.need(a.id), null, 'the drink clears the need');
    }
  }
  assert.ok(seen >= 3, 'thirst does appear now and then (' + seen + ')');
  // a forest or mountain-only crowd never gets thirsty
  const { SA } = setup();
  const cool = realAnimals(SA).filter((a) => !WARM.includes(a.biome));
  assert.ok(cool.length >= 4);
  for (let seed = 1; seed <= 40; seed++) {
    const enc = SA.encounters.create({ rng: SA.clues.makeRng(seed), now: () => 1000, focus: { allowsSmall: () => true } });
    enc.sync({ animals: cool, excludeIds: [] });
    assert.ok(enc.tasks().every((t) => t.need.id !== 'sed'));
  }
});

test('every need has its own icon, and 💧 means thirst only', () => {
  const { SA } = setup();
  const icons = SA.data.all('needs').map((n) => n.icon);
  assert.equal(new Set(icons).size, icons.length, icons.join(' '));
  assert.deepEqual([...SA.data.all('needs').filter((n) => n.icon === '💧').map((n) => n.id)], ['sed']);
});

test('darbeber: the bottle on la cabeza gives one drink, says ¡Qué rica el agua!, counts in the stats and telemetry', () => {
  const { SA, care, events } = setup();
  const a = SA.data.get('actions', 'darbeber');
  assert.deepEqual([a.item, [...a.parts], a.say], ['botella', ['cabeza'], 'phrase:quericaagua']);
  assert.equal(SA.vocab.get(a.say).es, '¡Qué rica el agua!');
  const camel = SA.data.get('animals', 'camello');
  const task = care.maybeStart(camel.id, true, 'beber');
  assert.ok(task);
  assert.deepEqual([task.kind, task.part, task.item, task.action, task.text], ['beber', 'cabeza', 'botella', 'darbeber', 'Dale agua a la cabeza']);
  // wrong tool, wrong part: a harmless miss
  assert.equal(care.tap({ animalId: camel.id, part: 'cabeza', item: 'cepillo' }).reason, 'tool');
  assert.equal(care.tap({ animalId: camel.id, part: 'patas', item: 'botella' }).reason, 'part');
  assert.equal(care.tap({ animalId: camel.id, part: 'cabeza' }).reason, 'tool', 'empty hands do not pour water');
  const stars = SA.save.get().stars, rounds = SA.save.get().rounds.completed;
  const done = care.tap({ animalId: camel.id, part: 'cabeza', item: 'botella' });
  assert.equal(done.status, 'done');
  assert.deepEqual([done.kind, done.say, done.sfx, done.reaction, done.misses], ['beber', 'phrase:quericaagua', 'splash', 'nod', 3]);
  assert.equal(SA.save.get().stars, stars + 1);
  assert.equal(SA.save.get().rounds.completed, rounds + 1);
  assert.equal(events.filter((e) => e.type === 'part.tap').length, 2, 'only the right-tool taps report: one wrong part, one right');
  assert.equal(events.filter((e) => e.type === 'part.tap' && e.correct).length, 1);
  assert.equal(events.filter((e) => e.type === 'round.complete').length, 1);
});

test('helping a thirsty animal logs a drink rescue and telemetry; five drinks earn Héroe del agua', () => {
  const { SA } = setup();
  const tracked = [];
  const enc = SA.encounters.create({ rng: () => 0, now: () => 1000, focus: { allowsSmall: () => true } });
  const camel = SA.data.get('animals', 'camello');
  // the scheduler is stubbed: the camel simply has the thirst need
  const care = { offer: () => true, active: () => false, replay() {}, cancel() {} };
  const log = SA.rescueLog.create({ track: () => {} });
  const flow = SA.encounterFlow.create({ encounters: enc, care, log, track: (t, f) => tracked.push([t, f]), audio: { say: (k, d) => d && d(), sfx() {} } });
  const sed = SA.data.get('needs', 'sed');
  enc.need = () => sed;
  enc.resolve = () => true;
  for (let i = 0; i < 5; i++) {
    assert.equal(SA.badges.earnedIds().includes('heroe-del-agua'), false, 'not before the fifth drink');
    assert.equal(flow.start(camel.id), true);
    assert.equal(flow.onCareDone({ animalId: camel.id }), true);
    assert.equal(SA.save.get().rescues.length, i + 1);
  }
  const rows = SA.save.get().rescues;
  assert.ok(rows.every((r) => r.need === 'drink' && r.biome === 'desierto'));
  assert.ok(tracked.some(([t, f]) => t === 'encounter.helped' && f.need === 'sed'));
  assert.ok(SA.badges.earnedIds().includes('heroe-del-agua'), 'earned after 5 drinks');
  const p = SA.badges.progress().find((b) => b.id === 'heroe-del-agua');
  assert.deepEqual([p.have, p.need, p.earned], [5, 5, true]);
  assert.equal(SA.data.get('badges', 'heroe-del-agua').icon, '💧');
  assert.equal(SA.data.get('badges', 'heroe-del-agua').es, 'Héroe del agua');
  assert.equal(SA.data.get('badges', 'heroe-del-barro'), null);
});

test('migration: the mud badge and mud rescues map to Héroe del agua', () => {
  const { SA } = setup();
  SA.save.update({ badges: ['heroe-del-barro'], rescues: Array.from({ length: 5 }, () => ({ kind: '', mission: '', animalId: 'rana', need: 'mud', biome: 'selva' })) });
  assert.deepEqual([...SA.save.get().badges], ['heroe-del-agua']);
  assert.ok(SA.save.get().rescues.every((r) => r.need === 'drink'));
  const p = SA.badges.progress().find((b) => b.id === 'heroe-del-agua');
  assert.deepEqual([p.have, p.earned], [5, true], 'old mud rescues count as drinks');
});
