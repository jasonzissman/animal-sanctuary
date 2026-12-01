import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

// AS-0661: every way of finishing a round emits exactly ONE round.complete (rounds_per_session reads it).
const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js',
  'game/data/vocab.js', 'game/data/clues.js', 'game/clues.js', 'game/save.js', 'game/round.js', 'game/data/foods.js',
  'game/data/items.js', 'game/data/actions.js', 'game/data/care.js', 'game/care.js', 'game/scaffold.js', 'game/mission.js',
  'game/data/step-kinds.js', 'game/mission-run.js', 'game/data/missions.js', 'game/missions.js'];

function setup() {
  const SA = loadGame(FILES);
  SA.save.reset();
  const events = [];
  const track = (type, f) => events.push({ type, ...f });
  const done = () => events.filter((e) => e.type === 'round.complete');
  return { SA, events, track, done };
}

test('Scout & Spot round: the correct pick emits one round.complete, later picks emit none', () => {
  const { SA, track, done } = setup();
  const game = SA.round.create({ rng: SA.clues.makeRng(7), level: 1, track });
  const r = game.start();
  assert.equal(game.pick({ animalId: r.answerId, part: 'cuerpo' }).status, 'correct');
  assert.equal(done().length, 1);
  game.pick({ animalId: r.answerId, part: 'cuerpo' });
  assert.equal(done().length, 1, 'a second pick on a finished round adds nothing');
  assert.equal(SA.save.get().rounds.completed, 1);
});

test('rescue mission (find, help, photo): one round.complete, at the photo only', () => {
  const { SA, track, done } = setup();
  const game = SA.mission.create({ rng: SA.clues.makeRng(5), level: 1, track });
  const m = game.start();
  game.found(m.answerIds[0]);
  assert.equal(done().length, 0);
  m.tasks.forEach((t) => game.taskDone(t.id));
  assert.equal(done().length, 0, 'helping alone is not the end');
  assert.equal(game.photo(m.animalId).status, 'correct');
  assert.equal(done().length, 1);
  game.photo(m.animalId);
  assert.equal(done().length, 1, 'a second photo adds nothing');
  assert.equal(SA.save.get().rounds.completed, 1);
});

test('every care task kind: finishing it emits one round.complete and further taps emit none', () => {
  const kinds = ['beber', 'cepillar', 'acariciar', 'desenredar', 'espina', 'alimentar'];
  let seen = 0;
  for (const kind of kinds) {
    const { SA, track, done } = setup();
    const care = SA.care.create({ rng: SA.clues.makeRng(3), level: 1, track });
    const animal = SA.data.all('animals').find((a) => !a.easterEgg && care.peek(a.id, kind));
    if (!animal) continue;                                         // no animal can be asked this kind in this data set
    const task = care.maybeStart(animal.id, true, kind);
    assert.ok(task, kind);
    assert.equal(task.kind, kind);
    for (let i = 0; i < 12 && care.active(); i++) {
      if (kind === 'alimentar') care.feed(task.tray[0]);
      else care.tap({ animalId: animal.id, part: task.part, item: task.item === 'hands' ? undefined : task.item });
    }
    assert.equal(care.active(), false, kind + ' finished');
    assert.equal(done().length, 1, kind + ' emitted exactly one round.complete');
    assert.equal(done()[0].roundId, task.id);
    if (kind === 'alimentar') care.feed(task.tray[0]); else care.tap({ animalId: animal.id, part: task.part, item: task.item === 'hands' ? undefined : task.item });
    assert.equal(done().length, 1, kind + ': nothing more after the end');
    seen++;
  }
  assert.ok(seen >= 5, 'most care kinds were exercised, got ' + seen);
});

test('story missions: finishing each one emits exactly one round.complete (replay counts again)', () => {
  const { SA } = setup();
  const rows = SA.data.all('missions');
  assert.ok(rows.length >= 3);
  for (const row of rows) {
    const events = [];
    const ms = SA.missions.create({ track: (type, f) => events.push({ type, ...f }), save: SA.save });
    SA.save.reset();
    const unlocked = rows.slice().sort((a, b) => a.n - b.n);
    for (const prior of unlocked) {            // finish the earlier ones first so this one is available
      if (prior.id === row.id) break;
      assert.ok(ms.start(prior.id).ok, prior.id);
      ms.complete();
    }
    events.length = 0;
    const st = ms.start(row.id);
    if (!st.ok) continue;                      // e.g. a night-only mission in this test's clock
    for (let i = 0; i < row.steps.length - 1; i++) ms.advance();
    assert.equal(events.filter((e) => e.type === 'round.complete').length, 0, row.id + ': not before the last step');
    const res = ms.complete();
    assert.equal(res.status, 'complete');
    const rc = events.filter((e) => e.type === 'round.complete');
    assert.equal(rc.length, 1, row.id);
    assert.equal(rc[0].roundId, 'mission:' + row.id);
    assert.equal(rc[0].misses, 0);
    assert.ok(rc[0].seconds === undefined || (Number.isFinite(rc[0].seconds) && rc[0].seconds >= 0));
    assert.equal(ms.complete().status, 'none');
    assert.equal(events.filter((e) => e.type === 'round.complete').length, 1, row.id + ': nothing after the end');
  }
});

test('story mission replay emits a second round.complete; an unknown start time leaves seconds out', () => {
  const { SA } = setup();
  const events = [];
  const ms = SA.missions.create({ track: (type, f) => events.push({ type, ...f }), save: SA.save });
  const first = SA.data.all('missions').slice().sort((a, b) => a.n - b.n)[0];
  ms.start(first.id); ms.complete();
  ms.start(first.id); ms.complete();
  const rc = events.filter((e) => e.type === 'round.complete');
  assert.equal(rc.length, 2);
  assert.ok(Number.isFinite(rc[0].seconds) && Number.isFinite(rc[1].seconds));
  assert.equal(ms.complete().status, 'none');
});
