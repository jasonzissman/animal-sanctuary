import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// AS-0564: tapping a photo board card (or Use while the board is outlined) opens its picture in the big Mis fotos viewer.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILES = ['game/vendor/three.min.js', 'game/sa.js', 'game/data-registry.js', 'game/save.js', 'game/data/parts.js', 'game/data/biomes.js',
  'game/data/animals.js', 'game/data/vocab.js', 'game/photo.js', 'game/data/step-kinds.js', 'game/mission-run.js', 'game/data/missions.js',
  'game/missions.js', 'game/map.js', 'game/station.js', 'game/station-board.js', 'game/proofs.js', 'game/photo-board.js', 'game/picking.js', 'game/poster-layout.js',
  'game/render/block-text.js', 'game/render/photo-board.js'];
const JPEG = 'data:image/jpeg;base64,AAAA';

function boot() {
  const ctx = vm.createContext({ console });
  ctx.window = ctx; ctx.self = ctx;
  for (const f of FILES) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  ctx.SA.save.reset();
  return ctx;
}
function fakeDoc() {
  const imgs = [];
  return { imgs, createElement: () => { const img = { set src(v) { this._src = v; } }; imgs.push(img); return img; } };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

/** A board with `n` proofs; proofs 0 and 1 have a loaded picture (the last one, if any, has none). Returns what the tap tests need. */
async function setup(n, opts = {}) {
  const ctx = boot(), SA = ctx.SA, THREE = ctx.THREE, doc = fakeDoc();
  SA.proofs.record({ kind: 'mission', missionId: SA.missions.list()[0].id });
  const animals = ['conejo', 'tortuga', 'pato', 'oso', 'mono', 'leon', 'zorro', 'lobo', 'rana', 'gato'];
  for (let i = 1; i < n; i++) SA.proofs.record({ kind: 'rescue', animalId: animals[i % animals.length], key: 'rescue:' + i });
  SA.save.update({ proofs: SA.proofs.list().map((p, i) => (i < 2 ? { ...p, picId: 'p' + i } : p)) });
  const pb = SA.render.createPhotoBoard(THREE, { doc, store: { get: () => Promise.resolve(JPEG) } });
  await tick(); await tick();
  doc.imgs.forEach((img) => img.onload());
  const B = SA.station.layout().photoBoard;
  const camera = new THREE.PerspectiveCamera(50, 4 / 3, 0.1, 100);
  camera.position.set(B.x + 3.5, B.y, B.z);
  camera.lookAt(B.x, B.y, B.z);
  camera.updateMatrixWorld(true);
  pb.group.updateMatrixWorld(true);
  const canvas = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }), addEventListener() {} };
  const opened = [];
  const tap = SA.render.createPhotoBoardTap(THREE, { canvas, camera, node: pb.group, photos: pb, getPlayer: () => opts.player || { x: B.x + 2, z: B.z },
    open: opts.noOpen ? undefined : (c) => { opened.push(c); return true; } });
  const screen = (obj) => { const v = new THREE.Vector3().setFromMatrixPosition(obj.matrixWorld).project(camera); return { x: (v.x + 1) * 400, y: (1 - v.y) * 300 }; };
  const planes = []; pb.group.traverse((o) => { if (o.userData && o.userData.photoCard) planes.push(o); });
  return { ctx, SA, THREE, pb, tap, opened, screen, planes, doc, camera, canvas };
}

test('tapping a card with a loaded picture opens it in the big viewer with its label; Use opens the first showing picture', async () => {
  const t = await setup(3);
  assert.equal(t.planes.length, 2, 'two cards show their picture');
  const [p0, p1] = t.planes;
  assert.ok(t.tap.tapAt(t.screen(p1).x, t.screen(p1).y));
  assert.equal(t.opened.length, 1);
  assert.equal(t.opened[0].src, JPEG);
  assert.equal(t.opened[0].picId, 'p1');
  assert.match(t.opened[0].label, /tortuga/i, 'the card label comes along');
  assert.equal(t.opened[0].key, 'animal:tortuga', 'an animal card says its vocab key');
  assert.ok(t.tap.tapAt(t.screen(p0).x, t.screen(p0).y));
  assert.equal(t.opened[1].picId, 'p0', 'each card opens its own picture');
  assert.match(t.opened[1].label, /^Misión/);
  assert.equal(t.opened[1].key, t.opened[1].label, 'a mission card says its label');
  assert.equal(t.tap.use(), true, 'Use opens a picture too');
  assert.equal(t.opened.length, 3);
  assert.equal(t.pb.pictures().length, 2);
});

test('a card with no picture does nothing and throws nothing; neither does a tap far from the board or on empty wall', async () => {
  const t = await setup(3);
  const cardsGroup = t.pb.group.children[t.pb.group.children.length - 1];
  const noPic = cardsGroup.children[2];                       // the third card has no picture
  assert.doesNotThrow(() => assert.equal(t.tap.tapAt(t.screen(noPic).x, t.screen(noPic).y), false));
  assert.equal(t.tap.tapAt(5, 5), false);
  assert.equal(t.opened.length, 0);
  const far = await setup(3, { player: { x: 500, z: 500 } });
  const p = far.planes[0];
  assert.equal(far.tap.tapAt(far.screen(p).x, far.screen(p).y), false, 'too far from the board');
});

test('Use with no loaded picture opens nothing; paused taps and a missing viewer are harmless', async () => {
  const t = await setup(3);
  const bare = await setup(3, { noOpen: true });       // the default viewer: SA.albumView is not loaded in this context
  const p = bare.planes[0];
  assert.equal(bare.tap.tapAt(bare.screen(p).x, bare.screen(p).y), false, 'no viewer, no crash');
  assert.equal(bare.tap.use(), false);
  t.SA.picking.setPaused(true);
  assert.equal(t.tap.tapAt(t.screen(t.planes[0]).x, t.screen(t.planes[0]).y), false, 'paused taps are ignored');
  assert.equal(t.tap.use(), false);
  assert.equal(t.opened.length, 0);
  const nothing = { pictures: () => [] };
  assert.equal(t.SA.render.createPhotoBoardTap(t.THREE, { canvas: t.canvas, camera: t.camera, node: t.pb.group, photos: nothing }).use(), false);
});

test('page arrows still turn the page, and the photo board is a Use target', async () => {
  const t = await setup(10);
  const arrows = []; t.pb.group.traverse((o) => { if (o.userData && o.userData.photoArrow) arrows.push(o); });
  assert.equal(arrows.length, 2);
  const older = arrows.find((o) => o.userData.photoArrow < 0);
  const before = t.SA.photoBoard.view();
  assert.ok(t.tap.tapAt(t.screen(older).x, t.screen(older).y));
  assert.equal(t.SA.photoBoard.view(), before - 1);
  assert.equal(t.opened.length, 0, 'an arrow tap opens no picture');
  const target = t.SA.station.photoBoardTarget();
  assert.equal(target.source, 'fotosboard');
  assert.ok(t.SA.station.boardTargets().includes(target));
});
