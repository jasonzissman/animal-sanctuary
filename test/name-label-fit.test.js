import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

// AS-0569: name pills keep a small, fixed screen size and hide when too close to the camera / over the avatar.
const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js', 'game/data/vocab.js',
  'game/save.js', 'game/data/names.js', 'game/names.js', 'game/camera.js', 'game/camera-fit.js', 'game/name-label-fit.js',
  'game/render/instances.js', 'game/render/name-labels.js'];
const FOV = 60;

function setup() {
  const SA = loadGame(FILES, { localStorage: { getItem: () => null, setItem: () => {} }, SAT: { track() {} } });
  SA.save.reset();
  return SA;
}

test('fit: at most 4% of the viewport height and 30% of its width at any distance; hidden closer than 2.5', () => {
  const F = setup().nameLabelFit;
  for (const [W, H] of [[1280, 800], [390, 844]]) {
    for (let d = 0.5; d <= 20; d += 0.25) {
      const r = F(d, FOV, H, W);
      if (d < 2.5) { assert.equal(r.visible, false, `hidden at ${d}`); continue; }
      assert.equal(r.visible, true);
      const hPx = r.scale / (2 * d * Math.tan(FOV * Math.PI / 360)) * H;
      assert.ok(hPx <= 0.04 * H + 1e-6, `${W}x${H} d=${d}: ${hPx}px tall`);
      assert.ok(hPx * F.ASPECT <= 0.3 * W + 1e-6, `${W}x${H} d=${d}: ${hPx * F.ASPECT}px wide`);
      assert.ok(r.scale <= F.NATURAL_H + 1e-9 && r.scale > 0);
    }
  }
  assert.equal(F(2.5, FOV, 800, 1280).visible, true);
  assert.equal(F(NaN, FOV, 800, 1280).visible, false);
  assert.ok(F(3, FOV, 800, 1280).scale * 800 / (2 * 3 * Math.tan(FOV * Math.PI / 360)) >= 20, 'still readable on a laptop (about 28-32 px)');
  assert.equal(F(15, FOV, 800, 1280).scale, 0.5, 'far labels keep the natural size');
});

test('rect/overlaps', () => {
  const F = setup().nameLabelFit;
  const a = F.rect(100, 100, 0.5, 5, FOV, 800), b = F.rect(110, 105, 0.5, 5, FOV, 800), c = F.rect(900, 700, 0.5, 5, FOV, 800);
  assert.ok(F.overlaps(a, b));
  assert.ok(!F.overlaps(a, c));
  assert.ok(!F.overlaps(a, null));
});

function stubThree() {
  class Vec { constructor() { this.x = 0; this.y = 0; this.z = 0; } set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } }
  class Obj {
    constructor() { this.children = []; this.visible = true; this.position = new Vec(); this.scale = new Vec(); this.userData = {}; this.name = ''; }
    add(...o) { o.forEach((c) => this.children.push(c)); }
  }
  return { Vector3: Vec, Group: Obj, Sprite: class extends Obj { constructor(m) { super(); this.material = m; } },
    SpriteMaterial: class { constructor(o) { Object.assign(this, o); } }, CanvasTexture: class {} };
}
const flatDoc = { createElement: () => ({ getContext: () => new Proxy({}, { get: () => () => {}, set: () => true }) }) };
const canvas = { clientWidth: 1280, clientHeight: 800 };
// a camera at (0, 3, 8) looking down -z (towards the player at the origin)
const cameraAt = (z, y = 3) => ({ fov: FOV, position: { x: 0, y, z }, updateMatrixWorld() {}, getWorldDirection(v) { return v.set(0, 0, -1); } });

function labelsWith(SA, animalAt, camera, name = 'tortuga#1') {
  const THREE = stubThree();
  const scene = new THREE.Group(), animals = new THREE.Group();
  const g = new THREE.Group(); g.name = name; g.position.set(animalAt.x, 0, animalAt.z); animals.add(g);
  SA.names.give(name, 'luna', 'rapido');
  return SA.render.createNameLabels(THREE, { scene, animals, camera, canvas, doc: flatDoc });
}

test('name labels: a herd label is capped small on screen, hidden up close, and hidden over the avatar', () => {
  const SA = setup();
  // 6 units in front of a camera at z=14 (d ~ 8.5), well off the avatar: small and visible
  let labels = labelsWith(SA, { x: 3, z: 0 }, cameraAt(14));
  labels.update(0.1, { x: -5, z: 0 });
  let s = labels.group.children[0];
  assert.equal(labels.count(), 1);
  assert.equal(s.visible, true);
  assert.ok(s.scale.y <= 0.5 && s.scale.y > 0);
  assert.equal(s.scale.x, s.scale.y * 5);

  // the animal right by the camera: hidden
  labels = labelsWith(SA, { x: 0, z: 3 }, cameraAt(4));
  labels.update(0.1, { x: -5, z: 3 });
  assert.equal(labels.count(), 0);
  assert.equal(labels.group.children[0].visible, false);

  // a close (but >2.5) label is capped to at most 4% of the view height
  labels = labelsWith(SA, { x: 0.5, z: 3 }, cameraAt(8, 3));
  labels.update(0.1, { x: -5, z: 3 });
  s = labels.group.children[0];
  assert.equal(labels.count(), 1);
  const d = Math.hypot(0.5, 1.05 - 3, 5);
  const px = s.scale.y / (2 * d * Math.tan(FOV * Math.PI / 360)) * 800;
  assert.ok(px <= 0.04 * 800 + 1.5 && px >= 20, `${px}px tall`);

  // the label sits right over the player avatar's screen box: hidden
  labels = labelsWith(SA, { x: 0, z: 0 }, cameraAt(8, 1.5));
  labels.update(0.1, { x: 0, z: 0, y: 0 });
  assert.equal(labels.count(), 0);
});
