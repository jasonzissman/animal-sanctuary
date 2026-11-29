// AS-0360: Mission 10's big on-screen 3-2-1-¡Ya! countdown numerals: the pure beat -> numeral mapping (game/mission-race-pace.js) and the DOM view
// (game/ui/race-count-view.js, tested with a tiny fake document: no browser).
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const SA = loadGame(['game/sa.js', 'game/mission-race-pace.js', 'game/ui/race-count-view.js']);
const P = SA.racePace;
const pts = [{ x: 0, z: 0 }, { x: 0, z: 50 }];

test('numeral: each countdown beat maps to its big glyph, anything else to null', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(P.BEATS.map(P.numeral))), ['3', '2', '1', '¡Ya!']);
  for (const k of [null, undefined, '', 'number:4', 'phrase:lento', 'toString', '__proto__']) assert.equal(P.numeral(k), null, String(k));
});

test('the machine shows 3, 2, 1, ¡Ya! in step with the spoken beats, then hides when the race has started', () => {
  const m = P.create({ points: pts, pace: { beat: 1 } });
  assert.equal(m.shown(), null, 'nothing while waiting for the start line');
  m.tick(0.5, { atStart: false });
  assert.equal(m.shown(), null);
  const seen = [];
  const spoken = [];
  const step = (dt) => { m.tick(dt, { atStart: true }).forEach((e) => { if (e.type === 'beat') spoken.push(e.key); }); seen.push(m.shown()); };
  step(0.1);                         // "tres" is spoken the moment the countdown begins
  assert.equal(m.shown(), 'number:3');
  step(0.5); assert.equal(m.shown(), 'number:3');
  step(0.5); assert.equal(m.shown(), 'number:2');
  step(1);   assert.equal(m.shown(), 'number:1');
  step(1);   assert.equal(m.shown(), 'phrase:ya');
  assert.equal(m.state, 'running');
  assert.deepEqual(spoken, ['number:3', 'number:2', 'number:1', 'phrase:ya'], 'numerals change exactly when the words are spoken');
  step(P.YA_HOLD - 0.1); assert.equal(m.shown(), 'phrase:ya', '¡Ya! lingers a moment');
  step(0.2); assert.equal(m.shown(), null, 'hidden once the race is on');
});

test('the numeral hides when the race is won or restarted (the rabbit won), and the countdown waits hidden', () => {
  const won = P.create({ points: pts, pace: { beat: 0.3 } });
  for (let i = 0; i < 6; i++) won.tick(0.3, { atStart: true });
  assert.equal(won.state, 'running');
  won.tick(0.1, { atStart: true, atGoal: true });
  assert.equal(won.state, 'won');
  assert.equal(won.shown(), null);

  const lost = P.create({ points: pts, pace: { beat: 0.3, speed: 14, stopFor: 0 } });
  for (let i = 0; i < 6; i++) lost.tick(0.3, { atStart: true });
  assert.equal(lost.shown(), 'phrase:ya');
  lost.tick(5, { atStart: false });          // the rabbit gets there first
  assert.equal(lost.state, 'countdown');
  assert.equal(lost.shown(), null, 'hidden while it waits for the start line');
  lost.tick(0.1, { atStart: true });
  assert.equal(lost.shown(), 'number:3', 'and the numerals start again with the new countdown');
  lost.reset();
  assert.equal(lost.shown(), null);
});

// A minimal fake DOM.
function fakeDoc() {
  const mk = () => ({ style: {}, attrs: {}, textContent: '', kids: [], setAttribute(k, v) { this.attrs[k] = v; }, appendChild(c) { this.kids.push(c); } });
  const made = [];
  const doc = { createElement: () => { const e = mk(); made.push(e); return e; }, body: { appendChild() {} } };
  return { createElement: doc.createElement, body: doc.body, get el() { return made[0]; }, get num() { return made[1]; } };
}
const raceWith = (count, race = true) => ({ view: () => (race ? { race: { count } } : null) });

test('the view shows the big numeral while the countdown runs and hides when the race starts or the mission ends', () => {
  const doc = fakeDoc(), state = { v: raceWith(null) };
  const view = SA.raceCountView.create({ doc, race: { view: () => state.v.view() } });
  view.update(0.016);
  assert.match(doc.el.style.cssText, /display:none/, 'hidden until the countdown');
  assert.notEqual(doc.el.style.display, 'flex');
  assert.match(doc.el.style.cssText, /pointer-events:none/);
  assert.equal(doc.el.kids[0], doc.num);

  const glyphs = [];
  for (const k of P.BEATS) {
    state.v = raceWith(k);
    view.update(0.016);
    assert.equal(doc.el.style.display, 'flex');
    glyphs.push(doc.num.textContent);
    assert.equal(view.shown(), k);
  }
  assert.equal(glyphs.join(' '), '3 2 1 ¡Ya!');

  state.v = raceWith(null);                   // the race has started
  view.update(0.016);
  assert.equal(doc.el.style.display, 'none');
  assert.equal(view.shown(), null);

  state.v = raceWith('number:2');
  view.update(0.016);
  assert.equal(doc.el.style.display, 'flex');
  state.v = raceWith(null, false);          // abandoned: the mission (and its race) is gone
  view.update(0.016);
  assert.equal(doc.el.style.display, 'none');
  state.v = { view: () => { throw new Error('boom'); } };    // a broken source never breaks the loop
  view.update(0.016);
  assert.equal(doc.el.style.display, 'none');
});

test('the numeral pops in on each new beat and settles at full size; no DOM is a harmless no-op', () => {
  const doc = fakeDoc(), view = SA.raceCountView.create({ doc, race: raceWith('number:3') });
  view.update(0);
  assert.match(doc.num.style.transform, /scale\(0\.300\)/);
  view.update(1);
  assert.match(doc.num.style.transform, /scale\(1\.000\)/);
  assert.equal(SA.raceCountView.scaleAt(-1), 0.3);
  assert.ok(SA.raceCountView.scaleAt(0.21) > 1, 'a little overshoot mid-pop');
  const none = SA.raceCountView.create({});
  assert.equal(none.update(1), undefined);
  assert.equal(none.shown(), null);
});
