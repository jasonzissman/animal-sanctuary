// AS-0429: the chase camera never ends up outside a station wall when swung at it from close in. Pure, node:vm.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const SA = loadGame(['game/sa.js', 'game/data-registry.js', 'game/map.js', 'game/peaks.js', 'game/station.js', 'game/station-board.js', 'game/camera.js']);
const C = SA.camera, S = SA.station, L = S.layout(), D = C.DEFAULTS, WALLS = L.walls, OBS = S.obstacles();
const inside = (x, z) => x > L.cx - L.halfW + L.wallT / 2 && x < L.cx + L.halfW - L.wallT / 2 && z > L.cz - L.halfD + L.wallT / 2 && z < L.cz + L.halfD - L.wallT / 2;
const inBox = (x, z, b) => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1;

test('a camera swung at a wall from close in stays inside the room (below minClear, toward the player)', () => {
  const dirs = [[-1, 0], [1, 0], [0, 1], [0, -1], [-1, 1], [1, 1], [-1, -1]];
  for (const gap of [0.9, 1.2, 1.5]) {   // how far the player stands from the wall's inner face
    for (const [ux, uz] of dirs) {
      const n = Math.hypot(ux, uz);
      // Stand `gap` from the wall the camera is swung toward (the axis-aligned ones), mid-room otherwise.
      const p = { x: L.cx + ux * (L.halfW - L.wallT / 2 - gap) * (uz === 0 ? 1 : 0), z: L.cz + uz * (L.halfD - L.wallT / 2 - gap) * (ux === 0 ? 1 : 0) };
      if (ux && uz) { p.x = L.cx + ux * (L.halfW - L.wallT / 2 - gap); p.z = L.cz + uz * (L.halfD - L.wallT / 2 - gap); }
      else if (uz) p.x = L.cx + 3;   // off the door line, so the front wall is solid in front of the camera
      if (!inside(p.x, p.z)) continue;
      const want = { x: p.x + (ux / n) * 6, z: p.z + (uz / n) * 6 };
      const kept = C.clearPath(p, want, OBS, null, WALLS);
      assert.ok(kept < 6, `pulled in (${ux},${uz}) gap ${gap}`);
      const cam = { x: p.x + (ux / n) * kept, z: p.z + (uz / n) * kept };
      assert.ok(inside(cam.x, cam.z), `camera inside for (${ux},${uz}) gap ${gap}: ${cam.x}, ${cam.z}`);
      assert.ok(!WALLS.some((b) => inBox(cam.x, cam.z, b)), 'not in a wall box');
    }
  }
});

test('the wall can pull the camera below minClear; circles alone still hold the floor', () => {
  const p = { x: L.cx - L.halfW + L.wallT / 2 + 0.9, z: L.cz };   // 0.9 m from the west wall's inner face
  const want = { x: p.x - 6, z: p.z };
  assert.equal(C.clearPath(p, want, OBS), D.minClear, 'circles only: floor unchanged');
  const kept = C.clearPath(p, want, OBS, null, WALLS);
  assert.ok(kept < D.minClear && kept >= 0, `below the floor with walls: ${kept}`);
  assert.ok(Math.abs(kept - (0.9 - D.wallMargin)) < 1e-9, 'stops wallMargin short of the face');
  // A tree (circle) right behind the player: still the floor, with walls passed too.
  assert.equal(C.clearPath({ x: 0, z: 0 }, { x: 0, z: 7 }, [[0, 2.5, 1]], null, WALLS), D.minClear);
});

test('open ground and the way through the door are unchanged by the wall list', () => {
  const sp = S.spawn();
  assert.equal(C.clearPath(sp, { x: sp.x, z: sp.z - 6 }, OBS, null, WALLS), C.clearPath(sp, { x: sp.x, z: sp.z - 6 }, OBS), 'behind the kid outside');
  assert.equal(C.clearPath({ x: 0, z: 0 }, { x: 0, z: 7 }, [], null, WALLS), 7);
  assert.equal(C.clearPath({ x: 0, z: 0 }, { x: 0, z: 7 }, []), 7);
  const d = L.door;   // a player outside the front wall looks in through the doorway: the camera behind them is free, the one in front is blocked
  const out = { x: d.x, z: d.z - 3 };
  assert.equal(C.clearPath(out, { x: out.x, z: out.z + 2 }, [], null, WALLS), 2, 'through the door gap');
});

test('a player standing inside a wall box, junk wall entries and a zero-length line are safe', () => {
  const w = { x0: -1, x1: 1, z0: -1, z1: 1 };
  assert.equal(C.clearPath({ x: 0, z: 0 }, { x: 0, z: 5 }, [], null, [w]), 5, 'inside the box: skipped');
  assert.equal(C.clearPath({ x: 5, z: 0 }, { x: 5, z: 5 }, [], null, [w]), 5, 'parallel, outside the slab');
  assert.equal(C.clearPath({ x: 0, z: 5 }, { x: 0, z: 0 }, [], null, [w, null, { x0: NaN }]), 5 - 1 - D.wallMargin, 'wall in the way, junk ignored');
  assert.equal(C.clearPath({ x: 0, z: 5 }, { x: 0, z: 9 }, [], null, [w]), 4, 'wall behind the camera direction');
  assert.equal(C.clearPath({ x: 0, z: 5 }, { x: 0, z: 0 }, [], { camMargin: 0.6, minClear: 1.8 }, [w]), 5 - 1 - 0.25, 'custom options without wallMargin');
  assert.equal(C.clearPath({ x: 0, z: 5 }, { x: 0, z: 5 }, [], null, [w]), 0);
  assert.equal(C.clearPath({ x: 0, z: 5 }, { x: 0, z: 0 }, [], null, 'junk'), 5);
});
