import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

// AS-0542 (slice 3 of AS-0529): multi-tap care tasks show progress dots and cheer each good tap (pure SA.needHelp.progress + SA.careFlow).
const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js',
  'game/data/vocab.js', 'game/data/foods.js', 'game/data/clues.js', 'game/clues.js', 'game/save.js', 'game/audio.js', 'game/picking.js',
  'game/data/items.js', 'game/inventory.js', 'game/data/actions.js', 'game/data/care.js', 'game/care.js', 'game/icons.js',
  'game/data/needs.js', 'game/care-card.js', 'game/care-hud-slot.js', 'game/need-help.js', 'game/ui/care-flow.js'];

function setup(kind, animalId, useCard) {
  const SA = loadGame(FILES);
  SA.save.reset();
  const care = SA.care.create({ rng: SA.clues.makeRng(4), level: 1, track() {} });
  const calls = [];
  const rec = (name) => (...a) => calls.push([name, ...a]);
  const view = { showCare: rec('showCare'), celebrate: rec('celebrate'), confetti: rec('confetti'), toast: rec('toast'), cheer: rec('cheer') };
  const timers = [];
  let cardModel = null;
  const fx = { show() {}, scrub: (n) => { calls.push(['scrub', n]); return 1; }, sparkle: rec('sparkle'), hide() {}, free: rec('free') };
  const only = { ...care, maybeStart: (id) => care.maybeStart(id, true, kind) };
  const flow = SA.careFlow.create({ care: only, view, fx, audio: { say: rec('say'), sfx: rec('sfx') }, later: (fn, ms) => timers.push([fn, ms]), react() {},
    card: useCard ? (cardModel = SA.careCard.create({ setTimeout: () => 0, clearTimeout: () => {} })) : undefined });
  assert.equal(flow.offer(animalId), true);
  return { SA, flow, care, calls, timers, task: care.current(), card: cardModel };
}

const BIRD = 'tucan';

test('desenredar (3 tugs): one dot per tug; each good tug fills the next dot and cheers instead of repeating the instruction', () => {
  const t = setup('desenredar', BIRD);
  const P = t.SA.needHelp.progress;
  assert.equal(t.task.part, 'alas');
  assert.deepEqual([...P.dots(P.state())], [false, false, false]);
  assert.equal(P.state().cheer, null, 'before the first tug the help line shows');

  const tug = () => t.flow.onPick({ animalId: BIRD, part: 'alas' });
  assert.equal(tug().status, 'scrub');
  assert.deepEqual([...P.dots(P.state())], [true, false, false]);
  assert.equal(P.state().cheer.es, '¡Bien! ¡Otra vez!');
  assert.equal(t.calls.filter((c) => c[0] === 'cheer').length, 0, 'view.cheer (the old pill text swap) is no longer called');
  assert.deepEqual([t.SA.careHudSlot.shared.top().kind, t.SA.careHudSlot.shared.top().text], ['instruction', '¡Bien! ¡Otra vez!'], 'AS-0712: the cheer is the slot\'s instruction');
  assert.equal(t.SA.careCard.shared.state().text, '¡Bien! ¡Otra vez!', 'and the card shows it as its line');
  assert.ok(t.calls.some((c) => c[0] === 'say' && c[1] === 'phrase:bienotra'));

  assert.equal(tug().status, 'scrub');
  assert.deepEqual([...P.dots(P.state())], [true, true, false]);
  assert.equal(P.state().cheer.es, '¡Casi!', 'one tug left');
  assert.equal(P.state().cheer.last, true);
  for (let i = 0; i < 30 && t.timers.length; i++) t.timers.splice(0).forEach(([fn]) => fn());   // the instruction is a word sequence (AS-0649)
  assert.equal(t.calls.filter((c) => c[0] === 'say' && c[1] === t.task.words[0]).length, 1, 'the instruction was said once (at the offer), not repeated after a success');

  assert.equal(tug().status, 'done');
  assert.deepEqual([...P.dots(P.state())], [true, true, true]);
  assert.ok(t.calls.some((c) => c[0] === 'celebrate') && t.calls.some((c) => c[0] === 'confetti'), 'the last tap triggers the usual celebration');
  assert.equal(t.calls.filter((c) => c[0] === 'toast' && /Bien|Casi/.test(c[1])).length, 0, 'the cheers never become toasts beside the card');
  t.timers.forEach(([fn]) => fn());
  assert.equal(P.state(), null, 'dots go away when the task is put away');
});

test('a miss (wrong part or wrong tool) changes no dot and shows no cheer or "wrong" state', () => {
  const t = setup('desenredar', BIRD);
  const P = t.SA.needHelp.progress;
  t.flow.onPick({ animalId: BIRD, part: 'alas' });
  const before = JSON.stringify(P.state());
  const cheers = t.calls.filter((c) => c[0] === 'toast' && /Bien|Casi/.test(c[1])).length;
  assert.equal(t.flow.onPick({ animalId: BIRD, part: 'cabeza' }).status, 'wrong');
  assert.equal(t.flow.onPick({ animalId: BIRD, part: 'alas', item: 'cepillo' }).status, 'wrong');
  assert.equal(JSON.stringify(P.state()), before);
  assert.equal(t.calls.filter((c) => c[0] === 'toast' && /Bien|Casi/.test(c[1])).length, cheers);
  assert.equal(P.tap({ status: 'wrong', reason: 'part' }), null);
  assert.equal(P.tap(null), null);
  assert.equal(t.care.current().remaining, 2, 'the task itself did not move');
});

test('the rule is by task data: thorn tugs (2) and rubs fill dots; a single-tap drink or a feed task has none', () => {
  const thorn = setup('espina', 'conejo');
  const P = thorn.SA.needHelp.progress;
  assert.equal(P.state().total, 2);
  assert.equal(thorn.flow.onPick({ animalId: 'conejo', part: 'patas', item: 'pinzas' }).status, 'scrub');
  assert.equal(P.state().cheer.es, '¡Casi!', 'with 2 tugs the first one is already the "almost" cheer');
  assert.ok(thorn.calls.some((c) => c[0] === 'scrub'), 'the part is told to loosen/remove a bit');

  const pet = setup('acariciar', 'conejo');
  assert.equal(pet.SA.needHelp.progress.state().total, 3);
  pet.flow.onPick({ animalId: 'conejo', part: 'barriga' });
  assert.equal(pet.SA.needHelp.progress.state().filled, 1);

  for (const [kind, id] of [['beber', 'mono'], ['alimentar', 'conejo']]) {
    const t = setup(kind, id);
    assert.equal(t.SA.needHelp.progress.state(), null, kind + ' has no dots');
  }
});

test('a pet with no bit to remove still sparkles on the part; cancel clears the dots', () => {
  const t = setup('acariciar', 'conejo');
  t.flow.onPick({ animalId: 'conejo', part: 'barriga' });
  assert.ok(!t.calls.some((c) => c[0] === 'sparkle'), 'fx.scrub removed a bit (stub returns 1): no extra sparkle');
  const u = setup('acariciar', 'conejo');
  u.flow.onPick({ animalId: 'conejo', part: 'barriga' });
  const SA = u.SA;
  assert.ok(SA.needHelp.progress.state());
  assert.equal(u.flow.cancel(), true);
  assert.equal(SA.needHelp.progress.state(), null);
});

test('the cheer words exist with Spanish and English, short enough for the bubble', () => {
  const SA = loadGame(FILES);
  const v = SA.vocab.get('phrase:bienotra');
  assert.equal(v.es, '¡Bien! ¡Otra vez!');
  assert.ok(v.en);
  assert.equal(SA.vocab.get('phrase:casi').es, '¡Casi!');
  assert.equal(SA.needHelp.progress.start({ kind: 'desenredar', rubs: 1, animalId: 'x' }), null, 'a single tap has no dots');
  assert.deepEqual([...SA.needHelp.progress.dots(null)], []);
});

test('AS-0694: the card bar advances 1/rubs per right tap with a rising pop, wrong taps do not move it, the last step fills, flashes, then the card goes', () => {
  const t = setup('desenredar', BIRD, true);
  const st = () => t.card.state();
  assert.deepEqual([st().total, st().filled, st().goal], [3, 0, '🐦'], 'bar for 3 tugs, goal icon from the task data');
  const tug = () => t.flow.onPick({ animalId: BIRD, part: 'alas' });
  const pops = () => t.calls.filter((c) => c[0] === 'sfx' && c[1] === 'pop' && c[2] === 0.7).map((c) => c[3]);
  tug();
  assert.equal(st().filled, 1);
  t.flow.onPick({ animalId: BIRD, part: 'cabeza' });
  t.flow.onPick({ animalId: BIRD, part: 'alas', item: 'cepillo' });
  assert.equal(st().filled, 1, 'wrong taps do not move the bar');
  tug();
  assert.equal(st().filled, 2);
  const [p1, p2] = pops();
  assert.ok(p2 > p1, 'each step pops higher');
  assert.equal(tug().status, 'done');
  assert.equal(st().filled, 3, 'the last step fills to full');
  assert.equal(st().full, true);
  assert.ok(pops()[2] > p2);
  assert.ok(t.calls.some((c) => c[0] === 'celebrate'), 'the celebration runs');
  const flash = t.timers.find(([, ms]) => ms > 0 && ms < 1000);
  assert.ok(flash, 'the card stays up a moment so the full bar can flash');
  t.timers.forEach(([fn]) => fn());
  assert.equal(t.card.active(), false, 'then it goes away');
});

test('AS-0694: single-tap tasks show no bar; a feed task of several fills the bar per food given', () => {
  const drink = setup('beber', 'mono', true);
  assert.equal(drink.card.state().total, 0, 'a one-tap drink has no bar');
  const feed = setup('alimentar', 'conejo', true);
  const n = feed.task.count;
  assert.equal(feed.card.state().total, n > 1 ? n : 0);
  if (n > 1) {
    const food = feed.task.items[0].food;
    feed.flow.onFeed(food);
    assert.equal(feed.card.state().filled, 1);
  }
});
