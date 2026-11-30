import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js', 'game/save.js',
  'game/map.js', 'game/peaks.js', 'game/station.js', 'game/station-board.js', 'game/npc.js', 'game/player.js', 'game/photo.js', 'game/data/step-kinds.js',
  'game/mission-run.js', 'game/data/missions.js', 'game/missions.js', 'game/camera.js', 'game/hud.js', 'game/hint-pointer.js', 'game/mission-spawn.js',
  'game/mission-runtime.js', 'game/compass.js', 'game/board-cue.js', 'game/ui/compass-view.js'];
const load = () => { const SA = loadGame(FILES); SA.save.reset(); return SA; };
const stubs = (act, next, open = false) => ({ missions: { active: () => act, next: () => next }, station: { layout: () => ({ board: { x: 3, z: 10, facing: { x: 0, z: -1 } } }), isOpen: () => open } });

test('active: only with no running mission, one left to start and the card closed', () => {
  const SA = load(), C = SA.boardCue;
  assert.equal(C.active(stubs(null, { id: 'm1' })), true);
  assert.equal(C.active(stubs({ id: 'm1' }, { id: 'm2' })), false, 'a mission is running');
  assert.equal(C.active(stubs(null, null)), false, 'nothing left to start');
  assert.equal(C.active(stubs(null, { id: 'm1' }, true)), false, 'the missions card is open');
  assert.equal(C.active({ missions: {}, station: {} }), false, 'incomplete modules: no cue, no throw');
  assert.equal(C.active({ missions: { active() { throw new Error('x'); }, next: () => 1 }, station: stubs().station }), false);
});

test('the cue goes away once a mission starts (real missions)', () => {
  const SA = load(), C = SA.boardCue;
  assert.equal(C.active(), true, 'fresh save: no mission running, the first one waits at the board');
  const first = SA.missions.next();
  assert.ok(SA.missions.start(first.id));
  assert.ok(SA.missions.active());
  assert.equal(C.active(), false);
  const s = C.state();
  assert.deepEqual([s.active, s.target, s.glow, s.icon], [false, null, 0, '']);
});

test('state: a 📋 icon, a glow and a target in front of the board while active', () => {
  const SA = load(), C = SA.boardCue, o = stubs(null, { id: 'm1' });
  const s = C.state({ ...o, now: 1000 });
  assert.equal(s.active, true);
  assert.equal(s.icon, '📋');
  assert.ok(s.glow > 0 && s.glow <= 1);
  assert.deepEqual([s.target.x, s.target.z, s.target.role, s.target.id], [3, 8, 'board', 'station-board']);
});

test('target: stands in front of the real board, inside the station', () => {
  const SA = load(), B = SA.station.layout().board, t = SA.boardCue.target();
  assert.ok(Math.hypot(t.x - B.x, t.z - B.z) <= SA.station.boardTarget().reach, 'within the board use reach');
});

test('ping makes the glow beat stronger for a few seconds, then it settles', () => {
  const SA = load(), C = SA.boardCue;
  let calm = 0, loud = 0;
  for (let ms = 100000; ms < 106000; ms += 50) calm = Math.max(calm, C.glow(ms));
  C.ping(200000);
  for (let ms = 200000; ms < 206000; ms += 50) loud = Math.max(loud, C.glow(ms));
  assert.ok(loud > calm, `${loud} > ${calm}`);
  assert.ok(loud <= 1);
  assert.ok(C.glow(210000) <= 0.75 + 1e-9, 'back to the calm glow after PING_S');
});

test('isClose: within AUTO_REACH of the board only', () => {
  const SA = load(), C = SA.boardCue, o = stubs(null, {});
  assert.equal(C.isClose({ x: 3, z: 6 }, o), true);
  assert.equal(C.isClose({ x: 3, z: 0 }, o), false);
  assert.equal(C.isClose(null, o), false);
  assert.equal(C.isClose({ x: NaN, z: 1 }, o), false);
});

test('compass view points at the board when no mission step has a target', () => {
  const SA = load();
  const els = [];
  const doc = { body: { appendChild() {} }, createElement: () => { const e = { style: {}, setAttribute() {} }; els.push(e); return e; } };
  const B = SA.station.layout().board;
  const rig = { getPlayer: () => ({ x: B.x + 30, z: B.z + 30 }), getState: () => ({ x: 0, z: 0, dist: 20, yaw: 0, pitch: 35, lookY: 1 }) };
  const view = SA.compassView.create({ doc, runtime: { target: () => null }, rig, camera: { aspect: 1.5 } });
  const res = view.update(0.016);
  assert.equal(res.show, true);
  assert.ok(res.dist > 20);
  SA.missions.start(SA.missions.next().id);
  assert.equal(view.update(0.016).show, false, 'no cue once a mission runs and its step has no target');
});
