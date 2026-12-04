import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const plain = (o) => JSON.parse(JSON.stringify(o));
const FILES =['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js',
  'game/data/vocab.js', 'game/data/foods.js', 'game/data/props.js', 'game/data/items.js', 'game/save.js', 'game/inventory.js', 'game/hotbar.js'];

function fakeStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
}

function setup(storage = fakeStorage()) {
  const SA = loadGame(FILES, { localStorage: storage });
  SA.save.load();
  return { SA, storage };
}

test('AS-0486/0549: a fresh save lists ✋ mano (selected), cámara, pinzas, botella, cepillo, fresa (count 0, still there), then the 4 habitat items (with star costs)', () => {
  const { SA } = setup();
  const all = SA.hotbar.slots();
  assert.deepEqual(plain([all[0].slot, all[0].id, all[0].icon, all[0].equipped]), [0, 'mano', '✋', true], 'AS-0549: the hand is first and selected');
  assert.equal(all.filter((x) => x.equipped).length, 1, 'exactly one slot is equipped');
  const s = all.slice(1);   // the tools and the rest, as before
  assert.deepEqual(plain(s.map((x) => [x.slot, x.id, x.count, x.equipped])),
    [[1, 'camara', 1, false], [2, 'pinzas', 1, false], [3, 'botella', 1, false], [4, 'cepillo', 1, false], [5, 'fresa', 0, false],
      [6, 'arbol', 1, false], [7, 'flores', 1, false], [8, 'charca', 1, false], [9, 'puente', 1, false]]);
  assert.equal(SA.hotbar.MAX_SLOTS, 10, 'the 9-item set + 1 mission slot');
  assert.equal(s[0].icon, '📷');
  assert.deepEqual(plain(s.slice(5).map((x) => x.icon)), ['🌳', '🌼', '💧', '🌉']);
  assert.deepEqual(plain(s.map((x) => x.cost)), [null, null, null, null, null, 2, 1, 3, 3], 'habitat slots carry their star cost from props.js');
  for (const x of s.slice(5)) assert.equal(x.cost, SA.data.get('props', x.id).cost);
  assert.equal(s.filter((x) => x.kind === 'habitat').length, 4, 'at most 4 habitat items');
  assert.equal(SA.hotbar.slotItem(1), 'camara');
  assert.equal(SA.hotbar.slotItem(5), 'fresa');
  assert.equal(SA.hotbar.slotItem(10), null);
  assert.equal(SA.hotbar.slotItem(0), 'mano');
});

test('AS-0486: the empty fresa slot is harmless: a tap or its key does nothing, and it fills in once a strawberry is held', () => {
  const { SA } = setup();
  assert.deepEqual({ ...SA.hotbar.tapSlot(5) }, { action: 'none', id: null });
  assert.deepEqual({ ...SA.hotbar.pressKey('5') }, { action: 'none', id: null });
  assert.equal(SA.inventory.equipped(), null);
  SA.hotbar.pressKey('1');
  assert.equal(SA.hotbar.pressKey('5').action, 'none');
  assert.equal(SA.inventory.equipped(), 'camara', 'an empty strawberry slot leaves the item in hand alone');
  SA.inventory.add('fresa', 2);
  assert.equal(SA.hotbar.slots()[5].count, 2);
  assert.equal(SA.hotbar.pressKey('5').id, 'fresa');
  SA.inventory.remove('fresa', 2);
  const s = SA.hotbar.slots();
  assert.deepEqual(plain([s[5].id, s[5].count, s.length]), ['fresa', 0, 10], 'using the last one keeps the slot, at 0');
  assert.equal(SA.inventory.equipped(), null);
  assert.equal(s[0].equipped, true, 'AS-0549: after the last one is used, ✋ is selected again');
});

test('AS-0486: the only food is la fresa and the set is in Jason\'s order', () => {
  const { SA } = setup();
  assert.deepEqual(plain(SA.data.all('items').filter((i) => i.kind === 'food').map((i) => i.id)), ['fresa']);
  assert.deepEqual(plain(SA.data.all('foods').map((f) => f.id)), ['fresa']);
  assert.deepEqual(plain(SA.data.all('items').filter((i) => i.kind !== 'hand').slice(0, 9).map((i) => i.id)), ['camara', 'pinzas', 'botella', 'cepillo', 'fresa', 'arbol', 'flores', 'charca', 'puente']);
});

test('AS-0486: ten slots still fit one row at phone width (about 375px)', () => {
  const g = loadGame(['game/sa.js', 'game/hud.js'], {});
  const rect = { width: 375 - 16, height: 72 };   // the hotbar rect is clamped to the screen width less margins
  const size = g.hud.slotSize(rect, 10, 8);
  assert.ok(size >= 24 && size * 10 + 8 * 9 <= rect.width, 'ten slots plus gaps fit the width: ' + size);
});

test('AS-0450: ⛱️ la sombrilla is on the bar only while held (Mission 5); 🪨 la roca is never an item, a prop or a placeable', () => {
  const { SA } = setup();
  const ids = () => SA.hotbar.slots().map((x) => x.id);
  assert.equal(ids().includes('sombrilla'), false, 'not on the bar by default');
  assert.equal(ids().includes('roca'), false);
  assert.equal(SA.data.get('items', 'roca'), null);
  assert.equal(SA.data.get('props', 'roca'), null, 'no placeable rock');
  assert.equal(SA.inventory.add('roca'), false, 'a rock cannot be collected either');
  assert.equal(SA.data.get('items', 'sombrilla').name.es, 'la sombrilla');
  assert.equal(SA.inventory.add('sombrilla'), true);
  assert.equal(ids().includes('sombrilla'), true, 'while Mission 5 carries it');
  assert.ok(SA.hotbar.slots().length <= SA.hotbar.MAX_SLOTS + 1, 'the ✋ slot is extra');
  SA.hotbar.tapSlot(SA.hotbar.slots().find((x) => x.id === 'sombrilla').slot);
  assert.equal(SA.hotbar.armedProp(), null, 'in hand it is not a building item: a ground tap never places it');
  assert.equal(SA.inventory.remove('sombrilla'), true);
  assert.equal(ids().includes('sombrilla'), false, 'gone again once delivered');
});

test('habitat items sit after the tools and before food and finds, are never saved, and arming one names the prop to place', () => {
  const { SA, storage } = setup();
  SA.inventory.add('fresa', 2);
  SA.inventory.add('hoja', 1);
  assert.deepEqual(plain(SA.hotbar.slots().map((x) => x.kind)),
    ['hand', 'tool', 'tool', 'tool', 'tool', 'food', 'habitat', 'habitat', 'habitat', 'habitat', 'find']);
  assert.equal(SA.hotbar.armedProp(), null);
  assert.equal(SA.hotbar.pressKey('1').id, 'camara');
  assert.equal(SA.hotbar.armedProp(), null, 'a tool is not a prop');
  assert.deepEqual({ ...SA.hotbar.pressKey('6') }, { action: 'equip', id: 'arbol' });
  assert.equal(SA.hotbar.armedProp(), 'arbol');
  assert.equal(SA.hotbar.tapSlot(8).id, 'charca');
  assert.equal(SA.hotbar.armedProp(), 'charca');
  assert.equal(SA.hotbar.tapSlot(8).action, 'unequip');
  assert.equal(SA.hotbar.armedProp(), null);
  assert.equal(SA.inventory.add('arbol'), false, 'habitat items are not collectables');
  assert.equal(SA.inventory.remove('arbol'), false);
  assert.ok(SA.inventory.has('puente'));
  assert.equal(SA.hotbar.nameChip('flores').text, 'las flores');
  assert.equal(SA.hotbar.nameChip('puente').text, 'el puente');
  SA.hotbar.pressKey('9');
  SA.save.flush();
  const again = setup(storage).SA;
  assert.deepEqual(plain(again.save.get().inventory.items.map((i) => i.id)), ['camara', 'cepillo', 'botella', 'pinzas', 'fresa'], 'the save holds no habitat items (and no leftover find: AS-0487)');
  assert.equal(again.hotbar.slots().filter((x) => x.kind === 'habitat').length, 4, 'the bar still shows them');
  assert.equal(again.inventory.equipped(), null, 'a reload never starts with a building item armed');
});

test('habitat item ids, icons and Spanish names match props.js', () => {
  const { SA } = setup();
  for (const it of SA.data.all('items').filter((i) => i.kind === 'habitat')) {
    const p = SA.data.get('props', it.id);
    assert.ok(p && !p.mission, it.id);
    assert.equal(it.icon, p.icon);
    assert.equal(it.name.es, p.name.es);
  }
});

test('keys 1-9 equip that slot; 0 empties hands; empty and out-of-range keys do nothing', () => {
  const { SA } = setup();
  assert.deepEqual({ ...SA.hotbar.pressKey('4') }, { action: 'equip', id: 'cepillo' });
  assert.equal(SA.inventory.equipped(), 'cepillo');
  // pressing the equipped slot's key keeps it in hand
  assert.equal(SA.hotbar.pressKey('4').action, 'equip');
  assert.equal(SA.inventory.equipped(), 'cepillo');
  assert.equal(SA.hotbar.pressKey('2').id, 'pinzas');
  assert.deepEqual({ ...SA.hotbar.pressKey('0') }, { action: 'unequip', id: 'pinzas' });
  assert.equal(SA.inventory.equipped(), null);
  assert.equal(SA.hotbar.pressKey('0').action, 'none');   // already empty-handed
  for (const k of ['5', 'a', '10', '', ' ', undefined, null, 3, 'Digit1']) {
    SA.hotbar.pressKey('1');
    assert.equal(SA.hotbar.pressKey(k).action, 'none', String(k));
    assert.equal(SA.inventory.equipped(), 'camara', `${k} left hands alone`);
  }
});

test('tapping a slot equips it, tapping it again unequips, other slots switch, bad slots are ignored', () => {
  const { SA } = setup();
  assert.equal(SA.hotbar.tapSlot(3).action, 'equip');
  assert.equal(SA.inventory.equipped(), 'botella');
  assert.equal(SA.hotbar.tapSlot(1).id, 'camara');
  assert.deepEqual({ ...SA.hotbar.tapSlot(1) }, { action: 'unequip', id: 'camara' });
  assert.equal(SA.inventory.equipped(), null);
  assert.equal(SA.hotbar.slots()[0].equipped, true, 'AS-0549: tapping the held tool goes back to ✋');
  assert.deepEqual({ ...SA.hotbar.tapSlot(0) }, { action: 'none', id: null }, 'tapping ✋ while selected keeps it');
  assert.equal(SA.hotbar.slots()[0].equipped, true);
  SA.hotbar.tapSlot(3);
  assert.deepEqual({ ...SA.hotbar.tapSlot(0) }, { action: 'unequip', id: 'botella' }, 'tapping ✋ puts the tool away');
  assert.equal(SA.inventory.equipped(), null);
  for (const n of [11, 13, -1, 1.5, NaN, '1', null, undefined]) assert.equal(SA.hotbar.tapSlot(n).action, 'none', String(n));
  assert.equal(SA.inventory.equipped(), null);
});

test('slots show counts, follow inventory changes and cap at ten', () => {
  const { SA } = setup();
  SA.inventory.add('fresa', 3);
  SA.inventory.add('hoja', 2);
  const s = SA.hotbar.slots();
  assert.equal(s.length, 11, '✋ + ten');
  assert.deepEqual(plain([s[5], s[10]].map((x) => [x.slot, x.id, x.count])), [[5, 'fresa', 3], [10, 'hoja', 2]]);
  assert.equal(SA.hotbar.pressKey('5').id, 'fresa');
  assert.equal(SA.hotbar.slots()[5].equipped, true);
  assert.equal(SA.hotbar.slots()[0].equipped, false);
  // using up the equipped item empties hands; la fresa keeps its slot at 0, the find closes up only when gone
  SA.inventory.remove('fresa', 3);
  assert.equal(SA.inventory.equipped(), null);
  assert.equal(SA.hotbar.slotItem(5), 'fresa');
  assert.equal(SA.hotbar.slots()[5].count, 0);
  assert.equal(SA.hotbar.slotItem(10), 'hoja');
  SA.inventory.remove('hoja', 2);
  assert.equal(SA.hotbar.slotItem(10), null);
  // the shipped items stay under the cap: register a few fixture finds to hit it
  const extra = ['aaa', 'bbb', 'ccc', 'ddd'].map((id) => ({ id, icon: '?', name: { es: 'la ' + id, en: id }, gender: 'f', kind: 'find', stackable: true }));
  SA.data.register('items', extra);
  for (const id of ['aaa', 'bbb', 'ccc', 'ddd']) SA.inventory.add(id);
  assert.equal(SA.hotbar.slots().length, SA.hotbar.MAX_SLOTS + 1, 'the ✋ slot does not count against MAX_SLOTS');
  assert.equal(SA.hotbar.slotItem(SA.hotbar.MAX_SLOTS + 1), null);
});

test('signature changes with slots, counts and the equipped item', () => {
  const { SA } = setup();
  const seen = new Set([SA.hotbar.signature()]);
  SA.hotbar.pressKey('1'); seen.add(SA.hotbar.signature());
  SA.inventory.add('fresa', 1); seen.add(SA.hotbar.signature());
  SA.inventory.add('fresa', 1); seen.add(SA.hotbar.signature());
  SA.hotbar.pressKey('0'); seen.add(SA.hotbar.signature());
  assert.equal(seen.size, 5);
  assert.equal(SA.hotbar.signature(), SA.hotbar.signature());
});

test('the equipped slot survives a reload through the inventory save', () => {
  const { SA, storage } = setup();
  SA.hotbar.pressKey('3');
  assert.equal(SA.save.flush(), true);
  const again = setup(storage).SA;
  assert.equal(again.inventory.equipped(), 'botella');
  assert.equal(again.hotbar.slots()[3].equipped, true);
  assert.equal(again.hotbar.slots()[0].equipped, false);
  again.hotbar.tapSlot(3);
  again.save.flush();
  const third = setup(storage).SA;
  assert.equal(third.inventory.equipped(), null);
  assert.equal(third.hotbar.slots()[0].equipped, true, 'AS-0549: after a reload with nothing held, ✋ is selected');
});

function fakeDoc() {
  const made = [];
  const mk = () => {
    const el = { style: {}, attrs: {}, on: {}, children: [], setAttribute(k, v) { this.attrs[k] = v; },
      addEventListener(t, f) { this.on[t] = f; },
      appendChild(c) { this.children.push(c); },
      removeChild(c) { this.children = this.children.filter((x) => x !== c); } };
    made.push(el);
    return el;
  };
  return { made, doc: { body: { appendChild() {} }, createElement: mk } };
}

test('AS-0488: the mission slot shows a digit badge with the gathered count, and re-renders when it changes', () => {
  const files = [...FILES, 'game/data/step-kinds.js', 'game/data/missions.js', 'game/missions.js', 'game/mission-items.js', 'game/icons.js', 'game/ui/hotbar-view.js'];
  const SA = loadGame(files, { localStorage: fakeStorage() });
  SA.save.load();
  SA.save.update({ missions: { done: SA.data.all('missions').sort((a, b) => a.n - b.n).slice(0, 8).map((r) => r.id),
    active: { id: 'hogar', step: 0, seed: 7, replay: false, wait: null } } });
  const v = SA.hotbarView.create(fakeDoc().doc);
  assert.equal(v.element.children.length, 10, 'no palo held: no mission slot yet');
  SA.inventory.add('palo');
  v.update();
  assert.equal(v.element.children.length, 11);
  const badge = () => v.element.children[10].children[0];
  assert.equal(badge().textContent, '1');
  SA.inventory.add('palo');
  v.update();
  assert.equal(badge().textContent, '2');
  assert.equal(v.element.children[1].children.length, 0, 'the camera slot gets no extra badge');
});

test('hotbar view: one big icon button per item, count badge, highlighted equipped slot, re-renders on change', () => {
  const { SA } = setup();
  const view = loadGame([...FILES, 'game/icons.js', 'game/ui/hotbar-view.js'], { localStorage: fakeStorage() });
  view.save.load();
  const { doc } = fakeDoc();
  const v = view.hotbarView.create(doc);
  const bar = v.element;
  assert.equal(bar.children.length, 10, 'AS-0549: ✋ + nine');
  const hand = bar.children[0];
  const ch = () => bar.children.slice(1);   // the slots after ✋ (keys 1-9)
  assert.equal(hand.textContent, '✋', 'AS-0549: ✋ is first');
  assert.equal(hand.attrs['aria-label'], 'la mano');
  assert.equal(hand.attrs['aria-pressed'], 'true', 'and selected on a new game');
  assert.match(hand.style.cssText, /#ff9f1c/);
  assert.equal(hand.children.length, 0, 'no badge on the hand');
  // AS-0461: las pinzas show the drawn tweezers (inline SVG), not an emoji
  assert.ok(ch()[1].innerHTML.startsWith('<svg') && ch()[1].innerHTML.includes('M12 2 L8.6 13'), 'the pinzas slot is the drawn tweezers icon');
  assert.deepEqual(ch().map((b) => (b.textContent || '').replace(/\d+$/, '')), ['📷', '', '', '🪮', '🍓', '🌳', '🌼', '💧', '🌉']);
  assert.deepEqual(ch().slice(5).map((b) => b.children[0].textContent), ['⭐2', '⭐1', '⭐3', '⭐3'], 'AS-0686: star cost shown as a ⭐ badge');
  // AS-0486: the empty strawberry slot stays, dimmed, with "0"
  assert.equal(ch()[4].children[0].textContent, '0');
  assert.equal(ch()[4].style.opacity, '0.45');
  assert.ok(ch().slice(0, 4).every((b) => b.style.opacity === undefined), 'tools are not dimmed');
  assert.ok(ch().slice(5).every((b) => b.style.opacity === '0.45'), 'AS-0451: with 0 stars every habitat slot is dimmed');
  assert.equal(ch()[0].attrs['aria-label'], 'la cámara');
  assert.ok(bar.children.every((b) => b.style.width === '72px' && b.style.height === '72px'));
  // AS-0639: big icons (55% of the slot) and cost numbers (30%, at least 16px); a slot is at least a 48px touch target
  assert.ok(bar.children.every((b) => b.style.fontSize === '40px'), 'icons are 55% of the 72px slot');
  assert.ok(ch().slice(5).every((b) => b.children[0].style.fontSize === '22px'), 'cost numbers are 30% of the slot');
  assert.ok(bar.children.every((b) => parseInt(b.style.width, 10) >= 48 && parseInt(b.style.height, 10) >= 48), '48px touch target');
  assert.ok(ch().slice(0, 4).every((b) => b.children.length === 0));
  assert.ok(ch().every((b) => b.attrs['aria-pressed'] === 'false'));
  ch()[4].on.pointerdown({ preventDefault() {}, stopPropagation() {} });   // tap the empty strawberry: nothing happens
  assert.equal(view.inventory.equipped(), null);
  assert.equal(hand.attrs['aria-pressed'], 'true');

  ch()[3].on.pointerdown({ preventDefault() {}, stopPropagation() {} });   // tap slot 4
  assert.equal(view.inventory.equipped(), 'cepillo');
  assert.equal(ch()[3].attrs['aria-pressed'], 'true');
  assert.match(ch()[3].style.cssText, /#ff9f1c/);
  assert.doesNotMatch(ch()[0].style.cssText, /#ff9f1c/);
  assert.equal(bar.children[0].attrs['aria-pressed'], 'false', 'the hand lets go');

  ch()[3].on.pointerdown({ preventDefault() {}, stopPropagation() {} });   // tap again: back to the hand
  assert.equal(view.inventory.equipped(), null);
  assert.ok(ch().every((b) => b.attrs['aria-pressed'] === 'false'));
  assert.equal(bar.children[0].attrs['aria-pressed'], 'true', 'AS-0549: exactly the hand is selected');
  bar.children[0].on.pointerdown({ preventDefault() {}, stopPropagation() {} });   // tap the selected hand: it stays
  assert.equal(bar.children[0].attrs['aria-pressed'], 'true');

  view.inventory.add('fresa', 4);                                               // external change, picked up by update()
  v.update();
  assert.equal(bar.children.length, 10);
  assert.equal(ch()[4].children[0].textContent, '4');
  assert.equal(ch()[4].style.opacity, undefined, 'a held strawberry is not dimmed');
  const before = bar.children[0];
  v.update();
  assert.equal(bar.children[0], before, 'no rebuild when nothing changed');

  view.hotbar.pressKey('5');                                                       // key press, then update()
  v.update();
  assert.equal(ch()[4].attrs['aria-pressed'], 'true');

  v.setHidden(true); assert.equal(bar.style.display, 'none');
  v.setHidden(false); assert.equal(bar.style.display, 'flex');
  bar.children[0].on.contextmenu({ preventDefault() {} });
  assert.equal(view.hotbarView.create(null).element, null);
  assert.ok(SA);
});

test('nameChip gives every starting item its Spanish name with the right article, a vocab key and the icon', () => {
  const { SA } = setup();
  const expected = { camara: 'la cámara', cepillo: 'el cepillo', botella: 'la botella de agua', pinzas: 'las pinzas' };
  for (const [id, text] of Object.entries(expected)) {
    const c = SA.hotbar.nameChip(id);
    assert.equal(c.text, text);
    assert.equal(c.key, 'item:' + id);
    assert.equal(c.icon, SA.data.get('items', id).icon);
    assert.equal(SA.vocab.get(c.key).es, text);   // what is spoken matches what is shown
  }
  const hand = SA.hotbar.nameChip('mano');   // AS-0549: ✋ la mano, spoken through its vocab entry
  assert.deepEqual(plain([hand.text, hand.icon, hand.key]), ['la mano', '✋', 'item:mano']);
  assert.equal(SA.vocab.get('item:mano').es, 'la mano');
  assert.equal(SA.hotbar.nameChip('nope'), null);
  assert.equal(SA.hotbar.nameChip(null), null);
});

test('every item (tool, food, find) has a chip whose article agrees with its gender and a vocab entry', () => {
  const { SA } = setup();
  for (const it of SA.data.all('items')) {
    const c = SA.hotbar.nameChip(it.id);
    assert.equal(c.text, it.name.es);
    assert.match(c.text, it.gender === 'm' ? /^(el|los) / : /^(la|las) /);
    assert.ok(SA.vocab.get(c.key));
  }
});

test('chipVisible: shows for 1.5 s after an equip, never without one, never over a message', () => {
  const { SA } = setup();
  const vis = (sinceEquip, messageShown) => SA.hotbar.chipVisible({ sinceEquip, messageShown });
  assert.equal(SA.hotbar.CHIP_MS, 1500);
  assert.equal(vis(0, false), true);
  assert.equal(vis(1499, false), true);
  assert.equal(vis(1500, false), false);
  assert.equal(vis(60000, false), false);
  for (const bad of [null, undefined, -1, NaN, '5']) assert.equal(vis(bad, false), false, String(bad));   // restored/never equipped
  assert.equal(vis(0, true), false);                                                      // messages always win
  assert.equal(vis(700, true), false);
  assert.equal(SA.hotbar.chipVisible(), false);
});

function viewSetup() {
  const said = [], clock = { t: 1000 };
  class FakeDate extends Date { static now() { return clock.t; } }
  const stub = (SA) => { SA.audio = { say: (k) => said.push(k) }; };
  const g = loadGame([...FILES, stub, 'game/ui/hotbar-view.js'], { localStorage: fakeStorage(), Date: FakeDate });
  g.save.load();
  const f = fakeDoc();
  const messages = [];
  f.doc.querySelectorAll = (sel) => { assert.equal(sel, '[data-sa-message]'); return messages; };
  const msg = () => { const el = f.doc.createElement(); el.attrs['data-sa-message'] = '1'; el.style.display = 'none'; messages.push(el); return el; };
  return { g, said, clock, msg, ...f };
}
const tapSlot = (v, i) => v.element.children[i].on.pointerdown({ preventDefault() {}, stopPropagation() {} });

test('hotbar view: the name chip flashes ~1.5 s on equip, speaks it, and is never shown for the restored item', () => {
  const { g, said, clock, made, doc } = viewSetup();
  const v = g.hotbarView.create(doc);
  const chip = made[1];
  assert.match(chip.style.cssText, /display:none/);                                       // hidden until something is equipped

  tapSlot(v, 4);                                                                          // equip el cepillo (✋ is child 0)
  assert.equal(chip.textContent, '🪮 el cepillo');
  assert.equal(chip.style.display, 'flex');
  assert.deepEqual(said, ['item:cepillo']);
  assert.match(g.hotbarView ? v.element.children[4].style.cssText : '', /#ff9f1c/);      // the slot ring is unchanged

  clock.t += 1000; v.update();
  assert.equal(chip.style.display, 'flex');
  clock.t += 600; v.update();                                                             // 1.6 s after the equip
  assert.equal(chip.style.display, 'none');
  v.update();
  assert.equal(chip.style.display, 'none');                                               // stays hidden while still equipped
  assert.equal(g.inventory.equipped(), 'cepillo');

  g.hotbar.pressKey('1'); v.update();                                                     // switch: flashes again
  assert.equal(chip.textContent, '📷 la cámara');
  assert.equal(chip.style.display, 'flex');
  assert.deepEqual(said, ['item:cepillo', 'item:camara']);

  v.setHidden(true);
  assert.equal(chip.style.display, 'none');
  v.setHidden(false);
  assert.equal(chip.style.display, 'flex');

  g.hotbar.pressKey('0'); v.update();                                                     // AS-0549: back to ✋ la mano: named and spoken
  assert.equal(chip.textContent, '✋ la mano');
  assert.equal(chip.style.display, 'flex');
  assert.deepEqual(said, ['item:cepillo', 'item:camara', 'item:mano']);
  clock.t += 2000; v.update();
  assert.equal(chip.style.display, 'none');

  // a new view with an item already in hand (restored from the save): no chip, nothing spoken
  g.hotbar.pressKey('4');
  const before = said.length;
  const second = fakeDoc();
  const v2 = g.hotbarView.create(second.doc);
  v2.update();
  assert.notEqual(second.made[1].style.display, 'flex');
  assert.equal(said.length, before);
});

test('hotbar view: the chip never shows while a message, animal name, part label or tray is visible', () => {
  const { g, clock, msg, made, doc } = viewSetup();
  const v = g.hotbarView.create(doc);
  const chip = made[1];
  const toast = msg(), partLabel = msg();   // created after the view, so made[1] is still the chip

  partLabel.style.display = 'flex';                                                       // a part label is up
  tapSlot(v, 2);
  assert.notEqual(chip.style.display, 'flex');
  partLabel.style.display = 'none';                                                       // it goes away inside the window
  v.update();
  assert.equal(chip.style.display, 'flex');

  toast.style.display = 'flex';                                                           // a message arrives: the chip yields
  v.update();
  assert.notEqual(chip.style.display, 'flex');
  toast.style.display = 'none'; toast.style.visibility = 'hidden';                        // hidden messages do not count
  v.update();
  assert.equal(chip.style.display, 'flex');
  toast.style.visibility = 'visible'; toast.style.display = 'flex';
  clock.t += 2000; v.update();
  toast.style.display = 'none'; v.update();
  assert.notEqual(chip.style.display, 'flex');                                               // and it does not return after 1.5 s
});

// AS-0475: on a 375px phone the bar's placed rect is two rows tall: the 9 slots wrap 5 + 4 and every slot is at least 44px.
test('hotbar view: narrow phone wraps into two centred rows of slots at least 44px; wide screens stay one row', () => {
  const placed = {};
  const stub = (SA) => { SA.hudPlace = { refresh() {}, register: (id, el, opts) => { placed[id] = opts; } }; };
  const g = loadGame([...FILES, 'game/hud.js', stub, 'game/ui/hotbar-view.js'], { localStorage: fakeStorage() });
  g.save.load();
  const v = g.hotbarView.create(fakeDoc().doc);
  const bar = v.element;
  const phone = g.hud.layout({ width: 375, height: 667 }).hotbar;
  placed.hotbar.onPlace(phone);
  assert.equal(bar.style.flexWrap, 'wrap');
  assert.ok(bar.children.every((b) => parseInt(b.style.width, 10) >= 44 && b.style.width === b.style.height));
  const slot = parseInt(bar.children[0].style.width, 10), pad = parseInt(bar.style.paddingLeft, 10);
  const inner = phone.width - 2 * pad;
  assert.ok(inner >= 5 * slot + 4 * 8 && inner < 6 * slot + 5 * 8, 'the padding leaves room for exactly 5 slots per row (✋ + nine = two rows of 5)');
  placed.hotbar.onPlace({ left: 0, top: 0, width: 792, height: 72 });
  assert.equal(bar.style.flexWrap, 'nowrap');
  assert.equal(bar.style.paddingLeft, '0px');
  assert.equal(bar.children[0].style.width, '72px');
});

test('AS-0451: affordable(cost, stars) is pure: no cost is always fine, a cost needs enough stars', () => {
  const { SA } = setup();
  assert.equal(SA.hotbar.affordable(null, 0), true);
  assert.equal(SA.hotbar.affordable(3, 2), false);
  assert.equal(SA.hotbar.affordable(3, 3), true);
  assert.equal(SA.hotbar.affordable(3, 9), true);
  assert.equal(SA.hotbar.affordable(1, undefined), false);
  assert.equal(SA.hotbar.affordable(1, NaN), false);
});

test('AS-0451: habitat slots report affordability from the save stars; the signature changes when stars cross a cost', () => {
  const { SA } = setup();
  const aff = () => plain(SA.hotbar.slots().slice(6).map((x) => x.affordable));   // costs 2, 1, 3, 3
  assert.deepEqual(aff(), [false, false, false, false]);
  assert.ok(SA.hotbar.slots().slice(0, 6).every((x) => x.affordable), 'non-habitat slots are always affordable');
  const sig0 = SA.hotbar.signature();
  SA.save.update({ stars: 2 });
  assert.deepEqual(aff(), [true, true, false, false]);
  assert.notEqual(SA.hotbar.signature(), sig0);
  const sig2 = SA.hotbar.signature();
  SA.save.update({ stars: 3 });
  assert.deepEqual(aff(), [true, true, true, true]);
  assert.notEqual(SA.hotbar.signature(), sig2);
  SA.save.update({ stars: 0 });
  assert.equal(SA.hotbar.signature(), sig0, 'spending back to 0 restores the dimmed signature');
});

test('AS-0451: the hotbar view re-renders dimming when stars are earned or spent, without a reload', () => {
  const view = loadGame([...FILES, 'game/icons.js', 'game/ui/hotbar-view.js'], { localStorage: fakeStorage() });
  view.save.load();
  const v = view.hotbarView.create(fakeDoc().doc);
  const bar = v.element;
  const dimmed = () => bar.children.slice(6).map((b) => b.style.opacity === '0.45');
  assert.deepEqual(dimmed(), [true, true, true, true]);
  view.save.update({ stars: 2 }); v.update();
  assert.deepEqual(dimmed(), [false, false, true, true]);
  assert.equal(bar.children[6].attrs['data-sa-unaffordable'], undefined);
  assert.equal(bar.children[8].attrs['data-sa-unaffordable'], '1');
  view.save.update({ stars: 1 }); v.update();
  assert.deepEqual(dimmed(), [true, false, true, true]);
  bar.children[9].on.pointerdown({ preventDefault() {}, stopPropagation() {} });   // a dimmed slot still arms (never punishing)
  assert.equal(view.inventory.equipped(), 'puente');
});

// AS-0549: on a hands task with a tool held the ✋ slot (not the tool's) is highlighted; with the hand selected nothing is.
test('AS-0549: a hands task with a tool in hand highlights the ✋ slot; tapping it switches to the hand (petting works as empty hands)', () => {
  const view = loadGame([...FILES, 'game/data/actions.js', 'game/data/care.js', 'game/data/needs.js', 'game/need-help.js', 'game/icons.js', 'game/ui/hotbar-view.js'], { localStorage: fakeStorage() });
  view.save.load();
  const v = view.hotbarView.create(fakeDoc().doc);
  const bar = v.element;
  view.needHelp.setFocus('susto');                                   // the belly rub: a hands task
  v.update();
  assert.equal(bar.children[0].attrs['data-sa-highlight'], undefined, 'hand already selected: nothing to light');
  bar.children[4].on.pointerdown({ preventDefault() {}, stopPropagation() {} });   // pick up el cepillo
  assert.equal(view.inventory.equipped(), 'cepillo');
  assert.equal(bar.children[0].attrs['data-sa-highlight'], '1', 'the ✋ slot is lit');
  assert.equal(bar.children[4].attrs['data-sa-highlight'], undefined, 'not the held tool');
  bar.children[0].on.pointerdown({ preventDefault() {}, stopPropagation() {} });   // tap ✋
  assert.equal(view.inventory.equipped(), null, 'the hand is back: hands tasks work as empty hands');
  assert.equal(bar.children[0].attrs['aria-pressed'], 'true');
  assert.equal(bar.children[0].attrs['data-sa-highlight'], undefined);
  view.needHelp.setFocus(null);
});

// AS-0686: tapping a habitat slot without enough stars gives a gentle cue (wobble, star counter pulse, ⭐ cost bubble).
test('AS-0686: lockedCue gives "⭐ cost" only for an unaffordable habitat slot', () => {
  const { SA } = setup();
  assert.deepEqual(plain(SA.hotbar.lockedCue('arbol')), { cost: 2, need: 2, text: '⭐ 2' });
  assert.deepEqual(plain(SA.hotbar.lockedCue('arbol', 1)), { cost: 2, need: 1, text: '⭐ 2' });
  assert.equal(SA.hotbar.lockedCue('arbol', 2), null, 'enough stars: nothing to show');
  assert.equal(SA.hotbar.lockedCue('puente', NaN).text, '⭐ 3', 'a bad star count counts as none');
  assert.equal(SA.hotbar.lockedCue('camara'), null, 'tools have no cost');
  assert.equal(SA.hotbar.lockedCue('mano'), null);
  assert.equal(SA.hotbar.lockedCue('nope'), null);
  SA.save.update({ stars: 3 });
  assert.equal(SA.hotbar.lockedCue('charca'), null, 'reads the save stars by default');
});

test('AS-0686: tapping a locked slot wobbles it, pulses the star counter and shows a ⭐ bubble that goes away; affordable taps show none', () => {
  const timers = [];
  const view = loadGame([...FILES, 'game/icons.js', 'game/ui/hotbar-view.js'], { localStorage: fakeStorage(),
    setTimeout: (fn) => { timers.push(fn); return timers.length; }, clearTimeout() {} });
  view.save.load();
  const counter = { animated: 0, animate() { this.animated++; } };
  const wobbled = [], made = [];
  const doc = { body: { appendChild() {} }, querySelector: (sel) => (sel === '[data-sa-stars]' ? counter : null),
    createElement() {
      const el = { style: {}, attrs: {}, on: {}, children: [], setAttribute(k, v) { this.attrs[k] = v; }, addEventListener(t, f) { this.on[t] = f; },
        appendChild(c) { this.children.push(c); }, removeChild(c) { this.children = this.children.filter((x) => x !== c); },
        animate() { wobbled.push(this); }, getBoundingClientRect: () => ({ left: 100, top: 500, width: 72, height: 72 }) };
      made.push(el);
      return el;
    } };
  const v = view.hotbarView.create(doc);
  const bar = v.element;
  const tap = (i) => bar.children[i].on.pointerdown({ preventDefault() {}, stopPropagation() {} });
  tap(6);   // 🌳 costs 2, the child has 0
  assert.equal(view.inventory.equipped(), 'arbol', 'never punishing: it still arms');
  assert.equal(counter.animated, 1, 'the star counter pulses');
  const bubble = made[made.length - 1];
  assert.equal(bubble.textContent, '⭐ 2');
  assert.equal(bubble.style.display, 'block');
  assert.ok(wobbled.includes(bar.children[6]), 'the tapped slot wobbles');
  timers.forEach((fn) => fn());
  assert.equal(bubble.style.display, 'none', 'the bubble goes away by itself');
  view.save.update({ stars: 2 }); v.update();
  tap(7);   // 🌼 costs 1: affordable now
  assert.equal(counter.animated, 1, 'an affordable slot does not pulse the counter');
  assert.equal(bubble.style.display, 'none');
});
