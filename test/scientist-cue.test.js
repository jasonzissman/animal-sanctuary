import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadGame } from './helpers/vm.js';

// AS-0715: no startup greeting; the scientist waits in front of the station and wears a "!" only while a mission is waiting.
const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js', 'game/save.js',
  'game/map.js', 'game/peaks.js', 'game/station.js', 'game/station-board.js', 'game/npc.js', 'game/player.js', 'game/photo.js', 'game/data/step-kinds.js',
  'game/mission-run.js', 'game/data/missions.js', 'game/missions.js', 'game/camera.js', 'game/hud.js', 'game/hint-pointer.js', 'game/mission-spawn.js',
  'game/mission-runtime.js', 'game/compass.js', 'game/mission-cue.js', 'game/render/scientist-cue.js'];
const load = () => { const SA = loadGame(FILES); SA.save.reset(); return SA; };
const stubs = (act, next, open = false) => ({ missions: { active: () => act, next: () => next }, station: { isOpen: () => open } });

test('no greeting module, view, script tag or manifest entry is left', () => {
  const manifest = fs.readFileSync('game/manifest.js', 'utf8'), html = fs.readFileSync('index.html', 'utf8'), main = fs.readFileSync('game/main.js', 'utf8');
  assert.ok(!fs.existsSync('game/greeting.js') && !fs.existsSync('game/ui/greeting-view.js'));
  for (const text of [manifest, html]) assert.ok(!/greeting/.test(text), 'greeting scripts are not loaded');
  assert.ok(!/SA\.greeting|greetingView/.test(main), 'main.js starts no greeting dialog');
  const SA = load();
  assert.equal(SA.greeting, undefined);
  assert.equal(SA.greetingView, undefined);
});

test('AS-0716: board-cue and the station mission board are gone (no module, script tag, manifest entry, target or layout box)', () => {
  const manifest = fs.readFileSync('game/manifest.js', 'utf8'), html = fs.readFileSync('index.html', 'utf8');
  assert.ok(!fs.existsSync('game/board-cue.js'));
  for (const text of [manifest, html]) assert.ok(!/board-cue/.test(text), 'board-cue is not loaded');
  const SA = load();
  assert.equal(SA.boardCue, undefined);
  assert.equal(SA.station.boardTarget, undefined);
  assert.equal(SA.station.layout().board, undefined);
  assert.ok(SA.station.boardTargets().every((t) => t.id !== 'station-board'));
});

test('the scientist waits in front of the station (outside the front wall, beside the door) on a new game and on load', () => {
  for (const done of [0, 3]) {   // her post comes from the station layout alone: the same with a fresh save and with progress
    const SA = load();
    SA.save.get().missions = { completions: done };
    const L = SA.station.layout(), s = SA.npc.scientist(), sp = SA.station.spawn();
    assert.ok(s.z < L.door.z, 'in front of the front wall, outside the building');
    assert.ok(Math.abs(s.x - L.door.x) < 3, 'beside the door');
    assert.ok(Math.hypot(sp.x - s.x, sp.z - s.z) < 4, 'the kid starts right next to her, with no dialog in between');
  }
});

test('scientistMark: a "!" only while a mission is waiting, bobbing, never text', () => {
  const SA = load(), C = SA.missionCue;
  const on = C.scientistMark({ ...stubs(null, { id: 'm1' }), now: 1000 });
  assert.equal(on.show, true);
  assert.equal(on.icon, '!');
  assert.ok(Math.abs(on.lift) <= 0.1);
  assert.notEqual(on.lift, C.scientistMark({ ...stubs(null, { id: 'm1' }), now: 1300 }).lift, 'it bobs');
  for (const o of [stubs({ id: 'm1' }, { id: 'm2' }), stubs(null, null), stubs(null, { id: 'm1' }, true)]) {
    const m = C.scientistMark(o);
    assert.deepEqual([m.show, m.icon, m.lift], [false, '', 0]);
  }
});

test('the real first mission waiting shows the cue; starting it hides it', () => {
  const SA = load();
  assert.equal(SA.missionCue.scientistMark().show, true);
  assert.ok(SA.missions.start(SA.missions.next().id));
  assert.equal(SA.missionCue.scientistMark().show, false);
});

test('scientist cue view: builds a sprite only when shown, then shows/hides it', () => {
  const SA = load();
  const added = [];
  const parent = { add: (c) => added.push(c) };
  const sprite = () => ({ visible: true, scale: { set() {} }, position: { set(x, y, z) { this.x = x; this.y = y; this.z = z; } } });
  const ctx = { fillText() {}, strokeText() {} };
  SA.render.createScientistCue.call(null, {}, parent);   // no canvas support: no throw
  const doc = { createElement: () => ({ getContext: () => ctx }) };
  const SA2 = loadGame(FILES, { document: doc });
  SA2.save.reset();
  const THREE = { CanvasTexture: function () {}, SpriteMaterial: function () {}, Sprite: function () { return sprite(); } };
  const cue = SA2.render.createScientistCue(THREE, parent);
  assert.equal(cue.sprite, null);
  cue.update();   // fresh save: a mission waits
  assert.ok(cue.sprite && cue.sprite.visible);
  assert.equal(added.length, 1);
  assert.ok(cue.sprite.position.y > 2);
  assert.ok(SA2.missions.start(SA2.missions.next().id));
  cue.update();
  assert.equal(cue.sprite.visible, false);
});
