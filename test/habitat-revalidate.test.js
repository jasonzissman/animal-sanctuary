import test from 'node:test';
import assert from 'node:assert/strict';
import { loadShipped as loadGame } from './helpers/vm.js';   // the shipped 320 x 100 map: an old 224 x 72 save really is rebased

// AS-0741: after a save rebase, placed props are re-checked with the habitat rules; a bad one is nudged or sent back (stars refunded).
const LOGIC = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js',
  'game/data/vocab.js', 'game/map.js', 'game/save.js', 'game/picking.js', 'game/data/props.js', 'game/station.js', 'game/lookouts.js',
  'game/climb.js', 'game/habitat-clearance.js', 'game/habitat.js', 'game/sandbox.js', 'game/ui/sandbox-view.js'];
const KEY = 'santuario_save_v1';

function setup() {
  const SA = loadGame(LOGIC);
  SA.save.reset();
  SA.save.update({ stars: 99 });   // check() also wants the stars: the helpers below look for cells that are valid for a player who can pay
  return SA;
}
const cost = (SA, id) => SA.data.get('props', id).cost;
/** A free cell where `id` is valid, found by scanning the map; `skip` = cells to avoid. */
function validCell(SA, id, from = 0, skip = []) {
  const B = SA.map.BOUNDS;
  let n = 0;
  for (let x = B.minX + 4; x < B.maxX - 4; x += 2) for (let z = B.minZ + 4; z < B.maxZ - 4; z += 2) {
    if (SA.habitat.check(id, x, z).ok && !skip.some((s) => s.x === x && s.z === z) && n++ >= from) return { x, z };
  }
  return null;
}
/** A cell where `id` fails with `reason` (scanned over the whole map). */
function badCell(SA, id, reason) {
  const B = SA.map.BOUNDS;
  for (let x = B.minX + 4; x < B.maxX - 4; x += 2) for (let z = B.minZ + 4; z < B.maxZ - 4; z += 2) {
    if (SA.habitat.check(id, x, z).reason === reason) return { x, z };
  }
  return null;
}

test('revalidate(): props that already pass keep their cell; the save is untouched', () => {
  const SA = setup();
  const a = validCell(SA, 'arbol'), b = validCell(SA, 'flores', 5);
  SA.save.update({ stars: 3, placedProps: [{ id: 'p1', prop: 'arbol', ...a }, { id: 'p2', prop: 'flores', ...b }] });
  const res = SA.habitat.revalidate();
  assert.deepEqual([res.nudged.length, res.returned.length, res.refund], [0, 0, 0]);
  assert.deepEqual(JSON.parse(JSON.stringify(SA.save.get().placedProps)), [{ id: 'p1', prop: 'arbol', ...a }, { id: 'p2', prop: 'flores', ...b }]);
  assert.equal(SA.save.get().stars, 3);
});

test('revalidate(): a tree rebased into water or against the station moves to the nearest valid cell, and every prop then passes check()', () => {
  const SA = setup(), L = SA.station.layout();
  const east = L.cx + L.halfW + L.wallT / 2;
  const wet = badCell(SA, 'arbol', 'terrain');
  assert.ok(wet, 'the map has water a tree cannot stand in');
  SA.save.update({ stars: 1, placedProps: [
    { id: 'p1', prop: 'arbol', x: wet.x, z: wet.z },
    { id: 'p2', prop: 'arbol', x: east + 1, z: L.cz, note: 'kept' },
    { id: 'p3', prop: 'flores', x: wet.x + 0.4, z: wet.z - 0.3 },   // off-grid: snapped
  ] });
  const res = SA.habitat.revalidate();
  assert.equal(res.returned.length, 0);
  assert.ok(res.nudged.length >= 2);
  const placed = SA.save.get().placedProps;
  assert.equal(placed.length, 3);
  assert.equal(placed[1].note, 'kept', 'other fields survive the move');
  const near = (p, q) => Math.hypot(p.x - q.x, p.z - q.z);
  res.nudged.forEach((n) => assert.ok(near(n.from, n.to) <= SA.habitat.NUDGE_CELLS * SA.habitat.GRID * 1.5));
  // every prop passes check() once it is lifted out (check() counts the prop's own cell as 'occupied') and the stars are there to place it
  SA.save.update({ stars: 99 });
  const all = JSON.parse(JSON.stringify(placed));
  all.forEach((r, i) => {
    SA.save.update({ placedProps: all.filter((_, j) => j !== i) });
    assert.equal(SA.habitat.check(r.prop, r.x, r.z).ok, true, r.id + ' stands on a valid cell');
  });
  assert.equal(new Set(all.map((r) => r.x + ',' + r.z)).size, 3, 'no two props share a cell');
});

test('revalidate(): the nudge is the nearest free valid cell (not just any), and a prop that was fine keeps its cell over a nudged one', () => {
  const SA = setup();
  const a = validCell(SA, 'flores');
  // p1 sits on a's cell too (a duplicate after rebasing); p2 is in place on a's cell and comes later in the list
  SA.save.update({ placedProps: [{ id: 'p1', prop: 'flores', ...a }, { id: 'p2', prop: 'flores', ...a }] });
  const res = SA.habitat.revalidate();
  const placed = SA.save.get().placedProps;
  assert.deepEqual([placed[0].x, placed[0].z], [a.x, a.z], 'the first claimant keeps the cell');
  assert.equal(res.nudged.length, 1);
  assert.equal(res.nudged[0].id, 'p2');
  const d = Math.hypot(placed[1].x - a.x, placed[1].z - a.z);
  assert.ok(d >= 2 && d <= 4, 'moved one or two cells');
  // nothing nearer was free
  const B = SA.map.BOUNDS;
  for (let x = a.x - 6; x <= a.x + 6; x += 2) for (let z = a.z - 6; z <= a.z + 6; z += 2) {
    const dd = Math.hypot(x - a.x, z - a.z);
    if (dd > 0 && dd < d - 1e-9 && x > B.minX && x < B.maxX) {
      const s = SA.save.get().placedProps;
      assert.ok(!(SA.habitat.check('flores', x, z).ok || SA.habitat.check('flores', x, z).reason === 'occupied' && !s.some((r) => r.x === x && r.z === z)), `(${x},${z}) was free but nearer`);
    }
  }
});

test('revalidate(): a prop with no valid cell nearby goes back (stars refunded, nothing else lost); junk records stay', () => {
  const SA = setup();
  const a = validCell(SA, 'arbol');
  SA.save.update({ stars: 2, placedProps: [
    { id: 'p1', prop: 'arbol', x: 9999, z: -9999 },     // far outside the map: no cell within reach
    { id: 'p2', prop: 'arbol', ...a },
    { id: 'p3', prop: 'puente', x: 9999, z: 0 },
    { id: 'junk', prop: 'dragon', x: 0, z: 0 },
    null,
  ] });
  const res = SA.habitat.revalidate();
  assert.deepEqual([...res.returned.map((r) => r.id)], ['p1', 'p3']);
  assert.equal(res.refund, cost(SA, 'arbol') + cost(SA, 'puente'));
  assert.equal(SA.save.get().stars, 2 + res.refund);
  assert.equal(res.stars, SA.save.get().stars);
  const s = SA.save.get();
  assert.deepEqual([...s.placedProps.map((r) => r && r.id)], ['p2', 'junk', null], 'valid and junk records stay, in order');
  assert.equal(SA.habitat.revalidate().returned.length, 0, 'idempotent');
  assert.equal(SA.save.get().stars, 2 + res.refund);
});

test('revalidate(): an old save without placedProps, or with none, is a no-op', () => {
  const SA = setup();
  SA.save.update({ placedProps: undefined });
  assert.doesNotThrow(() => SA.habitat.revalidate());
  SA.save.update({ placedProps: [] });
  const res = SA.habitat.revalidate();
  assert.deepEqual([res.nudged.length, res.returned.length, res.refund], [0, 0, 0]);
});

// ---- end to end: an old 224 x 72 save loaded on the current map ----
function loadOldSave(placedProps, stars = 1) {
  const m = new Map([[KEY, JSON.stringify({ version: 7, stars, placedProps })]]);
  const storage = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
  return loadGame(LOGIC, { localStorage: storage, setTimeout: () => 1, clearTimeout: () => {}, addEventListener: () => {} });
}

test('save.wasRebased(): true after loading a save written on another map, false for a current one; ackRebased() clears it', () => {
  const SA = loadOldSave([{ id: 'p1', prop: 'flores', x: 10, z: 10 }]);
  assert.equal(SA.save.wasRebased(), true);
  SA.save.ackRebased();
  assert.equal(SA.save.wasRebased(), false);
  SA.save.update({ stars: 4 });
  SA.save.flush();
  SA.save.load();
  assert.equal(SA.save.wasRebased(), false, 'the rebased save was stamped with the current world');
  assert.equal(setupFresh().save.wasRebased(), false);
});
function setupFresh() { return loadGame(LOGIC); }

test('sandbox.restore() revalidates a rebased save: every prop that is put back in the scene passes the habitat rules', () => {
  // old coordinates that, scaled onto the bigger map, land all over it
  const props = [];
  for (let i = 0; i < 12; i++) props.push({ id: 'p' + (i + 1), prop: ['arbol', 'flores', 'charca', 'puente'][i % 4], x: -100 + i * 17, z: -30 + (i % 5) * 15 });
  const SA = loadOldSave(props, 3);
  const added = [], shown = [];
  const box = SA.sandbox.create({ view: { toast() {}, setStars: (n) => shown.push(n) }, scene: { add: (r) => added.push(r), remove() {} }, audio: { sfx() {}, say() {} }, armed: () => null });
  box.restore();
  assert.equal(SA.save.wasRebased(), false);
  const kept = JSON.parse(JSON.stringify(SA.save.get().placedProps));
  assert.equal(added.length, kept.length);
  const returned = props.length - kept.length;
  let refund = 0;
  const keptIds = new Set(kept.map((r) => r.id));
  props.forEach((p) => { if (!keptIds.has(p.id)) refund += cost(SA, p.prop); });
  assert.equal(SA.save.get().stars, 3 + refund, 'returned props are refunded, nothing is lost');
  assert.equal(kept.length + returned, props.length);
  kept.forEach((r, i) => {
    SA.save.update({ stars: 99, placedProps: kept.filter((_, j) => j !== i) });
    assert.equal(SA.habitat.check(r.prop, r.x, r.z).ok, true, r.id + ' (' + r.prop + ') at ' + r.x + ',' + r.z);
  });
  if (returned) assert.deepEqual(shown, [3 + refund], 'the stars display follows a refund');
});
