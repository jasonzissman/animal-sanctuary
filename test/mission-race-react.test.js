// AS-0362: Mission 10 polish: the rabbit's end-of-race reactions (game/mission-race-react.js, pure) and the pace machine's "hold" (lost) state. node:vm, no THREE, no DOM.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const SA = loadGame(['game/sa.js', 'game/data-registry.js', 'game/data/vocab.js', 'game/mission-race-pace.js', 'game/mission-race-react.js']);
const R = SA.raceReact, P = SA.racePace;
const json = (x) => JSON.parse(JSON.stringify(x));

test('choose / forState: the rabbit that wins celebrates, the one you beat is funny-sad, anything else does nothing', () => {
  assert.equal(R.choose('rabbit'), 'celebrate');
  assert.equal(R.choose('player'), 'sad');
  assert.equal(R.choose('?'), null);
  assert.equal(R.choose(undefined), null);
  assert.equal(R.forState('lost'), 'celebrate', 'the machine is "lost" when the rabbit got there first');
  assert.equal(R.forState('won'), 'sad');
  for (const s of ['countdown', 'running', null, undefined]) assert.equal(R.forState(s), null, String(s));
});

test('sfx and the retry line are real, speakable keys', () => {
  assert.equal(R.sfx('celebrate'), 'chime');
  assert.equal(R.sfx('sad'), 'boing');
  assert.equal(R.sfx('nope'), null);
  assert.equal(R.RETRY_SAY, 'phrase:otravez');
  assert.ok(SA.vocab.get(R.RETRY_SAY), 'has a voice');
  assert.equal(SA.vocab.get(R.RETRY_SAY).es.split(/\s+/).length <= 6, true);
});

test('celebrate: bouncing hops that never go underground, plus a twirl; sad: wobble that settles into a droop and squash, never mean', () => {
  let high = 0, spun = 0;
  for (let i = 0; i <= 60; i++) {
    const p = R.pose('celebrate', i / 20);
    assert.ok(p.dy >= 0, 'never below the ground');
    high = Math.max(high, p.dy); spun = Math.max(spun, p.spin);
  }
  assert.ok(high > 0.5 && spun > 5, 'it hops and twirls');
  let swing = 0;
  for (let i = 0; i <= 20; i++) swing = Math.max(swing, Math.abs(R.pose('sad', i / 20).rotZ));
  assert.ok(swing > 0.1, 'wobbles at first: ' + swing);
  const late = R.pose('sad', 10);
  assert.ok(Math.abs(late.rotZ) < 1e-9, 'the wobble has settled');
  assert.ok(late.rotX > 0.3 && late.sy < 0.9 && late.sy > 0.6, 'drooped and a bit squashed, not flattened');
  assert.equal(late.dy, 0);
  assert.deepEqual(json(R.pose(null, 3)), { dy: 0, spin: 0, rotX: 0, rotZ: 0, sy: 1 }, 'no reaction: a neutral pose');
  assert.deepEqual(json(R.pose('sad', -5)), json(R.pose('sad', 0)), 'a bad time is clamped');
  assert.equal(R.pose('sad', NaN).rotX, 0);
});

const line = (n) => Array.from({ length: n + 1 }, (_, i) => ({ x: 0, z: i * 10 }));
function toLoss(m, ctx) {
  m.tick(0, { atStart: true });
  m.tick(1.5, {});
  const ev = [], before = m.losses;
  for (let i = 0; i < 600 && m.losses === before; i++) m.tick(0.1, ctx || {}).forEach((e) => ev.push(e.type));
  return ev;
}

test('pace machine with hold: a rabbit win keeps the race "lost" (cheering beside the tree) until retry() or the player is back at the line', () => {
  const m = P.create({ points: line(5), pace: { speed: 10, stopFor: 2, beat: 0.5 }, hold: true });
  const ev = toLoss(m);
  assert.deepEqual(ev, ['eat', 'dash', 'lost']);
  assert.equal(m.state, 'lost');
  assert.equal(m.losses, 1);
  assert.equal(m.shown(), null);
  const pose = m.pose();
  assert.ok(pose.z < 50 && pose.z > 45, 'it stands a little short of the tree, not inside it: ' + pose.z);
  assert.deepEqual(json(m.tick(5, { atStart: false })), [], 'a lost race just waits (no second loss)');
  assert.equal(m.losses, 1);
  assert.equal(m.state, 'lost');
  assert.equal(m.tick(1, { atGoal: true }).length, 0, 'standing at the tree wins nothing');
  assert.equal(m.state, 'lost');
  assert.equal(m.retry(), true);
  assert.equal(m.state, 'countdown');
  assert.equal(m.waiting, true);
  assert.equal(m.retry(), false, 'only a lost race can be retried');
  // the other way out: walk back to the line
  toLoss(m);
  assert.equal(m.state, 'lost');
  m.tick(0.1, { atStart: true });
  assert.equal(m.state, 'countdown');
});

test('pace machine without hold still resets at once (the old behaviour)', () => {
  const m = P.create({ points: line(5), pace: { speed: 10, stopFor: 2, beat: 0.5 } });
  toLoss(m);
  assert.equal(m.state, 'countdown');
});
