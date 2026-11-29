import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const FILES = ['game/sa.js', 'game/album-pics.js', 'game/render/instances.js', 'game/render/photo-capture.js'];

// A stub THREE: Box3 reads a fixed box from the object, Vector3.project maps x/y straight to NDC.
const framed = [];   // every object a capture framed, in order
function stubThree(ndc) {
  class Box3 {
    setFromObject(o) { framed.push(o); this.min = { ...o.min }; this.max = { ...o.max }; return this; }
    expandByObject(o) { framed.push(o); for (const k of ['x', 'y', 'z']) { this.min[k] = Math.min(this.min[k], o.min[k]); this.max[k] = Math.max(this.max[k], o.max[k]); } return this; }
  }
  class Vector3 { set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } project() { this.x = ndc.x; this.y = ndc.y; this.z = ndc.z; return this; } }
  return { Box3, Vector3 };
}

function rig({ visible = true, ndc = { x: 0, y: 0, z: 0.5 }, ctx = true, throwAt } = {}) {
  const calls = [];
  const group = { visible, min: { x: 0, y: 0, z: 0 }, max: { x: 1, y: 1, z: 1 } };
  const canvas = {
    width: 0, height: 0,
    getContext: () => (ctx ? { drawImage: (...a) => calls.push(['draw', ...a]) } : null),
    toDataURL: (type, q) => { if (throwAt === 'url') throw new Error('tainted'); calls.push(['url', type, q]); return 'data:image/jpeg;base64,QQ'; }
  };
  const SA = loadGame(FILES);
  const capture = SA.render.createPhotoCapture(stubThree(ndc), {
    renderer: { render: () => calls.push(['render']), domElement: { width: 800, height: 600 } },
    scene: { updateMatrixWorld() {} }, camera: {},
    animals: { getObjectByName: (n) => (n === 'conejo' ? group : null) },
    doc: { createElement: () => canvas }
  });
  return { capture, calls, canvas };
}

test('capture renders a frame, crops round the animal to ~240 px wide and returns a JPEG data URL', () => {
  const { capture, calls, canvas } = rig();
  assert.equal(capture('conejo'), 'data:image/jpeg;base64,QQ');
  assert.deepEqual(calls[0], ['render']);
  assert.equal(canvas.width, 240);
  assert.equal(canvas.height, 180);
  assert.equal(calls.find((c) => c[0] === 'url')[1], 'image/jpeg');
  assert.ok(calls.find((c) => c[0] === 'url')[2] < 1, 'modest quality');
  assert.equal(calls.find((c) => c[0] === 'draw').length, 10);
});

test('capture returns null (the photo still counts) for unknown or hidden animals, off-screen animals and canvas failures', () => {
  assert.equal(rig().capture('dragon'), null);
  assert.equal(rig({ visible: false }).capture('conejo'), null);
  assert.equal(rig({ ndc: { x: 5, y: 0, z: 0.5 } }).capture('conejo'), null);
  assert.equal(rig({ ndc: { x: 0, y: 0, z: 2 } }).capture('conejo'), null, 'behind the camera');
  assert.equal(rig({ ctx: false }).capture('conejo'), null);
  assert.equal(rig({ throwAt: 'url' }).capture('conejo'), null);
});

// AS-0349: animals a mission placed live in their own render groups, not in stage.animals.
function missionRig({ stage = null, groups, extras, ndc = { x: 0, y: 0, z: 0.5 } }) {
  const canvas = { width: 0, height: 0, getContext: () => ({ drawImage: () => {} }), toDataURL: () => 'data:image/jpeg;base64,MM' };
  const SA = loadGame(FILES);
  const capture = SA.render.createPhotoCapture(stubThree(ndc), {
    renderer: { render: () => {}, domElement: { width: 800, height: 600 } },
    scene: { updateMatrixWorld() {} }, camera: {},
    animals: { children: stage ? [stage] : [], getObjectByName: () => null },
    groups, extras,
    doc: { createElement: () => canvas }
  });
  return { capture };
}
const box = { min: { x: 0, y: 0, z: 0 }, max: { x: 1, y: 1, z: 1 } };
const story = (id, extra = {}) => ({ name: id, userData: { animalId: id }, visible: true, ...box, ...extra });
const MM = 'data:image/jpeg;base64,MM';

test('capture finds a mission-placed animal in a mission render group (mouse family, eagle chick)', () => {
  const groups = () => [{ children: [story('aguila')], getObjectByName: () => null }, { children: [story('raton'), story('raton')], getObjectByName: () => null }];
  const { capture } = missionRig({ groups });
  assert.equal(capture('raton'), MM);
  assert.equal(capture('aguila'), MM);
  assert.equal(capture('nadie'), null, 'a missing animal never throws');
});

test('a hidden stage twin does not hide the visible mission animal; an ordinary stage animal is captured as before', () => {
  const hidden = story('raton', { visible: false });
  const groups = () => [{ children: [story('raton')], getObjectByName: () => null }];
  assert.equal(missionRig({ stage: hidden, groups }).capture('raton'), MM);
  assert.equal(missionRig({ stage: hidden, groups: () => [] }).capture('raton'), null);
  framed.length = 0;
  const stageRaton = story('raton');
  assert.equal(missionRig({ stage: stageRaton, groups: () => [] }).capture('raton'), MM);
  assert.equal(framed[0], stageRaton);
});

test('a mission animal beats a visible wild stage animal of the same id (the eagle chick, not a wild eagle)', () => {
  const wild = story('aguila');
  const chick = story('aguila');
  framed.length = 0;
  assert.equal(missionRig({ stage: wild, groups: () => [{ children: [chick], getObjectByName: () => null }] }).capture('aguila'), MM);
  assert.equal(framed[0], chick);
  framed.length = 0;
  assert.equal(missionRig({ stage: wild, groups: () => [{ children: [story('aguila', { visible: false })] }] }).capture('aguila'), MM);
  assert.equal(framed[0], wild, 'a hidden mission animal falls back to the stage');
});

test('inside a mission group the photoSubject (the chick) is framed rather than mamá who shares its animal id', () => {
  const mama = story('aguila'), chick = story('aguila', { userData: { animalId: 'aguila', photoSubject: true } });
  framed.length = 0;
  assert.equal(missionRig({ groups: () => [{ children: [mama, chick], getObjectByName: () => null }] }).capture('aguila'), MM);
  assert.equal(framed[0], chick);
});

test('a broken groups() or an odd group entry never throws out of capture', () => {
  assert.equal(missionRig({ groups: () => { throw new Error('boom'); } }).capture('raton'), null);
  assert.equal(missionRig({ groups: () => [null, { children: [story('raton')] }] }).capture('raton'), MM);
  assert.equal(missionRig({ groups: undefined }).capture('raton'), null);
});

test('AS-0363: visible extras (the race medal over the player) are added to the framed box; hidden or broken ones are skipped', () => {
  const rabbit = story('conejo');
  const medal = { visible: true, min: { x: 0, y: 3, z: 0 }, max: { x: 1, y: 4, z: 1 } };
  framed.length = 0;
  assert.equal(missionRig({ stage: rabbit, groups: () => [], extras: () => [medal, null, { ...medal, visible: false }] }).capture('conejo'), MM);
  assert.deepEqual(framed, [rabbit, medal], 'the animal, then only the visible medal');
  framed.length = 0;
  assert.equal(missionRig({ stage: rabbit, groups: () => [], extras: () => [] }).capture('conejo'), MM);
  assert.deepEqual(framed, [rabbit]);
});
