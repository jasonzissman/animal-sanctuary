import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const plain = (o) => JSON.parse(JSON.stringify(o));
const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js',
  'game/data/vocab.js', 'game/data/clues.js', 'game/clues.js', 'game/save.js', 'game/round.js', 'game/data/foods.js',
  'game/data/items.js', 'game/inventory.js', 'game/hotbar.js', 'game/photo.js', 'game/photo-hint.js', 'game/data/actions.js', 'game/data/care.js',
  'game/care.js', 'game/scaffold.js', 'game/mission.js', 'game/data/missions.js', 'game/missions.js', 'game/focus.js', 'game/mission-pill.js',
  'game/ui/hotbar-view.js'];

function fakeStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
}
function setup() {
  const SA = loadGame(FILES, { localStorage: fakeStorage() });
  SA.save.load();
  return SA;
}
const SLOTS = [{ slot: 1, id: 'camara' }, { slot: 2, id: 'cepillo' }];

test('state: photo step, camera not equipped -> key hint and the camera slot highlighted', () => {
  const SA = setup();
  assert.deepEqual(plain(SA.photoHint.state({ stepKind: 'photo', equipped: null, slots: SLOTS })), { keyHint: '⏎ / tap', highlightSlot: 1 });
  assert.deepEqual(plain(SA.photoHint.state({ step: { kind: 'photo', at: 'mama' }, equipped: 'cepillo', slots: SLOTS })), { keyHint: '⏎ / tap', highlightSlot: 1 });
});

test('state: nothing once the camera is equipped, or on a non-photo step, or for the telescope sky photo', () => {
  const SA = setup();
  const off = { keyHint: null, highlightSlot: null };
  assert.deepEqual(plain(SA.photoHint.state({ stepKind: 'photo', equipped: 'camara', slots: SLOTS })), off);
  assert.deepEqual(plain(SA.photoHint.state({ stepKind: 'find', equipped: null, slots: SLOTS })), off);
  assert.deepEqual(plain(SA.photoHint.state({ step: { kind: 'photo', target: 'cielo' }, equipped: null, slots: SLOTS })), off);
  assert.deepEqual(plain(SA.photoHint.state()), off);
  assert.equal(SA.photoHint.state({ stepKind: 'photo', equipped: null, slots: [] }).highlightSlot, null, 'camera not on the bar: hint only');
});

test('current() follows the live mission step and the equipped item', () => {
  const SA = setup();
  assert.deepEqual(plain(SA.photoHint.current()), { keyHint: null, highlightSlot: null });
  SA.missions.start('mama');
  assert.equal(SA.photoHint.current().keyHint, null, 'step 1 is not a photo');
  SA.missions.advance(); SA.missions.advance();
  assert.deepEqual(plain(SA.photoHint.current()), { keyHint: '⏎ / tap', highlightSlot: 1 });
  SA.hotbar.pressKey('1');
  assert.deepEqual(plain(SA.photoHint.current()), { keyHint: null, highlightSlot: null });
  SA.hotbar.pressKey('0');
  assert.equal(SA.photoHint.current().highlightSlot, 1);
});

test('the mission pill shows the key hint on the photo step and clears it when the camera is equipped', () => {
  const SA = setup();
  SA.audio = { sfx() {}, say() {} };
  const hints = [];
  const view = { showStep() {}, setKeyHint: (h) => hints.push(h) };
  const pill = SA.missionPill.create({ view, audio: SA.audio });
  const frame = () => { SA.focus.update(); pill.update(); };
  SA.missions.start('mama');
  frame();
  assert.deepEqual(hints, [], 'no hint on a find step');
  SA.missions.advance(); SA.missions.advance();
  frame(); frame();
  assert.deepEqual(hints, ['⏎ / tap']);
  SA.hotbar.pressKey('1');
  frame();
  assert.deepEqual(hints, ['⏎ / tap', null]);
});

function fakeDoc() {
  const mk = () => ({ style: {}, attrs: {}, on: {}, children: [], animated: 0, setAttribute(k, v) { this.attrs[k] = v; },
    addEventListener(t, f) { this.on[t] = f; }, appendChild(c) { this.children.push(c); },
    removeChild(c) { this.children = this.children.filter((x) => x !== c); }, animate() { this.animated++; } });
  return { body: { appendChild() {} }, createElement: mk };
}

test('hotbar view: the camera slot glows (pulsing) until equipped; static under reduced motion', () => {
  const SA = setup();
  SA.missions.start('mama'); SA.missions.advance(); SA.missions.advance();
  const v = SA.hotbarView.create(fakeDoc());
  const [, cam, brush] = v.element.children;   // AS-0549: ✋ is the first slot
  assert.equal(cam.attrs['data-sa-highlight'], '1');
  assert.match(cam.style.cssText, /#2e9e5b/);
  assert.equal(cam.animated, 1);
  assert.equal(brush.attrs['data-sa-highlight'], undefined);
  cam.on.pointerdown({ preventDefault() {}, stopPropagation() {} });   // equip the camera
  assert.equal(v.element.children[1].attrs['data-sa-highlight'], undefined);
  assert.doesNotMatch(v.element.children[1].style.cssText, /#2e9e5b/);
  assert.match(v.element.children[1].style.cssText, /#ff9f1c/);
  // reduced motion: highlight stays, no animation
  const reduced = loadGame(FILES, { localStorage: fakeStorage(), matchMedia: () => ({ matches: true }) });
  reduced.save.load(); reduced.missions.start('mama'); reduced.missions.advance(); reduced.missions.advance();
  const rv = reduced.hotbarView.create(fakeDoc());
  assert.equal(rv.element.children[1].attrs['data-sa-highlight'], '1');
  assert.equal(rv.element.children[1].animated, 0);
});

test('current() keeps the camera slot glow through the clue round photo step (AS-0476) until equipped or the step ends', () => {
  const SA = loadGame([...FILES, 'game/mission-card.js', 'game/hint-stage.js', 'game/level-cue.js', 'game/ui/mission-flow.js', 'game/tool-hint.js'],
    { localStorage: fakeStorage() });
  SA.save.load();
  SA.audio = { sfx() {}, say() {} };
  const view = new Proxy({}, { get: () => () => {} });
  const mission = SA.mission.create({ rng: SA.clues.makeRng(5), level: 1 });
  const queue = [];
  const flow = SA.missionFlow.create({ mission, view, care: null, later: (fn) => queue.push(fn) });
  const off = { keyHint: null, highlightSlot: null };
  assert.deepEqual(plain(SA.photoHint.current()), off, 'no clue round yet');
  const m = flow.begin();
  assert.deepEqual(plain(SA.photoHint.current()), off, 'find step: no camera needed');
  flow.onPick({ animalId: m.answerIds[0], part: 'cuerpo' });
  queue.forEach((fn) => fn());   // the name is said: help tasks (none without a care flow) are skipped
  assert.equal(m.step, 'photo');
  assert.equal(SA.photoHint.current().highlightSlot, 1, 'photo step: camera slot glows');
  SA.toolHint.clear();   // the ~6 s toolHint is over: the glow stays
  assert.equal(SA.photoHint.current().highlightSlot, 1);
  SA.hotbar.pressKey('1');   // camera in hand
  assert.deepEqual(plain(SA.photoHint.current()), off);
  SA.hotbar.pressKey('0');
  assert.equal(SA.photoHint.current().highlightSlot, 1, 'put away again: glows again');
  flow.pause();   // the step ends
  assert.deepEqual(plain(SA.photoHint.current()), off);
});
