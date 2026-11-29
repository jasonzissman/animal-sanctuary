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

test('slots map the starting kit to 1-4 then the 4 habitat items 5-8 (with star costs), nothing equipped', () => {
  const { SA } = setup();
  const s = SA.hotbar.slots();
  assert.deepEqual(plain(s.map((x) => [x.slot, x.id, x.count, x.equipped])),
    [[1, 'camara', 1, false], [2, 'cepillo', 1, false], [3, 'botella', 1, false], [4, 'pinzas', 1, false],
      [5, 'arbol', 1, false], [6, 'flores', 1, false], [7, 'charca', 1, false], [8, 'puente', 1, false]]);
  assert.equal(s[0].icon, '📷');
  assert.deepEqual(plain(s.slice(4).map((x) => x.icon)), ['🌳', '🌼', '💧', '🌉']);
  assert.deepEqual(plain(s.map((x) => x.cost)), [null, null, null, null, 2, 1, 3, 3], 'habitat slots carry their star cost from props.js');
  for (const x of s.slice(4)) assert.equal(x.cost, SA.data.get('props', x.id).cost);
  assert.equal(s.filter((x) => x.kind === 'habitat').length, 4, 'at most 4 habitat items');
  assert.equal(SA.hotbar.slotItem(1), 'camara');
  assert.equal(SA.hotbar.slotItem(9), null);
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
  assert.ok(SA.hotbar.slots().length <= SA.hotbar.MAX_SLOTS);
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
    ['tool', 'tool', 'tool', 'tool', 'habitat', 'habitat', 'habitat', 'habitat', 'food', 'find']);
  assert.equal(SA.hotbar.armedProp(), null);
  assert.equal(SA.hotbar.pressKey('1').id, 'camara');
  assert.equal(SA.hotbar.armedProp(), null, 'a tool is not a prop');
  assert.deepEqual({ ...SA.hotbar.pressKey('5') }, { action: 'equip', id: 'arbol' });
  assert.equal(SA.hotbar.armedProp(), 'arbol');
  assert.equal(SA.hotbar.tapSlot(7).id, 'charca');
  assert.equal(SA.hotbar.armedProp(), 'charca');
  assert.equal(SA.hotbar.tapSlot(7).action, 'unequip');
  assert.equal(SA.hotbar.armedProp(), null);
  assert.equal(SA.inventory.add('arbol'), false, 'habitat items are not collectables');
  assert.equal(SA.inventory.remove('arbol'), false);
  assert.ok(SA.inventory.has('puente'));
  assert.equal(SA.hotbar.nameChip('flores').text, 'las flores');
  assert.equal(SA.hotbar.nameChip('puente').text, 'el puente');
  SA.hotbar.pressKey('8');
  SA.save.flush();
  const again = setup(storage).SA;
  assert.deepEqual(plain(again.save.get().inventory.items.map((i) => i.id)), ['camara', 'cepillo', 'botella', 'pinzas', 'fresa', 'hoja'], 'the save holds no habitat items');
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
  assert.deepEqual({ ...SA.hotbar.pressKey('2') }, { action: 'equip', id: 'cepillo' });
  assert.equal(SA.inventory.equipped(), 'cepillo');
  // pressing the equipped slot's key keeps it in hand
  assert.equal(SA.hotbar.pressKey('2').action, 'equip');
  assert.equal(SA.inventory.equipped(), 'cepillo');
  assert.equal(SA.hotbar.pressKey('4').id, 'pinzas');
  assert.deepEqual({ ...SA.hotbar.pressKey('0') }, { action: 'unequip', id: 'pinzas' });
  assert.equal(SA.inventory.equipped(), null);
  assert.equal(SA.hotbar.pressKey('0').action, 'none');   // already empty-handed
  for (const k of ['9', 'a', '10', '', ' ', undefined, null, 3, 'Digit1']) {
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
  for (const n of [0, 9, 13, -1, 1.5, NaN, '1', null, undefined]) assert.equal(SA.hotbar.tapSlot(n).action, 'none', String(n));
  assert.equal(SA.inventory.equipped(), null);
});

test('slots show counts, follow inventory changes and cap at nine', () => {
  const { SA } = setup();
  SA.inventory.add('fresa', 3);
  SA.inventory.add('hoja', 2);
  const s = SA.hotbar.slots();
  assert.equal(s.length, 10);
  assert.deepEqual(plain(s.slice(8).map((x) => [x.slot, x.id, x.count])),[[9, 'fresa', 3], [10, 'hoja', 2]]);
  assert.equal(SA.hotbar.pressKey('9').id, 'fresa');
  assert.equal(SA.hotbar.slots()[8].equipped, true);
  // using up the equipped item empties hands and the slot closes up
  SA.inventory.remove('fresa', 3);
  assert.equal(SA.inventory.equipped(), null);
  assert.equal(SA.hotbar.slotItem(9), 'hoja');
  assert.equal(SA.hotbar.slotItem(10), null);
  // the shipped items stay under the cap: register a few fixture finds to hit it
  const extra = ['aaa', 'bbb', 'ccc', 'ddd'].map((id) => ({ id, icon: '?', name: { es: 'la ' + id, en: id }, gender: 'f', kind: 'find', stackable: true }));
  SA.data.register('items', extra);
  for (const id of ['fresa', 'aaa', 'bbb', 'ccc', 'ddd']) SA.inventory.add(id);
  assert.equal(SA.hotbar.slots().length, SA.hotbar.MAX_SLOTS);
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
  assert.equal(again.hotbar.slots()[2].equipped, true);
  again.hotbar.tapSlot(3);
  again.save.flush();
  assert.equal(setup(storage).SA.inventory.equipped(), null);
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

test('hotbar view: one big icon button per item, count badge, highlighted equipped slot, re-renders on change', () => {
  const { SA } = setup();
  const view = loadGame([...FILES, 'game/icons.js', 'game/ui/hotbar-view.js'], { localStorage: fakeStorage() });
  view.save.load();
  const { doc } = fakeDoc();
  const v = view.hotbarView.create(doc);
  const bar = v.element;
  assert.equal(bar.children.length, 8);
  // AS-0461: las pinzas show the drawn tweezers (inline SVG), not an emoji
  assert.ok(bar.children[3].innerHTML.startsWith('<svg') && bar.children[3].innerHTML.includes('M12 2 L8.6 13'), 'the pinzas slot is the drawn tweezers icon');
  assert.deepEqual(bar.children.map((b) => (b.textContent || '').replace(/\d+$/, '')), ['📷', '🪮', '🫗', '', '🌳', '🌼', '💧', '🌉']);
  assert.deepEqual(bar.children.slice(4).map((b) => b.children[0].textContent), ['2', '1', '3', '3'], 'star cost shown as a small number');
  assert.equal(bar.children[0].attrs['aria-label'], 'la cámara');
  assert.ok(bar.children.every((b) => b.style.width === '72px' && b.style.height === '72px'));
  assert.ok(bar.children.slice(0, 4).every((b) => b.children.length === 0));
  assert.ok(bar.children.every((b) => b.attrs['aria-pressed'] === 'false'));

  bar.children[1].on.pointerdown({ preventDefault() {}, stopPropagation() {} });   // tap slot 2
  assert.equal(view.inventory.equipped(), 'cepillo');
  assert.equal(bar.children[1].attrs['aria-pressed'], 'true');
  assert.match(bar.children[1].style.cssText, /#ff9f1c/);
  assert.doesNotMatch(bar.children[0].style.cssText, /#ff9f1c/);

  bar.children[1].on.pointerdown({ preventDefault() {}, stopPropagation() {} });   // tap again: hands empty
  assert.equal(view.inventory.equipped(), null);
  assert.ok(bar.children.every((b) => b.attrs['aria-pressed'] === 'false'));

  view.inventory.add('fresa', 4);                                               // external change, picked up by update()
  v.update();
  assert.equal(bar.children.length, 9);
  assert.equal(bar.children[8].children[0].textContent, '4');
  const before = bar.children[0];
  v.update();
  assert.equal(bar.children[0], before, 'no rebuild when nothing changed');

  view.hotbar.pressKey('9');                                                       // key press, then update()
  v.update();
  assert.equal(bar.children[8].attrs['aria-pressed'], 'true');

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

  tapSlot(v, 1);                                                                          // equip el cepillo
  assert.equal(chip.textContent, '🪮 el cepillo');
  assert.equal(chip.style.display, 'flex');
  assert.deepEqual(said, ['item:cepillo']);
  assert.match(g.hotbarView ? v.element.children[1].style.cssText : '', /#ff9f1c/);       // the slot ring is unchanged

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

  g.hotbar.pressKey('0'); v.update();
  assert.equal(chip.style.display, 'none');
  assert.equal(said.length, 2);                                                           // unequip is silent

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
  tapSlot(v, 1);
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
