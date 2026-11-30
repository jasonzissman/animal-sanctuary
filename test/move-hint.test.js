import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadGame } from './helpers/vm.js';

const load = (extra = []) => loadGame(['game/sa.js', 'game/move-hint.js', ...extra]);
const P = (x, z) => ({ x, z });

test('visible at the start, and a walking key ends it for good', () => {
  const SA = load(), h = SA.moveHint.create();
  assert.equal(h.update(0.1, { pos: P(0, 0) }).visible, true);
  assert.equal(h.onKey({ key: 'x' }), false, 'a non-walking key does nothing');
  assert.equal(h.onKey({ key: 'w', ctrlKey: true }), false, 'a shortcut is not walking');
  assert.equal(h.visible(), true);
  for (const k of ['w', 'A', 's', 'D', 'ArrowUp', 'ArrowLeft']) assert.equal(SA.moveHint.isMoveKey(k), true, k);
  assert.equal(h.onKey({ key: 'ArrowRight' }), true);
  assert.equal(h.update(0.1, { pos: P(0, 0) }).visible, false);
  assert.equal(h.moved(), true);
  assert.equal(h.update(0.1, { pos: P(0, 0) }).visible, false, 'it never comes back');
});

test('the player moving (joystick, drag, any input) ends it; standing still or a tiny nudge does not', () => {
  const SA = load();
  let h = SA.moveHint.create();
  h.update(0.1, { pos: P(5, 5) });
  assert.equal(h.update(0.1, { pos: P(5.2, 5) }).visible, true, 'under 0.35 m is not walking');
  assert.equal(h.update(0.1, { pos: P(6, 5) }).visible, false);
  h = SA.moveHint.create();
  h.update(0.1, {});
  h.noteMove();
  assert.equal(h.visible(), false);
  h = SA.moveHint.create();
  assert.equal(h.update(0.1, { pos: P(NaN, 0) }).visible, true, 'a bad position is ignored');
});

test('the lit arrow cycles up, left, down, right and the hint gives up by itself after a minute', () => {
  const SA = load(), h = SA.moveHint.create({ maxSeconds: 5 });
  const seen = [];
  for (let i = 0; i < 8; i++) seen.push(h.update(0.5, {}).phase);
  assert.deepEqual(seen.slice(0, 4), [1, 2, 3, 0]);
  const r = h.update(1, {});
  assert.equal(r.visible, false, 'expired after maxSeconds');
  assert.equal(SA.moveHint.MAX_S, 60);
});

// --- view ---------------------------------------------------------------------------------------------------------------

function fakeDom() {
  const mk = () => ({ style: {}, children: [], attrs: {}, textContent: '',
    appendChild(c) { this.children.push(c); }, setAttribute(k, v) { this.attrs[k] = v; } });
  return { createElement: mk, body: mk() };
}
const texts = (n) => [n.textContent, ...n.children.flatMap(texts)];

function view(touch = false, matches = false) {
  const SA = load(['game/touch.js', 'game/ui/move-hint-view.js']);
  const keys = [];
  const win = { addEventListener: (t, f) => keys.push({ t, f }), matchMedia: (q) => ({ matches: /coarse/.test(q) ? touch : matches }) };
  const v = SA.moveHintView.create(fakeDom(), win, {});
  return { SA, v, press: (key) => keys.forEach((k) => k.t === 'keydown' && k.f({ key })) };
}
const display = (v) => v.element.style.display;

test('view: four arrow keys and a WASD tag show at the start and vanish after the first walking key', () => {
  const { v, press } = view();
  v.update(0.1, P(0, 0));
  assert.notEqual(display(v), 'none');
  const t = texts(v.element);
  ['▲', '◀', '▼', '▶', 'WASD'].forEach((x) => assert.ok(t.includes(x), x));
  press('q');
  v.update(0.1, P(0, 0));
  assert.notEqual(display(v), 'none', 'a non-walking key keeps it');
  press('ArrowUp');
  assert.equal(display(v), 'none');
  v.update(0.1, P(0, 0));
  assert.equal(display(v), 'none');
});

test('view: a touch device shows the finger instead of the WASD tag, and walking away hides it', () => {
  const { v } = view(true);
  v.update(0.1, P(0, 0));
  const box = v.element.children[0], grid = box.children[0], tag = box.children[1], finger = grid.children[4];
  assert.equal(finger.style.display, 'block');
  assert.equal(tag.style.display, 'none');
  assert.equal(finger.textContent, '👆');
  v.update(0.1, P(3, 0));
  assert.equal(display(v), 'none');
});

test('view: a mouse shows the keycaps, never the finger; the view has no words and is click-through', () => {
  const { v } = view(false);
  v.update(0.1, P(0, 0));
  assert.equal(v.element.children[0].children[0].children[4].style.display, 'none');
  assert.match(v.element.style.cssText, /pointer-events:none/);
});

test('wiring: no DOM is a no-op; the scripts are in index.html and the manifest, hint before main', () => {
  const SA = load(['game/ui/move-hint-view.js']);
  assert.equal(SA.moveHintView.create(null, null, {}).element, null);
  const html = fs.readFileSync('index.html', 'utf8'), man = fs.readFileSync('game/manifest.js', 'utf8'), main = fs.readFileSync('game/main.js', 'utf8');
  for (const src of [html, man]) assert.ok(src.indexOf('game/move-hint.js') > 0 && src.indexOf('game/move-hint.js') < src.indexOf('game/ui/move-hint-view.js'));
  assert.ok(main.includes('moveHint.update('));
});
