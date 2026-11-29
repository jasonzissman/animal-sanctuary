import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const KEY = 'santuario_save_v1';
const plain = (o) => JSON.parse(JSON.stringify(o));
const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js',
  'game/data/vocab.js', 'game/data/foods.js', 'game/data/items.js', 'game/save.js', 'game/inventory.js'];

function fakeStorage(initial = {}) {
  const m = new Map(Object.entries(initial));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
}

function setup(storage = fakeStorage()) {
  const SA = loadGame(FILES, { localStorage: storage });
  SA.save.load();
  return SA;
}

test('items data: starting tools, foods reusing foods.js ids, finds; articles agree with gender', () => {
  const SA = setup();
  const items = SA.data.all('items');
  const ids = items.map((i) => i.id);
  for (const id of ['camara', 'cepillo', 'botella', 'pinzas', 'fresa', 'hoja']) {
    assert.ok(ids.includes(id), id);
  }
  assert.ok(!ids.includes('esponja'), 'la esponja is gone (AS-0455)');
  assert.equal(SA.data.get('items', 'botella').icon, 'icon:botella');
  assert.equal(SA.data.get('items', 'botella').name.es, 'la botella de agua');
  for (const id of ['flor', 'roca']) {
    assert.ok(!ids.includes(id), id + ' is not collectible');
    assert.equal(SA.data.all('vocab').filter((v) => v.key === 'item:' + id || v.key === 'found:' + id).length, 0, id + ' has no vocab');
  }
  assert.equal(SA.data.get('items', 'camara').name.es, 'la cámara');
  assert.equal(SA.data.get('items', 'fresa').name.es, 'la fresa');
  assert.deepEqual(plain(items.filter((i) => i.kind === 'food').map((i) => i.id)), ['fresa'], 'strawberries are the only food item');
  assert.deepEqual(plain(SA.data.all('foods').map((f) => f.id)), ['fresa']);
  assert.ok(items.filter((i) => i.kind === 'food').every((i) => SA.data.get('foods', i.id)));
  assert.ok(items.filter((i) => i.kind === 'tool').every((i) => !i.stackable));
  assert.ok(!ids.includes('espina') && !SA.data.all('vocab').some((v) => v.key === 'item:espina'), 'la espina is gone (AS-0460): a pulled thorn is not kept');
  assert.deepEqual(plain(SA.save.STARTING_KIT), ['camara', 'cepillo', 'botella', 'pinzas']);
  assert.ok(SA.save.STARTING_KIT.every((id) => SA.data.get('items', id).kind === 'tool'));
});

test('items validation rejects bad data', () => {
  const SA = setup();
  const ok = { id: 'x', icon: '?', name: { es: 'la x', en: 'x' }, gender: 'f', kind: 'find', stackable: true };
  const bad = [
    { ...ok, id: 'X1' }, { ...ok, name: { es: 'x', en: 'x' } }, { ...ok, name: { es: 'la x', en: '' } },
    { ...ok, gender: 'm' }, { ...ok, gender: 'n' }, { ...ok, icon: '' }, { ...ok, kind: 'toy' }, { ...ok, stackable: 1 },
    { ...ok, kind: 'tool' }, { ...ok, kind: 'food', id: 'nofood' },
  ];
  for (const b of bad) assert.throws(() => SA.data.register('items', [b]), undefined, JSON.stringify(b));
  assert.doesNotThrow(() => SA.data.register('items', [ok]));
});

test('a save holding la esponja migrates it to la botella (AS-0455), keeping its slot, count and equipped state', () => {
  const old = { version: 7, stars: 4, inventory: { items: [{ id: 'camara', count: 1 }, { id: 'cepillo', count: 1 }, { id: 'esponja', count: 1 },
    { id: 'pinzas', count: 1 }, { id: 'fresa', count: 2 }], equipped: 'esponja' } };
  const SA = setup(fakeStorage({ [KEY]: JSON.stringify(old) }));
  assert.deepEqual(plain(SA.inventory.list().map((i) => i.id)), ['camara', 'pinzas', 'botella', 'cepillo', 'fresa']);
  assert.equal(SA.inventory.has('esponja'), false);
  assert.equal(SA.inventory.equipped(), 'botella');
  assert.equal(SA.inventory.count('fresa'), 2);
  // a save that somehow holds both keeps one bottle
  const both = { ...old, inventory: { items: [{ id: 'esponja', count: 1 }, { id: 'botella', count: 1 }], equipped: null } };
  assert.deepEqual(plain(setup(fakeStorage({ [KEY]: JSON.stringify(both) })).inventory.list().map((i) => i.id)), ['botella']);
});

test('AS-0383: an old save holding rocks (inventory, equipped, placed props) loads cleanly with them dropped', () => {
  const old = { version: 7, stars: 3, placedProps: [{ id: 'p1', prop: 'roca', x: 4, z: 4 }, { id: 'p2', prop: 'arbol', x: 8, z: 8 }],
    inventory: { items: [{ id: 'camara', count: 1 }, { id: 'roca', count: 5 }, { id: 'fresa', count: 2 }], equipped: 'roca' } };
  const SA = setup(fakeStorage({ [KEY]: JSON.stringify(old) }));
  assert.deepEqual(plain(SA.inventory.list().map((i) => i.id)), ['camara', 'fresa']);
  assert.equal(SA.inventory.has('roca'), false);
  assert.equal(SA.inventory.equipped(), null);
  assert.deepEqual(plain(SA.save.get().placedProps.map((r) => r.prop)), ['arbol']);
  assert.equal(SA.save.get().stars, 3);
});

test('a save holding la venda migrates it to las pinzas (AS-0459), keeping its slot and equipped state; the hotbar size is unchanged', () => {
  const old = { version: 7, stars: 2, inventory: { items: [{ id: 'camara', count: 1 }, { id: 'cepillo', count: 1 }, { id: 'botella', count: 1 },
    { id: 'venda', count: 1 }, { id: 'fresa', count: 2 }], equipped: 'venda' } };
  const SA = setup(fakeStorage({ [KEY]: JSON.stringify(old) }));
  assert.deepEqual(plain(SA.inventory.list().map((i) => i.id)), ['camara', 'pinzas', 'botella', 'cepillo', 'fresa']);
  assert.equal(SA.inventory.has('venda'), false);
  assert.equal(SA.inventory.equipped(), 'pinzas');
  assert.equal(SA.save.get().stars, 2);
  assert.equal(SA.save.STARTING_KIT.length, 4, 'the kit keeps its four tools');
  const both = { ...old, inventory: { items: [{ id: 'venda', count: 1 }, { id: 'pinzas', count: 1 }], equipped: null } };
  assert.deepEqual(plain(setup(fakeStorage({ [KEY]: JSON.stringify(both) })).inventory.list().map((i) => i.id)), ['pinzas']);
});

test('las pinzas: item and vocab are feminine plural, the icon is a placeholder (not 🌵 or 🪡), and la venda is gone', () => {
  const SA = setup();
  const it = SA.data.get('items', 'pinzas');
  assert.equal(it.name.es, 'las pinzas');
  assert.equal(it.gender, 'f');
  assert.equal(it.kind, 'tool');
  assert.ok(!['🌵', '🪡', '🩹'].includes(it.icon));
  assert.equal(SA.data.get('vocab', 'item:pinzas').es, 'las pinzas');
  assert.ok(!SA.data.all('items').some((i) => i.id === 'venda'));
  assert.equal(SA.data.all('vocab').filter((v) => v.key === 'item:venda').length, 0, 'no vocab for la venda');
});

test('a new save starts with camera, brush, water bottle and tweezers; nothing equipped', () => {
  const SA = setup();
  assert.deepEqual(plain(SA.inventory.list()), ['camara', 'pinzas', 'botella', 'cepillo'].map((id) => ({ id, count: 1 })));
  assert.equal(SA.inventory.equipped(), null);
  assert.equal(SA.inventory.has('camara'), true);
  assert.equal(SA.inventory.count('fresa'), 0);
});

test('add/remove/count: stackables stack, tools do not, unknown or bad amounts are refused', () => {
  const SA = setup();
  const inv = SA.inventory;
  assert.equal(inv.add('fresa'), true);
  assert.equal(inv.add('fresa', 2), true);
  assert.equal(inv.count('fresa'), 3);
  for (const gone of ['platano', 'zanahoria', 'pez']) assert.equal(inv.add(gone), false, gone + ' is no longer an item');
  assert.equal(inv.add('camara'), false);
  assert.equal(inv.count('camara'), 1);
  for (const bad of ['nope', undefined, null, 42]) assert.equal(inv.add(bad), false);
  for (const n of [0, -1, 1.5, NaN, '2']) assert.equal(inv.add('hoja', n), false);
  assert.equal(inv.count('hoja'), 0);
  assert.equal(inv.add('espina'), false, 'the espina item is gone (AS-0460)');
  assert.equal(inv.add('flor'), false);
  assert.equal(inv.add('flor'), false);
  assert.equal(inv.remove('fresa'), true);
  assert.equal(inv.count('fresa'), 2);
  assert.equal(inv.remove('fresa', 3), false);
  assert.equal(inv.count('fresa'), 2);
  assert.equal(inv.remove('fresa', 2), true);
  assert.equal(inv.has('fresa'), false);
  assert.equal(inv.remove('fresa'), false);
  assert.equal(inv.remove('hoja', 0), false);
});

test('list() follows items.js order and ignores unknown ids kept in the save', () => {
  const SA = setup();
  SA.inventory.add('hoja');
  SA.inventory.add('fresa', 2);
  SA.save.update({ inventory: { items: [...SA.save.get().inventory.items, { id: 'mystery', count: 1 }] } });
  assert.deepEqual(plain(SA.inventory.list().map((i) => i.id)), ['camara', 'pinzas', 'botella', 'cepillo', 'fresa', 'hoja']);
  assert.equal(SA.inventory.list().find((i) => i.id === 'fresa').count, 2);
});

test('equip works only for items you hold; removing the equipped item unequips it', () => {
  const SA = setup();
  const inv = SA.inventory;
  assert.equal(inv.equip('fresa'), false);
  assert.equal(inv.equip('nope'), false);
  assert.equal(inv.equipped(), null);
  assert.equal(inv.equip('cepillo'), true);
  assert.equal(inv.equipped(), 'cepillo');
  assert.equal(inv.equip('fresa'), false);
  assert.equal(inv.equipped(), 'cepillo');
  inv.add('fresa', 2);
  assert.equal(inv.equip('fresa'), true);
  inv.remove('fresa');
  assert.equal(inv.equipped(), 'fresa');
  inv.add('hoja');
  assert.equal(inv.equipped(), 'fresa');
  inv.remove('fresa');
  assert.equal(inv.equipped(), null);
  inv.equip('pinzas');
  inv.unequip();
  assert.equal(inv.equipped(), null);
});

test('inventory survives a reload (flush then load in a fresh game)', () => {
  const storage = fakeStorage();
  const a = setup(storage);
  a.inventory.add('fresa', 3);
  a.inventory.remove('botella');
  a.inventory.equip('fresa');
  assert.equal(a.save.flush(), true);
  const b = setup(storage);
  assert.equal(b.inventory.count('fresa'), 3);
  assert.equal(b.inventory.has('botella'), false);
  assert.equal(b.inventory.equipped(), 'fresa');
  assert.deepEqual(plain(b.inventory.list().map((i) => i.id)), ['camara', 'pinzas', 'cepillo', 'fresa']);
});

test('a v2 save migrates: gets the starting kit, keeps everything else', () => {
  const old = { version: 2, stars: 9, unlockedAnimals: ['conejo'], placedProps: [], rounds: { completed: 4, streak: 1 },
    settings: { muted: true, english: false, scaffold: 2 }, stats: { unlocks: { 'a|b|1': 2 } } };
  const SA = setup(fakeStorage({ [KEY]: JSON.stringify(old) }));
  assert.equal(SA.save.get().version, SA.save.VERSION);
  assert.equal(SA.save.get().stars, 9);
  assert.deepEqual(plain(SA.inventory.list().map((i) => i.id)), ['camara', 'pinzas', 'botella', 'cepillo']);
  assert.equal(SA.inventory.equipped(), null);
});

test('a v1 and an unversioned save also reach the starting kit', () => {
  for (const old of [{ version: 1, stars: 1 }, { stars: 1 }]) {
    const SA = setup(fakeStorage({ [KEY]: JSON.stringify(old) }));
    assert.equal(SA.inventory.count('pinzas'), 1);
  }
});

test('save normalises a damaged inventory: bad entries dropped, unowned equip cleared, missing gets the kit', () => {
  const n = (inventory) => {
    const SA = setup(fakeStorage({ [KEY]: JSON.stringify({ version: 3, inventory }) }));
    return plain(SA.save.get().inventory);
  };
  const kit = n(undefined);
  assert.equal(kit.items.length, 4);
  assert.deepEqual(n('x'), kit);
  assert.deepEqual(n({ items: 'x', equipped: 'camara' }), kit);
  assert.deepEqual(n({ items: [], equipped: 'camara' }), { items: [], equipped: null });
  assert.deepEqual(n({ items: [null, 5, { id: 'Bad' }, { id: 7, count: 1 }, { id: 'pez', count: 0 }, { id: 'pez', count: -2 },
    { id: 'fresa', count: 2.7 }, { id: 'fresa', count: 9 }], equipped: 'pez' }), { items: [{ id: 'fresa', count: 2 }], equipped: null });
  assert.deepEqual(n({ items: [{ id: 'fresa', count: 1 }], equipped: 'fresa' }), { items: [{ id: 'fresa', count: 1 }], equipped: 'fresa' });
  // AS-0460: a thorn is not kept any more: a saved espina is dropped, and so is the equipped one
  assert.deepEqual(n({ items: [{ id: 'camara', count: 1 }, { id: 'espina', count: 3 }], equipped: 'espina' }), { items: [{ id: 'camara', count: 1 }], equipped: null });
});

test('old saves holding flor or other foods load cleanly with them removed (also the equipped one)', () => {
  for (const equipped of ['flor', 'platano', 'zanahoria', 'pez', 'fresa']) {
    const inventory = { items: [{ id: 'camara', count: 1 }, { id: 'flor', count: 3 }, { id: 'platano', count: 2 },
      { id: 'zanahoria', count: 1 }, { id: 'pez', count: 4 }, { id: 'fresa', count: 2 }], equipped };
    const SA = setup(fakeStorage({ [KEY]: JSON.stringify({ version: 3, stars: 4, inventory }) }));
    assert.deepEqual(plain(SA.save.get().inventory), { items: [{ id: 'camara', count: 1 }, { id: 'fresa', count: 2 }], equipped: equipped === 'fresa' ? 'fresa' : null });
    assert.deepEqual(plain(SA.inventory.list().map((i) => i.id)), ['camara', 'fresa']);
    for (const gone of ['flor', 'platano', 'zanahoria', 'pez']) assert.equal(SA.inventory.count(gone), 0, gone);
    assert.equal(SA.save.get().stars, 4);
  }
});

test('AS-0351: the leaves of Mission 9 (hoja) are a real item the bag can hold (AS-0487: a reload with no active mission drops them)', () => {
  const SA = setup();
  assert.equal(SA.inventory.add('hoja', 3), true);
  assert.equal(SA.inventory.count('hoja'), 3);
  const inventory = { items: [{ id: 'camara', count: 1 }, { id: 'hoja', count: 3 }, { id: 'palo', count: 2 }], equipped: null };
  const again = setup(fakeStorage({ [KEY]: JSON.stringify({ version: 3, inventory }) }));
  assert.equal(again.inventory.count('hoja'), 0, 'see test/mission-items.test.js');
});

test('inventory keeps working without localStorage (in-memory fallback)', () => {
  const SA = loadGame(FILES);
  assert.equal(SA.inventory.add('hoja'), true);
  assert.equal(SA.inventory.equip('hoja'), true);
  assert.equal(SA.inventory.equipped(), 'hoja');
});
