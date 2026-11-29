// AS-0377: Mission 12's found constellations are saved with the mission progress (missions.sky) and restored after a reload while the stargaze
// step is active; the n/3 count stays the number of unique ids; old saves without the field load fine.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';
import { seededRng } from './helpers/rng.js';

const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/plants.js', 'game/data/animals.js',
  'game/data/vocab.js', 'game/data/props.js', 'game/data/foods.js', 'game/data/items.js', 'game/data/hand-models.js', 'game/save.js', 'game/mountain-trail.js', 'game/map.js',
  'game/station.js', 'game/data/step-kinds.js', 'game/mission-run.js', 'game/data/missions.js', 'game/missions.js', 'game/missions-board.js',
  'game/data/badges.js', 'game/album.js', 'game/badges.js', 'game/rescue-log.js', 'game/data/constellations.js', 'game/constellations.js', 'game/mission-sky.js', 'game/mission-runtime.js'];
const ALL = ['mama', 'huevo', 'rio', 'fiesta', 'doctor', 'aguila', 'censo', 'ladrones', 'hogar', 'carrera', 'mensaje'];
const json = (v) => JSON.parse(JSON.stringify(v));

// One "page load": fresh missions / runtime / sky instances over the same (persisted) SA.save.
function boot(SA) {
  const missions = SA.missions.create({ rng: seededRng(37), isNight: () => true });
  let rt = null;
  const sky = SA.missionSky.create({ missions, audio: { say: () => {}, sfx: () => {} }, track: () => {}, report: (e) => rt.report(e),
    rescueLog: SA.rescueLog.create({}), albumPics: { shot: () => {} } });
  rt = SA.missionRuntime.create({ missions, thing: sky, spawn: null, celebrate: () => {}, track: () => {} });
  return { missions, sky, rt };
}
function openView(sky) { const t = SA.station.layout().telescope; sky.open({ x: t.x + 1, z: t.z, y: t.y }); }
let SA;
function aimAt(sky, c) { sky.aim(c.center.yaw - sky.view().yaw, c.center.pitch - sky.view().pitch); }
function stepKind(missions) { const a = missions.active(); return a && a.stepData.kind; }

function toStargaze() {
  SA = loadGame(FILES);
  SA.save.reset();
  const g = boot(SA);
  for (const id of ALL) { g.missions.start(id); g.missions.complete(); }
  assert.equal(g.missions.start('estrellas').ok, true);
  g.sky.sync();
  openView(g.sky);                     // the look step: the view opens, the stargaze step is current
  assert.equal(stepKind(g.missions), 'stargaze');
  return g;
}

test('saves the found ids with the mission progress and restores them after a reload (count = unique ids)', () => {
  const g = toStargaze();
  const rows = SA.constellations.list();
  aimAt(g.sky, rows[0]);
  assert.equal(g.sky.view().found, 1);
  assert.deepEqual(json(SA.save.get().missions.sky), { key: g.sky.current().key, found: [rows[0].id] });

  const r = boot(SA);                              // reload mid-step
  r.sky.update({ x: 0, z: 0 });
  assert.equal(r.sky.view().found, 1, 'the saved find is lit again');
  assert.deepEqual(json(r.sky.current().found), [rows[0].id]);
  openView(r.sky);
  aimAt(r.sky, rows[0]);                           // the same one again: nothing new, not counted twice
  assert.equal(r.sky.view().found, 1);
  assert.equal(stepKind(r.missions), 'stargaze');
  aimAt(r.sky, rows[1]);
  assert.equal(r.sky.view().found, 2);
  assert.equal(stepKind(r.missions), 'stargaze', 'two of three: the step is still on');
  aimAt(r.sky, rows[2]);
  assert.equal(r.sky.view().found, 3);
  assert.equal(stepKind(r.missions), 'photo', 'the third unique find (1 saved + 2 new) unlocks the photo');
});

test('a reload after two finds keeps the runner count in step (one more find finishes the step)', () => {
  const g = toStargaze();
  const rows = SA.constellations.list();
  aimAt(g.sky, rows[0]); aimAt(g.sky, rows[1]);
  const r = boot(SA);
  r.sky.update({ x: 0, z: 0 });
  assert.equal(stepKind(r.missions), 'stargaze');
  openView(r.sky);
  aimAt(r.sky, rows[2]);
  assert.equal(stepKind(r.missions), 'photo');
});

test('the saved finds are cleared by the photo; a different run or bad ids restore nothing', () => {
  const g = toStargaze();
  const rows = SA.constellations.list();
  rows.forEach((c) => aimAt(g.sky, c));
  assert.equal(stepKind(g.missions), 'photo');
  assert.equal(g.sky.snap().status, 'complete');
  assert.equal(SA.save.get().missions.sky, undefined, 'cleared once the sky photo is taken');

  const h = toStargaze();                          // fresh game; plant a record for another run and an unknown id
  SA.save.update({ missions: { sky: { key: 'estrellas:1', found: ['nope', rows[0].id, rows[0].id] } } });
  const r = boot(SA);
  r.sky.update({ x: 0, z: 0 });
  assert.equal(r.sky.view().found, 0, 'another run key: dropped');
  assert.equal(SA.save.get().missions.sky, undefined);
  SA.save.update({ missions: { sky: { key: r.sky.current().key, found: ['nope', rows[0].id, rows[0].id] } } });
  const r2 = boot(SA);
  r2.sky.update({ x: 0, z: 0 });
  assert.deepEqual(json(r2.sky.current().found), [rows[0].id], 'unknown ids and duplicates are ignored');
  assert.ok(h);
});

test('old saves without the field load without errors', () => {
  const g = toStargaze();
  assert.equal(SA.save.get().missions.sky, undefined);
  const r = boot(SA);
  assert.doesNotThrow(() => r.sky.update({ x: 0, z: 0 }));
  assert.equal(r.sky.view().found, 0);
  assert.equal(SA.save.update({ missions: { sky: 'junk' } }).missions.sky, undefined, 'a malformed field is dropped, never thrown');
  assert.equal(SA.save.update({ missions: { sky: { key: 'a:1', found: 'x' } } }).missions.sky, undefined);
  assert.ok(g);
});
