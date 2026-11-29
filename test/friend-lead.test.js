import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

// AS-0385: the animal friend leads toward the story-mission compass target and the faint hint pointer's target.
const SA = loadGame(['game/sa.js', 'game/friend-lead.js']);

function rig({ target = null, hintTarget = null, hint = false, leading = false, accept = true } = {}) {
  const s = { target, hintTarget, hint, leading, calls: [] };
  s.runtime = { target: () => s.target, hintTarget: () => s.hintTarget };
  s.directions = { hint: () => s.hint };
  s.friend = { hint: (t) => { s.calls.push(t); return accept; }, leading: () => s.leading };
  s.lead = SA.friendLead.create({ friend: s.friend, runtime: s.runtime, directions: s.directions, getPlayer: () => s.player || { x: 0, z: 0 } });
  return s;
}

test('pick: the compass target wins; the hint target only while the faint pointer shows', () => {
  const o = rig({ target: { x: 5, z: 6, role: 'animal', id: 'x' }, hintTarget: { x: 1, z: 2 }, hint: true });
  assert.deepEqual({ ...SA.friendLead.pick(o) }, { x: 5, z: 6 });
  o.target = null;
  assert.deepEqual({ ...SA.friendLead.pick(o) }, { x: 1, z: 2 });
  o.hint = false;
  assert.equal(SA.friendLead.pick(o), null);
  o.target = { x: NaN, z: 1 };
  assert.equal(SA.friendLead.pick(o), null);
  assert.equal(SA.friendLead.pick({ runtime: { target() { throw new Error('boom'); } } }), null);
});

test('a story-mission compass target makes the friend run ahead, then repeat every 8 s', () => {
  const s = rig({ target: { x: 20, z: 0 } });
  assert.equal(s.lead.update(0.03), true);
  assert.deepEqual({ ...s.calls[0] }, { x: 20, z: 0 });
  assert.equal(s.lead.update(1), false);          // cooling down
  for (let i = 0; i < 7; i++) s.lead.update(1);
  assert.equal(s.calls.length, 2);                // 8 s later it leads again
});

test('the faint hint pointer makes the friend lead the same way', () => {
  const s = rig({ hintTarget: { x: -9, z: 4 }, hint: true });
  assert.equal(s.lead.update(0.03), true);
  assert.deepEqual({ ...s.calls[0] }, { x: -9, z: 4 });
});

test('a new target leads at once; no target resets so normal following resumes', () => {
  const s = rig({ target: { x: 20, z: 0 } });
  s.lead.update(0.03);
  s.target = { x: 0, z: 30 };
  assert.equal(s.lead.update(0.03), true);        // new step: no cooldown wait
  s.target = null;
  assert.equal(s.lead.update(0.03), false);
  assert.equal(s.calls.length, 2);                // nothing more asked while there is no target
  s.target = { x: 0, z: 30 };
  assert.equal(s.lead.update(0.03), true);        // target back: leads again immediately
});

test('it never interrupts a leading friend, a player already at the target, or a friend that declines', () => {
  const s = rig({ target: { x: 20, z: 0 }, leading: true });
  assert.equal(s.lead.update(0.03), false);
  assert.equal(s.calls.length, 0);
  s.leading = false; s.player = { x: 19, z: 1 };
  assert.equal(s.lead.update(0.03), false);
  s.player = { x: 0, z: 0 };
  const d = rig({ target: { x: 20, z: 0 }, accept: false });
  assert.equal(d.lead.update(0.03), false);
  assert.equal(d.calls.length, 1);
  assert.doesNotThrow(() => SA.friendLead.create({ runtime: null }).update(0.03));
});
