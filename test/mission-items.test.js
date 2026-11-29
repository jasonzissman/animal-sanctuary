// AS-0487 (slice 2 of AS-0397): mission 'find' items ride in the hotbar's one mission slot only while the active mission needs them,
// are released when it ends, and a stored save keeps only the set + what the active mission needs. Pure logic in node:vm.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const KEY = 'santuario_save_v1';
const plain = (o) => JSON.parse(JSON.stringify(o));
const BASE = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/plants.js', 'game/data/animals.js',
  'game/data/vocab.js', 'game/data/props.js', 'game/data/foods.js', 'game/data/items.js', 'game/save.js', 'game/inventory.js'];
const MISSIONS = ['game/data/step-kinds.js', 'game/data/missions.js', 'game/missions.js', 'game/mission-items.js', 'game/hotbar.js'];

function fakeStorage(initial = {}) {
  const m = new Map(Object.entries(initial));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
}

function setup(files = [...BASE, ...MISSIONS], storage = fakeStorage()) {
  const SA = loadGame(files, { localStorage: storage });
  SA.save.load();
  return SA;
}

// Put the mission list in a state where `id` is the active mission on `step` (everything before it is done).
function activate(SA, id, step = 0) {
  const rows = SA.data.all('missions').sort((a, b) => a.n - b.n);
  const done = rows.slice(0, rows.findIndex((r) => r.id === id)).map((r) => r.id);
  SA.save.update({ missions: { done, active: { id, step, seed: 7, replay: false, wait: null } } });
}
const go = (SA, step) => SA.save.update({ missions: { active: { step } } });
const finds = (SA) => plain(SA.hotbar.slots().filter((s) => s.kind === 'find').map((s) => s.id));

test('forSteps: the current step item first, later steps after, no duplicates, only known find items; keeps are added', () => {
  const SA = setup();
  const steps = [{ item: 'palo' }, { item: 'cubo' }, { item: 'hoja' }, { kind: 'goTo' }, { item: 'palo' }, { item: 'fresa' }];
  assert.deepEqual(plain(SA.missionItems.forSteps(steps, 0)), ['palo', 'hoja'], 'cubo is no item, fresa is food, palo once');
  assert.deepEqual(plain(SA.missionItems.forSteps(steps, 2)), ['hoja', 'palo']);
  assert.deepEqual(plain(SA.missionItems.forSteps(steps, 5)), []);
  assert.deepEqual(plain(SA.missionItems.forSteps(steps, 5, ['bellota', 'bellota', 'camara'])), ['bellota'], 'keeps join in, once; a tool is not a find');
  assert.deepEqual(plain(SA.missionItems.forSteps(null, 0)), []);
  assert.equal(SA.missionItems.isFind('pluma'), true);
  assert.equal(SA.missionItems.isFind('camara'), false);
  assert.equal(SA.missionItems.isFind('nope'), false);
  assert.deepEqual(plain(SA.missionItems.needed()), [], 'no mission running');
});

test('Mission 6: la pluma shows in the mission slot only while a step needs it, and is gone after the give', () => {
  const SA = setup();
  activate(SA, 'aguila', 0);
  assert.deepEqual(plain(SA.missionItems.needed()), ['pluma']);
  assert.equal(SA.inventory.add('pluma'), true);
  go(SA, 2);                                                       // walking to the nest: the feather is still needed
  assert.deepEqual(finds(SA), ['pluma']);
  const slot = SA.hotbar.slots().find((s) => s.id === 'pluma');
  assert.equal(slot.slot, SA.hotbar.MAX_SLOTS, 'it is the one extra slot after the 9-item set');
  go(SA, 3);
  SA.inventory.remove('pluma');                                    // the give step takes it out of the bag
  assert.deepEqual(finds(SA), [], 'gone once delivered');
  SA.inventory.add('pluma');                                       // a leftover on the photo step: nothing needs it, so it is not on the bar
  go(SA, 4);
  assert.deepEqual(finds(SA), []);
  assert.equal(SA.hotbar.slots().length, 10, '✋ + nine');
});

test('a find held with no mission running never shows on the bar', () => {
  const SA = setup();
  SA.inventory.add('pluma');
  SA.inventory.add('bellota');
  assert.deepEqual(finds(SA), []);
  assert.equal(SA.hotbar.slotItem(10), null);
});

test('Mission 9: three stackable finds are held but only ONE rides in the slot, the one the current step names first', () => {
  const SA = setup();
  activate(SA, 'hogar', 4);                                        // place sticks
  SA.inventory.add('palo', 3); SA.inventory.add('hoja', 3); SA.inventory.add('hierba', 1);
  assert.deepEqual(finds(SA), ['palo']);
  go(SA, 5);
  assert.deepEqual(finds(SA), ['hoja']);
  go(SA, 6);
  assert.deepEqual(finds(SA), ['hierba']);
  assert.equal(SA.hotbar.slots().length, SA.hotbar.MAX_SLOTS + 1, 'the ✋ slot is extra');
  go(SA, 7);                                                       // the photo: nothing is needed any more
  assert.deepEqual(finds(SA), []);
});

test('AS-0488: progress() counts the held items of the current collect step; the slot and signature follow it', () => {
  const SA = setup();
  assert.equal(SA.missionItems.progress(), null, 'no mission running');
  activate(SA, 'hogar', 0);                                        // collect 3 palos
  assert.deepEqual(plain(SA.missionItems.progress()), { item: 'palo', have: 0, n: 3 });
  SA.inventory.add('palo');
  assert.deepEqual(plain(SA.missionItems.progress()), { item: 'palo', have: 1, n: 3 });
  const slot = () => SA.hotbar.slots().find((s) => s.id === 'palo');
  assert.equal(slot().progress, 1, 'a single palo still gets a digit');
  const sig1 = SA.hotbar.signature();
  SA.inventory.add('palo');
  assert.equal(slot().progress, 2);
  assert.notEqual(SA.hotbar.signature(), sig1, 'the view re-renders when one more is gathered');
  SA.inventory.add('palo', 5);
  assert.equal(SA.missionItems.progress().have, 3, 'capped at n');
  go(SA, 2);                                                       // collect hierba (n 1): no count
  SA.inventory.add('hierba');
  assert.equal(SA.missionItems.progress(), null);
  assert.equal(SA.hotbar.slots().find((s) => s.id === 'hierba').progress, undefined);
  go(SA, 3);                                                       // goTo: no item named
  assert.equal(SA.missionItems.progress(), null);
  assert.equal(SA.hotbar.slots().filter((s) => s.id !== 'palo').every((s) => s.progress === undefined), true, 'tools carry no progress');
});

test('Mission 8: the gift acorn (a mission `keeps` item no step names) shows until the mission ends', () => {
  const SA = setup();
  activate(SA, 'ladrones', 4);
  SA.inventory.add('bellota');
  assert.deepEqual(finds(SA), ['bellota']);
});

test('Mission 5 and 11: the sombrilla and the carta show while carried and are gone after delivery', () => {
  const SA = setup();
  activate(SA, 'doctor', 6);
  SA.inventory.add('sombrilla');
  assert.deepEqual(finds(SA), ['sombrilla']);
  go(SA, 7);
  SA.inventory.remove('sombrilla');
  assert.deepEqual(finds(SA), []);
  activate(SA, 'mensaje', 1);
  SA.inventory.add('carta');
  assert.deepEqual(finds(SA), ['carta'], 'held through the spoken legs');
  go(SA, 5);
  SA.inventory.remove('carta');
  assert.deepEqual(finds(SA), []);
});

test('completing a mission releases every find still in the bag (the set stays)', () => {
  const SA = setup();
  activate(SA, 'aguila', 3);
  SA.inventory.add('pluma'); SA.inventory.add('hoja', 2); SA.inventory.add('fresa', 2); SA.inventory.equip('pluma');
  go(SA, 4);
  assert.equal(SA.missions.complete().status, 'complete');
  assert.equal(SA.inventory.count('pluma'), 0);
  assert.equal(SA.inventory.count('hoja'), 0);
  assert.equal(SA.inventory.equipped(), null, 'the released item was in hand');
  assert.equal(SA.inventory.count('fresa'), 2, 'the strawberries are the set, not a mission item');
  assert.equal(SA.inventory.count('camara'), 1);
});

test('abandoning a mission releases its finds; restarting one starts with none (even a stale one it would need)', () => {
  const SA = setup();
  activate(SA, 'aguila', 2);
  SA.inventory.add('pluma');
  assert.equal(SA.missions.abandon().ok, true);
  assert.equal(SA.inventory.count('pluma'), 0);
  SA.save.update({ missions: { done: ['mama', 'huevo', 'perrito', 'fiesta', 'doctor', 'aguila'] } });
  SA.inventory.add('pluma');                                       // a leftover from somewhere, then a replay of Mission 6
  const started = SA.missions.start('aguila');
  assert.equal(started.ok, true);
  assert.equal(started.replay, true);
  assert.equal(SA.inventory.count('pluma'), 0, 'a fresh run begins with an empty mission slot');
});

test('every mission completes with its items shown while needed and none left in the bag afterwards', () => {
  const SA = setup();
  const rows = SA.data.all('missions').sort((a, b) => a.n - b.n);
  assert.ok(rows.length >= 12);
  for (const row of rows) {
    activate(SA, row.id, 0);
    for (let i = 0; i < row.steps.length; i++) {
      go(SA, i);
      const it = row.steps[i].item;
      if (SA.missionItems.isFind(it)) {
        SA.inventory.add(it);
        assert.ok(SA.missionItems.needed().includes(it), row.id + ' step ' + i + ' needs ' + it);
        assert.deepEqual(finds(SA).slice(0, 1), [it], row.id + ' step ' + i + ' shows ' + it);
      }
    }
    SA.inventory.add('pluma');                                     // a leftover that must not survive the end
    const res = SA.missions.complete();
    assert.equal(res.status, 'complete', row.id);
    assert.deepEqual(plain(SA.inventory.list().map((i) => i.id).filter((id) => SA.missionItems.isFind(id))), [], row.id + ' leaves no find behind');
    assert.deepEqual(finds(SA), []);
  }
});

test('save migration: an old save with off-set items and no mission loads as just the set', () => {
  const inventory = { items: [{ id: 'camara', count: 1 }, { id: 'pluma', count: 1 }, { id: 'mystery', count: 2 }, { id: 'hoja', count: 3 },
    { id: 'arbol', count: 1 }, { id: 'fresa', count: 2 }, { id: 'pinzas', count: 1 }], equipped: 'pluma' };
  const storage = fakeStorage({ [KEY]: JSON.stringify({ version: 7, stars: 5, inventory }) });
  const SA = setup([...BASE, ...MISSIONS], storage);
  assert.deepEqual(plain(SA.save.get().inventory), { items: [{ id: 'camara', count: 1 }, { id: 'fresa', count: 2 }, { id: 'pinzas', count: 1 }], equipped: null });
  assert.equal(SA.save.get().stars, 5);
  assert.deepEqual(finds(SA), []);
});

test('save migration: items the ACTIVE mission needs (now or later, or `keeps`) are kept, the rest dropped', () => {
  const inventory = { items: [{ id: 'camara', count: 1 }, { id: 'pluma', count: 1 }, { id: 'hoja', count: 3 }, { id: 'carta', count: 1 }], equipped: 'pluma' };
  const mk = (id, step) => fakeStorage({ [KEY]: JSON.stringify({ version: 7, inventory, missions: { done: [], active: { id, step, seed: 3, replay: false } } }) });
  let SA = setup([...BASE, ...MISSIONS], mk('aguila', 3));
  assert.deepEqual(plain(SA.save.get().inventory), { items: [{ id: 'camara', count: 1 }, { id: 'pluma', count: 1 }], equipped: 'pluma' });
  SA = setup([...BASE, ...MISSIONS], mk('aguila', 4));               // past the give step: the feather is no longer needed
  assert.deepEqual(plain(SA.save.get().inventory), { items: [{ id: 'camara', count: 1 }], equipped: null });
  SA = setup([...BASE, ...MISSIONS], mk('hogar', 5));
  assert.deepEqual(plain(SA.save.get().inventory.items.map((i) => i.id)), ['camara', 'hoja']);
  SA = setup([...BASE, ...MISSIONS], mk('ladrones', 4));
  assert.deepEqual(plain(SA.save.get().inventory.items.map((i) => i.id)), ['camara'], 'the acorn is only kept once it is in the bag; leftovers still go');
  const withAcorn = { items: [{ id: 'camara', count: 1 }, { id: 'bellota', count: 1 }, { id: 'pluma', count: 1 }], equipped: null };
  SA = setup([...BASE, ...MISSIONS], fakeStorage({ [KEY]: JSON.stringify({ version: 7, inventory: withAcorn, missions: { done: [], active: { id: 'ladrones', step: 4, seed: 1, replay: false } } }) }));
  assert.deepEqual(plain(SA.save.get().inventory.items.map((i) => i.id)), ['camara', 'bellota']);
});

test('save migration never drops a mission item when the mission data is not loaded yet; a bad read still never wipes the save', () => {
  const inventory = { items: [{ id: 'camara', count: 1 }, { id: 'pluma', count: 1 }], equipped: null };
  const storage = fakeStorage({ [KEY]: JSON.stringify({ version: 7, inventory, missions: { done: [], active: { id: 'aguila', step: 1, seed: 3, replay: false } } }) });
  const SA = setup(BASE, storage);                                  // no game/data/missions.js: the active row cannot be resolved
  assert.deepEqual(plain(SA.save.get().inventory.items.map((i) => i.id)), ['camara', 'pluma']);
  const bad = fakeStorage({ [KEY]: '{not json' });
  const SB = setup([...BASE, ...MISSIONS], bad);
  assert.equal(SB.save.get().version, SB.save.VERSION);
  assert.ok(bad.getItem(KEY + '_corrupt'), 'the unreadable save is backed up, not lost');
});

test('missions data: `keeps` must be a non-empty list of item ids', () => {
  const SA = setup();
  const row = SA.data.get('missions', 'ladrones');
  assert.deepEqual(plain(row.keeps), ['bellota']);
  const bad = (keeps) => assert.throws(() => SA.data.register('missions', [{ ...JSON.parse(JSON.stringify(row)), id: 'zz', n: 99, keeps }]), /keeps/);
  bad([]);
  bad('bellota');
  bad([3]);
});
