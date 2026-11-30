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

test('choose(): arrow when it shows, else the target glow, else the 🔊 replay, else none (AS-0625)', () => {
  const SA = load(), c = SA.idleNudge.choose;
  const tgt = { kind: 'clue', animalIds: ['a'] };
  assert.equal(c({ arrow: true, target: tgt, replay: true }), 'arrow');
  assert.equal(c({ arrow: false, target: tgt, replay: true }), 'highlight');
  assert.equal(c({ arrow: false, target: null, replay: true }), 'replay');
  assert.equal(c({ arrow: false, target: null, replay: false }), 'none');
  assert.equal(c(), 'none');
});

function rig(over = {}) {
  const SA = load(), calls = { hl: [], rp: [] }; let active = null;
  const d = SA.idleNudge.driver({
    target: () => over.target ?? null, canReplay: () => !!over.replay,
    highlight: (i) => { calls.hl.push(i); active = i; }, active: () => active,
    replay: (b) => calls.rp.push(b), ...over.opts });
  return { SA, d, calls, setActive: (v) => { active = v; } };
}

test('driver: a clue target lights the existing glow for the pulse only, then clears it', () => {
  const { d, calls } = rig({ target: { kind: 'clue', animalIds: ['x'], part: null } });
  assert.equal(d.update({ pulse: true, t: 0 }, false), 'highlight');
  d.update({ pulse: true, t: 1 }, false);
  assert.equal(calls.hl.length, 1, 'lit once per pulse');
  assert.deepEqual({ ...calls.hl[0] }, { kind: 'clue', level: 1, animalIds: ['x'], part: null });
  d.update({ pulse: false, t: 0 }, false);
  assert.equal(calls.hl[1], null, 'cleared when the pulse ends');
});

test('driver: no target -> beats the 🔊 replay pill with the beat size, then puts it back', () => {
  const { d, calls } = rig({ replay: true });
  assert.equal(d.update({ pulse: true, t: 0.5 }, false), 'replay');
  assert.ok(Math.abs(calls.rp[0] - 1) < 1e-9);
  d.update({ pulse: false, t: 0 }, false);
  assert.equal(calls.rp[calls.rp.length - 1], 0);
  assert.equal(calls.hl.length, 0);
});

test('driver: arrow showing leaves glow and pill alone; a stuck glow already on is not overridden or cleared', () => {
  let r = rig({ target: { kind: 'clue', animalIds: ['x'] }, replay: true });
  assert.equal(r.d.update({ pulse: true, t: 0 }, true), 'arrow');
  r.d.update({ pulse: false, t: 0 }, true);
  assert.deepEqual([r.calls.hl.length, r.calls.rp.length], [0, 0]);
  r = rig({ target: { kind: 'care', animalIds: ['x'], part: 'cola' }, replay: true });
  r.setActive({ kind: 'clue', level: 2 });
  assert.equal(r.d.update({ pulse: true, t: 0 }, false), 'none');
  r.d.update({ pulse: false, t: 0 }, false);
  assert.equal(r.calls.hl.length, 0);
});

test('driver: a throwing collaborator never breaks the frame', () => {
  const { d } = rig({ target: { kind: 'clue', animalIds: [] }, opts: { highlight: () => { throw new Error('x'); } } });
  assert.doesNotThrow(() => { d.update({ pulse: true, t: 0 }, false); d.update({ pulse: false }, false); d.update(null, false); });
});

test('context(): mission, step, ui_open, idle_seconds with safe defaults', () => {
  const SA = load(), c = SA.idleNudge.context;
  assert.deepEqual({ ...c({ id: 'm3', step: 2 }, true, 12.7) }, { mission: 'm3', step: 2, ui_open: true, idle_seconds: 12 });
  assert.deepEqual({ ...c(null, 0, NaN) }, { mission: null, step: null, ui_open: false, idle_seconds: 0 });
});
