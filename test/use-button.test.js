import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const LOGIC = ['game/sa.js', 'game/icons.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js',
  'game/data/vocab.js', 'game/data/foods.js', 'game/data/items.js', 'game/hud.js', 'game/ui/hud-place.js', 'game/touch.js', 'game/ui/use-button.js'];

function fakeDoc() {
  const el = { style: {}, listeners: {}, attrs: {}, textContent: '',
    addEventListener(t, f) { this.listeners[t] = f; }, setAttribute(k, v) { this.attrs[k] = v; } };
  return { el, doc: { createElement: () => el, body: { appendChild() {} } } };
}

function setup({ coarse = false, target = null } = {}) {
  const SA = loadGame(LOGIC);
  let equipped = null;
  SA.inventory = { equipped: () => equipped };
  const used = [];
  const picking = { target: () => target, useTarget: () => used.push(1) };
  const winL = {};
  const win = { matchMedia: () => ({ matches: coarse }), addEventListener: (t, f) => { winL[t] = f; } };
  const { el, doc } = fakeDoc();
  const btn = SA.useButton.create(doc, picking, win);
  return { SA, btn, el, used, winL, setEquipped: id => { equipped = id; }, setTarget: t => { target = t; picking.target = () => target; } };
}

test('mouse-only players never see the use button', () => {
  const s = setup({ target: { animalId: 'conejo' } });
  s.btn.update();
  assert.equal(s.el.style.display, 'none');
});

test('on a touch screen it shows while a part is highlighted, with the equipped item icon', () => {
  const s = setup({ coarse: true });
  s.btn.update();
  assert.equal(s.el.style.display, 'none');
  s.setTarget({ animalId: 'conejo' });
  s.btn.update();
  assert.equal(s.el.style.display, 'block');
  assert.equal(s.el.textContent, '🤚');
  s.setEquipped('pinzas');
  s.btn.update();
  assert.ok(s.el.innerHTML.startsWith('<svg'), 'AS-0461: las pinzas show the drawn tweezers');
  s.el.listeners.pointerdown({ preventDefault() {}, stopPropagation() {} });
  assert.equal(s.used.length, 1);
});

test('its rect comes from SA.hud and covers no other HUD element', () => {
  const s = setup({ coarse: true });
  const L = s.SA.hudPlace.layout(), r = L.use;
  assert.deepEqual([s.el.style.left, s.el.style.top, s.el.style.width, s.el.style.height], [r.left + 'px', r.top + 'px', r.width + 'px', r.height + 'px']);
  for (const id of s.SA.hud.IDS) if (id !== 'use') assert.ok(!s.SA.hud.overlaps(r, L[id]), `use vs ${id}`);
});

test('the first touch enables the button on a non-coarse device', () => {
  const s = setup({ target: { animalId: 'x' } });
  s.winL.pointerdown({ pointerType: 'touch' });
  s.btn.update();
  assert.equal(s.el.style.display, 'block');
});

function setupUse(kind) {
  const SA = loadGame(LOGIC);
  SA.inventory = { equipped: () => 'pinzas' };
  let t = kind ? { kind } : null;
  const used = [], picked = [];
  const spaceUse = { target: () => t, use: () => used.push(t.kind) };
  const picking = { target: () => null, useTarget: () => picked.push(1) };
  const { el, doc } = fakeDoc();
  const win = { matchMedia: () => ({ matches: true }), addEventListener() {} };
  const btn = SA.useButton.create(doc, picking, win, spaceUse);
  return { btn, el, used, picked, set: k => { t = k ? { kind: k } : null; } };
}

test('AS-0261: with spaceUse the button shows for a part, tree, pickup and board, not with no target', () => {
  const s = setupUse(null);
  s.btn.update();
  assert.equal(s.el.style.display, 'none');
  for (const k of ['part', 'tree', 'pickup', 'board', 'npc']) {
    s.set(k); s.btn.update();
    assert.equal(s.el.style.display, 'block', k);
  }
  s.set(null); s.btn.update();
  assert.equal(s.el.style.display, 'none');
});

test('AS-0261: pressing it calls spaceUse.use() (same as E / Enter), never picking.useTarget', () => {
  const s = setupUse('tree');
  s.btn.update();
  s.el.listeners.pointerdown({ preventDefault() {}, stopPropagation() {} });
  s.set('pickup');
  s.el.listeners.pointerdown({ preventDefault() {}, stopPropagation() {} });
  assert.deepEqual(s.used, ['tree', 'pickup']);
  assert.equal(s.picked.length, 0);
});

test('AS-0261: the equipped tool icon shows for a part, 🤚 for a tree or pickup', () => {
  const s = setupUse('part');
  s.btn.update();
  assert.ok(s.el.innerHTML.startsWith('<svg'));
  s.set('tree'); s.btn.update();
  assert.equal(s.el.textContent, '🤚');
});

test('AS-0452: canAct is true for a target or an armed habitat item, false for neither', () => {
  const SA = loadGame(LOGIC);
  assert.equal(SA.useButton.canAct(null, false), false);
  assert.equal(SA.useButton.canAct({ kind: 'tree' }, false), true);
  assert.equal(SA.useButton.canAct(null, true), true);
});

test('AS-0452: with a habitat item armed the button shows with no target, presses use(), and hides when disarmed', () => {
  const SA = loadGame(LOGIC);
  SA.inventory = { equipped: () => 'pinzas' };
  let armed = false;
  const used = [];
  const spaceUse = { target: () => null, canBuild: () => armed, use: () => used.push('use') };
  const { el, doc } = fakeDoc();
  const win = { matchMedia: () => ({ matches: true }), addEventListener() {} };
  const btn = SA.useButton.create(doc, { target: () => null, useTarget() {} }, win, spaceUse);
  btn.update();
  assert.equal(el.style.display, 'none');
  armed = true; btn.update();
  assert.equal(el.style.display, 'block');
  assert.ok(el.innerHTML.startsWith('<svg'), 'shows the armed item icon, not the empty hand');
  el.listeners.pointerdown({ preventDefault() {}, stopPropagation() {} });
  assert.deepEqual(used, ['use']);
  armed = false; btn.update();
  assert.equal(el.style.display, 'none');
});

test('AS-0452: mouse players never see it even with an item armed', () => {
  const SA = loadGame(LOGIC);
  const { el, doc } = fakeDoc();
  const win = { matchMedia: () => ({ matches: false }), addEventListener() {} };
  const btn = SA.useButton.create(doc, { target: () => null, useTarget() {} }, win, { target: () => null, canBuild: () => true, use() {} });
  btn.update();
  assert.equal(el.style.display, 'none');
});

test('without a DOM or a picking object it is a harmless no-op', () => {
  const SA = loadGame(LOGIC);
  assert.equal(SA.useButton.create(null, {}, null).element, null);
  assert.equal(SA.useButton.create({ createElement() {}, body: {} }, null, null).element, null);
  assert.equal(SA.useButton.iconFor('nada'), '🤚');
});
