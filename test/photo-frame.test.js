import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const SA = loadGame(['game/sa.js', 'game/photo.js', 'game/photo-frame.js', 'game/chase-cam.js']);
const plain = (o) => JSON.parse(JSON.stringify(o));
// Camera at eye height 1.5 looking down +z; vertical fov 60, 16:9.
const cam = { position: { x: 0, y: 1.5, z: 0 }, forward: { x: 0, y: 0, z: 1 }, fov: 60, aspect: 16 / 9 };
const at = (id, x, z, y = 1.5) => ({ id, position: { x, y, z } });
const ids = (l) => plain(l).map((s) => s.id);

test('PHOTO_RANGE is the default "pretty close" range (about 6 m); the size tiers are data', () => {
  assert.equal(SA.photo.PHOTO_RANGE, 6);
  const t = plain(SA.photo.SIZE_TIERS);
  assert.deepEqual(Object.keys(t), ['diminuto', 'pequeño', 'mediano', 'grande']);
  assert.ok(t.diminuto.range < t.mediano.range && t.mediano.range < t.grande.range, 'tiny animals closer, big animals a bit farther');
  assert.equal(SA.photo.MIN_SCREEN_HEIGHT, 0.12);
});

test('an animal dead ahead is in the photo, in range', () => {
  const out = plain(SA.photo.subjects(cam, [at('conejo', 0, 5)]));
  assert.equal(out.length, 1);
  assert.equal(out[0].id, 'conejo');
  assert.equal(out[0].inRange, true);
  assert.ok(Math.abs(out[0].dist - 5) < 1e-9);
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
  const out = plain(SA.photo.subjects(cam, [at('far', 0, 20), at('near', 0, 4)]));
  assert.deepEqual(out.map((s) => [s.id, s.inRange]).sort(), [['far', false], ['near', true]]);
  assert.equal(SA.photo.subjects(cam, [at('edge', 0, 6)])[0].inRange, true);   // exactly at range counts
  assert.equal(SA.photo.subjects(cam, [at('over', 0, 6.1)])[0].inRange, false);
});

const withSize = (id, x, z, size, extra = {}) => ({ id, size, position: { x, y: 1.5, z }, ...extra });
const first = (c, a) => plain(SA.photo.subjects(c, a))[0];

test('AS-0707 range is per size: a mediano 20 m away never counts, 3 m centred does; a tiny one counts to 4 m, not 6+; a big one a bit farther', () => {
  assert.equal(first(cam, [withSize('a', 0, 20, 'mediano')]).inRange, false);
  assert.equal(first(cam, [withSize('a', 0, 3, 'mediano')]).inRange, true);
  assert.equal(first(cam, [withSize('rana', 0, 3.9, 'diminuto')]).inRange, true);
  for (const z of [6, 7, 12]) assert.equal(first(cam, [withSize('rana', 0, z, 'diminuto')]).inRange, false, 'a frog ' + z + ' m away');
  assert.equal(first(cam, [withSize('oso', 0, 8, 'grande')]).inRange, true);
  assert.equal(first(cam, [withSize('oso', 0, 8, 'mediano')]).inRange, false, 'the same distance is too far for a mediano');
  assert.equal(first(cam, [withSize('x', 0, 5.5, undefined)]).inRange, true, 'no size: the 6 m default');
  assert.equal(first(cam, [withSize('x', 0, 5.5, 'gigante')]).inRange, true, 'an unknown size: the default tier');
  assert.equal(first(cam, [withSize('x', 0, 9.5, 'mediano', { range: 12 })]).inRange, true, 'a per-subject range overrides the tier');
});

test('AS-0707 distance is from the PLAYER (3D), not the camera', () => {
  const far = { ...cam, position: { x: 0, y: 8, z: -15 }, forward: { x: 0, y: -0.2, z: 1 }, player: { x: 0, y: 1.5, z: 0 } };
  const animal = [withSize('ciervo', 0, 3, 'mediano', { height: 3 })];
  assert.equal(first(far, animal).inRange, true, 'the camera is 18 m back, the player is 3 m away');
  assert.ok(Math.abs(first(far, animal).dist - 3) < 1e-9);
  assert.equal(first({ ...far, player: undefined }, animal).inRange, false, 'without a player the camera is the origin of the distance');
  // height counts: the player up a tree 5 m above an animal that is only 3 m away on the ground
  const up = { ...cam, player: { x: 0, y: 6.5, z: 0 } };
  assert.equal(first(up, [withSize('rana', 0, 3, 'diminuto')]).inRange, false, 'sqrt(3² + 5²) = 5.8 m');
  assert.ok(Math.abs(first(up, [withSize('rana', 0, 3, 'diminuto')]).dist - Math.sqrt(34)) < 1e-9);
});

test('AS-0707 a speck never counts: the projected height must be at least 12% of the frame', () => {
  const near = first(cam, [withSize('a', 0, 4, 'mediano')]);
  assert.ok(near.screen > 0.12 && near.inRange);
  // same animal, long range override, but a 0.3 m tall thing at 5 m is ~5% of the frame
  const speck = first(cam, [withSize('a', 0, 5, 'mediano', { height: 0.3 })]);
  assert.ok(speck.screen < 0.12);
  assert.equal(speck.inRange, false);
  // a zoomed-out camera (narrow fov) makes the same close animal bigger, a wide one smaller
  assert.equal(first({ ...cam, fov: 20 }, [withSize('a', 0, 5, 'mediano', { height: 0.3 })]).inRange, true);
  // the on-screen size is judged from the player's spot, not from a camera far behind; without a player the camera depth is used
  const back = { ...cam, position: { x: 0, y: 1.5, z: -60 }, player: { x: 0, y: 1.5, z: 0 } };
  assert.equal(first(back, [withSize('a', 0, 3, 'mediano')]).inRange, true, 'the player is 3 m from it');
  assert.equal(first({ ...back, player: undefined }, [withSize('a', 0, 3, 'mediano')]).inRange, false, 'no player: 63 m from the camera is a speck');
});

test('AS-0707 real chase-camera geometry: a tiny animal a few metres ahead of the player counts', () => {
  const D = SA.chaseCam.DEFAULTS, fov = 45;
  const { eye, look } = SA.chaseCam.pose({ x: 0, z: 0 }, 0, 0, fov);   // the camera sits behind the avatar
  assert.ok(Math.hypot(eye.x, eye.z) > D.back * 0.9, 'the camera trails the avatar');
  const f = { x: look.x - eye.x, y: look.y - eye.y, z: look.z - eye.z };
  const l = Math.hypot(f.x, f.y, f.z);
  const chase = { position: eye, forward: { x: f.x / l, y: f.y / l, z: f.z / l }, fov, aspect: 16 / 9, player: { x: 0, y: 0, z: 0 } };
  const back = Math.hypot(eye.x, eye.z);
  const ahead = (n) => ({ x: (-eye.x / back) * n, z: (-eye.z / back) * n });   // n metres in front of the avatar, along the camera's heading
  for (const [size, d] of [['diminuto', 3], ['diminuto', 3.9], ['pequeño', 4.5], ['mediano', 5.5], ['grande', 8.5]]) {
    const p = ahead(d), r = first(chase, [{ id: 'a', position: { x: p.x, y: 0.4, z: p.z }, size }]);
    assert.ok(r, size + ' ' + d + ' m ahead is in the frame');
    assert.equal(r.inRange, true, size + ' ' + d + ' m ahead of the avatar counts (screen ' + r.screen.toFixed(2) + ')');
  }
  const p = ahead(5), far = first(chase, [{ id: 'a', position: { x: p.x, y: 0.4, z: p.z }, size: 'diminuto' }]);
  assert.equal(far.inRange, false, 'a frog 5 m ahead is too far');
});

test('AS-0707 frameVerdict: a far or too-small subject is "far" (¡Acércate!), never a hit', () => {
  const list = SA.photo.subjects(cam, [withSize('rana', 0, 7, 'diminuto'), withSize('ciervo', 1, 5, 'mediano', { height: 0.2 }), withSize('oso', -1, 4, 'grande')]);
  assert.equal(SA.photo.frameVerdict(list, ['rana']), 'far');
  assert.equal(SA.photo.frameVerdict(list, ['ciervo']), 'far');
  assert.equal(SA.photo.frameVerdict(list, ['oso']), 'hit');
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
  const list = SA.photo.subjects(cam, [at('conejo', 0, 5), at('camello', 1, 20), at('lobo', -1, 4)]);
  assert.equal(SA.photo.frameVerdict(list, ['conejo']), 'hit');
  assert.equal(SA.photo.frameVerdict(list, ['camello']), 'far');
  assert.equal(SA.photo.frameVerdict(list, ['camello', 'conejo']), 'hit');   // an in-range subject wins over a far one
  assert.equal(SA.photo.frameVerdict(list, ['oso']), 'none');
  assert.equal(SA.photo.frameVerdict([], ['conejo']), 'none');
  assert.equal(SA.photo.frameVerdict(null, null), 'none');
  assert.equal(SA.photo.frameVerdict([null], ['conejo']), 'none');
});
