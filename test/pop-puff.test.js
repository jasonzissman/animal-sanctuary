import test from 'node:test';
import strict from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const assert = strict;

// A tiny stub THREE: just enough scene graph for the puff (add/remove/children, position/scale/rotation, materials with dispose).
function stubTHREE() {
  const stats = { disposed: 0, meshes: 0 };
  class Obj3 {
    constructor() { this.children = []; this.position = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
      this.scale = { x: 1, y: 1, z: 1, set(x, y, z) { this.x = x; this.y = y; this.z = z; } }; this.rotation = { x: 0, y: 0, z: 0 }; this.userData = {}; }
    add(...c) { c.forEach((o) => this.children.push(o)); }
    remove(o) { const i = this.children.indexOf(o); if (i >= 0) this.children.splice(i, 1); }
  }
  const THREE = {
    Group: class extends Obj3 {},
    Mesh: class extends Obj3 { constructor(g, m) { super(); this.geometry = g; this.material = m; stats.meshes++; } },
    OctahedronGeometry: class {}, SphereGeometry: class {}, ConeGeometry: class {},
    MeshBasicMaterial: class { constructor(o) { Object.assign(this, o); } dispose() { stats.disposed++; } },
  };
  return { THREE, stats };
}

test('pop puff: spawns bits, fades them in ~0.5 s, then removes and disposes everything', () => {
  const SA = loadGame(['game/sa.js', 'game/render/pop-puff.js']);
  const { THREE, stats } = stubTHREE();
  const parent = new THREE.Group();
  const puff = SA.render.createPopPuff(THREE, { parent });
  puff.spawn(1, 2, 3);
  assert.equal(puff.count(), 1);
  assert.equal(parent.children.length, 1);
  const node = parent.children[0];
  assert.deepEqual([node.position.x, node.position.y, node.position.z], [1, 2, 3]);
  const bits = node.children.length;
  assert.ok(bits >= 3, 'a puff is a handful of sparkles');
  puff.update(0.25);
  assert.equal(puff.count(), 1, 'still fading at half time');
  assert.ok(node.children[0].material.opacity < 1 && node.children[0].material.opacity > 0);
  puff.update(0.3);
  assert.equal(puff.count(), 0, 'gone after ~0.5 s');
  assert.equal(parent.children.length, 0, 'no leaked group');
  assert.equal(node.children.length, 0, 'no leaked meshes');
  assert.equal(stats.disposed, bits, 'every material disposed');
});

test('pop puff: clear removes live puffs at once', () => {
  const SA = loadGame(['game/sa.js', 'game/render/pop-puff.js']);
  const { THREE } = stubTHREE();
  const parent = new THREE.Group();
  const puff = SA.render.createPopPuff(THREE, { parent });
  puff.spawn(0, 0, 0); puff.spawn(5, 0, 5);
  assert.equal(puff.count(), 2);
  puff.clear();
  assert.equal(puff.count(), 0);
  assert.equal(parent.children.length, 0);
  puff.update(1);   // nothing left to update
});

test('mission spawn: a pop on the baby view draws a puff at both the from and to spots, then they fade away', () => {
  const { THREE } = stubTHREE();
  const cur = { key: 'k', baby: { id: 'a', x: 0, y: 0, z: 0, rotY: 0 }, mama: { id: 'b', x: 9, y: 0, z: 9, rotY: 0 } };
  let view = { following: true, x: 4, z: 4, heading: 0, lift: 0, pop: { fromX: 10, fromZ: 12, x: 4, z: 4 } };
  const SA = loadGame(['game/sa.js', (S) => {
    S.render = { animalBuilder: () => () => { const g = new THREE.Group(); return g; } };
    S.data = { get: () => ({}) };
  }, 'game/render/pop-puff.js', 'game/render/mission-spawn.js']);
  const scene = new THREE.Group();
  const spawn = { sync: () => cur, waiting: () => false };
  const baby = { update: () => view };
  const ms = SA.render.createMissionSpawn(THREE, { scene, spawn, baby, solids: null });
  const puffs = () => ms.group.children.filter((c) => c.name === 'popPuff');
  ms.update(0.016);
  const made = puffs();
  assert.equal(made.length, 2, 'one puff at each end');
  const xs = made.map((p) => p.position.x).sort((a, b) => a - b);
  assert.deepEqual(xs, [4, 10]);
  view = { following: true, x: 4, z: 4, heading: 0, lift: 0, pop: null };
  ms.update(0.3); ms.update(0.3);
  assert.equal(puffs().length, 0, 'puffs removed after fading');
  assert.equal(ms.group.children.length, 3, 'only baby, mamá and the tear remain');
});

const puffsIn = (g) => g.children.filter((c) => c.name === 'popPuff');
const fakeBuilder = (THREE) => (S) => {
  THREE.Box3 = class { setFromObject() { this.max = { y: 1 }; return this; } };
  S.render = { animalBuilder: () => () => new THREE.Group() };
  S.data = { get: () => ({}) };
};

test('friend: a pop-behind teleport draws a puff at both ends, plays the sparkle once, and fades away', () => {
  const { THREE } = stubTHREE();
  let view = { x: 4, z: 4, heading: 0, lift: 0, mode: 'follow', moving: true, pop: { fromX: 10, fromZ: 12, x: 4, z: 4 } };
  const SA = loadGame(['game/sa.js', fakeBuilder(THREE), 'game/render/pop-puff.js', 'game/render/friend.js']);
  const sfx = [];
  SA.audio = { sfx: (n) => sfx.push(n) };
  const thing = { current: () => ({ id: 'a', animalId: 'x' }), step: () => view };
  const f = SA.render.createFriend(THREE, { scene: new THREE.Group(), thing, getPlayer: () => ({ x: 0, z: 0 }), solids: [] });
  f.update(0.016);
  assert.deepEqual(puffsIn(f.group).map((p) => p.position.x).sort((a, b) => a - b), [4, 10]);
  assert.deepEqual(sfx, ['sparkle']);
  view = Object.assign({}, view, { pop: null });
  f.update(0.3); f.update(0.3);
  assert.equal(puffsIn(f.group).length, 0, 'puffs removed after fading');
});

test('friend: works without createPopPuff, the sparkle sound unchanged', () => {
  const { THREE } = stubTHREE();
  const SA = loadGame(['game/sa.js', fakeBuilder(THREE), 'game/render/friend.js']);
  const sfx = [];
  SA.audio = { sfx: (n) => sfx.push(n) };
  const view = { x: 4, z: 4, heading: 0, lift: 0, mode: 'follow', moving: true, pop: { fromX: 10, fromZ: 12, x: 4, z: 4 } };
  const f = SA.render.createFriend(THREE, { scene: new THREE.Group(), thing: { current: () => ({ id: 'a', animalId: 'x' }), step: () => view }, getPlayer: () => ({ x: 0, z: 0 }), solids: [] });
  f.update(0.016);
  assert.deepEqual(sfx, ['sparkle']);
  assert.equal(puffsIn(f.group).length, 0);
});

test('mission friends: a pop on a friend view draws a puff at both ends; no createPopPuff still plays the sound', () => {
  const { THREE } = stubTHREE();
  THREE.CylinderGeometry = class {}; THREE.MeshPhongMaterial = class {};
  const cur = { key: 'k', friends: [{ id: 'a', x: 0, y: 0, z: 0, rotY: 0 }], tree: { id: 't', x: 0, y: 0, z: 0 } };
  const view = [{ id: 'a', x: 4, z: 4, heading: 0, lift: 0, following: true, moving: true, pop: { fromX: 10, fromZ: 12, x: 4, z: 4 } }];
  const thing = { current: () => cur, step: () => view };
  const mk = (files) => {
    const SA = loadGame(['game/sa.js', fakeBuilder(THREE), ...files, 'game/render/mission-friends.js']);
    const sfx = [];
    SA.audio = { sfx: (n) => sfx.push(n) };
    return { r: SA.render.createMissionFriends(THREE, { scene: new THREE.Group(), thing, getPlayer: () => ({ x: 0, z: 0 }) }), sfx };
  };
  const a = mk(['game/render/pop-puff.js']);
  a.r.update(0.016);
  assert.deepEqual(puffsIn(a.r.group).map((p) => p.position.x).sort((x, y) => x - y), [4, 10]);
  assert.deepEqual(a.sfx, ['sparkle']);
  view[0].pop = null;
  a.r.update(0.3); a.r.update(0.3);
  assert.equal(puffsIn(a.r.group).length, 0);
  const b = mk([]);
  view[0].pop = { fromX: 10, fromZ: 12, x: 4, z: 4 };
  b.r.update(0.016);
  assert.deepEqual(b.sfx, ['sparkle']);
  assert.equal(puffsIn(b.r.group).length, 0);
});
