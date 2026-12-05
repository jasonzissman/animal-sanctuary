import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

// AS-0710: one care-message slot. Priority: instruction > title > toast; a newer message of the same priority replaces the older.
const SLOT_FILES = ['game/sa.js', 'game/care-hud-slot.js'];
const FLOW_FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js',
  'game/data/vocab.js', 'game/data/foods.js', 'game/data/props.js', 'game/data/clues.js', 'game/clues.js', 'game/save.js', 'game/audio.js', 'game/picking.js',
  'game/data/items.js', 'game/inventory.js', 'game/hotbar.js', 'game/tool-hint.js', 'game/data/actions.js', 'game/data/care.js', 'game/care.js',
  'game/care-hud-slot.js', 'game/ui/care-flow.js', 'game/thorn-paw.js', 'game/ui/prompt.js'];

function clockSlot(SA) {
  const clock = { t: 1000 };
  const slot = SA.careHudSlot.create({ now: () => clock.t, setTimeout: () => 0, clearTimeout: () => {} });
  const advance = (ms) => { clock.t += ms; slot.tick(); };
  return { slot, advance };
}

test('the slot is off outside a care task: everything may show, nothing is posted', () => {
  const { slot } = clockSlot(loadGame(SLOT_FILES));
  assert.equal(slot.active(), false);
  assert.equal(slot.post({ kind: 'toast', channel: 'toast', text: 'hola' }), null);
  assert.equal(slot.top(), null);
  for (const ch of ['card', 'chip', 'toast']) assert.equal(slot.shows(ch), true, ch);
});

test('priority: instruction > title > toast; only the top message shows', () => {
  const { slot } = clockSlot(loadGame(SLOT_FILES));
  slot.begin();
  assert.equal(slot.top(), null);
  slot.post({ kind: 'toast', channel: 'toast', text: 'gracias' });
  assert.equal(slot.top().text, 'gracias');
  slot.post({ kind: 'title', channel: 'card', text: 'Tiene una espina' });
  assert.equal(slot.top().kind, 'title', 'title beats toast');
  slot.post({ kind: 'instruction', channel: 'toast', text: 'Usa las pinzas' });
  assert.equal(slot.top().kind, 'instruction', 'instruction beats title');
  assert.deepEqual(['card', 'chip', 'toast'].filter((c) => slot.shows(c)), ['toast']);
  slot.release('instruction');
  assert.equal(slot.top().kind, 'title', 'the title comes back when the instruction ends');
  slot.release('title');
  assert.equal(slot.top().kind, 'toast', 'then the waiting toast');
});

test('a newer message of the same priority replaces the older one instead of stacking', () => {
  const { slot } = clockSlot(loadGame(SLOT_FILES));
  slot.begin();
  slot.post({ kind: 'instruction', channel: 'toast', text: 'Usa las pinzas' });
  slot.post({ kind: 'instruction', channel: 'chip', text: 'las patas' });
  assert.deepEqual([slot.top().channel, slot.top().text], ['chip', 'las patas']);
  assert.equal(slot.shows('toast'), false, 'the older instruction is gone, not stacked');
  slot.post({ kind: 'title', channel: 'card', text: 'uno' });
  slot.post({ kind: 'title', channel: 'card', text: 'dos' });
  slot.release('instruction');
  assert.equal(slot.top().text, 'dos');
  slot.release('title');
  assert.equal(slot.top(), null, 'only one title was ever kept');
});

test('a toast during an instruction waits and is dropped when stale; the title returns after the instruction', () => {
  const { slot, advance } = clockSlot(loadGame(SLOT_FILES));
  slot.begin();
  slot.post({ kind: 'title', channel: 'card', text: 'Tiene una espina' });
  slot.post({ kind: 'instruction', channel: 'chip', text: 'las patas', ttl: 2600 });
  const toast = slot.post({ kind: 'toast', channel: 'toast', text: '☀️ ¡Buenos días!' });
  assert.equal(slot.isTop(toast), false);
  advance(1500);
  assert.equal(slot.top().text, 'las patas', 'the toast is stale (dropped), the instruction is still up');
  advance(1200);
  assert.equal(slot.top().kind, 'title', 'the instruction ended; the title is back and the dropped toast never shows');
  assert.equal(slot.shows('toast'), false);
});

test('onChange fires when the visible message changes, and end() clears the slot', () => {
  const { slot, advance } = clockSlot(loadGame(SLOT_FILES));
  let n = 0;
  slot.onChange(() => { n++; });
  slot.begin();
  assert.equal(n, 1, 'going on changes what may show');
  slot.post({ kind: 'title', channel: 'card', text: 'a' });
  assert.equal(n, 2);
  slot.post({ kind: 'toast', channel: 'toast', text: 'b' });
  assert.equal(n, 2, 'a waiting toast changes nothing on screen');
  slot.post({ kind: 'instruction', channel: 'toast', text: 'c', ttl: 1000 });
  assert.equal(n, 3);
  advance(1000);
  assert.equal(n, 4, 'expiry hands the slot back to the title');
  slot.end();
  assert.equal(slot.active(), false);
  assert.equal(slot.top(), null);
  assert.equal(slot.shows('chip'), true);
  assert.equal(slot.post({ kind: 'bogus', channel: 'card' }), null);
});

// The thorn flow end to end: the real care-flow and the real prompt view (fake DOM) share one slot. At every step the card, the part
// pill and the toast are never on screen together: zero or one of them.
test('thorn flow: title -> tool hint -> part -> progress -> done shows zero or one care message at every step', () => {
  const SA = loadGame(FLOW_FILES, { setTimeout: () => 0, clearTimeout: () => {} });
  SA.save.reset();
  const { slot, advance } = clockSlot(SA);
  SA.careHudSlot.shared = slot;
  const made = [];
  const mk = (tag) => { const e = { tag, style: {}, textContent: '', setAttribute() {}, addEventListener() {}, appendChild() {} }; made.push(e); return e; };
  const view = SA.prompt.createView({ createElement: mk, body: { appendChild() {} } }, {});
  const card = made[0], toastEl = made[6];                 // createView builds the pill first, the toast sixth after it
  assert.equal(card.style.display, 'flex', 'the card shows outside a task');
  // the part pill (render/picking.js) posts an instruction in its own channel; this mirrors that call
  const chipUp = () => slot.shows('chip') && slot.top() && slot.top().channel === 'chip';
  const visible = () => [card.style.display !== 'none' && 'card', toastEl.style.display !== 'none' && 'toast', chipUp() && 'chip'].filter(Boolean);
  const check = (expected, step) => {
    const v = visible();
    assert.ok(v.length <= 1, step + ': at most one care message, got ' + v);
    assert.deepEqual(v, expected, step);
  };
  const later = [];
  const care = SA.care.create({ rng: SA.clues.makeRng(7), level: 1, track: () => {} });
  const forced = { ...care, maybeStart: (id) => care.maybeStart(id, true, 'espina') };
  const calls = [];
  const flow = SA.careFlow.create({ care: forced, view, fx: { show() {}, hide() {}, scrub() { return 0; }, point() {}, free() {} },
    audio: { say: (k) => calls.push(k), sfx() {} }, later: (fn, ms) => later.push([fn, ms]), react() {} });
  const id = SA.data.all('animals').find((a) => !a.easterEgg && a.parts.some((p) => p.part === 'patas')).id;

  assert.equal(flow.offer(id), true);
  assert.equal(slot.top().kind, 'title');
  check(['card'], 'title');

  // empty hands on the thorny paw without las pinzas: the tool hint (instruction) replaces the title
  SA.inventory.remove('pinzas', 1);
  SA.inventory.unequip();
  flow.onPick({ animalId: id, part: 'patas' });
  assert.equal(slot.top().kind, 'instruction');
  assert.match(slot.top().text, /Usa las pinzas/);
  check(['toast'], 'tool hint');

  // the part pill: a newer instruction replaces the tool hint
  slot.post({ kind: 'instruction', channel: 'chip', text: 'las patas', ttl: 2600 });
  check(['chip'], 'part word');
  // a plain toast posted meanwhile waits and never shows
  view.toast('☀️ ¡Buenos días!');
  check(['chip'], 'toast under an instruction');

  advance(2700);       // the pill and the stale toast are gone: the title is back
  check(['card'], 'back to the title');

  // progress: a good tug keeps the card (the cheer replaces its text), still one message
  // picking.js posts the part pill (an instruction) BEFORE it hands the tap to care-flow, on every tap: the progress card must still win
  SA.inventory.add('pinzas', 1);
  slot.post({ kind: 'instruction', channel: 'chip', text: 'las patas', ttl: 2600 });
  check(['chip'], 'part word on the tap');
  assert.equal(flow.onPick({ animalId: id, part: 'patas', item: 'pinzas' }).status, 'scrub');
  check(['card'], 'progress');
  assert.equal(slot.shows('chip'), false, 'the part pill steps aside for the progress dots');

  // done: the card steps aside for the celebration toast; after NEXT_MS the slot ends
  slot.post({ kind: 'instruction', channel: 'chip', text: 'las patas', ttl: 2600 });
  assert.equal(flow.onPick({ animalId: id, part: 'patas', item: 'pinzas' }).status, 'done');
  assert.equal(slot.top().kind, 'toast');
  assert.match(slot.top().text, /Muy bien|Ya camina/);
  check(['toast'], 'done');
  advance(1500);
  check([], 'celebration over');
  later.forEach(([fn]) => fn());
  assert.equal(slot.active(), false, 'the slot ends with the task');
  assert.equal(card.style.display, 'flex', 'and the pill is back for the next prompt');
});

test('care-flow cancel() ends the slot quietly', () => {
  const SA = loadGame(FLOW_FILES);
  SA.save.reset();
  const { slot } = clockSlot(SA);
  const care = SA.care.create({ rng: SA.clues.makeRng(3), level: 1, track: () => {} });
  const flow = SA.careFlow.create({ care: { ...care, maybeStart: (id) => care.maybeStart(id, true, 'espina') },
    view: { showCare() {}, toast() {}, celebrate() {}, confetti() {} }, fx: { show() {}, hide() {}, scrub() { return 0; } },
    audio: { say() {}, sfx() {} }, later() {}, slot, react() {} });
  const id = SA.data.all('animals').find((a) => !a.easterEgg && a.parts.some((p) => p.part === 'patas')).id;
  assert.equal(flow.offer(id), true);
  assert.equal(slot.active(), true);
  flow.cancel();
  assert.equal(slot.active(), false);
});
