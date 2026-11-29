// AS-0259: the climb prompt (🧗) never shows while the player is inside the station, and still shows outside next to a wall.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const SA = loadGame(['game/sa.js', 'game/data-registry.js', 'game/map.js', 'game/peaks.js', 'game/station.js', 'game/station-board.js',
  'game/camera.js', 'game/player.js', 'game/perch.js', 'game/jump.js', 'game/climb.js']);
const S = SA.station, K = SA.climb, L = S.layout(), T = S.climbTarget();
const at = (x, z) => ({ x, z, heading: 0, y: L.floorY, climb: null });

test('no climb prompt anywhere inside the station walls, including the doorway strip and beside the inner wall faces', () => {
  let checked = 0;
  for (let x = L.cx - L.halfW; x <= L.cx + L.halfW + 1e-9; x += 0.25) {
    for (let z = L.cz - L.halfD; z <= L.cz + L.halfD + 1e-9; z += 0.25) {
      const s = at(x, z);
      assert.equal(K.prompt(s, [T]), null, `prompt inside at ${x}, ${z}`);
      assert.equal(K.nearest(s, [T]), null);
      assert.equal(K.toggle(s, [T]), s, 'toggle does not start a climb indoors');
      checked++;
    }
  }
  assert.ok(checked > 100);
  // The doorway itself (the station-menu Use spot) and the room centre.
  assert.equal(K.prompt(at(L.door.x, L.door.z), [T]), null);
  assert.equal(K.prompt(at(L.cx, L.cz), [T]), null);
});

test('the climb prompt still shows outside next to the station wall (away from the doorway strip)', () => {
  const d = L.door, strip = T.noClimb[0];
  const x = L.cx - L.halfW + 1;   // beside the front wall, left of the door
  assert.ok(x < strip.x0, 'left of the doorway strip');
  assert.equal(K.prompt(at(x, L.cz - L.halfD - 1), [T]), 'up', 'in front, next to the front wall');
  assert.equal(K.prompt(at(L.cx, L.cz + L.halfD + 1), [T]), 'up', 'behind, next to the back wall');
  assert.equal(K.prompt(at(L.cx - L.halfW - 1, L.cz), [T]), 'up', 'beside the west wall');
  assert.equal(K.prompt(at(L.cx + L.halfW + 1, L.cz), [T]), 'up', 'beside the east wall');
  assert.equal(K.prompt(at(d.x, d.z - 1), [T]), null, 'the doorway strip stays prompt-free');
  assert.equal(K.prompt(at(L.cx, L.cz - L.halfD - 10), [T]), null, 'far away: nothing');
});
