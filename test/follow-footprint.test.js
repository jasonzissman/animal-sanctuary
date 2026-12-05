// AS-0725 (slice of AS-0704): a friend follower keeps its whole body footprint (head, neck, tail along the heading) out of SA.solids.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js', 'game/map.js',
  'game/animal-plan.js', 'game/solids.js', 'game/footprint.js', 'game/follow-unstick.js', 'game/follow.js'];
const part = (key, color, scale, count, offset, extra = {}) => ({ part: key, color, scale, count, offset, ...extra });
// A long-necked fixture species (the footprint is derived from model data; no animal id is special-cased).
const GIRAFFE = { id: 'jirafa-test', traits: { size: 'grande' }, parts: [
  part('cuerpo', '#d9a441', [1.0, 0.9, 1.8], 1, [0, 2.0, 0]),
  part('cuello', '#d9a441', [0.3, 2.0, 0.3], 1, [0, 3.2, 1.0], { rot: [0.7, 0, 0] }),
  part('cabeza', '#d9a441', [0.45, 0.45, 0.9], 1, [0, 4.1, 2.1]),
  part('patas', '#c28a2c', [0.2, 1.6, 0.2], 4, [0.35, 0.8, 0], { row: 0.6 }),
  part('cola', '#c28a2c', [0.1, 0.1, 0.5], 1, [0, 2.2, -1.0], { builder: 'tube' })] };

const DT = 1 / 30;
const circle = (x, z, r, kind = 'tree') => ({ kind, shape: 'circle', x, z, r });
const legacy = (entries) => entries.map((e) => [e.x, e.z, e.r]);   // the old [x, z, r] walk list (a trunk's round footprint)

function world(entries) {
  const SA = loadGame(FILES);
  SA.solids.build({ entries });
  const fp = SA.footprint.of(GIRAFFE);
  const depth = (f) => SA.footprint.depth(fp, f.x, f.z, f.heading);
  return { SA, fp, depth };
}

// The leader walks straight north along x = 0; the follower trails it from 9 behind.
function run(entries, withFp, secs = 9) {
  const { SA, fp, depth } = world(entries);
  const f = SA.follow.create({ x: 0, z: -9, heading: 0 });
  if (withFp) f.fp = fp;
  const solids = legacy(entries);
  let worst = 0, pops = 0;
  const leader = { x: 0, z: -6, heading: 0, lift: 0 };
  for (let t = 0; t < secs; t += DT) {
    leader.z += 3 * DT;
    SA.follow.step(f, leader, solids, DT);
    if (f.pop) pops++;
    if (!f.hop && !f.ghost) worst = Math.max(worst, depth(f));
  }
  return { f, leader, worst, pops };
}

test('follower path beside a trunk: the whole body (neck, tail) never overlaps SA.solids', () => {
  const trunks = [circle(0.9, -1, 0.5), circle(-0.8, 3, 0.5), circle(0.9, 7, 0.5)];
  const bare = run(trunks, false);
  assert.ok(bare.worst > 0, 'sanity: with only the round body check the long body does clip the trunks');
  const r = run(trunks, true);
  assert.equal(r.worst, 0, `body overlapped a solid by ${r.worst}`);
  assert.equal(r.pops, 0, 'it steered around them, no pop needed');
  assert.ok(Math.hypot(r.f.x - r.leader.x, r.f.z - r.leader.z) < 4, 'still keeps up with the leader');
});

test('follower never turns its head into a trunk while standing still or facing the leader', () => {
  const { SA, fp, depth } = world([circle(1.4, 0, 0.5)]);
  const f = SA.follow.create({ x: 0, z: 0, heading: Math.PI });   // facing south; the trunk is to the east (head would swing into it)
  f.fp = fp;
  assert.equal(depth(f), 0);
  const leader = { x: 3, z: 0.2, heading: 0, lift: 0 };
  for (let t = 0; t < 2; t += DT) { SA.follow.step(f, leader, [[1.4, 0, 0.5]], DT); assert.equal(depth(f), 0, `overlap at ${f.x.toFixed(2)},${f.z.toFixed(2)} h${f.heading.toFixed(2)}`); }
});

test('a follower already inside scenery may still walk out (the depth only shrinks)', () => {
  const { SA, fp, depth } = world([circle(0.8, 0, 0.5)]);
  const f = SA.follow.create({ x: 0, z: 0, heading: Math.PI / 2 });
  f.fp = fp;
  const start = depth(f);
  assert.ok(start > 0);
  const leader = { x: -6, z: 0, heading: 0, lift: 0 };
  for (let t = 0; t < 3; t += DT) SA.follow.step(f, leader, [[0.8, 0, 0.5]], DT);
  assert.ok(depth(f) < start || f.pop);
});

test('stuck / far follower still pops to the player, onto a spot where its whole body fits', () => {
  // far behind the player (> POP_DIST): the old rescue, with a trunk right where "just behind the player" would first land
  const trunks = [circle(0, -1.75, 0.5), circle(0.5, -2.5, 0.5)];
  const { SA, fp, depth } = world(trunks);
  const far = SA.follow.create({ x: -30, z: 0 });
  far.fp = fp;
  const leader = { x: 0, z: 0, heading: 0, lift: 0 };
  SA.follow.step(far, leader, legacy(trunks), DT);
  assert.ok(far.pop, 'popped');
  assert.ok(Math.hypot(far.x - leader.x, far.z - leader.z) < 5, 'next to the player');
  assert.equal(depth(far), 0, 'the popped body is clear of scenery');
  // stuck: boxed in by tall rocks it slips out or pops, and it always ends clear of scenery and next to the player
  const ring = []; for (let i = 0; i < 8; i++) ring.push(circle(Math.sin(i * Math.PI / 4) * 7, Math.cos(i * Math.PI / 4) * 7, 3.5, 'rock'));   // inner edge 3.5: the body fits inside
  const w = world(ring), f = w.SA.follow.create({ x: 0, z: 0, heading: 0 });
  f.fp = w.fp;
  const lead2 = { x: 11.5, z: 0, heading: 0, lift: 0 };   // just outside the ring (its far edge is x = 10.5)
  let pops = 0, bad = 0;
  for (let t = 0; t < 12; t += DT) {
    w.SA.follow.step(f, lead2, legacy(ring), DT);
    if (f.pop) pops++;
    if (!f.hop && !f.ghost && w.depth(f) > 0) bad++;   // only a hop or a ghost slip may cross scenery
  }
  assert.ok(Math.hypot(f.x - lead2.x, f.z - lead2.z) < 4, 'got out to the player');
  assert.equal(bad, 0, 'the body only overlaps scenery mid-hop / mid-ghost');
  assert.ok(pops <= 2, `no pop loop (${pops})`);
});

test('no footprint: the follower behaves exactly as before (round body only)', () => {
  const { SA } = world([circle(0.9, 0, 0.5)]);
  const f = SA.follow.create({ x: 0, z: -5 });
  assert.equal(f.fp, undefined);
  assert.equal(SA.follow.poseOk(f, 0, 0, 0), true);
});
