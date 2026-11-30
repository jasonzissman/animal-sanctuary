import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const FILES = ['game/sa.js', 'game/data-registry.js', 'game/map.js', 'game/camera.js', 'game/camera-npc.js'];
const load = () => loadGame(FILES).camera;
const NPC = [{ x: 0, z: 0 }];

test('npcFade: walking straight at her, the avatar between camera and NPC fades fully', () => {
  const C = load();
  assert.equal(C.npcFade({ x: 0, z: 8 }, { x: 0, z: 2 }, NPC), 1);
  assert.equal(C.npcFade({ x: 0, z: 8 }, { x: 0.3, z: 2 }, NPC), 1);
});

test('npcFade: stepping aside, being far away, or already past her fades nothing', () => {
  const C = load();
  assert.equal(C.npcFade({ x: 0, z: 8 }, { x: 1.2, z: 2 }, NPC), 0, 'off the sight line');
  assert.equal(C.npcFade({ x: 0, z: 14 }, { x: 0, z: 8 }, NPC), 0, 'far from her');
  assert.equal(C.npcFade({ x: 0, z: 8 }, { x: 0, z: -2 }, NPC), 0, 'past her: she is in front of the avatar');
  assert.equal(C.npcFade({ x: 0, z: 2 }, { x: 0, z: 5 }, NPC), 0, 'the camera is nearer to her than the avatar');
});

test('npcFade: eases smoothly in the lateral band and at the range edge', () => {
  const C = load(), cam = { x: 0, z: 8 };
  const a = C.npcFade(cam, { x: 0.55, z: 2 }, NPC), b = C.npcFade(cam, { x: 0.75, z: 2 }, NPC);
  assert.ok(a > b && a < 1 && b > 0, a + ' > ' + b);
  const edge = C.npcFade({ x: 0, z: 11 }, { x: 0, z: 5.5 }, NPC);
  assert.ok(edge > 0 && edge < 1, 'inside the last metre of range: ' + edge);
});

test('npcFade: several NPCs take the strongest; junk never throws', () => {
  const C = load();
  assert.equal(C.npcFade({ x: 0, z: 8 }, { x: 0, z: 2 }, [{ x: 20, z: 20 }, null, { x: NaN, z: 1 }, NPC[0]]), 1);
  assert.equal(C.npcFade(null, null, null), 0);
  assert.equal(C.npcFade({ x: 0, z: 0 }, { x: 0, z: 0 }, [{ x: 0, z: 0 }]), 0);
});

test('easeNpcFade: no snap, returns to 0; npcOpacity maps 0..1 to solid..see-through', () => {
  const C = load();
  const one = C.easeNpcFade(0, 1, 1 / 60);
  assert.ok(one > 0 && one < 0.2, 'one frame moves only a little: ' + one);
  let f = 0; for (let i = 0; i < 60; i++) f = C.easeNpcFade(f, 1, 1 / 60);
  assert.ok(f > 0.95, 'about a second to fully faded: ' + f);
  for (let i = 0; i < 90; i++) f = C.easeNpcFade(f, 0, 1 / 60);
  assert.ok(f < 0.02, 'walking away restores it: ' + f);
  assert.equal(C.easeNpcFade(NaN, 'x', 1), 0);
  assert.equal(C.npcOpacity(0), 1);
  assert.equal(C.npcOpacity(1), C.NPC_FADE.minOpacity);
  assert.equal(C.npcOpacity(NaN), 1);
});
