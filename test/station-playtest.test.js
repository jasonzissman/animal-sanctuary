// AS-0427: playtest findings for the enlarged station on its levelled pad, pinned as pure checks (the renderer is not run here):
// the plinth lies on the flat pad (never floating or buried), the pad blends into the hills without a hard seam, the spawn view shows the
// scientist and the door, and the chase camera keeps clear of the walls while the kid runs past them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const SA = loadGame(['game/sa.js', 'game/data-registry.js', 'game/map.js', 'game/peaks.js', 'game/station.js', 'game/camera.js', 'game/player.js']);
const S = SA.station, L = S.layout(), M = SA.map, C = SA.camera, O = C.DEFAULTS, RAD = Math.PI / 180;
const ground = (x, z) => M.groundHeight(x, z);

test('the plinth lies wholly on the flat pad: a low lip above the ground, its foot buried, nothing floating', () => {
  const p = L.plinth;
  assert.ok(p.x0 < L.cx - L.halfW && p.x1 > L.cx + L.halfW && p.z0 < L.cz - L.halfD && p.z1 > L.cz + L.halfD, 'it surrounds the walls');
  for (let x = p.x0; x <= p.x1 + 1e-9; x += 0.25) {
    for (let z = p.z0; z <= p.z1 + 1e-9; z += 0.25) {
      assert.ok(Math.abs(ground(x, z) - L.floorY) < 1e-9, `level ground under the plinth at ${x}, ${z}`);
    }
  }
  assert.ok(p.y1 > L.floorY && p.y1 - L.floorY <= 0.1, 'the top is a small lip above the level ground');
  assert.ok(p.y0 < L.floorY - 0.5, 'the foot is well buried');
  assert.ok(p.y1 < L.floorY + 0.08, 'the lip stays under the floor slab, so the doorway has no step');
});

test('the pad blends into the hills and the low area in front of it with no hard seam, and leaves the river bank alone', () => {
  const nat = (x, z) => SA.peaks.raise(x, z, M.baseHeight(x, z));
  const step = 0.25;
  // From the pad edge outward on every side the ground never rises or falls more than 0.5 per metre because of the pad.
  const dirs = [[1, 0], [0, 1], [0, -1]];
  for (const [dx, dz] of dirs) {
    const sx = dx ? L.cx + 0.5 + L.halfW + 2 : L.cx, sz = dz > 0 ? L.cz + L.halfD + 1 : dz < 0 ? L.cz - 3 : L.cz;
    for (const off of [-4, 0, 4]) {
      let prev = null;
      for (let t = 0; t <= 8; t += step) {
        const x = sx + dx * t + (dx ? 0 : off), z = sz + dz * t + (dz ? 0 : off);
        const h = ground(x, z);
        if (prev !== null) assert.ok(Math.abs(h - prev) / step <= 0.5 + Math.abs(nat(x, z) - nat(x - dx * step, z - dz * step)) / step, `no seam at ${x.toFixed(2)}, ${z.toFixed(2)}`);
        prev = h;
      }
    }
  }
  // The steepest rise caused by the pad itself (against the natural ground) stays gentle on the walkable side of the river.
  let worst = 0;
  for (let x = -20; x <= 4; x += 0.5) {
    for (let z = -14; z <= 22; z += 0.5) {
      const d = (X, Z) => ground(X, Z) - nat(X, Z);
      worst = Math.max(worst, Math.abs(d(x + 0.5, z) - d(x, z)) / 0.5, Math.abs(d(x, z + 0.5) - d(x, z)) / 0.5);
    }
  }
  assert.ok(worst < 0.5, `pad ramp slope ${worst.toFixed(2)}`);
  for (let z = -2; z <= 16; z += 1) assert.ok(Math.abs(ground(-21.5, z) - nat(-21.5, z)) < 0.1, `river bank barely touched at z=${z}`);
});

// (AS-0665: the spawn view itself, wall coverage and framing, is pinned in test/station-spawn-view.test.js.)
test('at spawn the scientist stands between the player and the front wall, near the door', () => {
  const sp = S.spawn(), sci = L.scientist;
  assert.ok(sci.z > sp.z && sci.z < L.door.z, 'she stands between the player and the front wall');
  assert.ok(Math.abs(sci.x - L.door.x) < 3, 'beside the doorway');
});

test('running past the station walls, the chase camera never ends inside a wall, crosses one, or sits within its near plane of one', () => {
  const walls = L.walls, boxes = S.collisionBoxes(), obs = S.obstacles(), R = SA.player.RADIUS, NEAR = 0.5;   // the scene's near plane
  const dBox = (x, z, b) => Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.z0 - z, 0, z - b.z1));
  const solid = (x, z) => boxes.some((b) => x > b.x0 - R && x < b.x1 + R && z > b.z0 - R && z < b.z1 + R);
  const inRoom = (x, z) => x > L.cx - L.halfW && x < L.cx + L.halfW && z > L.cz - L.halfD && z < L.cz + L.halfD;
  let n = 0, min = Infinity;
  for (let px = L.cx - L.halfW - 6; px <= L.cx + L.halfW + 6; px += 0.4) {
    for (let pz = L.cz - L.halfD - 6; pz <= L.cz + L.halfD + 6; pz += 0.4) {
      if (solid(px, pz)) continue;
      for (const h of [0, 90, 180, 270]) {   // heading in degrees, 0 = +z; the wall must be beside the runner, not ahead or behind
        const along = h % 180 === 0;
        const beside = along ? pz > L.cz - L.halfD && pz < L.cz + L.halfD && Math.abs(px - L.cx) > L.halfW
          : Math.abs(px - L.cx) < L.halfW && Math.abs(pz - L.cz) > L.halfD && Math.abs(px - L.door.x) > L.door.width / 2 + 3;
        if (!beside) continue;
        const t = C.chaseTarget({ x: px, z: pz, heading: h * RAD }, 0, O);
        const want = C.chasePosition({ x: t.x, z: t.z, dist: O.chaseDist, yaw: t.yaw, pitch: O.chasePitch }, { x: px, z: pz }, O);
        const full = Math.hypot(want.x - px, want.z - pz), k = C.clearPath({ x: px, z: pz }, want, obs, O) / full;
        const cx = px + (want.x - px) * k, cz = pz + (want.z - pz) * k;
        n++;
        assert.equal(inRoom(cx, cz), inRoom(px, pz), `camera crossed a wall at ${px.toFixed(1)}, ${pz.toFixed(1)} heading ${h}`);
        min = Math.min(min, ...walls.map((b) => dBox(cx, cz, b)));
      }
    }
  }
  assert.ok(n > 1000, `enough samples (${n})`);
  assert.ok(min >= NEAR, `camera stays at least ${NEAR} m from every wall (closest ${min.toFixed(2)})`);
});
