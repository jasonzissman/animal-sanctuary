import test from 'node:test';
import assert from 'node:assert/strict';
import { loadShipped } from './helpers/vm.js';

// AS-0721: SA.footprint derives a capsule along the heading from model data; wander checks the WHOLE body against SA.solids.
const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js',
  'game/map.js', 'game/animal-plan.js', 'game/solids.js', 'game/footprint.js', 'game/spacing.js', 'game/wander.js'];

const part = (key, color, scale, count, offset, extra = {}) => ({ part: key, color, scale, count, offset, ...extra });
// Fixture species: the data has no giraffe or crocodile yet, and the footprint must work for any model (no id special cases).
const GIRAFFE = { id: 'jirafa-test', traits: { size: 'grande' }, parts: [
  part('cuerpo', '#d9a441', [1.0, 0.9, 1.8], 1, [0, 2.0, 0]),
  part('cuello', '#d9a441', [0.3, 2.0, 0.3], 1, [0, 3.2, 1.0], { rot: [0.7, 0, 0] }),
  part('cabeza', '#d9a441', [0.45, 0.45, 0.9], 1, [0, 4.1, 2.1]),
  part('patas', '#c28a2c', [0.2, 1.6, 0.2], 4, [0.35, 0.8, 0], { row: 0.6 }),
  part('cola', '#c28a2c', [0.1, 0.1, 0.5], 1, [0, 2.2, -1.0], { builder: 'tube' })] };
const CROC = { id: 'cocodrilo-test', traits: { size: 'grande' }, parts: [
  part('cuerpo', '#4f7a3a', [0.9, 0.5, 2.4], 1, [0, 0.35, 0]),
  part('cabeza', '#4f7a3a', [0.7, 0.4, 0.8], 1, [0, 0.4, 1.7]),
  part('hocico', '#4f7a3a', [0.4, 0.3, 0.9], 1, [0, 0.38, 2.4], { builder: 'ellipsoid' }),
  part('cola', '#456c33', [0.5, 0.5, 1.8], 1, [0, 0.3, -2.0], { builder: 'tube' })] };

function world() {
  const SA = loadShipped(FILES);
  return SA;
}

test('footprint: long species reach farther than their old round bodyRadius, and the numbers come from the model parts', () => {
  const SA = world();
  const snake = SA.data.get('animals', 'serpiente');
  const camel = SA.data.get('animals', 'camello');
  for (const animal of [GIRAFFE, CROC, snake, camel]) {
    const fp = SA.footprint.of(animal), old = SA.spacing.bodyRadius(animal);
    assert.ok(SA.footprint.reach(fp) > old, `${animal.id}: reach ${SA.footprint.reach(fp)} should exceed bodyRadius ${old}`);
    assert.ok(fp.zMax - fp.zMin > 2 * old, `${animal.id}: the capsule is longer than the old circle`);
    assert.ok(fp.r >= SA.footprint.MIN_R && fp.b >= fp.a);
  }
  // exact numbers: the snake's head sphere (0.55 at z 1.4) and tail tube (0.7 long at z -1.55) set the ends
  const fp = SA.footprint.of(snake), pad = SA.footprint.IDLE_PAD;
  assert.ok(Math.abs(fp.zMax - (1.4 + 0.275) * pad) < 1e-9, `snake head tip ${fp.zMax}`);
  assert.ok(Math.abs(fp.zMin - (-1.55 - 0.35) * pad) < 1e-9, `snake tail tip ${fp.zMin}`);
  // the giraffe's leaning neck and head set its reach: moving the head further forward lengthens the capsule
  const longer = { ...GIRAFFE, parts: GIRAFFE.parts.map((p) => (p.part === 'cabeza' ? { ...p, offset: [0, 4.1, 3.1] } : p)) };
  assert.ok(SA.footprint.of(longer).zMax > SA.footprint.of(GIRAFFE).zMax + 0.9);
  // circles along the axis are no more than a radius apart, so the capsule has no gaps
  const g = SA.footprint.of(GIRAFFE);
  for (let i = 1; i < g.offs.length; i++) assert.ok(g.offs[i] - g.offs[i - 1] <= g.r + 1e-9);
  // a compact animal collapses to one circle
  const bunny = SA.footprint.of(SA.data.get('animals', 'conejo'));
  assert.ok(bunny.offs.length >= 1 && bunny.zMax - bunny.zMin >= 2 * bunny.r - 1e-9);
});

test('footprint.depth: a head pointing into a trunk is blocked, turned away it is clear (heading is rotation.y: forward = sin, cos)', () => {
  const SA = world();
  const fp = SA.footprint.of(GIRAFFE);
  const trunkAt = 2.0;   // the centre circle (bodyRadius 1.0 + trunk 0.5 = 1.5) is clear, the neck and head are not
  SA.solids.build({ entries: [{ kind: 'giant', shape: 'circle', x: 0, z: trunkAt, r: 0.5 }] });
  assert.equal(SA.solids.depth(0, 0, 1.0), 0, 'the old round body does not touch the trunk');
  assert.ok(SA.footprint.depth(fp, 0, 0, 0) > 0.3, 'facing the trunk: the head is inside');
  assert.equal(SA.footprint.blocked(fp, 0, 0, Math.PI), false, 'facing away: clear');
  assert.ok(SA.footprint.depth(fp, 0, 0, Math.PI / 6) > 0, 'turning in place toward it is rejected too');
  assert.equal(SA.footprint.blocked(fp, 0, 0, 0, (e) => e.kind === 'giant'), false, 'skip ignores an entry');
  // the tail counts as well: a trunk behind the animal
  SA.solids.build({ entries: [{ kind: 'giant', shape: 'circle', x: 0, z: -1.7, r: 0.5 }] });
  assert.ok(SA.footprint.depth(fp, 0, 0, 0) > 0, 'facing away from a trunk behind: the tail is inside');
  assert.equal(SA.footprint.blocked(fp, 0, 0, Math.PI / 2), false, 'turned sideways both ends are clear');
});

// A long animal beside a trunk, in the dry desierto: every pose wander returns (position AND heading) keeps head, neck and tail out.
function walkBy(SA, animal, withFootprint, seed, trunk) {
  SA.solids.build({ entries: [{ kind: 'giant', shape: 'circle', ...trunk }] });
  const fp = SA.footprint.of(animal);
  const w = SA.wander.create({ movement: 'corre', biome: 'desierto', home: { x: trunk.x, z: trunk.z - 3.2 }, seed, radius: 4,
    bodyRadius: SA.spacing.bodyRadius(animal), footprint: withFootprint ? fp : null });
  let worst = 0, moved = 0, last = null;
  for (let t = 0; t < 120; t += 1 / 20) {
    const p = w.update(1 / 20);
    worst = Math.max(worst, SA.footprint.depth(fp, p.x, p.z, p.heading));
    if (last) moved += Math.hypot(p.x - last.x, p.z - last.z);
    last = p;
  }
  return { worst, moved };
}

test('wander: a long animal beside a jungle-giant trunk never turns its head into it nor takes a step that does', () => {
  const SA = world();
  const trunk = { x: SA.map.biomeRange('desierto').centerX, z: -8, r: 1.6 };   // a buttressed giant (about 1.55 x its trunk radius)
  for (const animal of [GIRAFFE, CROC]) {
    let violations = 0, moved = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const withFp = walkBy(SA, animal, true, seed, trunk);
      assert.ok(withFp.worst < 1e-6, `${animal.id} seed ${seed}: footprint overlapped the trunk by ${withFp.worst}`);
      moved += withFp.moved;
      if (walkBy(SA, animal, false, seed, trunk).worst > 1e-6) violations++;
    }
    assert.ok(violations > 0, `${animal.id}: control: the round-body-only walker does clip the head into the trunk (the test has teeth)`);
    assert.ok(moved > 10, `${animal.id}: it still wanders (moved ${moved})`);
  }
  SA.solids.build();
});

test('wander: a start heading that points the head into a trunk is turned to a clear one, and a turn in place that would hit is held', () => {
  const SA = world();
  const trunk = { x: SA.map.biomeRange('desierto').centerX, z: -8, r: 1.0 };
  SA.solids.build({ entries: [{ kind: 'giant', shape: 'circle', ...trunk }] });
  const fp = SA.footprint.of(GIRAFFE);
  for (let seed = 1; seed <= 12; seed++) {
    const w = SA.wander.create({ movement: 'camina lento', biome: 'desierto', home: { x: trunk.x, z: -10.4 }, seed, radius: 3, bodyRadius: 1.0, footprint: fp });
    for (let i = 0; i < 40; i++) {
      const p = w.update(1 / 20);
      assert.ok(SA.footprint.depth(fp, p.x, p.z, p.heading) < 1e-6, `seed ${seed} frame ${i}: head in the trunk`);
    }
  }
  SA.solids.build();
});
