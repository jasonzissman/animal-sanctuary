import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js', 'game/data/vocab.js',
  'game/data/foods.js', 'game/data/items.js', 'game/save.js', 'game/inventory.js', 'game/map.js', 'game/peaks.js', 'game/station.js', 'game/npc.js',
  'game/player.js', 'game/picking.js', 'game/album.js', 'game/photo.js', 'game/photo-frame.js', 'game/photo-shutter.js', 'game/ui/shutter-button.js', 'game/hud.js',
  'game/data/step-kinds.js', 'game/mission-run.js', 'game/data/missions.js', 'game/missions.js', 'game/focus.js', 'game/mission-spawn.js',
  'game/mission-runtime.js', 'game/data/badges.js', 'game/badges.js', 'game/rescue-log.js', 'game/mission-reunion.js'];

function setup() {
  const SA = loadGame(FILES);
  SA.save.reset();
  const celebrated = [], cues = [], flashes = [], sounds = [];
  const missions = SA.missions.create({ rng: () => 0.37 });
  const spawn = SA.missionSpawn.create({ missions });
  const rt = SA.missionRuntime.create({ missions, spawn, celebrate: (r) => celebrated.push(r) });
  const log = SA.rescueLog.create({});
  const reunion = SA.missionReunion.create({ missions, runtime: rt, log, audio: { say() {} }, later: () => {} });
  SA.picking.onPick(rt.onPick);
  const world = { cam: null, animals: [], solids: [] };
  const shutter = SA.photoShutter.create({
    camera: () => world.cam, animals: () => world.animals, obstacles: () => world.solids,
    sfx: (n) => sounds.push(n), flash: (s) => flashes.push(s && s.id), cue: () => cues.push('¡Acércate!'),
    targets: () => SA.photoShutter.targets(missions, spawn),
  });
  // the camera stands `back` metres south of `at`, looking at it
  const lookAt = (at, back) => ({ position: { x: at.x, y: 1.5, z: at.z - back }, forward: { x: 0, y: 0, z: 1 }, fov: 60, aspect: 16 / 9 });
  const stand = (id, p) => ({ id, size: SA.photo.sizeOf(id), position: { x: p.x, y: 0.6, z: p.z } });   // AS-0707: the camera stands within ~4 m (pretty close)
  return { SA, missions, spawn, rt, reunion, shutter, world, celebrated, cues, flashes, sounds, lookAt, stand };
}
const key = (key, extra = {}) => ({ key, ...extra });

// Mission 1 up to the photo step: find the piglet, take him to mamá.
function toPhotoStep(t) {
  t.missions.start('mama');
  const cur = t.spawn.sync({ solids: [] });
  assert.equal(t.rt.report({ type: 'found', target: 'cerdito' }).status, 'step');
  assert.equal(t.reunion.check({ x: cur.mama.x + 1.5, z: cur.mama.z }, cur.mama), true);
  assert.equal(t.missions.active().stepData.kind, 'photo');
  t.SA.inventory.equip('camara');
  return cur;
}

test('Mission 1 end to end: find, follow, then the shutter key photographs mamá and the mission completes', () => {
  for (const k of [key('Enter'), key('e'), key('E'), key('Enter', { code: 'NumpadEnter' })]) {
    const t = setup();
    const cur = toPhotoStep(t);
    t.world.cam = t.lookAt(cur.mama, 4);
    t.world.animals = [t.stand(cur.mama.id, cur.mama), t.stand(cur.baby.id, { x: cur.mama.x + 1.5, z: cur.mama.z })];
    assert.equal(t.shutter.onKey(k), true, 'the key is taken by the shutter');
    assert.equal(t.missions.active(), null, 'the mission is complete');
    assert.equal(t.celebrated.length, 1);
    assert.equal(t.celebrated[0].id, 'mama');
    assert.deepEqual(t.sounds, ['shutter']);
    assert.equal(t.flashes.length, 1);
    assert.equal(t.SA.save.get().photos[cur.mama.id], 1, 'one album photo');
  }
});

test('the cerdito alone in the shot counts too', () => {
  const t = setup();
  const cur = toPhotoStep(t);
  t.world.cam = t.lookAt(cur.mama, 4);
  t.world.animals = [t.stand(cur.baby.id, cur.mama)];
  assert.equal(t.shutter.shoot().status, 'hit');
  assert.equal(t.missions.active(), null);
});

test('in view but too far: ¡Acércate!, the step stays, the photo is still kept', () => {
  const t = setup();
  const cur = toPhotoStep(t);
  t.world.cam = t.lookAt(cur.mama, 30);
  t.world.animals = [t.stand(cur.mama.id, cur.mama)];
  assert.equal(t.shutter.shoot().status, 'far');
  assert.deepEqual(t.cues, ['¡Acércate!']);
  assert.equal(t.missions.active().stepData.kind, 'photo');
  assert.equal(t.celebrated.length, 0);
  assert.equal(t.SA.save.get().photos[cur.mama.id], 1);
});

test('nothing useful in view: the photo is kept with no scolding and the step stays; another animal never completes it', () => {
  const t = setup();
  const cur = toPhotoStep(t);
  t.world.cam = t.lookAt(cur.mama, 6);
  t.world.animals = [];
  let r = t.shutter.shoot();
  assert.equal(r.status, 'saved');
  assert.equal(r.animalId, null);
  assert.deepEqual(t.cues, []);
  t.world.animals = [t.stand('conejo', cur.mama)];     // a rabbit is not the subject
  r = t.shutter.shoot();
  assert.equal(r.status, 'saved');
  assert.equal(t.missions.active().stepData.kind, 'photo');
  assert.deepEqual(t.cues, []);
  assert.equal(t.SA.save.get().photos.conejo, 1);
  assert.deepEqual(t.sounds, ['shutter', 'shutter'], 'every shot clicks');
});

test('a bush between the camera and mamá hides her; the shot is only saved', () => {
  const t = setup();
  const cur = toPhotoStep(t);
  t.world.cam = t.lookAt(cur.mama, 5);
  t.world.animals = [t.stand(cur.mama.id, cur.mama)];
  t.world.solids = [[cur.mama.x, cur.mama.z - 2.5, 1.5, 3]];
  assert.equal(t.shutter.shoot().status, 'saved');
  assert.equal(t.missions.active().stepData.kind, 'photo');
});

test('keys: only while the camera is in hand; modifiers, text fields, paused picking and key repeat are left alone', () => {
  const t = setup();
  const cur = toPhotoStep(t);
  t.world.cam = t.lookAt(cur.mama, 4);
  t.world.animals = [t.stand(cur.mama.id, cur.mama)];
  t.SA.inventory.equip('cepillo');
  assert.equal(t.shutter.onKey(key('Enter')), false, 'a brush in hand: E / Enter stay "use"');
  t.SA.inventory.equip('camara');
  assert.equal(t.shutter.onKey(key('e', { ctrlKey: true })), false);
  assert.equal(t.shutter.onKey(key('x')), false);
  assert.equal(t.shutter.onKey(key('Enter', { target: { tagName: 'INPUT' } })), false);
  t.SA.picking.setPaused(true);
  assert.equal(t.shutter.onKey(key('Enter')), false);
  t.SA.picking.setPaused(false);
  assert.equal(t.shutter.onKey(key('Enter', { repeat: true })), true, 'a held key is swallowed but takes no second photo');
  assert.equal(t.sounds.length, 0);
  assert.equal(t.missions.active().stepData.kind, 'photo');
  assert.equal(t.shutter.onKey(key('Enter')), true);
  assert.equal(t.missions.active(), null);
});

test('targets(): only a photo step has them (an animal target, or Mission 1\'s mamá and cerdito)', () => {
  const t = setup();
  assert.equal(t.SA.photoShutter.targets(t.missions, t.spawn), null, 'no mission');
  t.missions.start('mama');
  const cur = t.spawn.sync({ solids: [] });
  assert.equal(t.SA.photoShutter.targets(t.missions, t.spawn), null, 'a find step');
  t.rt.report({ type: 'found', target: 'cerdito' });
  t.reunion.check({ x: cur.mama.x, z: cur.mama.z }, cur.mama);
  assert.deepEqual([...t.SA.photoShutter.targets(t.missions, t.spawn)].sort(), [cur.baby.id, cur.mama.id].sort());
});

test('SA.photo.shoot without a mission step: an in-range animal is a camera pick, a far or empty shot is only saved', () => {
  const { SA } = setup();
  const picks = [], recorded = [];
  const ctx = { emit: (p) => picks.push(p), record: (id) => recorded.push(id) };
  assert.equal(SA.photo.shoot(ctx, [{ id: 'conejo', dist: 5, inRange: true }]).status, 'shot');
  assert.deepEqual(JSON.parse(JSON.stringify(picks)), [{ animalId: 'conejo', item: 'camara', shutter: true, recorded: true }]);
  assert.equal(SA.photo.shoot(ctx, [{ id: 'zorro', dist: 40, inRange: false }]).status, 'saved');
  assert.equal(SA.photo.shoot(ctx, []).status, 'saved');
  assert.equal(SA.photo.shoot(ctx, null).status, 'saved');
  assert.equal(SA.photo.shoot(null, null).status, 'saved');
  assert.equal(picks.length, 1);
  assert.deepEqual(recorded, ['conejo', 'zorro']);
});

test('picking.emit carries the shutter flags, and take() does not count the album photo twice', () => {
  const { SA } = setup();
  let got = null;
  SA.picking.onPick((p) => { got = p; });
  SA.picking.emit({ animalId: 'conejo', item: 'camara', shutter: true, recorded: true });
  assert.deepEqual(JSON.parse(JSON.stringify(got)), { animalId: 'conejo', item: 'camara', shutter: true, recorded: true });
  assert.equal(SA.photo.take({ current: () => null }, got).saved, 0);
  assert.equal(SA.photo.take({ current: () => null }, { animalId: 'conejo', item: 'camara' }).saved, 1);
});

test('obstacles(): tall solids become boxes, short ones balls, junk is skipped', () => {
  const { SA } = setup();
  const o = JSON.parse(JSON.stringify(SA.photoShutter.obstacles([[1, 2, 0.5, 4], [3, 4, 1], [1, 'x', 2], null])));
  assert.deepEqual(o, [{ centre: { x: 1, y: 2, z: 2 }, half: { x: 0.5, y: 2, z: 0.5 } }, { centre: { x: 3, y: 1, z: 4 }, radius: 1 }]);
  assert.equal(SA.photoShutter.obstacles(null).length, 0);
});

test('the shutter button sits above the hotbar, centred, and is a no-op without a DOM', () => {
  const { SA } = setup();
  const p = SA.shutterButton.place({ width: 1000, height: 700 }, { top: 600 }, false);
  assert.deepEqual(JSON.parse(JSON.stringify(p)), { left: 458, top: 506, size: 84 });
  assert.equal(SA.shutterButton.place({ width: 400, height: 700 }, null, true).size, 64);
  assert.equal(SA.shutterButton.create(null, { shoot() {} }).element, null);
});

// AS-0419 / AS-0526: the pure key decision. With la cámara in hand E / Enter are the shutter; Space is never ours (it still jumps).
test('keyAction(): camera equipped means E / Enter shoot; Space always passes (it still jumps)', () => {
  const { SA } = setup();
  const eq = { equipped: true, paused: false };
  for (const k of [key('Enter'), key('Enter', { code: 'NumpadEnter' }), key('e'), key('E'), key('e', { code: 'KeyE' })]) {
    assert.equal(SA.photoShutter.keyAction(k, eq), 'shoot', JSON.stringify(k));
  }
  for (const k of [key(' '), key(' ', { code: 'Space' }), key('Spacebar', { code: 'Space' }), key(' ', { repeat: true }), key(' ', { shiftKey: true })]) {
    assert.equal(SA.photoShutter.keyAction(k, eq), 'pass', 'Space with the camera: ' + JSON.stringify(k));
    assert.equal(SA.photoShutter.isKey(k), false);
  }
  assert.equal(SA.photoShutter.keyAction(key('Enter', { repeat: true }), eq), 'swallow', 'a held Enter takes no second photo');
  assert.equal(SA.photoShutter.keyAction(key('Enter'), { equipped: false, paused: false }), 'pass', 'no camera: Enter is the use key');
  assert.equal(SA.photoShutter.keyAction(key('Enter'), { equipped: true, paused: true }), 'pass', 'a board is open: not ours');
  assert.equal(SA.photoShutter.keyAction(key('e', { ctrlKey: true }), eq), 'pass');
  assert.equal(SA.photoShutter.keyAction(key('Enter', { target: { tagName: 'BUTTON' } }), eq), 'pass', 'a focused button keeps its own Enter');
  assert.equal(SA.photoShutter.keyAction(key('w'), eq), 'pass');
  assert.equal(SA.photoShutter.keyAction(null, eq), 'pass');
  assert.equal(SA.photoShutter.keyAction(key('e'), null), 'pass');
});

test('onKey(): with the camera, E / Enter take the photo and are stopped; Space is left alone (no photo, not stopped)', () => {
  const t = setup();
  assert.equal(t.shutter.onKey(key('e')), false, 'camera not equipped: E stays the use key');
  t.SA.inventory.equip('camara');
  assert.equal(t.shutter.onKey(key(' ', { code: 'Space' })), false, 'Space is not taken: the jump handler gets it');
  assert.equal(t.sounds.length, 0, 'no photo for Space');
  assert.equal(t.shutter.onKey(key('Enter')), true);
  assert.deepEqual(t.sounds, ['shutter']);
});

// AS-0419: the 📷 button never overlaps the feed tray, the hotbar or a touch button, on tablet, phone and small landscape screens.
test('the shutter button overlaps no other HUD rect at tablet and phone sizes', () => {
  const { SA } = setup();
  const ids = ['hotbar', 'feedTray', 'joystick', 'orbitPad', 'use', 'jump', 'climb'];
  for (const [w, h] of [[768, 1024], [1024, 768], [1280, 800], [820, 1180], [375, 667], [414, 896], [667, 375], [320, 568]]) {
    const L = SA.hud.layout({ width: w, height: h }, SA.hud.IDS.filter((id) => SA.hud.ZONES.floating.indexOf(id) < 0));
    const p = SA.shutterButton.place({ width: w, height: h }, L.hotbar, w < 560, { tray: L.feedTray, avoid: ids.map((id) => L[id]) });
    const r = { left: p.left, top: p.top, width: p.size, height: p.size };
    assert.ok(SA.hud.onScreen(r, w, h), `${w}x${h}: on screen ${JSON.stringify(r)}`);
    for (const id of ids) assert.equal(SA.hud.overlaps(r, L[id]), false, `${w}x${h}: 📷 overlaps ${id}`);
  }
});
