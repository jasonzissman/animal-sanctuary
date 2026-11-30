// AS-0598: the wardrobe's picture buttons: the pure option -> thumbnail mapping and cache keys, the cached renderer (stub THREE) and the view wiring.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const BASE = ['game/sa.js', 'game/data-registry.js', 'game/data/vocab.js', 'game/data/avatar-options.js', 'game/avatar.js', 'game/avatar-thumbs.js'];
const VIEW = BASE.concat(['game/save.js', 'game/wardrobe.js', 'game/ui/wardrobe-view.js']);

test('spec: a thumbnail row maps (row, option, draft) to the look to render, its framing and a key', () => {
  const SA = loadGame(BASE);
  const d = SA.avatar.defaults();
  const s = SA.avatarThumbs.spec('hairStyle', 'braids', d);
  assert.equal(s.look.hairStyle, 'braids');
  assert.equal(s.look.topColor, d.topColor, 'the rest of the draft (its colours) is kept');
  assert.equal(s.frame, 'head');
  assert.deepEqual(['hairStyle', 'topStyle', 'bottomStyle', 'shoes', 'accessory'].map((r) => SA.avatarThumbs.spec(r, SA.avatar.options(r)[1].id, d).frame), ['head', 'torso', 'legs', 'feet', 'head']);
  assert.equal(d.hairStyle, 'short', 'the draft is not mutated');
  for (const f of Object.values(SA.avatarThumbs.FRAMES)) assert.ok(f.y > 0 && f.h > 0);
});

test('spec: unknown rows, colour rows and unknown options give null', () => {
  const SA = loadGame(BASE);
  const d = SA.avatar.defaults();
  assert.equal(SA.avatarThumbs.spec('skin', 'piel2', d), null);
  assert.equal(SA.avatarThumbs.spec('topColor', 'topazul', d), null);
  assert.equal(SA.avatarThumbs.spec('hairStyle', 'nope', d), null);
  assert.equal(SA.avatarThumbs.spec('hairStyle', 'skirt', d), null, 'an option of another row');
  assert.equal(SA.avatarThumbs.spec('hairStyle', 'long', null).look.hairStyle, 'long', 'a missing draft means the default look');
});

test('keys: every option has its own key, and a colour only changes the keys of the rows it shows in', () => {
  const SA = loadGame(BASE);
  const T = SA.avatarThumbs, d = SA.avatar.defaults();
  const keys = T.ROWS.flatMap((r) => SA.avatar.options(r).map((o) => T.spec(r, o.id, d).key));
  assert.equal(new Set(keys).size, keys.length);
  const keyOf = (draft, row) => SA.avatar.options(row).map((o) => T.spec(row, o.id, draft).key).join(';');
  const red = SA.avatar.apply(d, 'bottomColor', 'bottomrojo');
  assert.notEqual(keyOf(red, 'bottomStyle'), keyOf(d, 'bottomStyle'), 'a new bottom colour redraws the bottoms');
  assert.notEqual(keyOf(red, 'shoes'), keyOf(d, 'shoes'), 'and the shoes (the legs show)');
  for (const r of ['hairStyle', 'topStyle', 'accessory']) assert.equal(keyOf(red, r), keyOf(d, r), `${r} keeps its pictures`);
  const blue = SA.avatar.apply(d, 'topColor', 'topazul');
  assert.notEqual(keyOf(blue, 'topStyle'), keyOf(d, 'topStyle'));
  assert.equal(keyOf(blue, 'bottomStyle'), keyOf(d, 'bottomStyle'));
  assert.equal(keyOf(blue, 'shoes'), keyOf(d, 'shoes'));
  const rubio = SA.avatar.apply(d, 'hairColor', 'hairrubio');
  assert.notEqual(keyOf(rubio, 'hairStyle'), keyOf(d, 'hairStyle'));
  assert.notEqual(keyOf(rubio, 'accessory'), keyOf(d, 'accessory'));
  assert.equal(keyOf(rubio, 'topStyle'), keyOf(d, 'topStyle'));
  assert.notEqual(keyOf(SA.avatar.apply(d, 'gender', 'girl'), 'topStyle'), keyOf(d, 'topStyle'), 'a girl wears it differently');
  assert.notEqual(keyOf(SA.avatar.apply(d, 'skin', 'piel5'), 'shoes'), keyOf(d, 'shoes'));
});

test('affectedRows names the rows to redraw when a category changes', () => {
  const T = loadGame(BASE).avatarThumbs;
  assert.deepEqual(Array.from(T.affectedRows('bottomColor')), ['bottomStyle', 'shoes']);
  assert.deepEqual(Array.from(T.affectedRows('topColor')), ['hairStyle', 'topStyle', 'accessory']);
  assert.deepEqual(Array.from(T.affectedRows('shoes')), ['shoes']);
  assert.deepEqual(Array.from(T.affectedRows('gender')), Array.from(T.ROWS));
  assert.deepEqual(Array.from(T.affectedRows('nope')), []);
});

test('createCache stores by key', () => {
  const c = loadGame(BASE).avatarThumbs.createCache();
  assert.equal(c.get('a'), null); assert.equal(c.has('a'), false);
  c.set('a', 'x'); c.set('a', 'y'); c.set('toString', 'z');
  assert.equal(c.get('a'), 'y'); assert.equal(c.size(), 2); assert.equal(c.get('constructor'), null);
  c.clear(); assert.equal(c.size(), 0);
});

// ---- renderer (stub THREE) ----
function node() {
  return { children: [], visible: true, userData: {}, position: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } }, rotation: { x: 0, y: 0, z: 0 },
    scale: { x: 1, y: 1, z: 1, set(x, y, z) { this.x = x; this.y = y; this.z = z; } }, add(...c) { this.children.push(...c); } };
}
function stubTHREE(stats) {
  return {
    Group: function () { return node(); }, Scene: function () { return node(); }, Mesh: function (g, m) { return Object.assign(node(), { geometry: g, material: m }); },
    BoxGeometry: function () { return {}; }, SphereGeometry: function () { return {}; }, CylinderGeometry: function () { return {}; }, TorusGeometry: function () { return {}; },
    MeshLambertMaterial: function (o) { return o; }, AmbientLight: function () { return node(); }, DirectionalLight: function () { return node(); },
    PerspectiveCamera: function () { return Object.assign(node(), { lookAt(x, y) { stats.lookY = y; }, updateProjectionMatrix() {} }); },
    WebGLRenderer: function () { return { setPixelRatio() {}, setSize() {}, setClearColor() {}, render() { stats.renders++; }, dispose() { stats.disposed = true; } }; }
  };
}
const fakeCanvasDoc = (stats) => ({ createElement: () => ({ toDataURL: () => 'data:image/png;base64,' + (++stats.shots) }) });
const RENDER = BASE.concat(['game/render/avatar-styles.js', 'game/render/avatar.js', 'game/render/avatar-thumbs.js']);

test('render: draws each option once, reuses the cached picture, frames by row, and draws again for a new colour', () => {
  const SA = loadGame(RENDER), stats = { renders: 0, shots: 0 };
  const th = SA.render.createAvatarThumbs(stubTHREE(stats), fakeCanvasDoc(stats), 64);
  const d = SA.avatar.defaults();
  const a = th.get(SA.avatarThumbs.spec('hairStyle', 'braids', d));
  assert.match(a, /^data:image\/png/);
  assert.equal(stats.lookY, SA.avatarThumbs.FRAMES.head.y);
  assert.equal(th.get(SA.avatarThumbs.spec('hairStyle', 'braids', d)), a);
  assert.equal(stats.renders, 1, 'the second ask is a cache hit: no render');
  th.get(SA.avatarThumbs.spec('shoes', 'botasnegras', d));
  assert.equal(stats.lookY, SA.avatarThumbs.FRAMES.feet.y);
  assert.equal(stats.renders, 2);
  const other = th.get(SA.avatarThumbs.spec('hairStyle', 'braids', SA.avatar.apply(d, 'hairColor', 'hairrubio')));
  assert.notEqual(other, a); assert.equal(stats.renders, 3, 'a new hair colour: only then a redraw');
  assert.equal(th.get(null), null);
  th.dispose(); assert.equal(stats.disposed, true);
});

test('render: no THREE, no canvas or no WebGL gives null, and a failing render gives null instead of throwing', () => {
  const SA = loadGame(RENDER), stats = { renders: 0, shots: 0 };
  assert.equal(SA.render.createAvatarThumbs(null, fakeCanvasDoc(stats)), null);
  assert.equal(SA.render.createAvatarThumbs(stubTHREE(stats), null), null);
  const noGl = stubTHREE(stats); noGl.WebGLRenderer = function () { throw new Error('no webgl'); };
  assert.equal(SA.render.createAvatarThumbs(noGl, fakeCanvasDoc(stats)), null);
  const bad = stubTHREE(stats); bad.WebGLRenderer = function () { return { setPixelRatio() {}, setSize() {}, render() { throw new Error('lost'); } }; };
  const th = SA.render.createAvatarThumbs(bad, fakeCanvasDoc(stats));
  assert.equal(th.get(SA.avatarThumbs.spec('topStyle', 'sudadera', SA.avatar.defaults())), null);
});

// ---- the view ----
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

test('view: style buttons show their rendered picture; a colour change redraws only the affected rows; no emoji for ponytail/braids', () => {
  const SA = loadGame(VIEW);
  const calls = [];
  SA.render = { createAvatarThumbs: () => ({ get: (spec) => { calls.push(spec.key); return 'data:image/png;base64,' + spec.key.replace(/\W/g, '_'); } }) };
  const v = SA.wardrobeView.create(fakeDoc(), { THREE: {} });
  SA.wardrobe.open();
  const btn = (label) => flat(v.element).find((b) => b.tag === 'button' && b.attrs['aria-label'] === label);
  const styled = ['pelo corto', 'una coleta', 'trenzas', 'camisa', 'camiseta', 'sudadera', 'pantalones cortos', 'falda', 'zapatillas blancas', 'botas negras', 'nada', 'un sombrero', 'unas gafas'];
  for (const l of styled) {
    assert.match(btn(l).style.backgroundImage, /^url\(data:image\/png/, `${l} shows a picture`);
    assert.equal(btn(l).textContent, '', `${l} shows no emoji`);
  }
  assert.equal(calls.length, 6 + 3 + 3 + 5 + 3, 'one picture per option on opening');
  assert.equal(btn('el niño').textContent, '👦', 'gender keeps its icon');
  assert.equal(btn('piel morena').style.backgroundImage, undefined, 'a colour swatch is only a colour');
  const text = flat(v.element).map((e) => e.textContent).join('');
  assert.ok(!text.includes('🐴') && !text.includes('🪢'));
  const before = btn('falda').style.backgroundImage;
  calls.length = 0;
  btn('pantalones cortos rojos').listeners.click();   // a bottom colour: the bottoms' and shoes' keys change, the other rows' keys (so their pictures) stay
  assert.notEqual(btn('falda').style.backgroundImage, before, 'the skirt picture is redrawn in the new colour');
  assert.equal(calls.length, 6 + 3 + 3 + 5 + 3, 'the view asks for every picture again; the renderer cache decides what to draw');
  const changed = new Set(calls.filter((k) => /^(bottomStyle|shoes):/.test(k) && k.includes('bottomrojo')));
  assert.equal(changed.size, 3 + 5, 'only bottoms and shoes carry the new colour');
  assert.ok(!calls.some((k) => /^(hairStyle|topStyle|accessory):/.test(k) && k.includes('bottomrojo')));
});

test('view: without the thumbnail renderer the emoji icons stay (never throws), and none is a pony or a knot', () => {
  const SA = loadGame(VIEW);
  SA.render = { createAvatarThumbs: () => { throw new Error('no webgl'); } };
  const v = SA.wardrobeView.create(fakeDoc(), { THREE: {} });
  SA.wardrobe.open();
  const b = flat(v.element).find((e) => e.attrs && e.attrs['aria-label'] === 'falda');
  assert.equal(b.textContent, '👗');
  for (const o of SA.avatar.options('hairStyle')) assert.ok(o.icon && o.icon !== '🐴' && o.icon !== '🪢');
});
