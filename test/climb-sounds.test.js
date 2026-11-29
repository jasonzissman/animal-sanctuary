import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

// AS-0257: SA.movesound.climbEvents turns the player state either side of SA.climb.step into sound events:
// a takeoff 'leap' for the assist hop and a 'land' thump on the SA.climb.landed frame (fall or hop).
const SA = loadGame(['game/sa.js', 'game/map.js', 'game/player.js', 'game/perch.js', 'game/reach.js', 'game/climb.js', 'game/climb-assist.js', 'game/movement-sounds.js']);
const K = SA.climb, M = SA.movesound;
const ev = (a, b) => JSON.parse(JSON.stringify(M.climbEvents(a, b)));   // plain objects: the vm realm's arrays are not deepEqual to ours
const DT = 1 / 30;
const dry = (x, z) => !SA.map.isWater(x, z);
let spot = null;
for (let x = -36; x < -4 && !spot; x += 1) for (let z = -20; z < 18 && !spot; z += 1) {
  if ([0, 1.1, 2.5, 3.5, -2.7, -3.5, -6].every((d) => dry(x, z + d)) && [2.7, -2.7].every((d) => dry(x + d, z))) spot = { x, z };
}
const tree = (dx, dz) => ({ x: spot.x + dx, z: spot.z + dz, y: 0, scale: 1, kind: 'jungle' });
const A = tree(0, 0), B = tree(0, 6);

/** Climbs A, walks off toward `heading` (targets decide hop or fall), returns the sfx names fired along the way. */
function walkOff(heading, targets) {
  let s = K.start({ x: A.x, z: A.z + 2.5, heading: 0, y: 0, climb: null }, A);
  for (let t = 0; t < 2; t += DT) s = K.step(s, {}, DT, [], targets);
  s = { ...s, heading };
  const sfx = [];
  for (let i = 0; i < 200; i++) {
    const before = s;
    s = K.step(s, { forward: s.climb && s.climb.mode === 'canopy' ? 1 : 0 }, DT, [], targets);
    ev(before, s).forEach((e) => sfx.push(e.sfx));
    if (sfx.includes('land')) break;   // stop at the first landing (walking on would drop off the next tree)
  }
  return sfx;
}

test('the assist hop plays one takeoff leap, then one landing thump on the new top', () => {
  assert.equal(walkOff(0, [A, B]).join(','), 'leap,land');
});

test('falling off a tree with no target plays only the landing thump', () => {
  assert.equal(walkOff(Math.PI, [A]).join(','), 'land');
});

test('no sound in ordinary frames, junk input or mid-hop', () => {
  assert.deepEqual(ev(null, null), []);
  assert.deepEqual(ev(undefined, { x: 0, z: 0, climb: null }), []);
  const up = { climb: { mode: 'up', fall: false } };
  assert.deepEqual(ev(up, up), []);
  const flying = { climb: { mode: 'down', fall: true, assist: true } };
  assert.deepEqual(ev(flying, flying), [], 'mid-hop frames are silent');
  assert.deepEqual(ev(up, flying), [{ sfx: 'leap', volume: 1, rate: 1 }]);
});

test('the landed hook drives the land event', () => {
  const s = { x: 1, z: 2, y: 0, climb: null, land: { x: 1, z: 2, y: 0, kind: 'tree' } };
  assert.deepEqual(ev({ climb: null }, s), [{ sfx: 'land', volume: 1, rate: 1 }]);
});
