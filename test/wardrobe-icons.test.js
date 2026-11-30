// AS-0599: the wardrobe's drawn row labels (SA.wardrobeIcons): every row has a topic icon, no 🎩 / 💇 emoji, and the view wires them in.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadGame } from './helpers/vm.js';

const BASE = ['game/sa.js', 'game/data-registry.js', 'game/data/vocab.js', 'game/data/avatar-options.js', 'game/avatar.js', 'game/save.js', 'game/wardrobe.js',
  'game/ui/wardrobe-icons.js', 'game/ui/wardrobe-view.js'];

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

test('icons: every wardrobe row has a non-empty drawn SVG, and an unknown row has none', () => {
  const SA = loadGame(BASE);
  SA.wardrobe.open();
  const rows = SA.wardrobe.rows();
  assert.equal(rows.length, 10);
  for (const r of rows) {
    const s = SA.wardrobeIcons.svg(r.id);
    assert.match(s, /^<svg [^>]*viewBox="0 0 48 48"/, `${r.id} has an icon`);
    assert.ok(s.length > 200 && /<(path|circle|ellipse)/.test(s), `${r.id} icon draws shapes`);
    assert.ok(!/<text|<image|href=|http:\/\/(?!www\.w3\.org)/.test(s), `${r.id} icon is shapes only, no text, image or network`);
  }
  assert.equal(SA.wardrobeIcons.svg('nope'), '');
  assert.notEqual(SA.wardrobeIcons.svg('hairStyle'), SA.wardrobeIcons.svg('accessory'));
  assert.equal(SA.wardrobeIcons.svg('hairColor'), SA.wardrobeIcons.svg('topColor'), 'the colour rows share the paint palette');
});

test('icons: element() makes an aria-hidden div with an SVG data-URL picture, sized like the old emoji', () => {
  const SA = loadGame(BASE);
  const e = SA.wardrobeIcons.element(fakeDoc(), 'accessory');
  assert.match(e.style.backgroundImage, /^url\("data:image\/svg\+xml,%3Csvg/);
  assert.equal(e.attrs['aria-hidden'], 'true');
  assert.match(e.style.cssText, /clamp\(1\.6rem,6vmin,2\.8rem\)/);
});

test('view: each row is labelled by its drawn icon, and no 🎩 or 💇 is left in the wardrobe', () => {
  const SA = loadGame(BASE);
  const v = SA.wardrobeView.create(fakeDoc(), {});
  SA.wardrobe.open();
  const icons = flat(v.element).filter((e) => e.attrs && e.attrs['data-row-icon']);
  assert.deepEqual([...icons.map((e) => e.attrs['data-row-icon'])], [...SA.wardrobe.rows().map((r) => r.id)], 'one icon per row, in row order');
  for (const e of icons) assert.ok(e.style.backgroundImage, `${e.attrs['data-row-icon']} shows a picture`);
  const text = flat(v.element).map((e) => e.textContent).join('');
  assert.ok(!text.includes('🎩') && !text.includes('💇'));
  for (const f of ['game/ui/wardrobe-view.js', 'game/ui/wardrobe-icons.js', 'game/data/avatar-options.js']) {
    const src = fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
    assert.ok(!src.includes('🎩') && !src.includes('💇'), `${f} has no top-hat or haircut emoji`);
  }
});

test('index.html loads wardrobe-icons.js before wardrobe-view.js', () => {
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const a = html.indexOf('game/ui/wardrobe-icons.js'), b = html.indexOf('game/ui/wardrobe-view.js');
  assert.ok(a > 0 && b > a);
});
