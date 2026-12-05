import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { loadGame } from './helpers/vm.js';

// AS-0702: care part tasks mark the target part ON the animal (arrow + glow), the thorn is big and bright, the player turns to frame it.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOGIC = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js', 'game/map.js', 'game/camera.js',
  'game/animal-plan.js', 'game/hint-pointer.js', 'game/thorn-paw.js', 'game/part-target.js'];

function withThree() {
  const ctx = vm.createContext({ console });
  ctx.window = ctx;
  ctx.self = ctx;
  for (const f of ['game/vendor/three.min.js', ...LOGIC, 'game/render/zigzag.js', 'game/render/instances.js', 'game/render/animals.js',
    'game/render/part-target-fx.js', 'game/render/care-fx.js']) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  }
  return ctx;
}

const metas = [
  { part: 'patas', index: 0, side: 'right' }, { part: 'patas', index: 1, side: 'left' }, { part: 'patas', index: 2, side: 'right' },
  { part: 'patas', index: 3, side: 'left' }, { part: 'patas', index: 4, side: 'right', extra: true }, { part: 'patas', index: 5, side: 'left', extra: true },
  { part: 'orejas', index: 6, side: 'left' }, { part: 'orejas', index: 7, side: 'right' },
];

test('pick: a thorn task marks ONE paw (its leg first, then its foot), never the other paws; any animal id works', () => {
  const SA = loadGame(LOGIC);
  const id = SA.data.all('animals').find((a) => !a.easterEgg && a.parts.some((p) => p.part === 'patas')).id;
  const real = SA.animalPlan.plan(SA.data.get('animals', id)).map((s) => ({ part: s.part, index: s.index, side: s.side, extra: s.extra }));
  const picked = SA.partTarget.pick({ animalId: id, part: 'patas', cue: 'limp' }, real);
  assert.ok(picked.length >= 1);
  assert.ok(picked.every((i) => SA.thornPaw.paw(id, real[i]) === 'thorny'));
  assert.ok(!real[picked[0]].extra, 'the anchor is the leg, not its foot');
  assert.ok(real.every((m, i) => picked.includes(i) || m.part !== 'patas' || SA.thornPaw.paw(id, m) === 'other'));
});

test('pick: a tangled wing is ONE wing; brushing / petting marks every mesh of the part; a feed task marks nothing', () => {
  const SA = loadGame(LOGIC);
  const wings = [{ part: 'alas', index: 0, side: 'left' }, { part: 'alas', index: 1, side: 'right' }, { part: 'cuerpo', index: 2 }];
  const P = (t, m) => [...SA.partTarget.pick(t, m)];   // a plain array (the vm context has its own Array)
  assert.deepEqual(P({ animalId: 'x', part: 'alas', tangled: true }, wings), [0]);
  assert.deepEqual(P({ animalId: 'x', part: 'alas', cue: 'tangled' }, wings), [0]);
  assert.deepEqual(P({ animalId: 'x', part: 'orejas', kind: 'acariciar' }, metas), [6, 7]);
  assert.deepEqual(P({ animalId: 'x', kind: 'alimentar' }, metas), []);
  assert.deepEqual(P({ animalId: 'x', part: 'alas' }, metas), [], 'a part the animal does not have');
  assert.deepEqual(P(null, metas), []);
});

test('needsFrame: true when the part is off screen or low behind the hotbar, false when it sits comfortably in view', () => {
  const SA = loadGame(LOGIC);
  const cam = { x: 0, z: 0, dist: 8, yaw: 0, pitch: 25, lookY: 1 };
  const eye = SA.camera.position(SA.camera.clampState(cam, SA.map.BOUNDS));
  const ahead = { x: 0, y: 1, z: -4 };
  assert.equal(SA.partTarget.needsFrame(ahead, cam, 1.6), false);
  assert.equal(SA.partTarget.needsFrame({ x: 0, y: 1, z: eye.z + 10 }, cam, 1.6), true, 'behind the camera');
  assert.equal(SA.partTarget.needsFrame({ x: 40, y: 1, z: -4 }, cam, 1.6), true, 'far to the side');
  assert.equal(SA.partTarget.needsFrame(null, cam, 1), false);
});

test('care fx: the arrow hangs above the thorny paw ON the animal, the paw glows, and hide() puts everything back', () => {
  const ctx = withThree();
  const { SA, THREE } = ctx;
  const animals = SA.render.buildAnimals(THREE, {});
  const id = animals.children.map((g) => g.userData.animalId).find((a) => SA.data.get('animals', a).parts.some((p) => p.part === 'patas') && !SA.data.get('animals', a).easterEgg);
  const group = animals.getObjectByName(id + '#0');
  const fx = SA.render.createCareFx(THREE, { animals });
  const legs = group.children.filter((m) => !m.userData.pick && m.userData.part === 'patas');
  const mats = legs.map((m) => m.material);
  assert.equal(fx.show({ animalId: id, part: 'patas', spots: 2, kind: 'espina', cue: 'limp' }), true);
  const arrow = group.getObjectByName('partTargetArrow');
  assert.ok(arrow && arrow.visible, 'an arrow is in the animal group (not on a HUD card)');
  const thorny = legs.filter((m) => SA.thornPaw.paw(id, m.userData) === 'thorny');
  const leg = thorny.find((m) => !m.userData.extra);
  assert.ok(Math.abs(arrow.position.x - leg.position.x) < 1e-9 && Math.abs(arrow.position.z - leg.position.z) < 1e-9, 'arrow is right above the thorny leg');
  assert.ok(arrow.position.y > leg.position.y + leg.scale.y / 2, 'and above it, pointing down');
  fx.update(0.1);
  assert.ok(thorny.every((m) => m.material !== m.userData.baseMaterial && m.material.emissiveIntensity > 0), 'the thorny paw glows');
  assert.ok(legs.filter((m) => !thorny.includes(m)).every((m) => m.material === mats[legs.indexOf(m)]), 'other paws are untouched');
  fx.update(0.2);
  assert.ok(arrow.position.y !== undefined);
  fx.hide();
  assert.equal(group.getObjectByName('partTargetArrow'), undefined);
  assert.deepEqual(legs.map((m) => m.material), mats, 'materials are back');
});

test('care fx: the thorn is big, bright and sticks out of the paw', () => {
  const ctx = withThree();
  const { SA, THREE } = ctx;
  const animals = SA.render.buildAnimals(THREE, {});
  const id = 'conejo';
  const group = animals.getObjectByName(id + '#0');
  const fx = SA.render.createCareFx(THREE, { animals });
  fx.show({ animalId: id, part: 'patas', spots: 2, kind: 'espina', cue: 'limp' });
  const leg = group.children.find((m) => !m.userData.pick && m.userData.part === 'patas' && SA.thornPaw.paw(id, m.userData) === 'thorny' && !m.userData.extra);
  const thorns = group.children.filter((m) => m.userData.spot);
  assert.equal(thorns.length, 2);
  for (const t of thorns) {
    const length = 1.4 * t.scale.y;
    assert.ok(length >= 0.38, 'at least ~0.4 m long (was ~0.2): ' + length);
    const c = t.material.color;
    assert.ok(c.r > 0.9 && c.g < 0.7 && t.material.emissiveIntensity > 0, 'bright orange-red, lit from inside');
    const tip = new THREE.Vector3(0, 0.5 * 1.4, 0).multiply(t.scale).applyQuaternion(t.quaternion).add(t.position);
    const reach = Math.hypot(tip.x - leg.position.x, tip.z - leg.position.z);
    assert.ok(reach > Math.max(leg.scale.x, leg.scale.z) / 2 + 0.05, 'the tip is clear of the paw surface: ' + reach);
  }
  fx.hide();
});

test('care fx framing: the player turns to the animal only when the part is not comfortably in view; the camera never moves', () => {
  const ctx = withThree();
  const { SA, THREE } = ctx;
  const animals = SA.render.buildAnimals(THREE, {});
  const id = 'conejo';
  const group = animals.getObjectByName(id + '#0');
  const frame = (state) => {
    const calls = [];
    const rig = { getState: () => state, glideTo: (x, z) => calls.push([x, z]) };
    const fx = SA.render.createCareFx(THREE, { animals, rig, camera: { aspect: 1.6 } });
    fx.show({ animalId: id, part: 'patas', spots: 2, kind: 'espina', cue: 'limp' });
    fx.hide();
    return calls;
  };
  group.position.set(0, 0, -4);
  group.updateMatrixWorld(true);
  assert.deepEqual(frame({ x: 0, z: 0, dist: 8, yaw: 0, pitch: 25, lookY: 1 }), [], 'already in view: nothing moves');
  const turned = frame({ x: 0, z: 0, dist: 8, yaw: 180, pitch: 25, lookY: 1 });   // the animal is behind the camera
  assert.deepEqual(turned, [[group.position.x, group.position.z]], 'glides the player toward the animal');
});

test('index.html loads part-target.js and part-target-fx.js before care-fx / scene', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const at = (f) => html.indexOf(f);
  assert.ok(at('game/part-target.js') > at('game/thorn-paw.js'));
  assert.ok(at('game/render/part-target-fx.js') > 0 && at('game/render/part-target-fx.js') < at('game/render/care-fx.js'));
  assert.ok(at('game/render/care-fx.js') < at('game/render/scene.js'));
});
