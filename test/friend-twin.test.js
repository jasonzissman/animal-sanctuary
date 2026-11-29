// AS-0507: the herd twin of the animal friend is not drawn while the friend follows, and comes back when it is dismissed.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadGame } from './helpers/vm.js';

const SA = loadGame(['game/sa.js', 'game/render/instances.js', 'game/render/friend-twin.js']);
const T = SA.render.friendTwin;

function herd(...names) { return { children: names.map((n) => ({ name: n, visible: true, userData: { animalId: n.split('#')[0] } })) }; }
function setup(names, cur) {
  const animals = herd(...names), friend = { visible: true }, thing = { cur, current() { return this.cur; } };
  const twin = T.create({ animals, friend, thing });
  return { animals, friend, thing, twin, vis: (n) => animals.children.find((g) => g.name === n).visible };
}

test('select: only an exact instance id of a drawn friend matches', () => {
  const ids = ['conejo#1', 'conejo#2', 'zorro#1'];
  assert.equal(T.select({ id: 'conejo#2' }, true, ids), 'conejo#2');
  assert.equal(T.select({ id: 'conejo#2' }, false, ids), null);
  assert.equal(T.select(null, true, ids), null);
  assert.equal(T.select({ id: 'conejo' }, true, ids), null);   // a bare species id has no known twin
  assert.equal(T.select({ id: 'lobo#1' }, true, ids), null);
  assert.equal(T.select({ id: 'conejo#2' }, true, null), null);
});

test('the twin is hidden while the friend follows and visible again when none is chosen', () => {
  const s = setup(['conejo#1', 'conejo#2', 'zorro#1'], { id: 'conejo#2', animalId: 'conejo' });
  s.twin.update();
  assert.equal(s.vis('conejo#2'), false);
  assert.equal(s.vis('conejo#1'), true);   // the rest of the herd stays
  assert.equal(s.vis('zorro#1'), true);
  assert.equal(s.twin.hidden(), 'conejo#2');
  s.twin.update();
  assert.equal(s.vis('conejo#2'), false);
  s.thing.cur = null;   // Mis amigos: none
  s.twin.update();
  assert.equal(s.vis('conejo#2'), true);
  assert.equal(s.twin.hidden(), null);
});

test('switching friend restores the old twin and hides the new one; an undrawn friend hides nothing', () => {
  const s = setup(['conejo#1', 'zorro#1'], { id: 'conejo#1', animalId: 'conejo' });
  s.twin.update();
  s.thing.cur = { id: 'zorro#1', animalId: 'zorro' };
  s.twin.update();
  assert.equal(s.vis('conejo#1'), true);
  assert.equal(s.vis('zorro#1'), false);
  s.friend.visible = false;   // the friend is not drawn (no player): no gap in the herd
  s.twin.update();
  assert.equal(s.vis('zorro#1'), true);
});

test('a group that was already hidden (a locked easter egg) is never made visible', () => {
  const s = setup(['rey#1'], { id: 'rey#1', animalId: 'rey' });
  s.animals.children[0].visible = false;
  s.twin.update();
  s.thing.cur = null;
  s.twin.update();
  assert.equal(s.vis('rey#1'), false);
});

test('no THREE/DOM in the module; the page, manifest and scene load and call it', () => {
  const src = fs.readFileSync('game/render/friend-twin.js', 'utf8');
  assert.ok(!/THREE|document\./.test(src.replace(/\/\*[\s\S]*?\*\//, '')));
  const html = fs.readFileSync('index.html', 'utf8'), man = fs.readFileSync('game/manifest.js', 'utf8'), scene = fs.readFileSync('game/render/scene.js', 'utf8');
  for (const txt of [html, man]) assert.ok(txt.indexOf('render/friend.js') < txt.indexOf('render/friend-twin.js'));
  assert.match(scene, /friendTwin\.update\(\)/);
});
