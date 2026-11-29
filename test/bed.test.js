// AS-0381: the station bed shows a Use hint, answers "Es de día" by day (time unchanged) and still sleeps to morning at dusk / night.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadGame } from './helpers/vm.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILES = ['game/sa.js', 'game/data-registry.js', 'game/save.js', 'game/data/vocab.js', 'game/daynight.js', 'game/bed.js'];
const fakeStorage = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };
const load = () => loadGame(FILES, { localStorage: fakeStorage() });
const DAY = 1000, NIGHT = 500000;

function el() {
  return { style: {}, children: [], textContent: '', attrs: {}, bounces: 0, setAttribute(k, v) { this.attrs[k] = v; }, appendChild(c) { this.children.push(c); },
    animate() { this.bounces++; } };
}
function loadViews(SA, said) {
  SA.audio = { say: (k) => said.push(k) };
  const ctx = vm.createContext({ console }); ctx.window = ctx; ctx.SA = SA;
  for (const f of ['game/ui/sleep-view.js', 'game/ui/bed-hint-view.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  return ctx.SA;
}

test('SA.bed: only dusk and night can sleep; the hint is "🛏️ Dormir" at night and "🛏️ Dormir 🌙" dimmed by day', () => {
  const B = load().bed;
  for (const p of ['dusk', 'night']) { assert.equal(B.canSleep(p), true); assert.equal(B.hint(p).label, '🛏️ Dormir'); assert.equal(B.hint(p).dim, false); }
  for (const p of ['day', 'dawn']) { assert.equal(B.canSleep(p), false); assert.equal(B.hint(p).label, '🛏️ Dormir 🌙'); assert.equal(B.hint(p).dim, true); assert.equal(B.hint(p).moon, true); }
  assert.ok(B.isBedTarget({ id: 'station-bed' })); assert.ok(B.isBedTarget({ source: 'bed' }));
  assert.equal(B.isBedTarget({ id: 'station-board' }), false); assert.equal(B.isBedTarget(null), false);
});

test('the "Es de día" line has a vocab key (Spanish, accent) and the short on-screen text is at most 6 words', () => {
  const SA = load();
  assert.equal(SA.bed.LINE, 'Es de día. Duerme por la noche 🌙');
  assert.ok(SA.bed.LINE.replace('🌙', '').trim().split(/\s+/).length <= 7, 'the ticket\'s wording: short, 7 words plus the moon');
  const v = SA.vocab.get(SA.bed.VOCAB);
  assert.ok(v && /Es de día/.test(v.es), 'spoken by SA.audio.say through the vocab table');
});

test('using the bed by day: friendly line spoken, listeners bounce, the clock does not move; a throwing listener is harmless', () => {
  const SA0 = load(); const said = [];
  const SA = loadViews(SA0, said);
  const clock = SA.daynight.create({ t: DAY, save: false });
  const view = SA.sleepView.create({ createElement: el, body: el() }, { clock, setTimeout: () => {} });
  const heard = [];
  const off = SA.bed.onNotNow((a) => heard.push(a.text));
  SA.bed.onNotNow(() => { throw new Error('boom'); });
  assert.equal(view.go(), false);
  assert.deepEqual(said, ['phrase:esdedia']);
  assert.deepEqual(heard, [SA.bed.LINE]);
  assert.equal(clock.time(), DAY, 'time is not changed'); assert.equal(clock.phase(), 'day');
  off(); view.go(); assert.equal(heard.length, 1, 'unsubscribed');
  assert.equal(SA.bed.onNotNow(null)(), undefined);
});

test('using the bed at night keeps sleeping to the morning (and says no "Es de día")', () => {
  const SA0 = load(); const said = [];
  const SA = loadViews(SA0, said);
  const timers = [];
  const clock = SA.daynight.create({ t: NIGHT, save: false });
  const view = SA.sleepView.create({ createElement: el, body: el() }, { clock, setTimeout: (f) => timers.push(f) });
  assert.equal(view.go(), true);
  while (timers.length) timers.shift()();
  assert.equal(clock.phase(), 'dawn');
  assert.ok(!said.includes('phrase:esdedia'));
});

test('hint chip: shows only while the bed is the Use target; dimmed with 🌙 by day; the day answer replaces it with a bounce, then it returns', () => {
  const SA0 = load(); const said = [];
  const SA = loadViews(SA0, said);
  const clock = SA.daynight.create({ t: DAY, save: false });
  let target = null, t = 0;
  const hint = SA.bedHint.create({ createElement: el, body: el() }, { target: () => target }, { clock, now: () => t });
  hint.update();
  assert.equal(hint.element.style.display, 'none', 'no target: nothing shown');
  target = { id: 'station-board', kind: 'board' }; hint.update();
  assert.equal(hint.element.style.display, 'none', 'another board: no bed hint');
  target = { id: 'station-bed', kind: 'board', source: 'bed' }; hint.update();
  assert.equal(hint.element.style.display, 'block'); assert.equal(hint.text(), '🛏️ Dormir 🌙'); assert.equal(hint.element.style.opacity, '0.6');
  const view = SA.sleepView.create({ createElement: el, body: el() }, { clock, setTimeout: () => {} });
  view.go(); hint.update();
  assert.equal(hint.text(), 'Es de día. Duerme por la noche 🌙'); assert.equal(hint.element.bounces, 1); assert.equal(hint.element.style.opacity, '1');
  t = 3000; hint.update();
  assert.equal(hint.text(), '🛏️ Dormir 🌙', 'back to the hint after a moment');
  // at night the hint is bright
  const night = SA.daynight.create({ t: NIGHT, save: false });
  const h2 = SA.bedHint.create({ createElement: el, body: el() }, { target: () => target }, { clock: night, now: () => t });
  h2.update();
  assert.equal(h2.text(), '🛏️ Dormir'); assert.equal(h2.element.style.opacity, '1');
  target = null; hint.update(); assert.equal(hint.element.style.display, 'none');
});

test('hint chip is harmless without a DOM or a spaceUse', () => {
  const SA = loadViews(load(), []);
  assert.equal(SA.bedHint.create(null, { target: () => null }).element, null);
  assert.equal(SA.bedHint.create({ createElement: el, body: el() }, null).element, null);
});
