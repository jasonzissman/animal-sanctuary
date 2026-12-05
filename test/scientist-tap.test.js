import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

// Moved from the retired test/scientist-talk.test.js (AS-0717): tapping the scientist is the way to open the mission list (AS-0699).
const FILES = ['game/sa.js', 'game/map.js', 'game/station.js', 'game/npc.js'];

test('the scientist is a Use target near her post, tappable from a generous range, and talk fires listeners', () => {
  const SA = loadGame(FILES), s = SA.npc.scientist(), t = SA.npc.useTarget();
  assert.deepEqual([t.id, t.kind, t.x, t.z], ['scientist', 'npc', s.x, s.z]);
  assert.ok(t.reach >= 2.5);
  assert.equal(SA.npc.useTargets()[0], t);
  assert.equal(SA.npc.useTargets(), SA.npc.useTargets(), 'stable list');
  assert.equal(SA.npc.canTap({ x: s.x, z: s.z - 5 }), true);
  assert.equal(SA.npc.canTap({ x: s.x, z: s.z - 40 }), false);
  assert.equal(SA.npc.canTap(null), false);
  assert.equal(SA.npc.talk('use'), false, 'no listener: nothing handled it');
  const got = [];
  const off = SA.npc.onTalk((src) => { got.push(src); });
  assert.equal(SA.npc.talk('tap'), true);
  SA.npc.onTalk(() => { throw new Error('bad listener'); });
  assert.equal(SA.npc.talk(), true, 'a broken listener never breaks play');
  off();
  assert.deepEqual(got, ['tap', 'api']);
  assert.equal(SA.npc.onTalk(null)(), undefined);
});

// Stub THREE: just enough scene graph to build the scientist (no WebGL).
function node() {
  return { children: [], position: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } }, rotation: { x: 0, y: 0, z: 0 },
    scale: { x: 1, y: 1, z: 1, set(x, y, z) { this.x = x; this.y = y; this.z = z; } }, add(c) { this.children.push(c); }, userData: {} };
}
const THREE = {
  Group: function () { return node(); },
  Mesh: function (g, m) { return Object.assign(node(), { geometry: g, material: m }); },
  BoxGeometry: function (w, h, d) { return { w, h, d }; },
  SphereGeometry: function (r) { return { r }; },
  CylinderGeometry: function () { return {}; },
  TorusGeometry: function () { return {}; },
  MeshLambertMaterial: function (o) { return o; },
  MeshBasicMaterial: function (o) { return o; },
};

test('she carries a generous invisible pick volume flagged userData.scientist, and a tap on it talks (when close and not paused)', () => {
  const SA = loadGame([...FILES, 'game/render/avatar.js', 'game/render/scientist.js', 'game/render/scientist-tap.js']);
  let paused = false;
  SA.picking = { isPaused: () => paused, createTapTracker: () => ({ down() {}, move() {}, up: () => null, cancel() {} }) };
  const sci = SA.render.createScientist(THREE);
  const all = (n) => [n, ...n.children.flatMap(all)];
  const pick = all(sci.group).find((n) => n.userData && n.userData.scientist);
  assert.ok(pick, 'pick volume exists');
  assert.equal(pick.visible, false, 'never drawn');
  assert.ok(pick.geometry.w >= 1.2 && pick.geometry.h >= 2, 'bigger than a body');
  // Stub raycaster: reports the pick volume as hit.
  let hit = pick, player = { x: SA.npc.scientist().x, z: SA.npc.scientist().z - 3 };
  const rcTHREE = { ...THREE, Raycaster: function () { return { setFromCamera() {}, intersectObject: () => (hit ? [{ object: hit }] : []) }; }, Vector2: function () { return { set() {} }; } };
  const canvas = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }), addEventListener() {} };
  const tap = SA.render.createScientistTap(rcTHREE, { canvas, camera: {}, node: sci.group, getPlayer: () => player });
  const heard = [];
  SA.npc.onTalk((s) => { heard.push(s); });
  assert.equal(tap.tapAt(50, 50), true);
  assert.deepEqual(heard, ['tap']);
  assert.equal(tap.hits(50, 50), true);
  paused = true;
  assert.equal(tap.tapAt(50, 50), false, 'paused: ignored');
  paused = false;
  player = { x: 0, z: -90 };
  assert.equal(tap.tapAt(50, 50), false, 'too far');
  player = { x: SA.npc.scientist().x, z: SA.npc.scientist().z - 3 };
  hit = { userData: {} };
  assert.equal(tap.tapAt(50, 50), false, 'something else was hit');
  hit = null;
  assert.equal(tap.tapAt(50, 50), false);
  const blocked = SA.render.createScientistTap(rcTHREE, { canvas, camera: {}, node: sci.group, getPlayer: () => player, hitsAnimal: () => true });
  hit = pick;
  assert.equal(blocked.tapAt(50, 50), false, 'an animal in front wins');
  assert.equal(heard.length, 1);
});
