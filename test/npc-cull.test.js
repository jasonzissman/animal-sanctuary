import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';

// AS-0666: playtest 2026-12-01: the scientist's head with a yellow Use rim poked over the avatar's head at the station door, and a big
// head sat over the hotbar. She is not drawn only at the camera; only her rim is dropped behind the avatar. She is never hidden on approach.
const ctx = vm.createContext({ console });
ctx.window = ctx;
for (const f of ['game/sa.js', 'game/npc-cull.js']) vm.runInContext(fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8'), ctx, { filename: f });
const C = ctx.SA.npcCull;

test('walking straight at her from 5 m: she stays drawn the whole way (camera 6 m behind the avatar)', () => {
  const npc = { x: 0, z: 0 };
  for (let d = 5; d >= 1.45; d -= 0.25) {
    const player = { x: 0, z: d }, cam = { x: 0, z: d + 6 };
    assert.equal(C.hidden(cam, player, npc), false, 'drawn at ' + d + ' m');
  }
});

test('hidden only when she is close to the camera', () => {
  const player = { x: 10, z: 0 };
  assert.equal(C.hidden({ x: 0, z: 0 }, player, { x: 1, z: 2 }), true);
  assert.equal(C.hidden({ x: 0, z: 0 }, player, { x: 0, z: -3.6 }), false);
});

test('her Use rim is dropped just behind the avatar on the sight line, not beside, far behind or in front', () => {
  const cam = { x: 0, z: 8 }, player = { x: 0, z: 0 };
  assert.equal(C.outlineHidden(cam, player, { x: 0, z: -1.5 }), true);
  assert.equal(C.outlineHidden(cam, player, { x: 0.6, z: -2.5 }), true);
  assert.equal(C.outlineHidden(cam, player, { x: 2.5, z: -1.5 }), false);
  assert.equal(C.outlineHidden(cam, player, { x: 0, z: -5 }), false);
  assert.equal(C.outlineHidden(cam, player, { x: 0, z: 3 }), false);
});

test('missing inputs never hide her or her rim', () => {
  assert.equal(C.hidden(null, { x: 0, z: 0 }, { x: 0, z: 0 }), false);
  assert.equal(C.hidden({ x: 1, z: 1 }, { x: 1, z: 1 }, null), false);
  assert.equal(C.outlineHidden(null, { x: 0, z: 0 }, { x: 0, z: 0 }), false);
  assert.equal(C.outlineHidden({ x: 1, z: 1 }, { x: 1, z: 1 }, { x: 5, z: 5 }), false);
});
