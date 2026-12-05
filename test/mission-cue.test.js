import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

// AS-0716: SA.missionCue replaced SA.boardCue (the station mission board is gone; the scientist is the mission list).
const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js', 'game/save.js',
  'game/map.js', 'game/peaks.js', 'game/station.js', 'game/station-board.js', 'game/npc.js', 'game/player.js', 'game/photo.js', 'game/data/step-kinds.js',
  'game/mission-run.js', 'game/data/missions.js', 'game/missions.js', 'game/camera.js', 'game/hud.js', 'game/hint-pointer.js', 'game/mission-spawn.js',
  'game/mission-runtime.js', 'game/compass.js', 'game/mission-cue.js', 'game/ui/compass-view.js'];
const load = () => { const SA = loadGame(FILES); SA.save.reset(); return SA; };
const stubs = (act, next, open = false) => ({ missions: { active: () => act, next: () => next }, station: { isOpen: () => open } });

test('active: only with no running mission, one left to start and the card closed', () => {
  const SA = load(), C = SA.missionCue;
  assert.equal(C.active(stubs(null, { id: 'm1' })), true);
  assert.equal(C.active(stubs({ id: 'm1' }, { id: 'm2' })), false, 'a mission is running');
  assert.equal(C.active(stubs(null, null)), false, 'nothing left to start');
  assert.equal(C.active(stubs(null, { id: 'm1' }, true)), false, 'the missions card is open');
  assert.equal(C.active({ missions: {}, station: {} }), false, 'incomplete modules: no cue, no throw');
  assert.equal(C.active({ missions: { active() { throw new Error('x'); }, next: () => 1 }, station: stubs().station }), false);
});

test('the cue goes away once a mission starts (real missions)', () => {
  const SA = load(), C = SA.missionCue;
  assert.equal(C.active(), true, 'fresh save: no mission running, the first one waits with the scientist');
  assert.ok(SA.missions.start(SA.missions.next().id));
  assert.ok(SA.missions.active());
  assert.equal(C.active(), false);
});

test('target: the scientist\'s post (no board), with a 📋 badge icon', () => {
  const SA = load(), C = SA.missionCue, s = SA.npc.scientist(), t = C.target();
  assert.deepEqual([t.x, t.z, t.role, t.id], [s.x, s.z, 'scientist', 'scientist']);
  assert.equal(C.ICON, '📋');
  assert.deepEqual({ ...C.target({ npc: { scientist: () => ({ x: 4, z: 5 }) } }) }, { x: 4, z: 5, role: 'scientist', id: 'scientist' });
  assert.equal(C.target({ npc: {} }), null);
  assert.equal(C.target({ npc: { scientist() { throw new Error('x'); } } }), null);
});

test('compass view points at the scientist when no mission step has a target', () => {
  const SA = load();
  const els = [];
  const doc = { body: { appendChild() {} }, createElement: () => { const e = { style: {}, setAttribute() {} }; els.push(e); return e; } };
  const s = SA.npc.scientist();
  const rig = { getPlayer: () => ({ x: s.x + 30, z: s.z + 30 }), getState: () => ({ x: 0, z: 0, dist: 20, yaw: 0, pitch: 35, lookY: 1 }) };
  const view = SA.compassView.create({ doc, runtime: { target: () => null }, rig, camera: { aspect: 1.5 } });
  const res = view.update(0.016);
  assert.equal(res.show, true);
  assert.ok(res.dist > 20);
  SA.missions.start(SA.missions.next().id);
  assert.equal(view.update(0.016).show, false, 'no cue once a mission runs and its step has no target');
});
