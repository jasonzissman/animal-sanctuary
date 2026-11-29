import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

// AS-0386: the scientist points at the Mis amigos board once, right after the 3rd rescue (saved flag), and the friend's name floats over it.
const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js', 'game/data/vocab.js',
  'game/save.js', 'game/map.js', 'game/follow-unstick.js', 'game/follow.js', 'game/sleep.js', 'game/data/names.js', 'game/names.js', 'game/data/badges.js', 'game/badges.js',
  'game/rescue-log.js', 'game/friend.js', 'game/render/instances.js', 'game/render/name-labels.js'];
const DT = 1 / 30;

function fakeStorage(initial = {}) {
  const m = new Map(Object.entries(initial));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), _m: m };
}
function setup(storage = fakeStorage(), extra = {}) {
  const calls = [];
  const SA = loadGame(FILES, { localStorage: storage, SAT: { track: (t, f) => calls.push(['track', t, f]) }, setTimeout: (fn) => { fn(); return 1; }, clearTimeout() {}, ...extra });
  SA.save.load();
  SA.audio = { sfx: () => {}, say: (k) => calls.push(['say', k]) };
  return { SA, calls, storage };
}
const rescue = (SA, ...ids) => ids.forEach((animalId, i) => SA.rescueLog.record({ animalId, need: 'thorn', biome: 'bosque', night: false, date: '2026-11-0' + (i + 1) }));
const said = (calls) => calls.filter((c) => c[0] === 'say' && c[1] === 'phrase:eligeamigo').length;

test('the pointer is spoken once, right after the 3rd rescue, and never again', () => {
  const { SA, calls, storage } = setup();
  rescue(SA, 'conejo', 'tortuga');
  assert.equal(said(calls), 0, 'not before the third rescue');
  assert.equal(SA.save.get().friendOffered, undefined);
  rescue(SA, 'conejo');
  assert.equal(said(calls), 1);
  assert.equal(SA.save.get().friendOffered, true);
  rescue(SA, 'tortuga', 'conejo');
  assert.equal(said(calls), 1, 'later rescues stay quiet');
  assert.equal(SA.friend.offerOnce(), false);
  assert.equal(calls.filter((c) => c[1] === 'friend.offered').length, 1);
  assert.equal(SA.friend.POINT.key, 'phrase:eligeamigo');
  SA.save.flush();
  const again = setup(storage);                              // a reload keeps the flag
  assert.equal(again.SA.save.get().friendOffered, true);
  assert.equal(again.SA.friend.offerOnce(), false);
  assert.equal(said(again.calls), 0);
});

test('the pointer waits a moment, and a failing voice never breaks the rescue', () => {
  const timers = [];
  const { SA, calls } = setup(fakeStorage(), { setTimeout: (fn, ms) => { timers.push([fn, ms]); return 1; } });
  SA.audio = { say: () => { throw new Error('no voice'); } };
  rescue(SA, 'conejo', 'tortuga', 'pato');
  const offer = timers.filter((t) => t[1] === 1200);          // (the save also debounces its writes with a timer)
  assert.equal(offer.length, 1);
  assert.doesNotThrow(() => offer[0][0]());
  assert.equal(SA.save.get().friendOffered, true);
  assert.equal(said(calls), 0);
});

test('with a choice already made nothing is said, but the flag is still set', () => {
  const { SA, calls } = setup();
  rescue(SA, 'conejo', 'tortuga');
  SA.save.update({ friend: { none: true } });
  rescue(SA, 'pato');
  assert.equal(SA.save.get().friendOffered, true);
  assert.equal(said(calls), 0);
});

test('save: old saves load without the flag; only a real true is kept', () => {
  const a = setup(fakeStorage({ santuario_save_v1: JSON.stringify({ version: 5, stars: 2 }) }));
  assert.equal(a.SA.save.get().stars, 2);
  assert.equal(a.SA.save.get().friendOffered, undefined);
  const ver = a.SA.save.get().version;
  const b = setup(fakeStorage({ santuario_save_v1: JSON.stringify({ version: ver, friendOffered: 'yes' }) }));
  assert.equal(b.SA.save.get().friendOffered, undefined);
  const c = setup(fakeStorage({ santuario_save_v1: JSON.stringify({ version: ver, friendOffered: true }) }));
  assert.equal(c.SA.save.get().friendOffered, true);
});

function stubThree() {
  class Vec { constructor() { this.x = 0; this.y = 0; this.z = 0; } set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } }
  class Obj {
    constructor() { this.children = []; this.visible = true; this.position = new Vec(); this.scale = new Vec(); this.userData = {}; this.name = ''; }
    add(...o) { o.forEach((c) => this.children.push(c)); }
  }
  return { Group: Obj, Sprite: class extends Obj { constructor(m) { super(); this.material = m; } },
    SpriteMaterial: class { constructor(o) { Object.assign(this, o); } }, CanvasTexture: class {} };
}
const flatDoc = { createElement: () => ({ getContext: () => new Proxy({}, { get: () => () => {}, set: () => true }) }) };

test('the friend\'s name floats over the friend, follows a rename, and hides when far or not drawn', () => {
  const { SA } = setup();
  rescue(SA, 'conejo', 'conejo', 'tortuga');
  SA.names.give('conejo#2', 'luna', 'valiente');
  assert.equal(SA.friend.choose('conejo#2'), true);
  const p = { x: 0, z: 0, heading: 0, lift: 0 };
  SA.friend.step(DT, p, []);
  const v = SA.friend.view();
  const THREE = stubThree();
  const scene = new THREE.Group(), animals = new THREE.Group(), fgroup = new THREE.Group();
  fgroup.userData.top = 1.5;
  const labels = SA.render.createNameLabels(THREE, { scene, animals, friend: fgroup, doc: flatDoc });
  labels.update(0.1, p);
  assert.equal(labels.count(), 1);
  const s = labels.group.children[0];
  assert.equal(s.visible, true);
  assert.equal(s.position.x, v.x);
  assert.equal(s.position.z, v.z);
  assert.ok(s.position.y > 1.5, 'above the friend\'s head');
  const first = s.material.map;
  SA.names.give('conejo#2', 'coco', 'rapido');             // renamed: the same sprite gets the new text
  labels.update(0.1, p);
  assert.equal(labels.group.children.length, 1);
  assert.notEqual(s.material.map, first);
  labels.update(0.1, { x: v.x + 100, z: v.z });             // far away
  assert.equal(labels.count(), 0);
  assert.equal(s.visible, false);
  fgroup.visible = false;                                   // not drawn (no view to label)
  labels.update(0.1, p);
  assert.equal(labels.count(), 0);
});

test('an unnamed friend shows no label', () => {
  const { SA } = setup();
  rescue(SA, 'conejo', 'tortuga', 'pato');
  SA.friend.choose('conejo');
  const p = { x: 0, z: 0, heading: 0, lift: 0 };
  SA.friend.step(DT, p, []);
  const THREE = stubThree();
  const labels = SA.render.createNameLabels(THREE, { scene: new THREE.Group(), animals: new THREE.Group(), friend: new THREE.Group(), doc: flatDoc });
  labels.update(0.1, p);
  assert.equal(labels.count(), 0);
});
