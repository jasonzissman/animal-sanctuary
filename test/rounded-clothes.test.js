import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

// AS-0595 (slice 3 of AS-0522): every avatar option (gender x hair x top x bottom x shoes x accessory) and the scientist are rounded: no BoxGeometry,
// nothing floating, and the hands (where held items attach) are still there. A stub THREE records every geometry it is asked to build.
let boxes;
function node() {
  return { children: [], position: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } }, rotation: { x: 0, y: 0, z: 0 },
    scale: { x: 1, y: 1, z: 1, set(x, y, z) { this.x = x; this.y = y; this.z = z; } }, add(c) { this.children.push(c); } };
}
const THREE = {
  Group: function () { return node(); },
  Mesh: function (g, m) { return Object.assign(node(), { geometry: g, material: m }); },
  BoxGeometry: function (w, h, d) { boxes.push({ w, h, d }); return { w, h, d, box: true }; },
  SphereGeometry: function (r) { return { r }; },
  CylinderGeometry: function (rt, rb, h) { return { rt, rb, h }; },
  TorusGeometry: function (r, tube) { return { r, tube, torus: true }; },
  MeshLambertMaterial: function (o) { return o; },
  MeshBasicMaterial: function (o) { return o; },
};
// The only BoxGeometry allowed anywhere: the scientist's invisible pick volume (never drawn, only raycast).
const ALLOWED_BOXES = [{ w: 1.5, h: 2.6, d: 1.5 }];

const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/vocab.js', 'game/data/avatar-options.js', 'game/avatar.js', 'game/map.js', 'game/station.js',
  'game/npc.js', 'game/render/avatar-styles.js', 'game/render/avatar.js', 'game/render/scientist.js'];
const SA = loadGame(FILES);
const all = (n) => [n, ...n.children.flatMap(all)];
// World-ish position of every visible mesh (the avatar group sits at the origin; limbs are only rotated while animating).
function meshes(root) {
  const out = [];
  (function walk(n, x, y, z) {
    if (n.visible === false) return;
    const px = x + n.position.x, py = y + n.position.y, pz = z + n.position.z;
    if (n.geometry) out.push({ n, x: px, y: py, z: pz });
    n.children.forEach((c) => walk(c, px, py, pz));
  })(root, 0, 0, 0);
  return out;
}

test('every avatar option combination builds with no BoxGeometry, nothing floating, and hands for held items', () => {
  const A = SA.avatar, ids = (cat) => A.options(cat).map((o) => o.id);
  let combos = 0;
  boxes = [];
  for (const gender of ids('gender')) for (const hairStyle of ids('hairStyle')) for (const topStyle of ids('topStyle')) for (const bottomStyle of ids('bottomStyle')) {
    for (const shoes of ids('shoes')) for (const accessory of ids('accessory')) {
      let look = A.defaults();
      for (const [cat, id] of [['gender', gender], ['hairStyle', hairStyle], ['topStyle', topStyle], ['bottomStyle', bottomStyle], ['shoes', shoes], ['accessory', accessory]]) look = A.apply(look, cat, id);
      const a = SA.render.createAvatar(THREE, look), tag = [gender, hairStyle, topStyle, bottomStyle, shoes, accessory].join('/');
      combos++;
      assert.equal(boxes.length, 0, `${tag}: no BoxGeometry`);
      assert.equal(a.parts.hands.length, 2, `${tag}: two hands for held items`);
      assert.ok(a.parts.hands.every((h) => h && h.geometry), `${tag}: hands are real meshes`);
      for (const m of meshes(a.group)) {
        assert.ok(m.y > -0.02 && m.y < 1.8 && Math.abs(m.x) < 0.45 && m.z > -0.45 && m.z < 0.4, `${tag}: a mesh at ${m.x.toFixed(2)},${m.y.toFixed(2)},${m.z.toFixed(2)} is on the body`);
      }
    }
  }
  assert.ok(combos >= 2 * 6 * 3 * 3 * 2 * 3 / 2, `built ${combos} combinations`);
});

test('the glasses are torus rims and thin tubes hugging the head: nothing floats off the face and every rim is in front of an eye (AS-0515, AS-0595)', () => {
  boxes = [];
  const a = SA.render.createAvatar(THREE, SA.avatar.apply(SA.avatar.defaults(), 'accessory', 'gafas'));
  assert.equal(boxes.length, 0);
  const frame = meshes(a.group).filter((m) => m.n.material.color === 0x2f6fd0);
  const rims = frame.filter((m) => m.n.geometry.torus), tubes = frame.filter((m) => m.n.geometry.rt !== undefined);
  assert.equal(rims.length, 2, 'one torus rim per eye');
  assert.ok(rims.every((m) => Math.abs(Math.abs(m.x) - 0.09) < 0.03 && m.z > 0.2), 'a rim in front of each eye');
  assert.ok(tubes.length >= 7, 'a bridge and three arm segments a side');
  for (const m of [...rims, ...tubes]) {   // wire centres are within a hair of the head sphere (r 0.26 round (0, 1.35, 0)): not floating, not buried
    const d = Math.hypot(m.x, m.y - 1.35, m.z);
    assert.ok(d > 0.235 && d < 0.27, `frame piece at distance ${d.toFixed(3)} from the head centre`);
  }
  assert.ok(rims.every((m) => m.n.rotation.y !== 0 && Math.sign(m.n.rotation.y) === Math.sign(m.x)), 'rims turn to follow the head');
});

test('the scientist is rounded (only her invisible pick volume is a box), keeps her coat, glasses, clipboard and pose, and nothing floats', () => {
  boxes = [];
  const sci = SA.render.createScientist(THREE), plain = SA.render.createAvatar(THREE);
  assert.deepEqual(boxes, ALLOWED_BOXES, 'the pick volume is the only BoxGeometry');
  const box = all(sci.group).find((n) => n.geometry && n.geometry.box);
  assert.equal(box.visible, false, 'and it is never drawn');
  assert.equal(box.userData.scientist, true);
  assert.ok(all(sci.group).length > all(plain.group).length + 20, 'a coat, collar, glasses and clipboard on top of the kid');
  const white = meshes(sci.group).filter((m) => m.n.material.color === 0xf7f7f2);
  assert.ok(white.length >= 4 && white.every((m) => m.n.geometry.r !== undefined || m.n.geometry.rt !== undefined), 'the coat is spheres and tubes');
  for (const m of meshes(sci.group).filter((m) => m !== null && !(m.n.geometry && m.n.geometry.box))) {
    assert.ok(m.y > -0.05 && m.y < 1.8 && Math.abs(m.x) < 0.55 && m.z > -0.45 && m.z < 0.5, `a scientist mesh at ${m.x.toFixed(2)},${m.y.toFixed(2)},${m.z.toFixed(2)} is on her`);
  }
  const rims = meshes(sci.group).filter((m) => m.n.geometry.torus && m.n.material.color === 0x2a2a2a);
  assert.equal(rims.length, 2, 'two glasses rims');
  assert.ok(rims.every((m) => { const d = Math.hypot(m.x, m.y - 1.35, m.z); return d > 0.235 && d < 0.27; }), 'the rims sit on the face');
  // The clipboard is in her left hand and the pen in her right (parts.armL / armR), so the held-item arm keeps its hand and pose.
  assert.ok(sci.parts.armL.children.some((c) => c.children.length >= 5), 'clipboard group on the left arm');
  assert.equal(sci.parts.hands.length, 2);
  // No cheeks, and the nose is the kid's skin-colour bump (slice 1 rules), inherited from the avatar.
  const skin = SA.avatar.colors(SA.avatar.defaults()).skin;
  assert.ok(meshes(sci.group).some((m) => m.n.material.color === skin && Math.abs(m.x) < 0.001 && m.y > 1.28 && m.y < 1.33 && m.z > 0.24), 'a skin-colour nose');
});
