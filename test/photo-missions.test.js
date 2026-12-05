// AS-0417: SA.photoMissions (the story missions' photo subjects under the shutter rule) and its wiring in SA.photoShutter. Pure logic in node:vm.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js', 'game/data/vocab.js',
  'game/data/foods.js', 'game/data/items.js', 'game/save.js', 'game/inventory.js', 'game/picking.js', 'game/album.js', 'game/photo.js', 'game/photo-frame.js',
  'game/photo-missions.js', 'game/photo-shutter.js'];

const fake = (list, snaps, status = 'complete') => ({ photoSubjects: () => list, snap: (p) => { snaps.push(p); return { status }; } });

test('subjects / ids: every module\'s subjects, with the ground-height default and the animal-centre offset; junk is skipped, a throwing module is harmless', () => {
  const SA = loadGame(FILES);
  const snaps = [];
  const pm = SA.photoMissions.create({ modules: [
    fake([{ id: 'conejo', x: 1, z: 2, y: 3 }, { id: 5, x: 1, z: 1 }, { id: 'x', z: 1 }, null], snaps),
    { photoSubjects: () => { throw new Error('boom'); } },
    { /* a module with no photo step */ },
    fake([{ id: 'place:arbol-grande', x: 4, z: 5, y: 0, high: 3 }], snaps),
  ] });
  assert.deepEqual(Array.from(pm.ids()), ['conejo', 'place:arbol-grande']);
  const s = JSON.parse(JSON.stringify(pm.subjects()));
  assert.deepEqual(s[0], { id: 'conejo', size: 'pequeño', position: { x: 1, y: 3.8, z: 2 } });
  assert.deepEqual(s[1], { id: 'place:arbol-grande', size: 'grande', position: { x: 4, y: 3, z: 5 } });
  assert.equal(SA.photoMissions.create({ modules: [] }).ids().length, 0);
});

test('AS-0707 sizeOf: photoSize wins (frogs and mice are diminuto), else traits.size; places are grande; unknown ids the default', () => {
  const SA = loadGame(FILES);
  assert.equal(SA.photo.sizeOf('rana'), 'diminuto');
  assert.equal(SA.photo.sizeOf('camello'), 'grande');
  assert.equal(SA.photo.sizeOf('cerda'), 'mediano');
  assert.equal(SA.photo.sizeOf('place:arbol-grande'), 'grande');
  assert.equal(SA.photo.sizeOf('nadie'), 'mediano');
  for (const a of SA.data.all('animals')) assert.ok(SA.photo.SIZE_TIERS[SA.photo.sizeOf(a.id)], a.id);
  assert.deepEqual(Array.from(SA.animals.PHOTO_SIZES), Object.keys(SA.photo.SIZE_TIERS), 'the data validator and the photo tiers agree');
});

test('AS-0707 photo-mission subjects follow the same rule: a far or too-small subject gives "far" (¡Acércate!) and no photo', () => {
  const SA = loadGame(FILES);
  const pm = SA.photoMissions.create({ modules: [fake([{ id: 'rana', x: 0, z: 7, y: 0.9, high: 0.6 }, { id: 'camello', x: 0, z: 8, y: 0.9, high: 0.6 }], [])] });
  const cam = { position: { x: 0, y: 1.5, z: 0 }, forward: { x: 0, y: 0, z: 1 }, fov: 60, aspect: 16 / 9, player: { x: 0, y: 1.5, z: 0 } };
  const list = SA.photo.subjects(cam, pm.subjects());
  assert.equal(SA.photo.frameVerdict(list, ['rana']), 'far', 'a frog 7 m away');
  assert.equal(SA.photo.frameVerdict(list, ['camello']), 'hit', 'a camel 8 m away is close enough (grande)');
  const cues = [], emitted = [];
  const r = SA.photo.shoot({ targets: ['rana'], far: () => cues.push('¡Acércate!'), emit: (p) => emitted.push(p), record: () => {} }, list);
  assert.equal(r.status, 'far');
  assert.deepEqual(cues, ['¡Acércate!']);
  assert.equal(emitted.length, 0, 'nothing is announced');
  const tiny = SA.photo.subjects(cam, [{ id: 'camello', size: 'grande', height: 0.2, position: { x: 0, y: 1.5, z: 4 } }]);
  assert.equal(SA.photo.frameVerdict(tiny, ['camello']), 'far', 'in range but a speck on screen');
});

test('merge: the mission\'s subject replaces a wild animal with the same id; the others stay', () => {
  const SA = loadGame(FILES);
  const pm = SA.photoMissions.create({ modules: [fake([{ id: 'conejo', x: 1, z: 2, y: 0 }], [])] });
  const out = pm.merge([{ id: 'conejo', position: { x: 90, y: 0, z: 90 } }, { id: 'ciervo', position: { x: 5, y: 0, z: 5 } }]);
  assert.deepEqual(JSON.parse(JSON.stringify(out.map((a) => [a.id, a.position.x]))), [['ciervo', 5], ['conejo', 1]]);
  assert.equal(pm.merge(null).length, 1);
});

test('take: a hit on a subject finishes the step through its module at the subject\'s own spot; a module that declines lets the next one try', () => {
  const SA = loadGame(FILES);
  const a = [], b = [];
  const pm = SA.photoMissions.create({ modules: [fake([{ id: 'conejo', x: 1, z: 2, y: 3 }], a, 'none'), fake([{ id: 'conejo', x: 8, z: 9, y: 0 }], b, 'step')] });
  assert.deepEqual(JSON.parse(JSON.stringify(pm.take({ animalId: 'conejo', item: 'camara' }))), { status: 'step' });
  assert.equal(a.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(b[0])), { x: 8, y: 0, z: 9 });
  const shots = [];
  SA.photoMissions.create({ modules: [{ photoSubjects: () => [{ id: 'conejo', x: 1, z: 2, y: 0 }], snap: (p, s) => { shots.push(s); return { status: 'complete' }; } }] })
    .take({ animalId: 'conejo', recorded: true });
  assert.deepEqual(JSON.parse(JSON.stringify(shots)), [{ recorded: true, silent: true }], 'AS-0421: the shutter already clicked, so the module stays silent');
  assert.equal(pm.take({ animalId: 'ciervo' }), null, 'not a subject');
  assert.equal(pm.take(null), null);
  assert.equal(SA.photoMissions.create({ modules: [fake([{ id: 'conejo', x: 1, z: 2 }], [], 'nocamera')] }).take({ animalId: 'conejo' }), null, 'a refusal falls back to the plain camera pick');
});

test('shutter: SA.photoShutter.targets prefers the mission modules\' subjects; route finishes through the module, else emits a plain camera pick', () => {
  const SA = loadGame(FILES);
  const missions = { active: () => ({ stepData: { kind: 'photo', target: 'torre' } }) };
  const none = SA.photoMissions.create({ modules: [] });
  assert.equal(SA.photoShutter.targets(missions, null, none), null, 'a place target with no subject names nothing');
  const own = SA.photoMissions.create({ modules: [fake([{ id: 'place:torre', x: 0, z: 0, y: 0 }], [])] });
  assert.deepEqual(Array.from(SA.photoShutter.targets(missions, null, own)), ['place:torre']);
  assert.equal(SA.photoShutter.targets({ active: () => ({ stepData: { kind: 'census' } }) }, null, own), null, 'only photo steps');
  assert.equal(SA.photoShutter.census({ active: () => ({ stepData: { kind: 'census' } }) }), true);
  assert.equal(SA.photoShutter.census(missions), false);
  // route: a plain pick reaches SA.picking listeners; one the missions take does not
  const seen = [];
  SA.picking.onPick((p) => seen.push(p.animalId));
  SA.photoShutter.route({ animalId: 'conejo', item: 'camara', shutter: true });
  assert.deepEqual(Array.from(seen), ['conejo']);
  const taken = [];
  SA.photoMissions = SA.photoMissions.create({ modules: [fake([{ id: 'mono', x: 0, z: 0, y: 0 }], taken)] });
  SA.photoShutter.route({ animalId: 'mono', item: 'camara', shutter: true });
  assert.equal(taken.length, 1);
  assert.deepEqual(Array.from(seen), ['conejo'], 'a mission-owned hit is not also emitted as a pick');
});
