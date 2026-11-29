import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

// A tiny stub THREE: scene graph (add/remove/children), position/scale/rotation and materials with dispose.
function stubTHREE() {
  const stats = { disposed: 0 };
  class Obj3 {
    constructor() { this.children = []; this.position = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
      this.scale = { x: 1, y: 1, z: 1, set(x, y, z) { this.x = x; this.y = y; this.z = z; } }; this.rotation = { x: 0, y: 0, z: 0 }; }
    add(...c) { c.forEach((o) => this.children.push(o)); }
    remove(o) { const i = this.children.indexOf(o); if (i >= 0) this.children.splice(i, 1); }
  }
  const THREE = {
    Group: class extends Obj3 {},
    Mesh: class extends Obj3 { constructor(g, m) { super(); this.geometry = g; this.material = m; } },
    RingGeometry: class {}, SphereGeometry: class {}, DoubleSide: 2,
    MeshBasicMaterial: class { constructor(o) { Object.assign(this, o); } dispose() { stats.disposed++; } },
  };
  return { THREE, stats };
}

test('wade ripple: a ring grows and fades with a few droplets, then everything is removed and disposed (AS-0303)', () => {
  const SA = loadGame(['game/sa.js', 'game/render/wade-ripple.js']);
  const { THREE, stats } = stubTHREE();
  const parent = new THREE.Group();
  const r = SA.render.createWadeRipple(THREE, { parent });
  r.spawn(3, 1, 4);
  assert.equal(r.count(), 1);
  const node = parent.children[0];
  assert.equal(node.name, 'wadeRipple');
  assert.ok(node.position.y > 1 && node.position.y < 1.2, 'just above the feet');
  const parts = node.children.length;
  assert.ok(parts >= 4, 'ring plus droplets');
  const ring = node.children[0];
  r.update(0.3);
  assert.ok(ring.scale.x > 0.15 && ring.material.opacity < 0.8 && ring.material.opacity > 0);
  assert.ok(node.children.slice(1).some((d) => d.position.y > 0), 'droplets hop up');
  r.update(0.5);
  assert.equal(r.count(), 0);
  assert.equal(parent.children.length, 0);
  assert.equal(stats.disposed, parts, 'every material disposed');
});

test('wade ripple: live ripples are capped and clear() empties the scene (AS-0303)', () => {
  const SA = loadGame(['game/sa.js', 'game/render/wade-ripple.js']);
  const { THREE } = stubTHREE();
  const parent = new THREE.Group();
  const r = SA.render.createWadeRipple(THREE, { parent });
  for (let i = 0; i < 20; i++) r.spawn(i, 0, 0);
  assert.equal(r.count(), r.MAX_LIVE);
  assert.equal(parent.children.length, r.MAX_LIVE);
  r.clear();
  assert.equal(r.count(), 0);
  assert.equal(parent.children.length, 0);
});
