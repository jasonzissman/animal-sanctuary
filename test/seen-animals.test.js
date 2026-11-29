// AS-0440: the station's "Animales vistos 🐾" poster: the pure seen model, the Use target, the list view and the poster mesh.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js', 'game/data/vocab.js', 'game/map.js', 'game/peaks.js',
  'game/station.js', 'game/station-board.js', 'game/save.js', 'game/album.js', 'game/photo-poster.js', 'game/seen-animals.js', 'game/ui/seen-view.js'];

const plain = (o) => JSON.parse(JSON.stringify(o));
const boot = (extra = []) => { const SA = loadGame(FILES.concat(extra)); SA.save.reset(); return SA; };
const real = (SA) => SA.data.all('animals').filter((a) => !a.story && !a.easterEgg);

test('model: nothing seen yet = all silhouettes, 0 / total, empty', () => {
  const SA = boot();
  const m = SA.seenAnimals.model();
  assert.equal(m.seen, 0); assert.equal(m.total, real(SA).length); assert.equal(m.count, `0 / ${m.total}`); assert.equal(m.empty, true);
  assert.equal(m.icon, '🐾'); assert.equal(m.title.es, 'Animales vistos'); assert.equal(m.say, 'Animales vistos');
  assert.ok(m.entries.length === m.total && m.entries.every((e) => !e.seen && e.silhouette && e.es === '?' && e.key === null && e.icon), 'no names for unseen ones');
});

test('model: seen from the album, old photos, proofs and rescues (incl. census animals); seen first, then silhouettes, data order; names with articles', () => {
  const SA = boot();
  const ids = real(SA).map((a) => a.id);
  const [a, b, c, d, e] = [ids[1], ids[3], ids[5], ids[7], ids[9]];
  SA.save.update({ album: { [a]: { date: '2026-11-20', pics: [] } }, photos: { [b]: 2, [ids[2]]: 0 },
    proofs: [{ id: 'p1', kind: 'rescue', animalId: c, celebrated: true }, { id: 'p2', kind: 'mission', missionId: 'm1', celebrated: false }],
    rescues: [{ kind: 'census', mission: 'm7', animal: d, key: 'k' }, { animalId: e, need: 'thorn' }, { kind: 'reunion', animal: 'cerdito' }] });
  const m = SA.seenAnimals.model();
  assert.equal(m.seen, 5); assert.equal(m.count, `5 / ${m.total}`); assert.equal(m.empty, false);
  assert.deepEqual(plain(m.entries.slice(0, 5).map((x) => x.id)), [a, b, c, d, e], 'seen ones first, in data order');
  assert.ok(m.entries.slice(0, 5).every((x) => x.seen && x.key === 'animal:' + x.id));
  assert.ok(m.entries.slice(5).every((x) => !x.seen && x.silhouette));
  assert.deepEqual(plain(m.entries.slice(5).map((x) => x.id)), plain(ids.filter((i) => ![a, b, c, d, e].includes(i))), 'unseen ones in data order');
  const first = m.entries[0];
  assert.equal(first.es, SA.vocab.get('animal:' + a).es);
  assert.match(first.es, /^(el|la|los|las) /, 'a Spanish article');
  assert.equal(SA.seenAnimals.model({ max: 3 }).entries.length, 3);
});

test('model: unknown ids, story animals and junk are ignored; easter eggs show once seen but are not counted', () => {
  const SA = boot();
  const egg = SA.data.all('animals').find((x) => x.easterEgg);
  const story = SA.data.all('animals').find((x) => x.story);
  SA.save.update({ album: { nope: { date: '2026-11-20', pics: [] } }, rescues: [{ animal: story && story.id, kind: 'x' }, null, 'bad'], proofs: [null, { animalId: 5 }] });
  assert.equal(SA.seenAnimals.model().seen, 0);
  assert.equal(SA.seenAnimals.model().entries.some((x) => x.id === 'nope' || (egg && x.id === egg.id)), false, 'an unseen egg stays hidden');
  if (egg) {
    SA.save.update({ album: { [egg.id]: { date: '2026-11-20', pics: [] } } });
    const m = SA.seenAnimals.model();
    assert.equal(m.entries[0].id, egg.id); assert.equal(m.seen, 0, 'not counted'); assert.equal(m.empty, false);
  }
  const fixture = { animals: [{ id: 'x', icon: '🦊', name: { es: 'el zorro' } }, { id: 'y', icon: '🐸', name: { es: 'la rana' } }], save: { album: { y: {} } } };
  const f = SA.seenAnimals.model(fixture);
  assert.deepEqual(plain(f.entries.map((x) => [x.id, x.seen, x.es])), [['y', true, 'la rana'], ['x', false, '?']]);
  assert.equal(f.count, '1 / 2');
  assert.deepEqual(plain(SA.seenAnimals.ids({ album: null, photos: 'x', proofs: 'no', rescues: {} })), {});
});

test('the poster is a Use target on the second free poster spot, in the chooser', () => {
  const SA = boot();
  const t = SA.station.vistosTarget(), spot = SA.station.vistosSpot();
  assert.deepEqual([t.id, t.kind, t.source], ['station-vistos', 'board', 'vistos']);
  assert.equal(spot.id, SA.station.posterSpots()[1].id); assert.notEqual(spot.id, SA.station.fotosSpot().id);
  assert.deepEqual([t.x, t.y, t.z], [spot.x, spot.y, spot.z]);
  assert.equal(t.reach, SA.station.BOARD_REACH);
  assert.equal(SA.station.vistosTarget(), t, 'one stable object');
  assert.ok(SA.station.boardTargets().includes(t));
  assert.equal(SA.station.canTapBoard({ x: spot.x + spot.facing.x * 2, z: spot.z + spot.facing.z * 2 }, t), true);
});

test('watcher / inside delegate to the photo poster helpers', () => {
  const SA = boot();
  const L = SA.station.layout(), w = SA.seenAnimals.watcher();
  assert.equal(SA.seenAnimals.inside({ x: L.cx, z: L.cz }, L), true);
  assert.deepEqual([true, true, false, true].map((v) => w.update(v)), [true, false, false, true]);
  const bare = loadGame(['game/sa.js', 'game/data-registry.js', 'game/seen-animals.js']);
  assert.equal(bare.seenAnimals.inside({ x: 0, z: 0 }, {}), false); assert.equal(bare.seenAnimals.watcher().update(true), false);
  assert.equal(bare.seenAnimals.model().total, 0, 'no data, no save: an empty model, never a throw');
});

const mk = (tag) => {
  const n = { tag, style: {}, children: [], attrs: {}, listeners: {}, textContent: '', appendChild(c) { n.children.push(c); return c; },
    removeChild(c) { n.children.splice(n.children.indexOf(c), 1); }, setAttribute(k, v) { n.attrs[k] = v; }, addEventListener(ev, f) { n.listeners[ev] = f; } };
  Object.defineProperty(n, 'firstChild', { get: () => n.children[0] || null });
  return n;
};
const walk = (n, f) => { f(n); n.children.forEach((c) => walk(c, f)); };

test('view: opens the seen list with the count, seen cells say their name, silhouettes only wobble, ✕ closes', () => {
  const SA = boot();
  assert.equal(SA.seenView.open(), false, 'nothing created yet');
  assert.equal(SA.seenView.create(null).isOpen(), false, 'no DOM: a no-op');
  const first = real(SA)[0];
  SA.save.update({ album: { [first.id]: { date: '2026-11-20', pics: [] } } });
  const said = [], toggles = [];
  SA.audio = { say: (k) => said.push(k) };
  const doc = { createElement: mk, body: mk('body') };
  const v = SA.seenView.create(doc, { onToggle: (on) => toggles.push(on) });
  assert.equal(SA.seenView.current(), v); assert.equal(v.isOpen(), false);
  assert.equal(SA.seenView.open(), true); assert.equal(v.isOpen(), true); assert.deepEqual(toggles, [true]);
  assert.equal(v.element.style.display, 'flex');
  const texts = []; walk(v.element, (n) => { if (n.textContent) texts.push(n.textContent); });
  assert.ok(texts.some((t) => t === `🐾 Animales vistos 1 / ${real(SA).length}`), 'title with the N / total count');
  assert.ok(texts.includes(SA.vocab.get('animal:' + first.id).es), 'the seen animal with its article');
  assert.equal(texts.filter((t) => t === '?').length, real(SA).length - 1, 'the rest are silhouettes');
  const grid = v.element.children[1], cells = grid.children;
  cells[0].listeners.click(); assert.deepEqual(said, ['animal:' + first.id]);
  cells[1].listeners.click(); assert.equal(said.length, 1, 'a silhouette keeps its name secret');
  assert.equal(cells[1].attrs['aria-label'], '?');
  v.open();   // already open: rebuilt, not toggled
  assert.equal(v.isOpen(), true);
  const closeBtn = v.element.children[0].children[1]; closeBtn.listeners.click();
  assert.equal(v.isOpen(), false); assert.deepEqual(toggles, [true, false]); assert.equal(v.element.style.display, 'none');
  v.toggle(); assert.equal(v.isOpen(), true); v.close(); assert.equal(v.isOpen(), false);
  v.element.listeners.pointerdown({ stopPropagation() { said.push('stopped'); } }); assert.equal(said.at(-1), 'stopped');
});

function node() {
  return { children: [], visible: true, userData: {}, position: { set(x, y, z) { Object.assign(this, { x, y, z }); } }, rotation: { x: 0, y: 0, z: 0 }, scale: { set() {} }, add(...c) { this.children.push(...c); } };
}
const THREE = {
  Group: function () { return node(); }, Mesh: function (g, m) { return Object.assign(node(), { geometry: g, material: m }); },
  BoxGeometry: function (w, h, d) { return { w, h, d }; }, PlaneGeometry: function (w, h) { return { w, h }; }, CylinderGeometry: function () { return {}; },
  MeshPhongMaterial: function (o) { return o; }, MeshBasicMaterial: function (o) { return Object.assign({}, o); },
  Texture: function (c) { return { image: c }; },
};

test('render: the poster has paper, title, paw and an invisible tap volume; the canvas shows icons, names, silhouettes and the count; it redraws on coming back', () => {
  const SA = boot(['game/poster-layout.js', 'game/render/block-text.js', 'game/render/station-vistos.js']);
  const first = real(SA)[0];
  SA.save.update({ album: { [first.id]: { date: '2026-11-20', pics: [] } } });
  const calls = [];
  const ctx = { clearRect() { calls.push(['clear']); }, fillText(t) { calls.push(['text', t]); }, drawImage() { calls.push(['image']); } };
  const tmpCtx = { fillText() {}, fillRect() {} };
  const canvases = [];
  const doc = { createElement: () => { const c = { width: 0, height: 0, getContext: () => (canvases.length <= 2 ? ctx : tmpCtx) }; canvases.push(c); return c; } };   // the grid and the count canvases, then the silhouette scratch ones
  const P = SA.render.createStationVistos(THREE, { doc }), spot = SA.station.vistosSpot(), lay = SA.posterLayout.forPoster('vistos', false);
  assert.deepEqual([P.group.position.x, P.group.position.z], [spot.x, spot.z]);
  assert.ok(Math.abs((P.group.position.y - lay.H / 2 - 0.04) - (spot.y - spot.height / 2)) < 1e-9, 'the sheet\'s bottom edge sits on the spot\'s bottom edge');
  assert.ok(Math.abs(P.group.rotation.y - Math.atan2(-spot.facing.x, -spot.facing.z)) < 1e-9);
  const face = P.group.children[0], pick = face.children.find((c) => c.userData.stationBoardPick);
  assert.ok(pick && pick.visible === false && pick.geometry.w > spot.width, 'an enlarged invisible tap volume');
  assert.ok(face.children.length >= 7, 'card, paper, tapes, block letters, paw, preview, tap volume');
  const preview = face.children.find((c) => c.geometry && c.geometry.w === lay.parts.preview.w);
  assert.ok(preview.material.map, 'a canvas texture on the preview plane');
  const L = SA.station.layout(), inRoom = { x: L.cx, z: L.cz }, out = { x: L.cx, z: L.cz - L.halfD - 4 };
  P.update(inRoom);
  const texts = calls.filter((c) => c[0] === 'text').map((c) => c[1]);
  assert.ok(texts.includes(first.icon) && texts.includes(SA.vocab.get('animal:' + first.id).es), 'the seen animal: icon and name');
  assert.ok(texts.includes(`1 / ${real(SA).length}`), 'the count');
  assert.equal(calls.filter((c) => c[0] === 'image').length, 7, 'seven silhouettes of the eight cells');
  const n = calls.length;
  P.update(inRoom); P.update(inRoom); assert.equal(calls.length, n, 'not again while staying inside');
  P.update(out); P.update(inRoom); assert.equal(calls.length, 2 * n, 'redrawn on coming back');
  P.draw(null); P.draw({ entries: [], count: '0 / 0' });   // junk never throws
  // No document: a plain poster with a blank preview, never an error.
  const bare = SA.render.createStationVistos(THREE, { doc: null });
  bare.update(inRoom); bare.refresh();
  assert.ok(!bare.group.children[0].children.find((c) => c.geometry && c.geometry.w === lay.parts.preview.w).material.map);
});
