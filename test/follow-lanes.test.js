import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

// AS-0609: missions 3 (baby + friend) and 4 (party friends) heel in lanes (SA.heel.slot / SA.heel.leader). Past trees, through a narrow
// gap and across the river ford the followers must not jitter, flip sides over and over, pop about, or sit on top of each other when a
// side flip puts two of them in the same lane (only the mutual spacing in SA.follow.stepGroup separates them).
const BASE = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js', 'game/data/vocab.js',
  'game/save.js', 'game/map.js', 'game/camera.js', 'game/follow-unstick.js', 'game/follow.js', 'game/heel.js', 'game/mission-friends.js'];
const DT = 1 / 30;
function setup() {
  const SA = loadGame(BASE, { localStorage: { getItem: () => null, setItem() {} }, SAT: { track() {} } });
  if (SA.save) SA.save.load();
  return SA;
}

/** Walk a party of `n` (player at 4 u/s, like SA.player) heeling the way SA.missionFriends does; returns what the kid would notice. */
function run(SA, n, solids, from, heading, seconds) {
  const p = { x: from.x, z: from.z, heading, lift: 0 };
  const fs = [], sides = [];
  for (let k = 0; k < n; k++) { const sl = SA.heel.slot(k); sides.push(sl.side); fs.push(SA.follow.create({ x: p.x + Math.cos(heading) * sl.side * 1.7 - Math.sin(heading) * (1 + sl.back), z: p.z - Math.sin(heading) * sl.side * 1.7 - Math.cos(heading) * (1 + sl.back), heading })); }
  const st = { jam: 0, ghostRun: fs.map(() => 0), flips: sides.map(() => 0), minGap: 99, jumps: 0, turns: 0, pops: 0, endDist: 0 };
  const prev = fs.map((f) => ({ x: f.x, z: f.z, h: f.heading }));
  for (let t = 0; t < seconds; t += DT) {
    p.x += Math.sin(p.heading) * 4 * DT; p.z += Math.cos(p.heading) * 4 * DT;
    const leaders = fs.map((f, k) => {
      const sl = SA.missionFriends.lane(k, sides[k]), l = SA.heel.leader(p, solids, sl.side, sl.back);   // AS-0620: the real lane (flipped ones stagger)
      if (l.side && l.side !== sides[k]) { st.flips[k]++; sides[k] = l.side; }
      return l;
    });
    SA.follow.stepGroup(fs, p, solids, DT, leaders);
    fs.forEach((f, k) => {
      st.ghostRun[k] = f.ghost ? st.ghostRun[k] + DT : 0; st.jam = Math.max(st.jam, st.ghostRun[k]);   // AS-0620: longest stretch one follower stays ghosted
      if (f.pop) st.pops++;
      else if (Math.hypot(f.x - prev[k].x, f.z - prev[k].z) > 0.5) st.jumps++;        // a visible teleport that was not a pop
      if (Math.abs(Math.atan2(Math.sin(f.heading - prev[k].h), Math.cos(f.heading - prev[k].h))) > 1.2) st.turns++;   // snapped about
      prev[k] = { x: f.x, z: f.z, h: f.heading };
      if (t > 1) for (let j = k + 1; j < fs.length; j++) st.minGap = Math.min(st.minGap, Math.hypot(f.x - fs[j].x, f.z - fs[j].z));
    });
  }
  st.endDist = Math.max(...fs.map((f) => Math.hypot(f.x - p.x, f.z - p.z)));
  return st;
}
const show = (st) => JSON.stringify({ flips: st.flips, minGap: +st.minGap.toFixed(2), jumps: st.jumps, turns: st.turns, pops: st.pops, endDist: +st.endDist.toFixed(1) });

function calm(st, label, minGap) {
  assert.equal(st.pops, 0, `${label}: nobody popped ${show(st)}`);
  assert.equal(st.jumps, 0, `${label}: no jumps ${show(st)}`);
  assert.equal(st.turns, 0, `${label}: nobody snapped about ${show(st)}`);
  assert.ok(st.flips.every((n) => n <= 2), `${label}: no repeated side flips ${show(st)}`);
  assert.ok(st.minGap >= minGap, `${label}: followers keep apart ${show(st)}`);
  assert.ok(st.endDist < 8, `${label}: nobody lost ${show(st)}`);
}

test('open ground: a party of four heels for 10 s without a pop (a steady trailing follower is not "stuck")', () => {
  const SA = setup();
  for (const n of [2, 3, 4]) calm(run(SA, n, [], { x: -10, z: -6 }, 0, 10), 'open n=' + n, 1.1);
  // a leader point that jumps sideways (a lane flip) drops the old lane's crumbs
  const f = SA.follow.create({ x: 0, z: 0 });
  SA.follow.step(f, { x: -1.7, z: 3 }, [], DT); SA.follow.step(f, { x: -1.7, z: 3.5 }, [], DT);
  SA.follow.step(f, { x: 1.7, z: 3.5 }, [], DT);
  assert.ok(f.trail.every((c) => c.x > 0), 'no crumbs from the old lane');
});

test('walking past trees on the left lane: the left followers flip right, share a lane and still keep their distance', () => {
  const SA = setup();
  const trees = [[-11.2, 0, 0.7], [-11.2, 9, 0.7], [-11.4, 15, 0.7]];   // one trunk at a time beside the left lane
  for (const n of [2, 3]) {   // a mission has at most 3 followers (the baby + a friend, or 1 to 3 party friends)
    const st = run(SA, n, trees, { x: -10, z: -6 }, 0, 9);
    calm(st, 'trees n=' + n, SA.follow.BODY + SA.follow.MATE_R - 0.05);
  }
});

test('AS-0620: four followers beside a tree wall do not jam: nobody stays ghosted more than 1 s, nobody pops', () => {
  const SA = setup();
  const wall = []; for (let z = -4; z <= 30; z += 2.5) wall.push([-11.3, z, 0.7]);   // a tree wall down the whole left lane
  const st = run(SA, 4, wall, { x: -10, z: -6 }, 0, 12);
  assert.ok(st.jam <= 1, 'jam ' + show(st) + ' ' + st.jam);
  calm(st, 'wall n=4', SA.follow.BODY + SA.follow.MATE_R - 0.05);
});

test('a narrow gap between trunks: single file, no one clips, nobody lost', () => {
  const SA = setup();
  const trees = [[-11.4, 0, 0.7], [-8.6, 0, 0.7], [-11.4, 3.4, 0.7], [-8.6, 3.4, 0.7]];   // 2.8 apart, twice
  for (const n of [2, 3]) {
    const st = run(SA, n, trees, { x: -10, z: -6 }, 0, 9);
    assert.equal(st.jumps, 0, 'gap: no jumps ' + show(st));
    assert.ok(st.flips.every((c) => c <= 2), 'gap: no repeated side flips ' + show(st));
    assert.ok(st.minGap >= 0.8 - 0.05, 'gap: no overlap ' + show(st));
    assert.ok(st.endDist < 8, 'gap: nobody lost ' + show(st));
  }
});

test('across the river ford: swimming or wading beside the player, side flips at the bank stay small, no overlap', () => {
  const SA = setup();
  const M = SA.map, rx = M.riverX(M.FORD.z);
  for (const n of [2, 4]) {
    const st = run(SA, n, [], { x: rx - 10, z: M.FORD.z }, Math.PI / 2, 6);
    assert.equal(st.pops, 0, 'ford: nobody popped ' + show(st));
    assert.equal(st.turns, 0, 'ford: nobody snapped about ' + show(st));
    assert.ok(st.flips.every((c) => c <= 2), 'ford: flips ' + show(st));
    assert.ok(st.minGap >= SA.follow.BODY + SA.follow.MATE_R - 0.05, 'ford: no overlap ' + show(st));
  }
});

test('two followers forced into the same lane stand apart (mutual spacing is MATE_R + BODY), never on top of each other', () => {
  const SA = setup();
  const F = SA.follow, a = F.create({ x: 0, z: 0 }), b = F.create({ x: 0.2, z: 0 }), p = { x: 0, z: 6, heading: 0, lift: 0 };
  const lead = { x: 0, z: 4, heading: 0, lift: 0 };
  let gap = 99;
  for (let i = 0; i < 150; i++) { F.stepGroup([a, b], p, [], DT, [lead, lead]); if (i > 60) gap = Math.min(gap, Math.hypot(a.x - b.x, a.z - b.z)); }
  assert.ok(gap >= F.BODY + F.MATE_R - 0.05, 'gap ' + gap.toFixed(2));
});

test('a follower trailing a heel point rebuilt every frame is not "stuck": no pop after the 2 s stuck timer', () => {
  const SA = setup();
  const f = SA.follow.create({ x: 0, z: -3.2, heading: 0 }), p = { x: 0, z: 0, heading: 0, lift: 0 };
  for (let t = 0; t < 8; t += DT) {
    p.z += 4 * DT;
    SA.follow.step(f, { x: p.x, z: p.z - 2.2, heading: 0, lift: 0 }, [], DT);   // a fresh leader object each frame, 2.2 ahead of it at the same pace
    assert.equal(f.pop, null, 'no pop at ' + t.toFixed(1));
  }
});
