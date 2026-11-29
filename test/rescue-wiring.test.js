import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

// AS-0276: finished care tasks go into the rescue log; a new album photo runs the badge check.
const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js', 'game/data/vocab.js',
  'game/data/foods.js', 'game/data/items.js', 'game/data/actions.js', 'game/data/care.js', 'game/data/needs.js', 'game/save.js', 'game/album.js', 'game/data/badges.js', 'game/badges.js', 'game/rescue-log.js', 'game/photo.js',
  'game/ui/care-flow.js'];
const plain = (o) => JSON.parse(JSON.stringify(o));

function setup() {
  const SA = loadGame(FILES);
  SA.save.reset();
  return SA;
}

test('a finished care task records a rescue with animal, need, biome and night', () => {
  const SA = setup();
  const animal = SA.data.get('animals', 'conejo');
  const res = SA.careFlow.logRescue({ animalId: 'conejo', taskId: 'quitarespina' }, { daynight: { isNight: () => true } });
  assert.equal(res.added, true);
  const row = plain(SA.save.get().rescues[0]);
  assert.equal(row.animalId, 'conejo');
  assert.equal(row.need, 'thorn');
  assert.equal(row.biome, animal.biome);
  assert.equal(row.night, true);
});

test('night defaults to false without a day/night clock, and a brush has no need', () => {
  const SA = setup();
  SA.careFlow.logRescue({ animalId: 'tortuga', taskId: 'cepillar' });
  const row = plain(SA.save.get().rescues[0]);
  assert.equal(row.night, false);
  assert.equal('need' in row, false);
  assert.equal(SA.rescueLog.count(''), 1);
});

test('five thorn rescues earn the paw doctor badge', () => {
  const SA = setup();
  let earned = [];
  for (let i = 0; i < 5; i++) earned = earned.concat(plain(SA.careFlow.logRescue({ animalId: 'conejo', taskId: 'quitarespina' }).earned));
  assert.ok(earned.some((b) => b.id === 'doctora-de-patitas'));
});

test('logRescue never throws on bad input', () => {
  const SA = setup();
  assert.equal(SA.careFlow.logRescue(null), null);
  assert.equal(SA.careFlow.logRescue({}), null);
  assert.equal(SA.careFlow.logRescue({ animalId: 'conejo' }, { log: { record: () => { throw new Error('x'); } } }), null);
});

test('a photo that completes the album earns Álbum completo, saved once and sent to the stickers', () => {
  const SA = setup();
  const celebrated = [];
  SA.stickers = { notify: (rows) => celebrated.push(...plain(rows)) };
  const real = SA.data.all('animals').filter((a) => !a.easterEgg);
  real.slice(0, -1).forEach((a) => SA.photo.record(a.id));
  assert.deepEqual(celebrated, []);
  const game = { current: () => null };
  const res = SA.photo.take(game, { animalId: real[real.length - 1].id });
  assert.deepEqual(plain(res.earned).map((b) => b.id), ['album-completo']);
  assert.deepEqual(celebrated.map((b) => b.id), ['album-completo']);
  assert.ok(plain(SA.save.get().badges).includes('album-completo'));
  assert.deepEqual(plain(SA.photo.take(game, { animalId: real[0].id }).earned || []), [], 'earned once, ever');
});

test('a photo keeps working when the badge check throws', () => {
  const SA = setup();
  SA.badges = { check: () => { throw new Error('boom'); } };
  assert.equal(SA.photo.record('conejo'), 1);
});
