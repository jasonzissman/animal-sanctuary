import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js', 'game/data/vocab.js',
  'game/data/foods.js', 'game/data/items.js', 'game/save.js', 'game/inventory.js', 'game/picking.js', 'game/photo.js', 'game/photo-frame.js',
  'game/photo-shutter.js', 'game/ui/viewfinder.js'];

function el() {
  const e = { style: {}, children: [], attrs: {}, textContent: '' };
  e.appendChild = (c) => { e.children.push(c); return c; };
  e.setAttribute = (k, v) => { e.attrs[k] = v; };
  return e;
}
function fakeDoc() {
  const made = [];
  return { made, doc: { createElement: () => { const e = el(); made.push(e); return e; }, body: { appendChild() {} } } };
}
function setup() {
  const SA = loadGame(FILES);
  SA.save.reset();
  const said = [];
  SA.audio = { say: (k) => said.push(k) };
  SA.hudPlace = { viewport: () => ({ width: 1000, height: 600 }) };
  const { doc, made } = fakeDoc();
  const vf = SA.viewfinder.create(doc);
  return { SA, vf, said, made };
}

test('frameRect: centred, sized from FRAME_FRACTION', () => {
  const { SA } = setup();
  const r = SA.viewfinder.frameRect({ width: 1000, height: 600 });
  assert.equal(SA.photo.FRAME_FRACTION, 0.7);
  const plain = (o) => JSON.parse(JSON.stringify(o));   // the vm realm's objects have another prototype
  assert.deepEqual(plain(r), { left: 150, top: 90, width: 700, height: 420 });
  assert.deepEqual(plain(SA.viewfinder.frameRect({ width: 1000, height: 600 }, 0.5)), { left: 250, top: 150, width: 500, height: 300 });
  assert.deepEqual(plain(SA.viewfinder.frameRect(null)), { left: 0, top: 0, width: 0, height: 0 });
});

test('cueFor: only a far verdict gets a short icon cue', () => {
  const { SA } = setup();
  const c = SA.viewfinder.cueFor('far');
  assert.ok(c.icon && c.arrow);
  assert.ok(c.es.split(/\s+/).length <= 6);
  assert.ok(SA.vocab.get(c.key), 'the spoken line is a vocab key');
  assert.equal(SA.viewfinder.cueFor('hit'), null);
  assert.equal(SA.viewfinder.cueFor('none'), null);
  assert.equal(SA.viewfinder.cueFor(undefined), null);
});

test('fade: full, then eases to 0', () => {
  const { SA } = setup();
  assert.equal(SA.viewfinder.fade(1.5), 1);
  assert.equal(SA.viewfinder.fade(0.25), 0.5);
  assert.equal(SA.viewfinder.fade(0), 0);
  assert.equal(SA.viewfinder.fade(NaN), 0);
});

test('the frame shows only while la cámara is equipped, sized from the viewport', () => {
  const { SA, vf } = setup();
  vf.update(0.016);
  assert.equal(vf.element.style.display, 'none');
  SA.inventory.equip('camara');
  vf.update(0.016);
  assert.equal(vf.element.style.display, 'block');
  assert.equal(vf.element.style.width, '700px');
  assert.equal(vf.element.style.height, '420px');
  assert.equal(vf.element.style.left, '150px');
  assert.equal(vf.element.children.length, 4, 'four corner brackets');
  assert.equal(vf.element.textContent, '', 'no text');
  SA.inventory.equip('cepillo');
  vf.update(0.016);
  assert.equal(vf.element.style.display, 'none');
});

test('a far verdict shows the cue, speaks it once, and it fades by itself', () => {
  const { SA, vf, said } = setup();
  SA.inventory.equip('camara');
  vf.update(0.016);
  vf.cue('hit');
  assert.equal(vf.cueElement.style.display, 'none');
  assert.equal(said.length, 0);
  vf.cue('far');
  assert.equal(vf.cueElement.style.display, 'flex');
  assert.equal(said.join(), 'phrase:mascerca');
  vf.cue('far');                                   // a second tap right away: no repeated speech
  assert.equal(said.length, 1);
  vf.update(1.0);
  assert.equal(vf.cueElement.style.display, 'flex');
  vf.update(0.6);                                  // in the fade-out
  assert.ok(Number(vf.cueElement.style.opacity) < 1);
  vf.update(0.5);
  assert.equal(vf.cueElement.style.display, 'none');
  vf.cue('far');                                   // later it is spoken again
  assert.equal(said.length, 2);
});

test('switching the camera away hides the cue too, and a missing DOM is a no-op', () => {
  const { SA, vf } = setup();
  SA.inventory.equip('camara');
  vf.update(0.016);
  vf.cue('far');
  SA.inventory.equip('cepillo');
  vf.update(0.016);
  assert.equal(vf.element.style.display, 'none');
  vf.update(0.016);
  assert.equal(vf.cueElement.style.display, 'none');
  const none = SA.viewfinder.create(null);
  none.update(1); none.cue('far');
  assert.equal(none.element, null);
});
