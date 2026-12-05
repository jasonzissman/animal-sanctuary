// AS-0684: first-play goal: a visible guide to the station board until a mission starts (SA.guide fresh mode, path markers, ground-arrow view).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadGame } from './helpers/vm.js';

const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/vocab.js', 'game/guide.js'];
const load = () => loadGame(FILES);
const player = { x: 0, z: 0 };
const needs = [{ animalId: 'conejo', instanceId: 'conejo#1', x: 30, z: 0 }, { animalId: 'pato', x: 10, z: 5 }];
const input = (o = {}) => ({ player, needs, busy: false, done: 0, ...o });
const fresh = (o = {}) => input({ needs: [], board: true, fresh: true, boardTarget: { x: 40, z: 0 }, ...o });
const mk = () => ({ position: { set() {} }, scale: { set() {} }, rotation: {}, children: [], visible: true, userData: {}, add(c) { this.children.push(c); } });

test('a fresh save keeps the board guide (with a path to the board) past the first minute until a mission starts', () => {
  const SA = load(), g = SA.guide.create({ track: () => {} });
  const r = g.update(0.1, fresh());
  assert.deepEqual([r.active, r.board, r.fresh, r.speak], [true, true, true, true]);
  assert.deepEqual({ ...r.path }, { x: 40, z: 0, role: 'scientist' });
  const late = g.update(SA.guide.FIRST_S + 60, fresh());
  assert.deepEqual([late.active, late.fresh, late.speak], [true, true, false], 'still on, but the phrase is not repeated');
  assert.equal(late.path.role, 'scientist');
  assert.equal(g.update(0.1, fresh({ busy: true })).active, false, 'a mission or card is open: no guide');
  assert.equal(g.update(0.1, fresh({ board: false })).active, false, 'a mission started: the guide is gone');
});

test('a saved player (not fresh) still gets the old timed window only', () => {
  const SA = load(), g = SA.guide.create({ track: () => {} });
  g.update(0.1, fresh({ fresh: false }));
  const r = g.update(SA.guide.FIRST_S + 5, fresh({ fresh: false }));
  assert.deepEqual([r.active, r.fresh, r.path], [false, false, null]);
});

test('after the window a fresh player is pointed at the board, not a far animal', () => {
  const SA = load(), g = SA.guide.create({ track: () => {} });
  g.update(SA.guide.FIRST_S + 5, fresh({ needs }));
  const r = g.update(0.1, fresh({ needs }));
  assert.equal(r.board, true);
  assert.equal(r.target, null);
});

test('a fresh player with an animal in need gets a path to it; the start card\'s phrase is not spoken twice', () => {
  const SA = load(), g = SA.guide.create({ track: () => {} });
  const r = g.update(0.1, input({ fresh: true }));
  assert.deepEqual([r.fresh, r.path.role, r.path.x], [true, 'help', 10]);
  const g2 = SA.guide.create({ track: () => {} });
  const b = g2.update(0.1, fresh({ said: SA.guide.BOARD_KEY }));
  assert.deepEqual([b.active, b.board, b.speak], [true, true, false], 'the start card already said it');
  const g3 = SA.guide.create({ track: () => {} });
  g3.update(0.1, fresh({ said: SA.guide.BOARD_KEY }));
  const next = g3.update(0.1, fresh({ done: 1, fresh: false, said: SA.guide.BOARD_KEY }));
  assert.equal(next.speak, true, 'after a finished round the phrase is offered again');
});

test('path markers run from the kid toward the target, pulse, and stop near it', () => {
  const SA = load(), p = { x: 0, z: 0 };
  const m = SA.guide.path(p, { x: 40, z: 0 }, 0.3);
  assert.ok(m.length >= 4 && m.length <= SA.guide.MAX_MARKERS);
  m.forEach((k, i) => {
    assert.ok(Math.abs(k.z) < 1e-9 && Math.abs(k.x - (i + 1) * SA.guide.STEP) < 1e-9, 'evenly spaced on the line');
    assert.ok(k.alpha >= 0.3 && k.alpha <= 1 && k.scale >= 0.85 && k.scale <= 1.15);
  });
  assert.ok(Math.abs(m[0].yaw - Math.atan2(-40, 0)) < 1e-9, 'faces +x');
  const later = SA.guide.path(p, { x: 40, z: 0 }, 0.9);
  assert.notEqual(m.map((k) => k.alpha).join(), later.map((k) => k.alpha).join(), 'the wave moves');
  assert.ok(m[m.length - 1].x <= 40 - 2, 'never on the board itself');
  assert.equal(SA.guide.path(p, { x: 3, z: 1 }, 0).length, 0, 'near: the board glow takes over');
  assert.equal(SA.guide.path(p, null, 0).length, 0);
  assert.equal(SA.guide.path({ x: NaN, z: 0 }, { x: 40, z: 0 }, 0).length, 0);
});

test('the ground-arrow view draws the markers on a stub THREE and hides with none', () => {
  const SA = loadGame(['game/sa.js', 'game/render/guide-path.js']);
  const THREE = {
    Group: function () { Object.assign(this, mk()); },
    Mesh: function (g, m) { Object.assign(this, mk(), { material: m }); },
    Shape: function () { this.moveTo = this.lineTo = () => {}; },
    ShapeGeometry: function () {}, DoubleSide: 2,
    MeshBasicMaterial: function (o) { Object.assign(this, o); },
  };
  const scene = { added: [], add(x) { this.added.push(x); } };
  const v = SA.render.createGuidePath(THREE, { scene });
  assert.equal(scene.added.length, 1);
  assert.equal(v.mesh.visible, false);
  v.update([{ x: 1, z: 2, yaw: 0.5, alpha: 0.8, scale: 1 }, { x: 2, z: 2, yaw: 0.5, alpha: 2, scale: 1 }]);
  assert.equal(v.mesh.visible, true);
  assert.deepEqual(v.mesh.children.map((h) => h.visible).slice(0, 3), [true, true, false]);
  assert.equal(v.mesh.children[1].children[0].material.opacity, 1, 'alpha is clamped');
  v.update([]);
  assert.equal(v.mesh.visible, false);
});

test('the ground-arrow view is loaded by index.html and the manifest', () => {
  const html = fs.readFileSync('index.html', 'utf8'), man = fs.readFileSync('game/manifest.js', 'utf8');
  assert.ok(html.includes('game/render/guide-path.js') && man.includes("'game/render/guide-path.js'"));
});
