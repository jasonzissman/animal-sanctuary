import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

// AS-0538: props keep ~1.5 m clear of the station, towers and the door approach (reason 'building').
const LOGIC = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js',
  'game/data/vocab.js', 'game/map.js', 'game/save.js', 'game/picking.js', 'game/data/props.js', 'game/station.js', 'game/lookouts.js',
  'game/climb.js', 'game/habitat-clearance.js', 'game/habitat.js', 'game/sandbox.js', 'game/ui/sandbox-view.js'];
const KINDS = ['arbol', 'flores', 'charca', 'puente'];

function setup() {
  const SA = loadGame(LOGIC);
  SA.save.reset();
  SA.save.update({ stars: 99 });
  return SA;
}

test('blocked(): every prop kind is rejected within radius + 1.5 m of the station walls and accepted just beyond', () => {
  const SA = setup(), C = SA.habitatClearance, L = SA.station.layout();
  const east = L.cx + L.halfW + L.wallT / 2;   // the east wall's outer face; z is mid-wall, far from the door
  for (const id of KINDS) {
    const r = SA.data.get('props', id).radius;
    assert.equal(C.blocked(r, east + r + C.CLEAR - 0.1, L.cz), true, id + ' just inside the clearance');
    assert.equal(C.blocked(r, east + r + C.CLEAR + 0.1, L.cz), false, id + ' just outside');
    assert.equal(C.blocked(r, east - 1, L.cz), true, id + ' inside the walls');
  }
});

test('blocked(): the door approach strip stays clear, but a spot well to the side of the door is fine', () => {
  const SA = setup(), C = SA.habitatClearance, L = SA.station.layout(), d = L.door;
  for (const id of KINDS) {
    const r = SA.data.get('props', id).radius;
    const front = d.z - 2.5;   // straight out from the door, past the clearance of the wall alone
    assert.equal(C.blocked(r, d.x, front), true, id + ' in the doorway line');
    assert.equal(C.blocked(r, d.x + L.halfW + r + C.CLEAR + 0.5, front), false, id + ' far off to the side');
    assert.equal(C.blocked(r, d.x, d.z - C.APPROACH - r - 0.1), false, id + ' beyond the strip depth');
  }
});

test('blocked(): lookout towers (ladder targets) are protected too, and an empty structure list blocks nothing', () => {
  const SA = setup(), C = SA.habitatClearance, t = SA.lookouts.targets()[0];
  assert.ok(C.structures().some((s) => s.kind === 'building') && C.structures().some((s) => s.kind === 'ladder'));
  assert.equal(C.blocked(0.5, t.x, t.z), true, 'under the tower');
  assert.equal(C.blocked(0.5, t.x + t.footprint.w / 2 + 0.5, t.z + t.footprint.d / 2 + 0.5), true, 'right beside it');
  C.setStructures([{ kind: 'building', x: 0, z: 0, footprint: { w: 4, d: 4 } }, { kind: 'tree', x: 20, z: 0, radius: 1 }]);
  assert.equal(C.blocked(1, 2 + 1 + 1.4, 0), true, 'injected list: rect edge');
  assert.equal(C.blocked(1, 2 + 1 + 1.6, 0), false);
  assert.equal(C.blocked(1, 20 + 1 + 1 + 1.4, 0), true, 'injected list: round edge');
  assert.equal(C.blocked(1, 20 + 1 + 1 + 1.6, 0), false);
  C.setStructures([]);
  assert.equal(C.blocked(1, 0, 0) && !SA.lookouts.near(0, 0, 2.5), false, 'nothing injected: nothing blocked');
  C.setStructures(null);
  assert.equal(C.blocked(0.5, t.x, t.z), true, 'live modules again');
});

test('check() and preview() report reason building next to the station, and place() rejects without spending stars', () => {
  const SA = setup(), L = SA.station.layout(), east = L.cx + L.halfW + L.wallT / 2;
  let seen = 0;
  for (const id of KINDS) {
    const r = SA.data.get('props', id).radius;
    for (let dz = -3; dz <= 3; dz += 2) {
      const x = east + 1, z = L.cz + dz;
      const c = SA.habitat.check(id, x, z);
      if (c.reason === 'terrain' || c.reason === 'biome') continue;   // that prop cannot stand there at all: an earlier reason wins
      seen++;
      assert.equal(c.reason, 'building', id + ' beside the wall');
      const p = SA.habitat.preview(id, { x, z });
      assert.deepEqual([p.valid, p.reason], [false, 'building']);
      const before = SA.save.get().stars;
      assert.deepEqual({ ...SA.habitat.place(id, x, z) }, { status: 'rejected', reason: 'building' });
      assert.equal(SA.save.get().stars, before);
      assert.equal(SA.habitat.list().length, 0);
    }
    assert.ok(r > 0);
  }
  assert.ok(seen >= 3, 'at least some prop kinds were checked against the building reason');
});

test('check(): a far-away spot that was fine before still passes', () => {
  const SA = setup();
  let ok = 0;
  for (let x = -38; x <= 38; x += 2) for (let z = -22; z <= 22; z += 2) {
    if (SA.habitat.check('flores', x, z).ok) { ok++; assert.equal(SA.habitatClearance.blocked(0.5, x, z), false); }
  }
  assert.ok(ok > 20, 'plenty of open ground remains');
});

test('the sandbox maps a building rejection to an icon-first Spanish toast with a vocab entry', () => {
  const SA = setup();
  assert.equal(SA.sandbox.MESSAGES.building, '🏠↔️ Muy cerca de la estación');
  assert.equal(SA.vocab.get('phrase:muycercaestacion').es, 'Muy cerca de la estación');
  // find an open spot for a tree, then put a building right on it
  let spot = null;
  for (let x = -38; x <= 38 && !spot; x += 2) for (let z = -22; z <= 22 && !spot; z += 2) if (SA.habitat.check('arbol', x, z).ok) spot = { x, z };
  assert.ok(spot);
  SA.habitatClearance.setStructures([{ kind: 'building', x: spot.x + 2, z: spot.z, footprint: { w: 2, d: 2 } }]);
  const log = [], sfx = [];
  const view = { toast: (m) => log.push(m), setStars() {} };
  const box = SA.sandbox.create({ view, scene: { add() {}, remove() {}, hideGhost() {} }, audio: { sfx: (n) => sfx.push(n), say() {} }, armed: () => 'arbol' });
  const res = box.onGround(spot);
  assert.equal(res.reason, 'building');
  assert.deepEqual(log, ['🏠↔️ Muy cerca de la estación']);
  assert.deepEqual(sfx, ['boing']);
  assert.equal(SA.habitat.list().length, 0);
});
