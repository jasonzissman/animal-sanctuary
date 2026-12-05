import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

// AS-0720: SA.solids, one list of every scenery footprint in a spatial grid; wander.js keeps centre + bodyRadius clear of it.
const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js', 'game/data/vocab.js',
  'game/data/foods.js', 'game/data/items.js', 'game/data/decor.js', 'game/mountain-trail.js', 'game/map.js', 'game/rocks.js', 'game/forest-paths.js', 'game/chase-cam.js', 'game/peaks.js', 'game/save.js', 'game/station.js', 'game/player.js', 'game/perch.js',
  'game/inventory.js', 'game/data/pickups.js', 'game/pickups.js', 'game/forest-streams.js', 'game/fallen-logs.js', 'game/desert-plan.js', 'game/surfaces.js',
  'game/rope-bridge.js', 'game/lookouts.js', 'game/jungle-plan.js', 'game/decor-plan.js', 'game/mountain-plan.js', 'game/grotto-plan.js',
  'game/animal-plan.js', 'game/solids.js', 'game/spacing.js', 'game/wander.js'];
const SA = loadGame(FILES);
const kinds = (list) => new Set(list.map((e) => e.kind));

test('the world list holds every kind of footprint', () => {
  const list = SA.solids.list();
  const k = kinds(list);
  for (const kind of ['tree', 'giant', 'rock', 'boulder', 'log', 'desert', 'station', 'lookout', 'bridge']) assert.ok(k.has(kind), `kind ${kind} present`);
  for (const e of list) assert.ok(e.shape === 'circle' ? e.r > 0 : e.x1 > e.x0 && e.z1 > e.z0, `${e.kind} has a real size`);
});

test('footprints match the plan modules and model sizes', () => {
  const list = SA.solids.list();
  for (const g of SA.junglePlan.get().giants) {
    const e = list.find((s) => s.kind === 'giant' && s.x === g.x && s.z === g.z);
    assert.ok(e, `${g.id} present`);
    assert.ok(e.r >= g.trunkR && e.r >= g.solidR, 'covers the trunk and its buttress roots');
  }
  const L = SA.desertPlan.get();
  for (const p of L.arch.pillars) assert.ok(list.some((s) => s.kind === 'desert' && s.x === p.x && s.z === p.z && s.r === L.arch.pillarR), 'arch pillar');
  for (const b of SA.mountainPlan.get().boulders) assert.ok(list.some((s) => s.kind === 'boulder' && s.x === b.x && s.z === b.z && s.r === b.r), 'boulder');
  assert.equal(list.filter((s) => s.kind === 'log').length, SA.fallenLogs.solids().length);
  for (const t of SA.lookouts.towers()) {
    const e = list.find((s) => s.kind === 'lookout' && Math.abs((s.x0 + s.x1) / 2 - t.x) < 1e-9 && Math.abs((s.z0 + s.z1) / 2 - t.z) < 1e-9);
    assert.ok(e && Math.abs(e.x1 - e.x0 - t.base) < 1e-9 && Math.abs(e.z1 - e.z0 - t.base) < 1e-9, 'tower base is a box');
  }
  const boxes = SA.station.collisionBoxes();
  assert.equal(list.filter((s) => s.kind === 'station').length, boxes.length);
  for (const b of boxes) assert.ok(list.some((s) => s.kind === 'station' && s.x0 === b.x0 && s.x1 === b.x1 && s.z0 === b.z0 && s.z1 === b.z1), 'station wall/crate is a box');
  assert.equal(list.filter((s) => s.kind === 'bridge').length, SA.surfaces.solids().length);
  const trees = SA.decorPlan.plan({ seed: 42 }).filter((d) => SA.data.get('decor', d.decor).kind);
  assert.ok(trees.length > 0 && trees.every((t) => list.some((s) => s.kind === 'tree' && s.x === t.x && s.z === t.z)), 'every decor tree has a trunk');
});

test('grid query matches a brute-force scan on a seeded world (circles and boxes)', () => {
  const rand = SA.map.rng(7);
  const entries = [];
  for (let i = 0; i < 400; i++) {
    const x = -120 + rand() * 240, z = -40 + rand() * 80;
    if (rand() < 0.3) entries.push({ kind: 'wall', shape: 'box', x0: x, x1: x + 0.3 + rand() * 9, z0: z, z1: z + 0.3 + rand() * 5 });
    else entries.push({ kind: 'tree', shape: 'circle', x, z, r: 0.2 + rand() * 3 });
  }
  SA.solids.build({ entries });
  const list = SA.solids.list();
  let hitsTotal = 0;
  for (let i = 0; i < 3000; i++) {
    const x = -125 + rand() * 250, z = -45 + rand() * 90, r = rand() * 4;
    const got = SA.solids.query(x, z, r).slice().sort((a, b) => a.id - b.id);
    const want = list.filter((e) => SA.solids.overlaps(e, x, z, r));
    assert.equal(got.map((e) => e.id).join(','), want.map((e) => e.id).join(','), `query ${x},${z},${r}`);
    assert.equal(SA.solids.blocked(x, z, r), want.length > 0);
    hitsTotal += want.length;
  }
  assert.ok(hitsTotal > 100, 'the seeded world is dense enough to matter');
  assert.equal(SA.solids.query(0, 0, 1), SA.solids.query(5, 5, 1), 'the result buffer is reused');
  SA.solids.build();
});

test('depth is 0 when clear and shrinks walking out of a solid', () => {
  SA.solids.build({ entries: [{ kind: 'wall', shape: 'box', x0: 0, x1: 4, z0: 0, z1: 2 }, { kind: 'tree', shape: 'circle', x: 20, z: 0, r: 1 }] });
  assert.equal(SA.solids.depth(10, 10, 1), 0);
  assert.ok(SA.solids.depth(2, 1, 0.5) > SA.solids.depth(4.2, 1, 0.5), 'inside is deeper than just touching');
  assert.equal(SA.solids.blocked(21.4, 0, 0.5, (e) => e.kind === 'tree'), false, 'skip ignores an entry');
  assert.equal(SA.solids.blocked(21.4, 0, 0.5), true);
  SA.solids.build();
});

test('wander rejects steps whose centre plus bodyRadius overlaps a jungle-giant trunk', () => {
  SA.solids.build();
  const g = SA.junglePlan.get().giants[0];
  const trunk = SA.solids.list().find((s) => s.kind === 'giant' && s.x === g.x && s.z === g.z);
  for (const bodyRadius of [0.4, 1.2]) {
    for (let seed = 1; seed <= 6; seed++) {
      // home beside the trunk: the wander circle (radius 4) reaches into it
      const w = SA.wander.create({ movement: 'corre', biome: 'selva', home: { x: g.x + trunk.r + bodyRadius + 0.6, z: g.z }, seed, radius: 4, bodyRadius });
      for (let t = 0; t < 120; t += 1 / 20) {
        const p = w.update(1 / 20);
        assert.ok(Math.hypot(p.x - g.x, p.z - g.z) >= trunk.r + bodyRadius - 1e-6, `seed ${seed}: body at ${p.x},${p.z} overlaps the trunk`);
      }
    }
  }
});

test('wander: an animal standing inside a solid may walk out', () => {
  SA.solids.build({ entries: [{ kind: 'rock', shape: 'circle', x: -9, z: 14, r: 1.5 }] });
  const w = SA.wander.create({ movement: 'corre', biome: 'bosque', home: { x: -9, z: 14 }, seed: 3, radius: 3, bodyRadius: 0.5 });
  let outside = false;
  for (let t = 0; t < 60; t += 1 / 20) { const p = w.update(1 / 20); if (Math.hypot(p.x + 9, p.z - 14) >= 2) outside = true; }
  assert.ok(outside, 'it walked out of the rock');
  SA.solids.build();
});

test('AS-0728: add / remove keep the list and the grid in sync (runtime scenery)', () => {
  SA.solids.build({ entries: [{ kind: 'tree', shape: 'circle', x: 50, z: 50, r: 1 }] });
  const before = SA.solids.list().length;
  assert.equal(SA.solids.blocked(0, 0, 0.5), false);
  const a = SA.solids.add({ kind: 'prop', shape: 'circle', x: 0, z: 0, r: 1, h: 0.8 });
  const b = SA.solids.add({ kind: 'log', shape: 'box', x0: 10, x1: 14, z0: 0, z1: 1 });
  assert.ok(a != null && b != null && a !== b, 'distinct ids');
  assert.equal(SA.solids.list().length, before + 2);
  assert.equal(SA.solids.blocked(0.5, 0, 0.3), true, 'found by blocked');
  assert.ok(SA.solids.depth(0, 0, 0.3) > 0, 'found by depth');
  const hit = SA.solids.query(12, 0.5, 0.2);
  assert.equal(hit.length, 1);
  assert.equal(hit[0].kind, 'log');
  assert.equal(SA.solids.query(0, 0, 0.2)[0].h, 0.8, 'height kept');
  assert.equal(SA.solids.blocked(20, 20, 1), false);

  assert.equal(SA.solids.remove(a), true);
  assert.equal(SA.solids.blocked(0.5, 0, 0.3), false, 'gone from the grid');
  assert.equal(SA.solids.list().length, before + 1);
  assert.equal(SA.solids.blocked(12, 0.5, 0.2), true, 'the other one stays');
  assert.equal(SA.solids.remove(a), false, 'removing twice is a no-op');
  assert.equal(SA.solids.remove(99999), false);
  assert.equal(SA.solids.remove(undefined), false);
  assert.equal(SA.solids.remove(0), false, 'a static entry id is not removable');
  assert.equal(SA.solids.list().length, before + 1);
  assert.equal(SA.solids.remove(b), true);
  assert.equal(SA.solids.list().length, before);

  const c = SA.solids.add({ kind: 'prop', shape: 'circle', x: 0, z: 0, r: 1 });
  assert.notEqual(c, a, 'ids are never reused');
  assert.equal(SA.solids.remove(c), true);
  SA.solids.build();
});

test('AS-0728: add rejects invalid entries and survives rebuilds / setPlaced; static solids are untouched', () => {
  SA.solids.build();
  const base = SA.solids.list().map((e) => JSON.stringify(e));
  for (const bad of [null, undefined, 5, {}, { shape: 'circle', x: 0, z: 0, r: 0 }, { shape: 'circle', x: NaN, z: 0, r: 1 }, { shape: 'box', x0: 2, x1: 1, z0: 0, z1: 1 }, { shape: 'blob', x: 0, z: 0, r: 1 }]) {
    assert.equal(SA.solids.add(bad), null);
  }
  assert.equal(SA.solids.list().length, base.length);
  const spec = { kind: 'prop', shape: 'circle', x: 1234, z: 1234, r: 1 };
  const id = SA.solids.add(spec);
  assert.equal(spec.rid, undefined, 'the caller entry is not mutated');
  SA.solids.setPlaced([]);
  assert.equal(SA.solids.blocked(1234, 1234, 0.2), true, 'setPlaced keeps it');
  SA.solids.build();
  assert.equal(SA.solids.blocked(1234, 1234, 0.2), true, 'a rebuild keeps it');
  assert.equal(SA.solids.remove(id), true);
  assert.equal(SA.solids.blocked(1234, 1234, 0.2), false);
  assert.deepEqual(SA.solids.list().map((e) => JSON.stringify(e)), base, 'static solids unchanged (same entries, ids and order)');
});

test('AS-0728: many adds and removes match a brute-force scan (slot reuse, stamp growth)', () => {
  const rand = SA.map.rng(11);
  SA.solids.build({ entries: [{ kind: 'tree', shape: 'circle', x: -30, z: -30, r: 2 }] });
  const live = new Map();
  for (let i = 0; i < 600; i++) {
    if (live.size && rand() < 0.4) {
      const id = [...live.keys()][Math.floor(rand() * live.size)];
      assert.equal(SA.solids.remove(id), true);
      live.delete(id);
    } else {
      const x = -40 + rand() * 80, z = -40 + rand() * 80;
      const spec = rand() < 0.3 ? { kind: 'wall', shape: 'box', x0: x, x1: x + 1 + rand() * 6, z0: z, z1: z + 1 + rand() * 3 } : { kind: 'prop', shape: 'circle', x, z, r: 0.3 + rand() * 2 };
      live.set(SA.solids.add(spec), spec);
    }
    const x = -45 + rand() * 90, z = -45 + rand() * 90, r = rand() * 3;
    const got = SA.solids.query(x, z, r).length;
    const want = SA.solids.list().filter((e) => SA.solids.overlaps(e, x, z, r)).length;
    assert.equal(got, want, `step ${i}`);
  }
  assert.equal(SA.solids.list().length, 1 + live.size);
  SA.solids.build();
});
