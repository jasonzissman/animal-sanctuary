// AS-0431: the station wardrobe: the armario cabinet (solid, a Use target), the pure SA.wardrobe state, the icon-only view and the turntable.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/vocab.js', 'game/data/avatar-options.js', 'game/avatar.js', 'game/map.js', 'game/peaks.js',
  'game/camera.js', 'game/station.js', 'game/station-board.js', 'game/save.js', 'game/wardrobe.js', 'game/ui/wardrobe-view.js'];

function boot() {
  const events = [], store = new Map();
  const localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  const SA = loadGame(FILES, { SAT: { track: (t, f) => events.push([t, JSON.parse(JSON.stringify(f))]) }, localStorage });
  return { SA, events, store };
}

test('the armario is a solid Use target with source "armario" (the door is not)', () => {
  const { SA } = boot();
  const t = SA.station.armarioTarget(), a = SA.station.spots().find((s) => s.id === 'armario');
  assert.equal(t.kind, 'board'); assert.equal(t.source, 'armario');
  assert.ok(Math.abs(t.x - a.x) < 1e-9 && Math.abs(t.z - a.z) < 1e-9);
  assert.ok(SA.station.boardTargets().includes(t), 'the chooser sees it');
  assert.equal(SA.station.armarioTarget(), t, 'one stable object');
  assert.ok(SA.station.collisionBoxes().some((b) => b.x0 === a.box.x0 && b.x1 === a.box.x1 && b.z0 === a.box.z0 && b.z1 === a.box.z1), 'solid');
  assert.ok(SA.station.boardTargets().every((x) => x.id !== 'station-door'), 'no door target');
  assert.equal(SA.station.canTapBoard({ x: a.stand.x, z: a.stand.z }, t), true);
});

test('rows: every wardrobe category (AS-0432 added styles, shoes, accessory), with the picked options marked', () => {
  const { SA } = boot();
  SA.wardrobe.open();
  const rows = SA.wardrobe.rows();
  assert.deepEqual(Array.from(rows.map((r) => r.id)), ['gender', 'skin', 'hairStyle', 'hairColor', 'topStyle', 'topColor', 'bottomStyle', 'bottomColor', 'shoes', 'accessory']);
  for (const r of rows) assert.equal(r.options.filter((o) => o.picked).length, 1, `${r.id} has exactly one picked option`);
  assert.deepEqual(Array.from(rows[0].options.map((o) => o.id)), ['boy', 'girl']);
  assert.ok(rows[1].options.every((o) => typeof o.hex === 'number'), 'skin swatches have colours');
  for (const id of ['hairStyle', 'topStyle', 'bottomStyle', 'shoes', 'accessory']) assert.ok(rows.find((r) => r.id === id).options.every((o) => o.icon), `${id} buttons carry an icon`);
  assert.deepEqual(Array.from(rows.find((r) => r.id === 'hairStyle').options.map((o) => o.es)), ['pelo corto', 'pelo largo', 'pelo rizado', 'una coleta', 'trenzas', 'pelo rapado']);
});

test('style choices speak their Spanish phrase and a colour then agrees with the new garment (pantalones azules → falda azul)', () => {
  const { SA } = boot();
  SA.wardrobe.open();
  assert.equal(SA.wardrobe.choose('hairStyle', 'curly').es, 'pelo rizado');
  assert.deepEqual(Array.from(SA.wardrobe.choose('bottomStyle', 'skirt').keys), ['avatar:skirt']);
  assert.equal(SA.wardrobe.choose('bottomColor', 'bottomrosa').es, 'falda rosa');
  assert.equal(SA.wardrobe.choose('bottomStyle', 'trousers').es, 'pantalones');
  assert.equal(SA.wardrobe.rows().find((r) => r.id === 'bottomColor').options.find((o) => o.id === 'bottomrojo').es, 'pantalones rojos');
  assert.equal(SA.wardrobe.choose('accessory', 'gafas').es, 'unas gafas');
  assert.equal(SA.wardrobe.choose('shoes', 'botasnegras').es, 'botas negras');
});

test('open tracks wardrobe.open once; choose changes only the draft and says the Spanish phrase; unknown choices change nothing', () => {
  const { SA, events } = boot();
  assert.equal(SA.wardrobe.choose('skin', 'piel5'), null, 'not open yet');
  assert.equal(SA.wardrobe.open(), true);
  assert.equal(SA.wardrobe.open(), false);
  assert.deepEqual(events, [['wardrobe.open', {}]]);
  const changes = [];
  SA.wardrobe.onChange((a) => changes.push(a.topColor));
  const ph = SA.wardrobe.choose('topColor', 'topazul');
  assert.equal(ph.es, 'camisa azul');
  assert.deepEqual(Array.from(ph.keys), ['avatar:camisa', 'adj:azul']);
  assert.equal(SA.wardrobe.draft().topColor, 'topazul');
  assert.equal(SA.wardrobe.saved().topColor, 'toprojo', 'the saved look is untouched until ✓');
  assert.equal(SA.wardrobe.choose('topColor', 'nope'), null);
  assert.equal(SA.wardrobe.choose('nope', 'zaprojas'), null, 'not a wardrobe row');
  assert.equal(SA.wardrobe.choose('shoes', 'topazul'), null, 'an option from another category changes nothing');
  assert.deepEqual(changes, ['topazul']);
  assert.equal(SA.wardrobe.choose('gender', 'girl').es, 'la niña');
});

test('save writes SA.save avatar (it survives a reload), tracks wardrobe.save and closes; cancel keeps the old look', () => {
  const { SA, events, store } = boot();
  SA.wardrobe.open();
  SA.wardrobe.choose('gender', 'girl'); SA.wardrobe.choose('skin', 'piel5'); SA.wardrobe.choose('hairColor', 'hairrubio');
  SA.wardrobe.choose('topColor', 'topverde'); SA.wardrobe.choose('bottomColor', 'bottomrosa');
  SA.wardrobe.choose('hairStyle', 'braids'); SA.wardrobe.choose('topStyle', 'sudadera'); SA.wardrobe.choose('bottomStyle', 'skirt');
  SA.wardrobe.choose('shoes', 'botasmarrones'); SA.wardrobe.choose('accessory', 'sombrero');
  const saved = [], closed = [];
  SA.wardrobe.onSave((a) => saved.push(a)); SA.wardrobe.onClose(() => closed.push(1));
  const out = SA.wardrobe.save();
  assert.equal(out.gender, 'girl');
  assert.equal(SA.wardrobe.isOpen(), false);
  assert.equal(saved.length, 1); assert.equal(closed.length, 1);
  assert.equal(events.at(-1)[0], 'wardrobe.save');
  assert.equal(SA.save.get().avatar.skin, 'piel5');
  SA.save.flush();
  const again = loadGame(FILES, { localStorage: { getItem: (k) => store.get(k) ?? null, setItem() {}, removeItem() {} } });   // "after reload"
  const av = again.save.get().avatar;
  assert.deepEqual([av.gender, av.skin, av.hairColor, av.topColor, av.bottomColor], ['girl', 'piel5', 'hairrubio', 'topverde', 'bottomrosa']);
  assert.deepEqual([av.hairStyle, av.topStyle, av.bottomStyle, av.shoes, av.accessory], ['braids', 'sudadera', 'skirt', 'botasmarrones', 'sombrero'], 'the styles persist too');
  assert.equal(events.at(-1)[1].hairStyle, 'braids');
  assert.equal(SA.wardrobe.save(), null, 'nothing to save while closed');
  SA.wardrobe.open();
  SA.wardrobe.choose('skin', 'piel1');
  assert.equal(SA.wardrobe.cancel(), true);
  assert.equal(SA.save.get().avatar.skin, 'piel5', 'cancelled: the saved skin stays');
  assert.equal(SA.wardrobe.open(), true);
  assert.equal(SA.wardrobe.draft().skin, 'piel5', 'a new opening starts from the saved look');
});

// A tiny DOM: enough for the view to build buttons and click them.
function fakeDoc() {
  const mk = (tag) => {
    const e = { tag, children: [], style: {}, listeners: {}, attrs: {}, _text: '' };
    Object.defineProperty(e, 'textContent', { get() { return e._text; }, set(v) { e._text = v; if (v === '') e.children = []; } });
    e.appendChild = (c) => { e.children.push(c); return c; };
    e.addEventListener = (n, f) => { e.listeners[n] = f; };
    e.setAttribute = (k, v) => { e.attrs[k] = v; };
    return e;
  };
  return { createElement: mk, body: mk('body'), addEventListener() {} };
}
const flat = (e) => [e].concat(...e.children.map(flat));

test('view: icon-only buttons update the draft, speak the vocab keys, ✓ saves and repaints, ✕ leaves without saving', () => {
  const { SA } = boot();
  const spoken = [], toggles = [], repaint = [];
  SA.audio = { say: (k, done) => { spoken.push(k); if (done) done(); } };
  let started = 0;
  SA.render = { createWardrobePreview: () => ({ setLook: (l) => repaint.push(l.skin), start: () => started++, stop: () => started-- }) };
  const doc = fakeDoc();
  const v = SA.wardrobeView.create(doc, { THREE: {}, onToggle: (on) => toggles.push(on), onSave: (a) => repaint.push('saved:' + a.skin) });
  assert.equal(v.isOpen(), false);
  SA.wardrobe.open();
  assert.equal(v.isOpen(), true); assert.equal(started, 1); assert.deepEqual(toggles, [true]);
  const all = flat(v.element), buttons = all.filter((e) => e.tag === 'button');
  assert.equal(buttons.length, 2 + 6 + 6 + 6 + 3 + 8 + 3 + 8 + 5 + 3 + 2, 'a button per option plus ✓ and ✕');
  assert.match(v.element.children[0].style.paddingBottom, /vmin$/, 'AS-0435: layout() sets the panel bottom room on open');
  assert.match(buttons.find((b) => b.attrs['aria-label'] === 'falda').style.cssText, /8\.2vh/, 'AS-0435: buttons shrink with a short screen so ten rows fit about 768x500');
  const falda = buttons.find((b) => b.attrs['aria-label'] === 'falda');
  assert.equal(falda.textContent, '👗', 'a style button shows its icon');
  falda.listeners.click();
  assert.deepEqual(spoken, ['avatar:skirt']); spoken.length = 0;
  assert.equal(buttons.filter((b) => b.attrs['aria-label'] === 'falda azul').length, 1, 'the colour labels follow the new garment');
  const ok = buttons.find((b) => b.textContent === '✓'), no = buttons.find((b) => b.textContent === '✕');
  assert.ok(ok && no);
  const labelled = buttons.filter((b) => b.attrs['aria-label'] === 'piel morena');
  assert.equal(labelled.length, 1, 'every option has its Spanish phrase as its label');
  labelled[0].listeners.click();
  assert.deepEqual(spoken, ['avatar:piel5']);
  assert.equal(repaint.at(-1), 'piel5', 'the turntable repainted live');
  assert.equal(buttons.filter((b) => b.attrs['aria-label'] === 'camisa azul').length, 1, 'a colour is labelled with its garment: camisa azul');
  buttons.find((b) => b.attrs['aria-label'] === 'camisa azul').listeners.click();
  assert.deepEqual(spoken.slice(-2), ['avatar:camisa', 'adj:azul'], 'colour phrases are said noun then adjective');
  ok.listeners.click();
  assert.equal(v.isOpen(), false); assert.equal(started, 0); assert.deepEqual(toggles, [true, false]);
  assert.equal(repaint.at(-1), 'saved:piel5');
  assert.equal(SA.save.get().avatar.skin, 'piel5');
  SA.wardrobe.open(); SA.wardrobe.choose('skin', 'piel1');
  flat(v.element).filter((e) => e.tag === 'button').find((b) => b.textContent === '✕').listeners.click();
  assert.equal(v.isOpen(), false); assert.equal(SA.save.get().avatar.skin, 'piel5');
});

test('view: no DOM or no avatar module is a harmless no-op', () => {
  const { SA } = boot();
  assert.equal(SA.wardrobeView.create(null).element, null);
});

// Stub THREE for the cabinet, the preview and the girl's hair bunches.
function node() {
  return { children: [], visible: true, userData: {}, position: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } }, rotation: { x: 0, y: 0, z: 0 },
    scale: { x: 1, y: 1, z: 1, set(x, y, z) { this.x = x; this.y = y; this.z = z; } }, add(...c) { this.children.push(...c); } };
}
const THREE = {
  Group: function () { return node(); }, Scene: function () { return node(); },
  Mesh: function (g, m) { return Object.assign(node(), { geometry: g, material: m }); },
  BoxGeometry: function (w, h, d) { return { w, h, d }; }, SphereGeometry: function (r) { return { r }; }, CylinderGeometry: function () { return {}; }, TorusGeometry: function () { return {}; },
  MeshLambertMaterial: function (o) { return o; }, MeshPhongMaterial: function (o) { return o; },
  AmbientLight: function () { return node(); }, DirectionalLight: function () { return node(); },
  PerspectiveCamera: function () { return Object.assign(node(), { lookAt() {}, updateProjectionMatrix() {} }); },
};

test('render: the cabinet fills the armario footprint, carries an invisible tap volume; the preview turns and repaints', () => {
  const { SA } = boot();
  SA.render = {};
  const sandbox = loadGame(FILES.concat(['game/render/avatar.js', 'game/render/station-wardrobe.js', 'game/render/wardrobe-preview.js']));
  const W = sandbox.render.createStationWardrobe(THREE), a = sandbox.station.spots().find((s) => s.id === 'armario');
  const pick = W.group.children.find((c) => c.userData.stationBoardPick);
  assert.ok(pick && pick.visible === false, 'an invisible enlarged tap volume');
  assert.ok(pick.geometry.w > a.w && pick.geometry.d > a.d, 'bigger than the cabinet');
  assert.ok(W.group.children.length > 6);

  const canvas = { clientWidth: 300, clientHeight: 400 };
  const R = function () { return { setPixelRatio() {}, setSize() {}, render() { R.frames++; }, dispose() {} }; };
  R.frames = 0;
  const g = Object.assign({}, THREE, { WebGLRenderer: R });
  const preview = sandbox.render.createWardrobePreview(g, canvas);
  assert.ok(preview);
  preview.setLook({ gender: 'girl', skin: 'piel1' });
  preview.stop();
  preview.dispose();
  assert.equal(sandbox.render.createWardrobePreview({ ...THREE, WebGLRenderer: function () { throw new Error('no webgl'); } }, canvas), null, 'no WebGL: no preview, no crash');
});

test('render: the preview repaints the styles when the look changes', () => {
  const sandbox = loadGame(FILES.concat(['game/render/avatar-styles.js', 'game/render/avatar.js']));
  const a = sandbox.render.createAvatar(THREE, { gender: 'girl' });
  a.setLook(sandbox.avatar.apply(sandbox.avatar.defaults(), 'hairStyle', 'braids'));
  assert.ok(a.group.children[0].children.length > 5);
});
