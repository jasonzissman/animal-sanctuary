import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

// AS-0712 (AS-0696 slice 3): during a care task the hotbar chip, the pickups toast, the reach cue and the encounter's help line never show beside the
// care card. They ask SA.careHudSlot (offer) and the progress cheer is an 'instruction' in it. Outside a task nothing changes.
const BASE = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js',
  'game/data/vocab.js', 'game/data/foods.js', 'game/data/props.js', 'game/data/items.js', 'game/save.js', 'game/inventory.js', 'game/hotbar.js',
  'game/care-hud-slot.js'];

const PICK = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js', 'game/data/vocab.js', 'game/data/foods.js',
  'game/data/items.js', 'game/map.js', 'game/save.js', 'game/perch.js', 'game/inventory.js', 'game/data/pickups.js', 'game/pickups.js', 'game/care-hud-slot.js'];
const vec = () => ({ x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; }, setScalar(s) { this.x = this.y = this.z = s; } });
const node = () => ({ children: [], position: vec(), rotation: vec(), scale: vec(), userData: {}, visible: true,
  add(c) { this.children.push(c); }, clone() { const c = node(); c.children = this.children.slice(); return c; } });
const geo = function () { return { dispose() {} }; };
const THREE = { Group: function () { return node(); }, Mesh: function (g, m) { return Object.assign(node(), { geometry: g, material: m }); },
  BoxGeometry: geo, CylinderGeometry: geo, SphereGeometry: geo, ConeGeometry: geo, OctahedronGeometry: geo,
  MeshLambertMaterial: function () { return {}; }, MeshBasicMaterial: function () { return {}; } };
const msgEl =(made) => made.filter((e) => e.attrs['data-sa-message'])[0];

function fakeStorage() { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; }
function fakeDoc() {
  const made = [];
  const mk = () => {
    const el = { style: {}, attrs: {}, on: {}, children: [], textContent: '', setAttribute(k, v) { this.attrs[k] = v; },
      addEventListener(t, f) { this.on[t] = f; }, appendChild(c) { this.children.push(c); }, removeChild() {} };
    made.push(el);
    return el;
  };
  return { made, doc: { body: { appendChild() {} }, createElement: mk, querySelectorAll: () => [] } };
}
// A care task is on: the title (the card) is always up in the slot.
function beginTask(SA) { const s = SA.careHudSlot.shared; s.begin(); s.post({ kind: 'title', channel: 'card', text: 'Tiene una espina' }); return s; }

test('slot.offer: true outside a task; during one only when nothing else is up, then posted as a toast', () => {
  const SA = loadGame(BASE);
  const slot = SA.careHudSlot.create({ now: () => 1000, setTimeout: () => 0, clearTimeout: () => {} });
  for (const ch of ['pickups', 'reach', 'hotbar']) assert.equal(slot.offer(ch, 'x'), true, 'off: ' + ch);
  assert.equal(slot.top(), null, 'off: nothing is posted');
  slot.begin();
  assert.equal(slot.offer('pickups', '🍓 la fresa', 1800), true, 'a free slot takes it');
  assert.equal(slot.shows('pickups'), true);
  slot.post({ kind: 'title', channel: 'card', text: 'Tiene una espina' });
  for (const ch of ['pickups', 'reach', 'hotbar']) { assert.equal(slot.offer(ch, 'x'), false, 'title up: ' + ch); assert.equal(slot.shows(ch), false); }
  assert.equal(slot.top().kind, 'title');
});

test('hotbar chip: the auto-equip at task start shows no chip beside the card; outside a task it still flashes', () => {
  const SA = loadGame([...BASE, 'game/icons.js', 'game/ui/hotbar-view.js'], { localStorage: fakeStorage() });
  SA.save.load();
  const { made, doc } = fakeDoc();
  const v = SA.hotbarView.create(doc);
  const chip = made[1];
  const tap = (i) => v.element.children[i].on.pointerdown({ preventDefault() {}, stopPropagation() {} });
  tap(4);                                                                  // outside a task: equip el cepillo
  assert.equal(chip.style.display, 'flex', 'unchanged outside a care task');
  SA.inventory.unequip(); v.update();
  beginTask(SA);
  SA.inventory.equip('pinzas'); v.update();                               // the task puts las pinzas in hand
  assert.equal(SA.inventory.equipped(), 'pinzas');
  assert.equal(chip.style.display, 'none', 'no chip beside the care card');
  tap(4);
  assert.equal(chip.style.display, 'none', 'a tap on a slot mid-task does not show it either');
});

test('pickups toast: a find during a care task is collected and spoken but its toast stays hidden', () => {
  const log = [];
  const { made, doc } = fakeDoc();
  const SA = loadGame([...PICK, 'game/data/hand-models.js',
    (sa) => { sa.audio = { sfx: (n) => log.push('sfx:' + n), say: (k) => log.push('say:' + k) }; }, 'game/render/hand-item.js', 'game/render/pickups.js'],
  { localStorage: fakeStorage(), addEventListener() {}, document: doc });
  SA.save.reset();
  const px = SA.render.createPickups(THREE, { getPlayer: () => player, trees: [], seed: 80, container: doc.body });
  const spots = px.world.list(), player = { x: 0, y: 0, z: 0 };
  const one = spots.find((s) => s.where === 'ground'), two = spots.filter((s) => s.where === 'ground')[1];
  Object.assign(player, { x: one.x, z: one.z }); px.update(0.1);          // outside a task: the toast shows
  const toast = msgEl(made);
  assert.equal(toast.style.display, 'flex');
  px.update(5); assert.equal(toast.style.display, 'none');
  beginTask(SA);
  Object.assign(player, { x: two.x, z: two.z }); px.update(0.1);
  assert.ok(log.some((l) => l === 'say:found:' + two.item), 'still collected and spoken');
  assert.equal(toast.style.display, 'none', 'no toast beside the card');
  SA.careHudSlot.shared.end();
});

test('pickups toast already up when a care task begins steps aside', () => {
  const { made, doc } = fakeDoc();
  const SA = loadGame([...PICK, 'game/data/hand-models.js',
    (sa) => { sa.audio = { sfx() {}, say() {} }; }, 'game/render/hand-item.js', 'game/render/pickups.js'], { localStorage: fakeStorage(), addEventListener() {}, document: doc });
  SA.save.reset();
  const player = { x: 0, y: 0, z: 0 };
  const px = SA.render.createPickups(THREE, { getPlayer: () => player, trees: [], seed: 80, container: doc.body });
  const s = px.world.list().find((p) => p.where === 'ground');
  Object.assign(player, { x: s.x, z: s.z }); px.update(0.1);
  const toast = msgEl(made);
  assert.equal(toast.style.display, 'flex');
  beginTask(SA);
  assert.equal(toast.style.display, 'none');
});

test('reach cue: "¡Acércate!" and the sleeping cue never show beside the care card; outside a task they do', () => {
  const spoke = [];
  const { made, doc } = fakeDoc();
  const SA = loadGame([...BASE, 'game/reach.js', (sa) => { sa.audio = { say: (k) => spoke.push(k), sfx() {} }; }, 'game/render/reach-cue.js'], { document: doc });
  const cue = SA.render.createReachCue({}, { container: doc.body });
  cue.show();
  const el = msgEl(made);
  assert.equal(el.style.display, 'flex', 'unchanged outside a task');
  cue.update(5); assert.equal(el.style.display, 'none');
  beginTask(SA);
  cue.show(); assert.equal(el.style.display, 'none', 'the reach nudge waits');
  cue.show({ icon: '🤫', es: '¡Shh! Está durmiendo' }); assert.equal(el.style.display, 'none', 'and so does a custom cue');
  SA.careHudSlot.shared.end();
  cue.show();
  assert.equal(el.style.display, 'flex');
  beginTask(SA);
  assert.equal(el.style.display, 'none', 'a cue already up steps aside when a task begins');
});

// The real care-flow + prompt view + care card: every message source during an active task leaves exactly one care message (the card).
const FLOW = [...BASE, 'game/data/clues.js', 'game/clues.js', 'game/audio.js', 'game/picking.js', 'game/tool-hint.js', 'game/data/actions.js',
  'game/data/care.js', 'game/data/needs.js', 'game/icons.js', 'game/care.js', 'game/care-card.js', 'game/need-help.js', 'game/ui/care-flow.js', 'game/thorn-paw.js', 'game/ui/prompt.js'];

test('care-flow: the cheer is a slot instruction; a prompt toast and the encounter help line wait behind it, never beside the card', () => {
  const SA = loadGame(FLOW, { setTimeout: () => 0, clearTimeout: () => {} });
  SA.save.reset();
  const { made, doc } = fakeDoc();
  const view = SA.prompt.createView(doc, {});
  const toastEl = made[6];
  const care = SA.care.create({ rng: SA.clues.makeRng(4), level: 1, track() {} });
  const flow = SA.careFlow.create({ care: { ...care, maybeStart: (id) => care.maybeStart(id, true, 'desenredar') }, view,
    fx: { show() {}, hide() {}, scrub: () => 1, sparkle() {}, free() {}, point() {} }, audio: { say() {}, sfx() {} }, later() {}, react() {},
    helpLine: () => ({ icon: '🍓', text: 'Dale comida', key: 'phrase:x' }) });
  assert.equal(flow.offer('tucan'), true);
  const slot = SA.careHudSlot.shared, card = SA.careCard.shared;
  assert.equal(slot.top().kind, 'title');
  flow.onPick({ animalId: 'tucan', part: 'alas' });
  assert.deepEqual([slot.top().kind, slot.top().channel, slot.top().text], ['instruction', 'card', '¡Bien! ¡Otra vez!'], 'the cheer is an instruction in the slot');
  assert.equal(card.state().text, '¡Bien! ¡Otra vez!', 'and it is the card line');
  // a toast waits; a prompt view toast posted mid-cheer never shows
  view.toast('☀️ ¡Buenos días!');
  assert.notEqual(toastEl.style.display, 'flex', 'no toast beside the card');
  // the encounter's wrong-item help line is an instruction in the same slot (not a bubble over the animal)
  flow.onPick({ animalId: 'tucan', part: 'alas', item: 'cepillo' });
  assert.equal(slot.top().kind, 'instruction');
  assert.match(slot.top().text, /Dale comida/);
  assert.match(card.state().text, /Dale comida/);
  assert.notEqual(toastEl.style.display, 'flex');
  flow.cancel();
});
