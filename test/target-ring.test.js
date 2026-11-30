import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadGame } from './helpers/vm.js';

const load = () => loadGame(['game/sa.js', 'game/target-ring.js', 'game/render/target-ring.js']);
const T = { x: 3, z: -4, role: 'baby', id: 'piglet' };

test('wanted: only with a target, the arrow hidden and reason near (near and on screen)', () => {
  const W = load().targetRing.wanted;
  assert.equal(W({ target: T, arrow: false, reason: 'near' }), true);
  assert.equal(W({ target: T, arrow: true, reason: 'near' }), false, 'never while the arrow shows');
  assert.equal(W({ target: T, arrow: true, reason: 'close' }), false);
  assert.equal(W({ target: T, arrow: false, reason: 'far' }), false);
  assert.equal(W({ target: T, arrow: false, reason: 'reached' }), false);
  assert.equal(W({ target: T, arrow: false, reason: 'none' }), false);
  assert.equal(W({ target: null, arrow: false, reason: 'near' }), false, 'no target');
  assert.equal(W({ target: { x: NaN, z: 1 }, arrow: false, reason: 'near' }), false, 'junk target');
  assert.equal(W(null), false);
});

test('create: fades in while wanted, fades out when the arrow comes back', () => {
  const SA = load(), r = SA.targetRing.create();
  const on = { target: T, arrow: false, reason: 'near' }, off = { target: T, arrow: true, reason: 'far' };
  let s = r.update(0.1, on);
  assert.ok(s.visible && s.opacity > 0 && s.opacity < SA.targetRing.MAX, 'fading in');
  assert.equal([s.x, s.z].join(), '3,-4');
  for (let i = 0; i < 20; i++) s = r.update(0.1, on);
  assert.equal(s.opacity, SA.targetRing.MAX);
  s = r.update(0.1, off);
  assert.ok(s.opacity < SA.targetRing.MAX && s.opacity > 0, 'fading out, not popping');
  for (let i = 0; i < 20; i++) s = r.update(0.1, off);
  assert.equal(s.visible, false);
});

test('create: a new step target or no target removes the ring at once', () => {
  const SA = load(), r = SA.targetRing.create(), on = { target: T, arrow: false, reason: 'near' };
  for (let i = 0; i < 20; i++) r.update(0.1, on);
  assert.equal(r.update(0.016, { target: { x: 9, z: 9, role: 'mama', id: 'cow' }, arrow: false, reason: 'near' }).opacity < 0.05, true, 'changed target restarts');
  for (let i = 0; i < 20; i++) r.update(0.1, on);
  assert.equal(r.update(0.016, { target: null, arrow: false, reason: 'none' }).visible, false, 'step ended');
});

function stubThree() {
  const added = [];
  class Obj { constructor() { this.position = { set() {} }; this.scale = { set() {} }; this.rotation = {}; this.userData = {}; this.children = []; this.visible = true; } add(c) { this.children.push(c); } }
  return {
    added,
    Group: Obj, Mesh: class extends Obj { constructor(g, m) { super(); this.material = m; } },
    RingGeometry: class {}, CircleGeometry: class {},
    MeshBasicMaterial: class { constructor(o) { Object.assign(this, o); } },
    DoubleSide: 2,
  };
}

test('render: the ring is flat, unraycastable, hidden until visible, and carries no text', () => {
  const SA = load(), THREE = stubThree(), scene = { kids: [], add(c) { this.kids.push(c); } };
  const ring = SA.render.createTargetRing(THREE, { scene });
  assert.equal(scene.kids.length, 1);
  assert.equal(ring.mesh.visible, false);
  ring.update({ visible: true, opacity: 0.6, x: 1, z: 2 }, 0.1);
  assert.equal(ring.mesh.visible, true);
  assert.equal(ring.mesh.children.length, 2);
  ring.mesh.children.forEach((m) => { assert.equal(m.material.transparent, true); assert.equal(m.raycast(), undefined); });
  ring.update({ visible: false, opacity: 0, x: 1, z: 2 }, 0.1);
  assert.equal(ring.mesh.visible, false);
});

test('wiring: scripts load in index.html and the manifest, main.js drives the ring from the compass result', () => {
  const html = readFileSync('index.html', 'utf8'), man = readFileSync('game/manifest.js', 'utf8'), main = readFileSync('game/main.js', 'utf8');
  for (const f of ['game/target-ring.js', 'game/render/target-ring.js']) {
    assert.ok(html.includes(`src="${f}"`) && man.includes(`'${f}'`), f);
  }
  assert.ok(/ringLogic\.update\(dt, \{ target: ringTarget, arrow: arrowShown, reason: arrowReason \}\)/.test(main));
  assert.ok(!/THREE|document/.test(readFileSync('game/target-ring.js', 'utf8').replace(/\/\*[\s\S]*?\*\//, '')), 'pure logic');
});
