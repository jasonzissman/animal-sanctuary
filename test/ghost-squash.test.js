// AS-0559: a follower that ghosts through scenery is squashed flat while it slips past, and restored exactly afterwards (stub THREE).
import test from 'node:test';
import strict from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const assert = strict;

function stubTHREE() {
  class Obj3 {
    constructor() {
      this.children = []; this.userData = {}; this.rotation = { x: 0, y: 0, z: 0 };
      this.position = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
      this.scale = { x: 1, y: 1, z: 1, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
    }
    add(...c) { c.forEach((o) => this.children.push(o)); }
    remove(o) { const i = this.children.indexOf(o); if (i >= 0) this.children.splice(i, 1); }
  }
  const THREE = { Group: class extends Obj3 {}, Mesh: class extends Obj3 {}, CylinderGeometry: class {}, SphereGeometry: class {},
    MeshPhongMaterial: class {} };
  THREE.Box3 = class { setFromObject() { this.max = { y: 1 }; return this; } };
  return THREE;
}
const base = (THREE) => (S) => {
  S.render = { animalBuilder: () => () => new THREE.Group() };
  S.data = { get: () => ({}) };
};

test('ghostSquash: eases down while ghosting and returns to exactly the base scale', () => {
  const SA = loadGame(['game/sa.js', 'game/render/ghost-squash.js']);
  const q = SA.render.ghostSquash, g = q.create();
  assert.deepEqual({ ...q.scale(0, { x: 1.06, y: 0.55, z: 1.06 }) }, { x: 1.06, y: 0.55, z: 1.06 });
  let a = 0;
  for (let i = 0; i < 3; i++) a = g.update(true, 0.02);
  assert.ok(a > 0 && a < 1, 'eases in');
  for (let i = 0; i < 10; i++) a = g.update(true, 0.05);
  assert.equal(a, 1);
  const s = q.scale(a);
  assert.ok(s.y < 0.6 && s.x > 1 && s.z > 1, 'flattened and widened');
  for (let i = 0; i < 30; i++) a = g.update(false, 0.05);
  assert.equal(a, 0, 'back to exactly zero');
  assert.deepEqual({ ...q.scale(a) }, { x: 1, y: 1, z: 1 });
});

test('friend renderer: squashed while view.ghost, exactly 1,1,1 again when it ends', () => {
  const THREE = stubTHREE();
  const SA = loadGame(['game/sa.js', base(THREE), 'game/render/ghost-squash.js', 'game/render/friend.js']);
  let view = { x: 4, z: 4, heading: 0, lift: 0, mode: 'follow', moving: true, pop: null, ghost: true };
  const f = SA.render.createFriend(THREE, { scene: new THREE.Group(), thing: { current: () => ({ id: 'a', animalId: 'x' }), step: () => view }, getPlayer: () => ({ x: 0, z: 0 }), solids: [] });
  for (let i = 0; i < 10; i++) f.update(0.05);
  const node = f.group.children[0];
  assert.ok(node.scale.y < 0.6, 'flat while ghosting');
  view = Object.assign({}, view, { ghost: false });
  for (let i = 0; i < 20; i++) f.update(0.05);
  assert.deepEqual([node.scale.x, node.scale.y, node.scale.z], [1, 1, 1]);
});

test('mission friends renderer: only the ghosting friend is squashed, then restored exactly', () => {
  const THREE = stubTHREE();
  const SA = loadGame(['game/sa.js', base(THREE), 'game/render/ghost-squash.js', 'game/render/mission-friends.js']);
  const cur = { key: 'k', friends: [{ id: 'a', x: 1, z: 1, y: 0, rotY: 0 }, { id: 'b', x: 2, z: 2, y: 0, rotY: 0 }], tree: { id: 't', x: 9, z: 9, y: 0 } };
  let views = [{ id: 'a', x: 1, z: 1, heading: 0, lift: 0, following: true, ghost: true }, { id: 'b', x: 2, z: 2, heading: 0, lift: 0, following: true, ghost: false }];
  const r = SA.render.createMissionFriends(THREE, { scene: new THREE.Group(), thing: { current: () => cur, step: () => views }, getPlayer: () => ({ x: 0, z: 0 }) });
  for (let i = 0; i < 10; i++) r.update(0.05);
  const [, a, b] = r.group.children;
  assert.ok(a.scale.y < 0.6, 'ghosting friend flat');
  assert.equal(b.scale.y, 1, 'the other is untouched');
  views = views.map((v) => Object.assign({}, v, { ghost: false }));
  for (let i = 0; i < 20; i++) r.update(0.05);
  assert.deepEqual([a.scale.x, a.scale.y, a.scale.z], [1, 1, 1]);
});
