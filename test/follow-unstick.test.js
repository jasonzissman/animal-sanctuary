// AS-0552: followers get past obstacles: hop over low solids, slip through tall ones, pop behind the leader as a last resort.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';
import { seededRng } from './helpers/rng.js';

const SA = loadGame(['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/plants.js', 'game/data/decor.js', 'game/map.js', 'game/peaks.js', 'game/save.js', 'game/station.js', 'game/spacing.js',
  'game/surfaces.js', 'game/player.js', 'game/jump.js', 'game/wander.js', 'game/decor-plan.js', 'game/forest-paths.js', 'game/forest-streams.js',
  'game/fallen-logs.js', 'game/desert-plan.js', 'game/rocks.js', 'game/mountain-trail.js','game/mountain-plan.js', 'game/jungle-plan.js', 'game/grotto-plan.js', 'game/lookouts.js',
  'game/prop-avoid.js', 'game/blocking.js', 'game/follow-unstick.js', 'game/follow.js']);
const F = SA.follow, U = SA.followUnstick;
const DT = 1 / 30;
const d = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const P = (x, z, heading = 0) => ({ x, z, heading, lift: 0 });
const open = (solids, f) => solids.every((s) => Math.hypot(f.x - s[0], f.z - s[1]) >= s[2] + F.BODY - 0.01);
// "never ends a step inside a solid": only while it is mid-hop or mid-ghost (the one moment it is allowed to cross one)
const assertOutside = (f, solids, at) => { if (!f.hop && !f.ghost) assert.ok(open(solids, f), `inside a solid at ${f.x.toFixed(2)},${f.z.toFixed(2)} (${at})`); };

// A wall of circles across x = 0 from z = 0..30; the follower starts on the west side, the leader on the east.
const wall = (r, h) => { const w = []; for (let z = 0; z <= 30; z += 1) w.push(h === undefined ? [0, z, r] : [0, z, r, h]); return w; };
// Runs one follower for `secs`; returns when it first reached the leader's side and what it did on the way.
function cross(solids, leader = P(4, 10), secs = 4) {
  const f = F.create({ x: -3, z: 10 });
  const seen = { hop: false, ghost: false, pop: false, peak: 0, at: -1 };
  for (let t = 0; t < secs; t += DT) {
    F.step(f, leader, solids, DT);
    assertOutside(f, solids, t.toFixed(2));
    if (f.hop) seen.hop = true;
    if (f.ghost) seen.ghost = true;
    if (f.pop) seen.pop = true;
    seen.peak = Math.max(seen.peak, f.lift);
    if (seen.at < 0 && f.x > 0.5) seen.at = t;
  }
  return { f, seen };
}

test('hoppable: h <= 2.5, or no h and r <= 1.5', () => {
  assert.equal(U.hoppable([0, 0, 3, 2.5]), true);
  assert.equal(U.hoppable([0, 0, 0.5, 2.6]), false);
  assert.equal(U.hoppable([0, 0, 1.5]), true);
  assert.equal(U.hoppable([0, 0, 1.6]), false);
});

test('hopSpot: lands just past a low blocker, null when nothing blocks, a tall solid or the map edge is in the way', () => {
  const open2 = (x, z, solids) => solids.every((s) => Math.hypot(x - s[0], z - s[1]) >= s[2] + 0.4) && x > -50;
  const rock = [[0, 0, 1, 1]];
  const spot = U.hopSpot({ x: -3, z: 0 }, { x: 5, z: 0 }, rock, open2);
  assert.ok(spot && spot.x >= 1.4 && spot.x < 2.4 && spot.peak >= 1.4, JSON.stringify(spot));
  assert.equal(U.hopSpot({ x: -3, z: 0 }, { x: 5, z: 0 }, [], open2), null, 'nothing in the way');
  assert.equal(U.hopSpot({ x: -3, z: 0 }, { x: 5, z: 0 }, [[0, 0, 1, 3]], open2), null, 'too tall');
  assert.equal(U.hopSpot({ x: -3, z: 0 }, { x: -3, z: 0 }, rock, open2), null, 'no direction');
  assert.equal(U.hopSpot({ x: -45, z: 0 }, { x: -60, z: 0 }, [], open2), null, 'off the map');
  assert.equal(U.hopSpot({ x: -3, z: 0 }, { x: 40, z: 0 }, [[0, 0, 1, 1], [3, 0, 1, 1], [6, 0, 1, 1], [9, 0, 1, 1]], (x, z, s) => open2(x, z, s) && false), null, 'no landing within reach');
});

test('a rock wall (h 1.5): it hops over within 2 s and never pops', () => {
  const { f, seen } = cross(wall(1, 1.5));
  assert.ok(seen.hop && !seen.pop, JSON.stringify(seen));
  assert.ok(seen.at >= 0 && seen.at < 2, `got across at ${seen.at}`);
  assert.ok(seen.peak > 1.5, `hop lift ${seen.peak} clears a 1.5 solid`);
  assert.ok(d(f, P(4, 10)) <= F.GAP_START + 0.2, `ends ${d(f, P(4, 10))} away`);
});

test('a fallen log (low capsule of circles): it hops over it', () => {
  const log = []; for (let z = 4; z <= 16; z += 0.5) log.push([0, z, 0.6, 0.8]);
  const { f, seen } = cross(log);
  assert.ok(seen.hop && !seen.pop && seen.at >= 0 && seen.at < 2, JSON.stringify(seen));
  assert.ok(d(f, P(4, 10)) <= F.GAP_START + 0.2);
});

test('a tall wall (no hop): it slips straight through within 2 s, ends outside every solid, and does not pop', () => {
  const solids = wall(1, 4);
  const { f, seen } = cross(solids);
  assert.ok(seen.ghost && !seen.hop && !seen.pop, JSON.stringify(seen));
  assert.ok(seen.at >= 0 && seen.at < 2, `got across at ${seen.at}`);
  assert.equal(f.ghost, null);
  assert.ok(open(solids, f));
  assert.ok(d(f, P(4, 10)) <= F.GAP_START + 0.2);
});

test('a big tree (no h, r > 1.5) wall: it slips through', () => {
  const { seen } = cross(wall(2));
  assert.ok(seen.ghost && !seen.pop && seen.at >= 0 && seen.at < 2, JSON.stringify(seen));
});

test('stuck inside something it cannot slip out of in time: it pops just behind the leader, dry, outside every solid', () => {
  const band = []; for (let x = 1; x <= 4; x += 3) for (let z = 0; z <= 30; z += 3) band.push([x, z, 3.2, 5]);   // a 10-thick, too-tall slab
  const f = F.create({ x: -2.7, z: 10 }), leader = P(9, 10, -Math.PI / 2);   // the leader faces west, so "behind" is the east side
  let at = -1;
  for (let t = 0; t < 5; t += DT) {
    F.step(f, leader, band, DT);
    assertOutside(f, band, t.toFixed(2));
    if (f.pop && at < 0) at = t;
  }
  assert.ok(at > 1 && at <= 2.3, `popped at ${at}`);
  assert.ok(d(f, leader) <= F.GAP_STOP + 1.6 && f.x > leader.x, 'behind the leader');
  assert.ok(F.free(f.x, f.z, band));
  assert.equal(f.ghost, null);
});

test('the pop prefers a dry spot and falls back to water when the leader is out swimming', () => {
  const m = SA.map, saved = { g: m.groundHeight, w: m.isWater };
  m.groundHeight = () => -1; m.isWater = () => true;
  try {
    const f = F.create({ x: -10, z: 10 });
    F.step(f, P(8, 10, Math.PI / 2), [], DT);   // 18 behind
    assert.ok(f.pop && d(f, P(8, 10)) < 3 && f.swim, 'popped into the water behind the leader');
  } finally { m.groundHeight = saved.g; m.isWater = saved.w; }
});

test('another follower is never ghosted through; two followers wedged together stay apart', () => {
  const p = P(10, 10, Math.PI / 2), fs = [F.create({ x: 9, z: 10 }), F.create({ x: 9, z: 10.8 })];
  let min = Infinity;
  for (let t = 0; t < 12; t += DT) {
    p.x += (t < 3 ? 4 : 0) * DT;
    F.stepGroup(fs, p, [], DT);
    min = Math.min(min, d(fs[0], fs[1]));
  }
  assert.ok(min >= 2 * F.BODY - 0.05, `overlapped ${min}`);
});

// ---- the real map: a 120 s random walk (the same obstacle list the scene builds, minus the scene's dynamic animals/props) ----
function realSolids() {
  const decor = SA.decorPlan.plan().map((e) => ({ x: e.x, z: e.z, decor: e.decor, scale: e.size }));
  return [].concat(SA.station.obstacles(), SA.forestStreams.stoneSolids(), SA.fallenLogs.solids(), SA.desertPlan.solids(), SA.mountainPlan.solids(),
    SA.junglePlan.solids(), SA.grottoPlan.solids(), SA.lookouts.solids(), SA.blocking.obstacles({ decor, propPoints: [], animals: [] }));
}

test('a 120 s random walk over the real map: no follower is stuck > 2 s or > 12 behind for > 1 s, and none ends a step inside a solid', () => {
  const solids = realSolids();
  assert.ok(solids.length > 200, `${solids.length} real solids`);
  let escapes = 0;
  for (const seed of [2, 3]) {
    const rnd = seededRng(seed), sp = SA.station.spawn();
    let me = { x: sp.x, z: sp.z, heading: sp.heading, lift: 0 };
    const fol = [F.create({ x: me.x - 2, z: me.z }), F.create({ x: me.x - 2.2, z: me.z + 1.4 })];
    let turn = 0, run = false, far = [0, 0], maxLost = 0, pops = 0, ghosts = 0, hops = 0, travelled = 0;
    for (let t = 0; t < 120; t += DT) {
      if (rnd() < 0.02) { turn = (rnd() - 0.5) * 2; run = rnd() < 0.3; }
      const next = Object.assign(SA.player.step(me, { forward: 1, right: turn > 0.4 ? 1 : turn < -0.4 ? -1 : 0, run }, DT, solids), { lift: 0 });
      travelled += d(next, me); me = next;
      F.stepGroup(fol, me, solids, DT);
      fol.forEach((f, i) => {
        assertOutside(f, solids.filter((s) => !s.mate), `seed ${seed} t ${t.toFixed(1)}`);
        maxLost = Math.max(maxLost, f.lost);
        far[i] = d(f, me) > 12 ? far[i] + DT : 0;
        assert.ok(far[i] <= 1, `follower ${i} more than 12 behind for ${far[i]} s (seed ${seed})`);
        if (f.pop) pops++;
        if (f.ghost) ghosts++;
        if (f.hop) hops++;
      });
    }
    assert.ok(maxLost <= 2 + 0.2, `a follower was stuck ${maxLost} s (seed ${seed})`);
    assert.ok(fol.every((f) => Number.isFinite(f.x) && Number.isFinite(f.z)));
    assert.ok(travelled > 300, `the leader walked ${travelled}`);
    escapes += pops + ghosts + hops;
  }
  assert.ok(escapes > 0, 'the walk really ran into something');
});
