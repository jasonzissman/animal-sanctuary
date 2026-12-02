// AS-0660: part.tap (tap_accuracy_7d) counts only real body-part / animal choices, exactly once each.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js',
  'game/data/vocab.js', 'game/data/clues.js', 'game/clues.js', 'game/save.js', 'game/stats.js', 'game/round.js', 'game/data/foods.js',
  'game/data/items.js', 'game/data/actions.js', 'game/data/care.js', 'game/care.js', 'game/scaffold.js', 'game/mission.js',
  'game/mission-card.js', 'game/hint-stage.js', 'game/level-cue.js', 'game/photo.js', 'game/ui/care-flow.js', 'game/ui/mission-flow.js',
  'game/proofs.js', 'game/tool-hint.js'];

function setup() {
  const taps = [], events = [];
  const SA = loadGame(FILES, { SAT: { track: (type, f) => { if (type === 'part.tap') taps.push({ ...f }); } } });
  SA.save.reset();
  return { SA, taps, events, track: (type, f) => events.push({ type, ...f }) };
}
const tapsOf = (ev) => ev.filter((e) => e.type === 'part.tap');

test('care.tap: only the right tool reports; wrong tool and empty hands emit nothing, wrong part with the right tool is a real miss', () => {
  const { SA, track, events } = setup();
  const care = SA.care.create({ rng: SA.clues.makeRng(3), now: () => 1000, level: 1, track });
  const task = care.maybeStart('conejo', true, 'cepillar');
  const other = SA.data.get('animals', 'conejo').parts.map((p) => p.part).find((k) => k !== task.part);
  assert.equal(care.tap({ animalId: 'conejo', part: task.part }).reason, 'tool');                       // empty hands
  assert.equal(care.tap({ animalId: 'conejo', part: other, item: 'botella' }).reason, 'tool');          // wrong tool, wrong part
  assert.equal(care.tap({ animalId: 'conejo', part: task.part, item: 'camara' }).reason, 'tool');       // the camera
  assert.equal(tapsOf(events).length, 0, 'tool mismatches are not pick errors');
  assert.equal(care.current().misses, 3, 'the funny miss and round.complete.misses still count');
  assert.equal(care.tap({ animalId: 'conejo', part: other, item: 'cepillo' }).reason, 'part');
  assert.deepEqual(tapsOf(events).map((e) => [e.part, e.correct]), [[other, false]]);
  care.tap({ animalId: 'conejo', part: task.part, item: 'cepillo' });
  assert.deepEqual(tapsOf(events).map((e) => e.correct), [false, true], 'one event per real tap');
  assert.equal(care.tap({ animalId: 'otro', part: task.part, item: 'cepillo' }).status, 'ignored');
  assert.equal(tapsOf(events).length, 2, 'another animal or no task: nothing');
});

test('round.pick: empty hands and la cámara report once; a tool in hand reports nothing (and stats stay in step)', () => {
  const { SA, track, events } = setup();
  const game = SA.round.create({ rng: SA.clues.makeRng(7), now: () => 1000, level: 1, track });
  const r = game.start();
  const wrong = SA.data.all('animals').find((a) => !r.answerIds.includes(a.id)).id;
  assert.equal(game.pick({ animalId: wrong, part: 'cuerpo', item: 'cepillo' }).status, 'wrong');
  assert.equal(tapsOf(events).length, 0);
  game.pick({ animalId: wrong, part: 'cuerpo' });
  game.pick({ animalId: wrong, part: 'cuerpo', item: 'camara' });
  assert.deepEqual(tapsOf(events).map((e) => e.correct), [false, false]);
  game.pick({ animalId: r.answerId });
  assert.deepEqual(tapsOf(events).map((e) => e.correct), [false, false, true]);
  assert.equal(SA.stats.summary(SA.save.get()).taps, 3, 'SA.stats.recordTap saw exactly the reported taps');
});

function mission(SA) {
  const m = SA.mission.create({ rng: SA.clues.makeRng(5), now: () => 1000, level: 1 });
  const care = { active: () => false, offer: () => true, onPick: () => ({ status: 'care' }) };
  const view = new Proxy({}, { get: () => () => {} });
  const flow = SA.missionFlow.create({ mission: m, view, fx: { play() {} }, care, later: () => {} });
  return { m, flow };
}

test('mission-flow: find step reports hand/camera picks once, a tool in hand reports nothing', () => {
  const { SA, taps } = setup();
  const { flow } = mission(SA);
  const m = flow.begin();
  const wrong = SA.data.all('animals').find((a) => !m.answerIds.includes(a.id) && !a.easterEgg).id;
  flow.onPick({ animalId: wrong, part: 'cuerpo', item: 'cepillo' });
  flow.onPick({ animalId: wrong, part: 'cuerpo', item: 'fresa' });
  assert.equal(taps.length, 0, 'petting with a tool is not a choice');
  flow.onPick({ animalId: wrong, part: 'cuerpo' });
  flow.onPick({ animalId: wrong, part: 'cuerpo', item: 'camara' });
  flow.onPick({ animalId: m.answerIds[0], part: 'cuerpo' });
  assert.deepEqual(taps.map((t) => t.correct), [false, false, true]);
});

test('mission-flow: a photo before the help is done ("early") is not a wrong pick; a photo of another animal is', () => {
  const { SA, taps } = setup();
  const { flow, m: mis } = mission(SA);
  const m = flow.begin();
  const id = m.answerIds[0];
  flow.onPick({ animalId: id, part: 'cuerpo' });
  assert.equal(mis.current().step, 'help');
  taps.length = 0;
  flow.onPick({ animalId: id, part: 'cuerpo', item: 'camara' });
  assert.equal(taps.length, 0, 'early: right animal, help not done');
  const wrong = SA.data.all('animals').find((a) => !m.answerIds.includes(a.id) && !a.easterEgg).id;
  flow.onPick({ animalId: wrong, part: 'cuerpo', item: 'camara' });
  assert.equal(taps.length, 0, 'AS-0674: a shot of another animal while the help task is open answers nothing');
  mis.current().tasks.forEach((t) => mis.taskDone(t.id));
  assert.equal(mis.current().step, 'photo');
  flow.onPick({ animalId: wrong, part: 'cuerpo', item: 'camara' });
  assert.deepEqual(taps.map((t) => t.correct), [false], 'at the photo step a photo of another animal is a real wrong pick');
});

test('emitted part.tap events feed tap_accuracy_7d: tool taps and early photos are not in the denominator (AS-0674)', async () => {
  const { computeMetrics } = await import('../src/health.js');
  const { SA, taps } = setup();
  const { flow } = mission(SA);
  const m = flow.begin();
  const wrong = SA.data.all('animals').find((a) => !m.answerIds.includes(a.id) && !a.easterEgg).id;
  flow.onPick({ animalId: wrong, part: 'cuerpo', item: 'cepillo' });    // not a choice
  flow.onPick({ animalId: wrong, part: 'cuerpo' });                     // wrong guess
  flow.onPick({ animalId: m.answerIds[0], part: 'cuerpo' });            // right
  flow.onPick({ animalId: m.answerIds[0], part: 'cuerpo', item: 'camara' });   // early
  const now = new Date('2026-12-02T12:00:00Z');
  const events = taps.map((t) => ({ ts: now.toISOString(), type: 'part.tap', sid: 's', ...t }));
  assert.equal(events.length, 2);
  assert.equal(computeMetrics(events, now).tap_accuracy_7d, 0.5);
});
