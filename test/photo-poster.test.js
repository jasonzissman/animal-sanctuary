// AS-0439: the station's "Mis fotos 📷" poster: the pure preview model (latest N, empty state), the Use target, opening the album, the thumbnails mesh.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js', 'game/data/vocab.js', 'game/map.js', 'game/peaks.js',
  'game/station.js', 'game/station-board.js', 'game/save.js', 'game/album.js', 'game/photo.js', 'game/photo-poster.js', 'game/ui/album-view.js'];

const plain = (o) => JSON.parse(JSON.stringify(o));
const boot = (extra = []) => { const SA = loadGame(FILES.concat(extra)); SA.save.reset(); return SA; };
const id = (animal, ms, seq = 0) => `${animal}-${ms.toString(36)}${seq.toString(36)}`;

const ALBUM = {
  conejo: { date: '2026-11-20', pics: [{ id: id('conejo', 1000), date: '2026-11-20' }, { id: id('conejo', 5000), date: '2026-11-22' }] },
  vaca: { date: '2026-11-21', pics: [{ id: id('vaca', 3000), date: '2026-11-21' }, { id: id('vaca', 9000), date: '2026-11-23' }, { id: id('vaca', 9000, 1), date: '2026-11-23' }] },
};

test('latest: the newest N across species, newest first (date, then the stamp in the id)', () => {
  const SA = boot();
  const top = SA.photoPoster.latest(ALBUM, 3);
  assert.deepEqual(plain(top.map((p) => p.animalId)), ['vaca', 'vaca', 'conejo']);
  assert.deepEqual(plain(top.map((p) => p.date)),['2026-11-23', '2026-11-23', '2026-11-22']);
  assert.equal(top[0].id, id('vaca', 9000, 1), 'same stamp: the later sequence is newer');
  assert.equal(SA.photoPoster.latest(ALBUM, 99).length, 5);
  assert.equal(SA.photoPoster.latest(ALBUM).length, SA.photoPoster.COUNT, 'default is COUNT');
  assert.deepEqual(plain(Object.keys(top[0]).sort()), ['animalId', 'date', 'id'], 'no sort helpers leak');
});

test('latest: junk albums and rows never throw', () => {
  const SA = boot();
  for (const bad of [null, undefined, 'x', 7, [], {}, { a: null }, { a: { pics: 'no' } }, { a: { pics: [null, {}, { id: 5 }] } }]) assert.deepEqual(plain(SA.photoPoster.latest(bad, 3)), []);
  assert.equal(SA.photoPoster.latest({ a: { pics: [{ id: 'weird', date: 3 }] } }, 3)[0].date, '', 'a bad date becomes empty');
});

test('model: title, icon and thumbs; the empty state when there is no picture', () => {
  const SA = boot();
  const empty = SA.photoPoster.model();
  assert.equal(empty.empty, true); assert.deepEqual(plain(empty.thumbs), []);
  assert.equal(empty.icon, '📷'); assert.equal(empty.title.es, 'Mis fotos'); assert.equal(empty.title.en, 'My photos'); assert.equal(empty.say, 'Mis fotos');
  assert.ok(empty.title.es.split(/\s+/).length <= 6, 'a short phrase');
  SA.save.update({ album: ALBUM });
  const m = SA.photoPoster.model();
  assert.equal(m.empty, false); assert.equal(m.thumbs.length, 3);
  assert.equal(SA.photoPoster.model(Array.from({ length: 9 }, (_, i) => ({ id: 'p' + i }))).thumbs.length, SA.photoPoster.COUNT);
  assert.equal(SA.photoPoster.model([]).empty, true);
});

test('load: reads the newest pictures from the store, skips ones it lost, never rejects', async () => {
  const SA = boot();
  SA.save.update({ album: ALBUM });
  const have = { [id('vaca', 9000, 1)]: 'data:image/jpeg;base64,AAA', [id('conejo', 5000)]: 'data:image/jpeg;base64,BBB', [id('vaca', 3000)]: 'data:image/jpeg;base64,CCC', [id('conejo', 1000)]: 'not an image' };
  const store = { get: async (k) => have[k] || null };
  const m = await SA.photoPoster.load(3, store);
  assert.deepEqual(plain(m.thumbs.map((t) => t.src)), ['data:image/jpeg;base64,AAA', 'data:image/jpeg;base64,BBB', 'data:image/jpeg;base64,CCC'], 'the lost newest one is skipped, an older one fills in');
  assert.equal(m.empty, false);
  assert.equal((await SA.photoPoster.load(3, { get: async () => null })).empty, true, 'nothing stored: the empty state');
  assert.equal((await SA.photoPoster.load(3, { get: () => { throw new Error('boom'); } })).empty, true, 'a throwing store');
  assert.equal((await SA.photoPoster.load(3, { get: () => Promise.reject(new Error('no')) })).empty, true, 'a rejecting store');
  assert.equal((await SA.photoPoster.load(3, {})).empty, true, 'no store');
  const none = boot();
  assert.equal((await none.photoPoster.load(3, store)).empty, true, 'no photos taken yet');
});

test('inside + watcher: refresh on the first look and on every coming back, never while staying', () => {
  const SA = boot();
  const L = SA.station.layout();
  assert.equal(SA.photoPoster.inside({ x: L.cx, z: L.cz }, L), true);
  assert.equal(SA.photoPoster.inside({ x: L.cx, z: L.cz - L.halfD - 3 }, L), false, 'on the porch');
  assert.equal(SA.photoPoster.inside({ x: L.cx + L.halfW + 1, z: L.cz }, L), false);
  assert.equal(SA.photoPoster.inside(null, L), false);
  assert.equal(SA.photoPoster.inside({ x: 'a', z: 1 }, L), false);
  const w = SA.photoPoster.watcher();
  assert.deepEqual([false, false, true, true, false, false, true, true].map((v) => w.update(v)), [true, false, true, false, false, false, true, false]);
});

test('the Mis fotos poster is a Use target on a free poster spot, in the chooser, and it opens the album', () => {
  const SA = boot();
  const t = SA.station.fotosTarget(), spot = SA.station.fotosSpot();
  assert.deepEqual([t.id, t.kind, t.source], ['station-fotos', 'board', 'fotos']);
  assert.ok(SA.station.posterSpots().some((s) => s.id === spot.id), 'a poster spot');
  assert.deepEqual([t.x, t.y, t.z], [spot.x, spot.y, spot.z]);
  assert.equal(t.reach, SA.station.BOARD_REACH);
  assert.equal(SA.station.fotosTarget(), t, 'one stable object');
  assert.ok(SA.station.boardTargets().includes(t));
  assert.equal(SA.station.canTapBoard({ x: spot.x + spot.facing.x * 2, z: spot.z + spot.facing.z * 2 }, t), true, 'a tap from the middle of the room works');
  // The album is the existing one: the view registered by create() is what SA.albumView.open() opens.
  assert.equal(SA.albumView.open(), false, 'nothing created yet: harmless');
  const mk = (tag) => { const n = { tag, style: {}, children: [], attrs: {}, textContent: '', appendChild(c) { n.children.push(c); return c; }, removeChild() {}, setAttribute(k, v) { n.attrs[k] = v; }, addEventListener() {} }; Object.defineProperty(n, 'firstChild', { get: () => n.children[0] || null }); return n; };
  const v = SA.albumView.create({ createElement: mk, body: mk('body') });
  assert.equal(SA.albumView.current(), v);
  assert.equal(SA.albumView.open(), true);
  assert.equal(v.isOpen(), true);
});

function node() {
  return { children: [], visible: true, userData: {}, position: { set(x, y, z) { Object.assign(this, { x, y, z }); } }, rotation: { x: 0, y: 0, z: 0 }, scale: { set() {} }, add(...c) { this.children.push(...c); }, remove(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); }, traverse(f) { f(this); this.children.forEach((c) => c.traverse && c.traverse(f)); } };
}
function color() { return { hex: 0, setHex(h) { this.hex = h; } }; }
const THREE = {
  Group: function () { return node(); }, Mesh: function (g, m) { return Object.assign(node(), { geometry: g, material: m }); },
  BoxGeometry: function (w, h, d) { return { w, h, d }; }, PlaneGeometry: function (w, h) { return { w, h }; }, CylinderGeometry: function () { return {}; },
  MeshPhongMaterial: function (o) { return o; }, MeshBasicMaterial: function (o) { return Object.assign({}, o, { color: color() }); },
  Texture: function (img) { return { image: img, dispose() { this.disposed = true; } }; },
};

test('render: the poster has the paper, title, camera, three picture frames and an invisible tap volume; thumbnails fill and clear', async () => {
  const SA = boot(['game/poster-layout.js', 'game/render/block-text.js', 'game/render/station-poster.js']);
  const imgs = [];
  const doc = { createElement: () => { const i = {}; imgs.push(i); return i; } };
  const P = SA.render.createStationPoster(THREE, { doc }), spot = SA.station.fotosSpot(), lay = SA.posterLayout.forPoster('fotos', false);
  assert.deepEqual([P.group.position.x, P.group.position.z], [spot.x, spot.z]);
  assert.ok(Math.abs((P.group.position.y - lay.H / 2 - 0.04) - (spot.y - spot.height / 2)) < 1e-9, 'the sheet\'s bottom edge sits on the spot\'s bottom edge');
  assert.ok(Math.abs(P.group.rotation.y - Math.atan2(-spot.facing.x, -spot.facing.z)) < 1e-9, 'turned to face the room');
  const face = P.group.children[0], pick = face.children.find((c) => c.userData.stationBoardPick);
  assert.ok(pick && pick.visible === false && pick.geometry.w > spot.width, 'an enlarged invisible tap volume');
  assert.ok(face.children.length >= 12, 'card, paper, tapes, block letters, camera group, frames, tap volume');
  const planes = face.children.filter((c) => c.geometry && Math.abs(c.geometry.w - (lay.parts.previews[0].w - 0.1)) < 1e-9 && Math.abs(c.geometry.h - (lay.parts.previews[0].h - 0.1)) < 1e-9);
  assert.equal(planes.length, 3);
  // Thumbnails: two pictures fill the first two frames, the third stays grey; then clearing greys all again and frees the textures.
  P.setThumbs([{ src: 'data:image/jpeg;base64,AAA' }, { src: 'data:image/jpeg;base64,BBB' }]);
  assert.equal(imgs.length, 2); assert.equal(imgs[0].src, 'data:image/jpeg;base64,AAA');
  assert.ok(planes[0].material.map && planes[1].material.map && !planes[2].material.map);
  assert.equal(planes[0].material.color.hex, 0xffffff);
  const first = planes[0].material.map;
  P.setThumbs([]);
  assert.equal(first.disposed, true);
  assert.ok(planes.every((p) => !p.material.map && p.material.color.hex !== 0xffffff), 'back to the empty look');
  P.setThumbs(null); P.setThumbs([{ src: 5 }, {}]);   // junk never throws
  // The preview reloads when the kid comes back to the station, not on every frame.
  SA.save.update({ album: ALBUM });
  SA.photoStore = { get: async (k) => 'data:image/jpeg;base64,' + k };
  const L = SA.station.layout(), inRoom = { x: L.cx, z: L.cz }, out = { x: L.cx, z: L.cz - L.halfD - 4 };
  imgs.length = 0;
  P.update(inRoom); await new Promise((r) => setTimeout(r, 5));
  assert.equal(imgs.length, 3, 'loaded on the first look');
  P.update(inRoom); P.update(inRoom); await new Promise((r) => setTimeout(r, 5));
  assert.equal(imgs.length, 3, 'not again while staying inside');
  P.update(out); P.update(inRoom); await new Promise((r) => setTimeout(r, 5));
  assert.equal(imgs.length, 6, 'reloaded on coming back');
});

test('title follows settings.english: Spanish by default, English when on, swapped in update() without rebuilding the poster', () => {
  const SA = boot(['game/poster-layout.js', 'game/render/block-text.js', 'game/render/station-poster.js']);
  assert.equal(SA.photoPoster.titleFor(false), 'Mis fotos'); assert.equal(SA.photoPoster.titleFor(undefined), 'Mis fotos');
  assert.equal(SA.photoPoster.titleFor(true), 'My photos');
  assert.equal(SA.photoPoster.english(), false, 'off by default');
  const P = SA.render.createStationPoster(THREE, { doc: null }), face = P.group.children[0];
  const count = face.children.length, before = face.children.slice();
  const L = SA.station.layout(), me = { x: L.cx, z: L.cz };
  assert.equal(P.title(), 'es');
  P.update(me); P.update(me);
  assert.deepEqual(face.children, before, 'no rebuild while the setting is unchanged');
  SA.save.update({ settings: { english: true } });
  P.update(me);
  assert.equal(P.title(), 'en'); assert.equal(face.children.length, count, 'the title group was swapped, not added');
  assert.equal(face.children.filter((c) => !before.includes(c)).length, 1, 'only the title group is new');
  const after = face.children.slice();
  P.update(me); assert.deepEqual(face.children, after, 'not rebuilt again');
  SA.save.update({ settings: { english: false } });
  P.update(me);
  assert.equal(P.title(), 'es'); assert.equal(face.children.length, count);
  P.setTitle(true); assert.equal(P.title(), 'en');
});
