import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const SA = loadGame(['game/sa.js', 'game/photo.js', 'game/photo-frame.js']);
const plain = (o) => JSON.parse(JSON.stringify(o));
// Camera at eye height 1.5 looking down +z; vertical fov 60, 16:9.
const cam = { position: { x: 0, y: 1.5, z: 0 }, forward: { x: 0, y: 0, z: 1 }, fov: 60, aspect: 16 / 9 };
const at = (id, x, z, y = 1.5) => ({ id, position: { x, y, z } });
const ids = (l) => plain(l).map((s) => s.id);

test('PHOTO_RANGE is exposed (about 14 m)', () => {
  assert.equal(SA.photo.PHOTO_RANGE, 14);
});

test('an animal dead ahead is in the photo, in range', () => {
  const out = plain(SA.photo.subjects(cam, [at('conejo', 0, 8)]));
  assert.equal(out.length, 1);
  assert.equal(out[0].id, 'conejo');
  assert.equal(out[0].inRange, true);
  assert.ok(Math.abs(out[0].dist - 8) < 1e-9);
  assert.ok(out[0].offCentre < 1e-9);
});

test('off-frame and behind-the-camera animals are excluded', () => {
  const list = [at('left', -30, 10), at('behind', 0, -5), at('above', 0, 10, 40), at('inside', 3, 10)];
  assert.deepEqual(ids(SA.photo.subjects(cam, list)), ['inside']);
});

test('the central 70% applies per axis (horizontal uses the aspect ratio)', () => {
  const tanV = Math.tan(30 * Math.PI / 180), tanH = tanV * 16 / 9, z = 10;
  const list = [at('in', 0.69 * tanH * z, z), at('out', 0.71 * tanH * z, z),
    at('tin', 0, z, 1.5 + 0.69 * tanV * z), at('tout', 0, z, 1.5 + 0.71 * tanV * z)];
  assert.deepEqual(ids(SA.photo.subjects(cam, list)).sort(), ['in', 'tin']);
});

test('sorted by distance to the frame centre', () => {
  const out = plain(SA.photo.subjects(cam, [at('c', 3, 10), at('a', 0.2, 12), at('b', -1.5, 6)]));
  assert.deepEqual(out.map((s) => s.id), ['a', 'b', 'c']);
  assert.ok(out[0].offCentre < out[1].offCentre && out[1].offCentre < out[2].offCentre);
});

test('in view but beyond range is reported with inRange false', () => {
  const out = plain(SA.photo.subjects(cam, [at('far', 0, 20), at('near', 0, 10)]));
  assert.deepEqual(out.map((s) => [s.id, s.inRange]).sort(), [['far', false], ['near', true]]);
  assert.equal(SA.photo.subjects(cam, [at('edge', 0, 14)])[0].inRange, true);   // exactly at range counts
});

test('animals hidden behind a sphere or box are excluded; obstacles to the side, beyond or low are not', () => {
  const animals = [at('hidden', 0, 10)];
  const sphere = { centre: { x: 0, y: 1.5, z: 5 }, radius: 1 };
  const box = { centre: { x: 0, y: 1.5, z: 5 }, half: { x: 1, y: 2, z: 0.5 } };
  assert.deepEqual(ids(SA.photo.subjects(cam, animals, [sphere])), []);
  assert.deepEqual(ids(SA.photo.subjects(cam, animals, [box])), []);
  const side = { centre: { x: 3, y: 1.5, z: 5 }, radius: 1 }, beyond = { centre: { x: 0, y: 1.5, z: 14 }, radius: 1 };
  const sideBox = { centre: { x: 3, y: 1.5, z: 5 }, half: { x: 1, y: 2, z: 0.5 } };
  const low = { centre: { x: 0, y: 0, z: 5 }, half: { x: 2, y: 0.5, z: 1 } };   // the line of sight passes over it
  assert.deepEqual(ids(SA.photo.subjects(cam, animals, [side, beyond, sideBox, low])), ['hidden']);
});

test('an animal standing inside an obstacle (a bush) is still seen', () => {
  const bush = { centre: { x: 0, y: 1.5, z: 10 }, radius: 1.5 };
  assert.deepEqual(ids(SA.photo.subjects(cam, [at('inBush', 0, 10)], [bush])), ['inBush']);
  const hut = { centre: { x: 0, y: 1.5, z: 10 }, half: { x: 2, y: 2, z: 2 } };
  assert.deepEqual(ids(SA.photo.subjects(cam, [at('inHut', 0, 10)], [hut])), ['inHut']);
});

test('works for a rotated and pitched camera, and flat x/y/z animals', () => {
  const east = { position: { x: 0, y: 5, z: 0 }, forward: { x: 1, y: -0.2, z: 0 }, fov: 60, aspect: 1 };
  assert.deepEqual(ids(SA.photo.subjects(east, [{ id: 'e', x: 8, y: 3.4, z: 0 }, { id: 'n', x: 0, y: 3, z: 8 }])), ['e']);
  const down = { position: { x: 0, y: 10, z: 0 }, forward: { x: 0, y: -1, z: 0 }, fov: 60, aspect: 1 };
  assert.deepEqual(ids(SA.photo.subjects(down, [at('under', 1, 1, 0)])), ['under']);
});

test('junk input never throws', () => {
  assert.deepEqual(ids(SA.photo.subjects(null, [at('a', 0, 5)])), []);
  assert.deepEqual(ids(SA.photo.subjects(cam, null)), []);
  assert.deepEqual(ids(SA.photo.subjects({ ...cam, forward: { x: 0, y: 0, z: 0 } }, [at('a', 0, 5)])), []);
  assert.deepEqual(ids(SA.photo.subjects(cam, [null, { id: 5 }, { id: 'x' }, at('ok', 0, 5)], [null, {}, 7])), ['ok']);
});

test('frameVerdict: hit, far, none', () => {
  const list = SA.photo.subjects(cam, [at('conejo', 0, 8), at('camello', 1, 20), at('lobo', -1, 9)]);
  assert.equal(SA.photo.frameVerdict(list, ['conejo']), 'hit');
  assert.equal(SA.photo.frameVerdict(list, ['camello']), 'far');
  assert.equal(SA.photo.frameVerdict(list, ['camello', 'conejo']), 'hit');   // an in-range subject wins over a far one
  assert.equal(SA.photo.frameVerdict(list, ['oso']), 'none');
  assert.equal(SA.photo.frameVerdict([], ['conejo']), 'none');
  assert.equal(SA.photo.frameVerdict(null, null), 'none');
  assert.equal(SA.photo.frameVerdict([null], ['conejo']), 'none');
});
