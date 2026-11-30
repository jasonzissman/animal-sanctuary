import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const load = () => loadGame(['game/sa.js', 'game/idle-nudge.js']);
const run = (n, secs, st) => { let r; for (let i = 0; i < secs * 10; i++) r = n.update(0.1, st); return r; };

test('no pulse before ~20 s idle, then exactly one short pulse, then quiet', () => {
  const SA = load(), n = SA.idleNudge.create();
  assert.equal(run(n, 19).pulse, false);
  assert.equal(n.idleSeconds(), 19);
  assert.equal(run(n, 2).pulse, true, 'pulse starts after 20 s');
  assert.equal(n.pulsing(), true);
  run(n, 4);
  assert.equal(n.pulsing(), false, 'the one pulse is over');
  assert.equal(run(n, 60).pulse, false, 'never repeats without input');
});

test('any input stops the pulse at once and re-arms the idle clock', () => {
  const SA = load(), n = SA.idleNudge.create();
  run(n, 21);
  assert.equal(n.pulsing(), true);
  n.input();
  assert.equal(n.pulsing(), false);
  assert.equal(n.idleSeconds(), 0);
  assert.equal(run(n, 10).pulse, false);
  assert.equal(run(n, 11).pulse, true, 'a new idle stretch pulses once more');
});

test('walking counts as input; standing still does not', () => {
  const SA = load(), n = SA.idleNudge.create();
  let x = 0;
  for (let i = 0; i < 400; i++) n.update(0.1, { pos: { x: (x += 0.2), z: 0 } });
  assert.equal(n.idleSeconds(), 0);
  assert.equal(run(n, 21, { pos: { x, z: 0 } }).pulse, true);
});

test('an open board or card holds the nudge; closing it restarts the idle clock', () => {
  const SA = load(), n = SA.idleNudge.create();
  run(n, 30, { busy: true });
  assert.equal(n.pulsing(), false);
  assert.equal(run(n, 5, { busy: false }).pulse, false, 'closing is input: no instant pulse');
  assert.equal(run(n, 16, { busy: false }).pulse, true);
});

test('junk dt / positions never throw; options can shorten the wait', () => {
  const SA = load(), n = SA.idleNudge.create({ after: 1 });
  assert.doesNotThrow(() => { n.update(NaN, { pos: { x: NaN, z: 'a' } }); n.update(-5); n.update(undefined, null); });
  assert.equal(run(n, 2).pulse, true);
});

test('beat is 0..1, three beats, then 0', () => {
  const SA = load(), b = SA.idleNudge.beat;
  assert.equal(b(-1), 0);
  assert.equal(b(SA.idleNudge.PULSE_S), 0);
  assert.ok(Math.abs(b(0.5) - 1) < 1e-9);
  assert.ok(Math.abs(b(2.5) - 1) < 1e-9);
});

test('context(): mission, step, ui_open, idle_seconds with safe defaults', () => {
  const SA = load(), c = SA.idleNudge.context;
  assert.deepEqual({ ...c({ id: 'm3', step: 2 }, true, 12.7) }, { mission: 'm3', step: 2, ui_open: true, idle_seconds: 12 });
  assert.deepEqual({ ...c(null, 0, NaN) }, { mission: null, step: null, ui_open: false, idle_seconds: 0 });
});
