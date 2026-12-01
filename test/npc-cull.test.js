import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';

// AS-0666: the scientist is not drawn at the camera or right behind the avatar (playtest 2026-12-01: her head with a yellow Use
// outline poked over the avatar's head at the station door, and a big head sat over the hotbar).
const ctx = vm.createContext({ console });
ctx.window = ctx;
for (const f of ['game/sa.js', 'game/npc-cull.js']) vm.runInContext(fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8'), ctx, { filename: f });
const C = ctx.SA.npcCull;

test('hidden right behind the avatar (the sight line from the camera)', () => {
  const cam = { x: 0, z: 8 }, player = { x: 0, z: 0 };
  assert.equal(C.hidden(cam, player, { x: 0, z: -1 }), true);
  assert.equal(C.hidden(cam, player, { x: 0.8, z: -2 }), true);
  assert.equal(C.hidden(cam, player, { x: 0, z: 0 }), true);
});

test('drawn when beside the avatar, far behind it, or in front of it', () => {
  const cam = { x: 0, z: 8 }, player = { x: 0, z: 0 };
  assert.equal(C.hidden(cam, player, { x: 2.5, z: -1 }), false);
  assert.equal(C.hidden(cam, player, { x: 0, z: -9 }), false);
  assert.equal(C.hidden(cam, player, { x: 0, z: 3 }), false);
});

test('hidden when she is close to the camera, drawn once it is farther away', () => {
  const player = { x: 10, z: 0 };
  assert.equal(C.hidden({ x: 0, z: 0 }, player, { x: 1, z: 2 }), true);
  assert.equal(C.hidden({ x: 0, z: 0 }, player, { x: 0, z: -3.6 }), false);
});

test('missing inputs never hide her', () => {
  assert.equal(C.hidden(null, { x: 0, z: 0 }, { x: 0, z: 0 }), false);
  assert.equal(C.hidden({ x: 1, z: 1 }, { x: 1, z: 1 }, { x: 5, z: 5 }), false);
});
