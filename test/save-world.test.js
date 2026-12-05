import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

// AS-0738: saved world positions follow the current map bounds (SA.save migrate()).
const plain = (o) => JSON.parse(JSON.stringify(o));
const KEY = 'santuario_save_v1';
const CORRUPT = 'santuario_save_v1_corrupt';
const NEW_BOUNDS = { minX: -160, maxX: 160, minZ: -50, maxZ: 50 };   // 320 x 100
const OLD_BOUNDS = { minX: -112, maxX: 112, minZ: -36, maxZ: 36 };   // 224 x 72

function fakeStorage(initial = {}) {
  const m = new Map(Object.entries(initial));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), _m: m };
}

/** Loads game/save.js; `bounds` becomes SA.map.BOUNDS (null = no SA.map at all). */
function setup({ storage = fakeStorage(), bounds = NEW_BOUNDS } = {}) {
  const SA = loadGame(['game/sa.js', 'game/save.js'], { localStorage: storage, setTimeout: () => 1, clearTimeout: () => {}, addEventListener: () => {} });
  if (bounds) SA.map = { BOUNDS: { ...bounds } };
  return { SA, save: SA.save, storage };
}
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} should be ${b}`);
const withSave = (data, opts) => setup({ ...opts, storage: fakeStorage({ [KEY]: JSON.stringify(data) }) });

test('an old 224 x 72 save is scaled onto the 320 x 100 map, in bounds, with nothing else lost', () => {
  const old = { version: 7, stars: 9, unlockedAnimals: ['conejo'], note: 'kept',
    placedProps: [{ id: 'p1', prop: 'arbol', x: 56, z: -18 }, { id: 'p2', prop: 'estanque', x: -112, z: 36 }],
    carried: { mission: 'huevo', seed: 3, x: 28, z: 9 }, player: { x: 112, z: -36, facing: 1 },
    pets: [{ id: 'conejo#2', x: 0, z: 0 }] };
  const s = plain(withSave(old).save.load());
  near(s.placedProps[0].x, 80); near(s.placedProps[0].z, -25);
  near(s.placedProps[1].x, -160); near(s.placedProps[1].z, 50);
  assert.equal(s.placedProps[0].prop, 'arbol');
  near(s.carried.x, 40); near(s.carried.z, 12.5); assert.equal(s.carried.seed, 3);
  near(s.player.x, 160); near(s.player.z, -50); assert.equal(s.player.facing, 1);
  near(s.pets[0].x, 0); near(s.pets[0].z, 0);
  assert.deepEqual(s.world, NEW_BOUNDS, 'the save records the bounds it now matches');
  assert.equal(s.stars, 9); assert.deepEqual(s.unlockedAnimals, ['conejo']); assert.equal(s.note, 'kept');
});

test('a save stamped with its own world is rescaled from that box and out-of-range positions are clamped', () => {
  const old = { version: 7, world: { minX: -80, maxX: 80, minZ: -25, maxZ: 25 },
    placedProps: [{ id: 'p1', prop: 'arbol', x: 40, z: 25 }, { id: 'p2', prop: 'arbol', x: 999, z: -999 }] };
  const s = plain(withSave(old).save.load());
  near(s.placedProps[0].x, 80); near(s.placedProps[0].z, 50);
  near(s.placedProps[1].x, 160); near(s.placedProps[1].z, -50);
});

test('same-size map: positions stay put (only clamped); fresh saves and update() carry the world stamp', () => {
  const old = { version: 7, world: NEW_BOUNDS, placedProps: [{ id: 'p1', prop: 'arbol', x: 10.5, z: -3 }, { id: 'p2', prop: 'arbol', x: 500, z: 0 }] };
  const s = plain(withSave(old).save.load());
  assert.equal(s.placedProps[0].x, 10.5); assert.equal(s.placedProps[0].z, -3); assert.equal(s.placedProps[1].x, 160);
  const b = setup();
  b.save.load();
  assert.deepEqual(plain(b.save.update({ stars: 2 }).world), NEW_BOUNDS);
  b.save.flush();
  assert.deepEqual(plain(JSON.parse(b.storage.getItem(KEY)).world), NEW_BOUNDS, 'a new save is written with its bounds');
  const c = setup({ bounds: null });   // no SA.map at all: the old map is the current one
  assert.deepEqual(plain(c.save.update({ stars: 1 }).world), OLD_BOUNDS);
  const d = plain(withSave({ version: 7, placedProps: [{ id: 'p1', prop: 'arbol', x: 30, z: 7 }] }, { bounds: OLD_BOUNDS }).save.load());
  assert.equal(d.placedProps[0].x, 30); assert.equal(d.placedProps[0].z, 7);
});

test('bad or partial positions are left alone, nothing is wiped, and a flushed migration is not scaled twice', () => {
  const old = { version: 7, stars: 4, world: 'big', player: 'here',
    placedProps: [{ id: 'p1', prop: 'arbol', x: null, z: 5 }, 7, { id: 'p2', prop: 'arbol', x: 112, z: 36 }], pets: { x: 1 }, followers: [null, { x: 5 }] };
  const st = fakeStorage({ [KEY]: JSON.stringify(old) });
  const first = setup({ storage: st });
  const s = plain(first.save.load());
  assert.equal(st._m.has(CORRUPT), false, 'not treated as corrupt');
  assert.equal(s.stars, 4);
  assert.deepEqual(s.placedProps[0], { id: 'p1', prop: 'arbol', x: null, z: 5 });
  assert.equal(s.placedProps[1], 7);
  near(s.placedProps[2].x, 160); near(s.placedProps[2].z, 50);
  assert.equal(s.player, 'here');
  assert.deepEqual(s.followers, [null, { x: 5 }]);
  assert.deepEqual(s.world, NEW_BOUNDS);
  first.save.update({ stars: 5 }); first.save.flush();
  const again = plain(setup({ storage: st }).save.load());
  assert.equal(again.stars, 5);
  near(again.placedProps[2].x, 160);
  assert.deepEqual(again.world, NEW_BOUNDS);
});

test('garbage and storage-less runs do not crash, and the corrupt copy is kept (AS-0738)', () => {
  const st = fakeStorage({ [KEY]: '{not json' });
  const s = setup({ storage: st }).save.load();
  assert.equal(s.stars, 0);
  assert.equal(st._m.get(CORRUPT), '{not json');
  const none = setup({ storage: null });
  none.save.load();
  assert.equal(none.save.update({ stars: 1 }).stars, 1);
});
