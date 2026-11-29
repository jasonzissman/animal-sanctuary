// AS-0449: the habitat placement ghost ahead of the avatar and E / Enter building (pure logic in node:vm; the THREE ghost is stubbed).
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadGame } from './helpers/vm.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const LOGIC = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js',
  'game/data/vocab.js', 'game/map.js', 'game/save.js', 'game/picking.js', 'game/data/props.js', 'game/habitat.js', 'game/habitat-front.js',
  'game/sandbox.js', 'game/space-target.js', 'game/space-use.js'];

function setup(stars = 10) {
  const SA = loadGame(LOGIC);
  SA.save.reset();
  SA.save.update({ stars });
  return SA;
}

// First grid cell in `biome` where the prop is allowed (or only unaffordable).
function spot(SA, propId, biome) {
  const G = SA.habitat.GRID;
  for (let x = -38; x <= 38; x += G) {
    for (let z = -22; z <= 22; z += G) {
      if (SA.map.biomeAt(x) !== biome) continue;
      const c = SA.habitat.check(propId, x, z);
      if (c.ok || c.reason === 'stars') return { x, z };
    }
  }
  throw new Error('no spot');
}

// A player standing DIST south of `s`, facing +z (heading 0), so the ghost lands exactly on `s`.
const facing = (SA, s) => ({ x: s.x, z: s.z - SA.habitatFront.DIST, heading: 0 });

function rig(SA, hand = { id: 'arbol' }) {
  const log = [], sfx = [];
  const box = SA.sandbox.create({
    scene: { add: (r) => log.push(['add', r.id]), remove: (id) => log.push(['remove', id]) },
    view: { setStars() {}, toast: (m) => log.push(['toast', m]) },
    audio: { say: (k) => log.push(['say', k]), sfx: (n) => sfx.push(n) },
    armed: () => hand.id,
  });
  return { box, log, sfx, hand };
}

test('anchor: DIST metres ahead of the heading (heading 0 faces +z), null for a bad player', () => {
  const SA = setup();
  const D = SA.habitatFront.DIST;
  const near = (a, b) => Math.abs(a - b) < 1e-9;
  let a = SA.habitatFront.anchor({ x: 1, z: 2, heading: 0 });
  assert.ok(near(a.x, 1) && near(a.z, 2 + D));
  a = SA.habitatFront.anchor({ x: 1, z: 2, heading: Math.PI / 2 });
  assert.ok(near(a.x, 1 + D) && near(a.z, 2));
  a = SA.habitatFront.anchor({ x: 0, z: 0, heading: Math.PI });
  assert.ok(near(a.x, 0) && near(a.z, -D));
  a = SA.habitatFront.anchor({ x: 3, z: 4 });
  assert.ok(near(a.x, 3) && near(a.z, 4 + D), 'no heading counts as 0');
  assert.equal(SA.habitatFront.anchor(null), null);
  assert.equal(SA.habitatFront.anchor({ x: NaN, z: 0 }), null);
});

test('ahead: the snapped ghost spot with green/red validity; null when unarmed or up a tree', () => {
  const SA = setup();
  const s = spot(SA, 'arbol', 'selva');
  const p = facing(SA, s);
  const a = SA.habitatFront.ahead('arbol', p);
  assert.deepEqual([a.x, a.z, a.valid, a.placedId], [s.x, s.z, true, null]);
  assert.equal(SA.habitatFront.ahead(null, p), null, 'unarmed: no ghost');
  assert.equal(SA.habitatFront.ahead('arbol', { ...p, climb: { y: 3 } }), null, 'up a tree: no ghost');
  assert.equal(SA.habitatFront.ahead('arbol', null), null);
  const off = SA.habitatFront.ahead('arbol', { x: 9999, z: 0, heading: 0 });
  assert.equal(off.valid, false, 'out of bounds: red');
  SA.save.update({ stars: 0 });
  const poor = SA.habitatFront.ahead('arbol', p);
  assert.deepEqual([poor.valid, poor.reason], [false, 'stars'], 'not enough stars: red with the star reason');
});

test('hoverHolds: a mouse hover keeps the ghost under the pointer for a moment only', () => {
  const SA = setup();
  const H = SA.habitatFront.HOVER_HOLD;
  assert.equal(SA.habitatFront.hoverHolds(1000, 1000), true);
  assert.equal(SA.habitatFront.hoverHolds(1000 + H - 1, 1000), true);
  assert.equal(SA.habitatFront.hoverHolds(1000 + H, 1000), false);
  assert.equal(SA.habitatFront.hoverHolds(1000, -1e9), false, 'never hovered');
  assert.equal(SA.habitatFront.hoverHolds(1000, 2000), false);
});

test('useAhead places the armed item at the ghost spot with the usual cost, speech and toast', () => {
  const SA = setup(5);
  const { box, log } = rig(SA);
  const s = spot(SA, 'arbol', 'selva');
  const res = box.useAhead(facing(SA, s));
  assert.equal(res.status, 'placed');
  const rec = SA.habitat.list()[0];
  assert.deepEqual([rec.prop, rec.x, rec.z], ['arbol', s.x, s.z]);
  assert.deepEqual(log.filter((l) => l[0] !== 'toast' || l[1] === '🌳 el árbol').map((l) => l.join(':')), ['add:p1', 'say:prop:arbol', 'toast:🌳 el árbol']);
  assert.equal(SA.save.get().stars, 5 - SA.data.get('props', 'arbol').cost);
});

test('useAhead keeps the gentle refusals: not enough stars and "aquí no"; nothing is placed or charged', () => {
  const SA = setup(0);
  const { box, log, sfx } = rig(SA);
  const s = spot(SA, 'arbol', 'selva');
  assert.equal(box.useAhead(facing(SA, s)).reason, 'stars');
  assert.ok(log.some((l) => l[0] === 'toast' && l[1] === '⭐ Necesitas más'));
  SA.save.update({ stars: 10 });
  const r = box.useAhead({ x: 9999, z: 0, heading: 0 });
  assert.equal(r.status === 'placed', false);
  assert.ok(log.some((l) => l[0] === 'toast' && l[1] === '🙈 Aquí no'));
  assert.ok(sfx.every((n) => n === 'boing'));
  assert.equal(SA.habitat.list().length, 0);
  assert.equal(SA.save.get().stars, 10);
});

test('useAhead on a placed prop of the armed kind removes it and refunds; another kind is left alone', () => {
  const SA = setup(10);
  const { box, log, hand } = rig(SA);
  const s = spot(SA, 'arbol', 'selva');
  const p = facing(SA, s);
  assert.equal(box.useAhead(p).status, 'placed');
  const after = SA.save.get().stars;
  assert.equal(box.ahead(p).placedId, 'p1', 'the ghost knows the spot is taken by the same kind');
  const res = box.useAhead(p);
  assert.equal(res.status, 'removed');
  assert.equal(SA.habitat.list().length, 0);
  assert.equal(SA.save.get().stars, after + SA.data.get('props', 'arbol').cost);
  assert.ok(log.some((l) => l[0] === 'remove' && l[1] === 'p1'));
  assert.equal(box.useAhead(p).status, 'placed');
  hand.id = 'flores';
  assert.equal(box.ahead(p).placedId, null, 'a different armed kind does not see it as its own');
  assert.equal(box.useAhead(p).status === 'removed', false);
  assert.equal(SA.habitat.list().length, 1);
});

test('useAhead and ahead do nothing when nothing is armed', () => {
  const SA = setup();
  const { box, hand } = rig(SA);
  hand.id = null;
  assert.equal(box.ahead({ x: 0, z: 0, heading: 0 }), null);
  assert.equal(box.useAhead({ x: 0, z: 0, heading: 0 }), null);
  assert.equal(SA.habitat.list().length, 0);
});

test('spaceUse: with a habitat item armed E / Enter builds ahead; unarmed it is left alone; boards and npcs still win', () => {
  const SA = setup(10);
  const { box, hand } = rig(SA, { id: null });
  const s = spot(SA, 'arbol', 'selva');
  let player = facing(SA, s), keydown = null;
  const opened = [];
  const root = { addEventListener: (t, f) => { if (t === 'keydown') keydown = f; } };
  const use = SA.spaceUse.create({ getPlayer: () => player, trees: () => [], boards: () => [{ x: 500, z: 500 }], root,
    openBoard: (b) => { opened.push(b); return true; } });
  const key = (k, extra = {}) => { let prevented = false; keydown({ key: k, preventDefault: () => { prevented = true; }, ...extra }); return prevented; };
  use.setHabitat({ active: box.active, useAhead: box.useAhead });
  assert.equal(key('e'), false, 'unarmed: no target, the key is left alone');
  assert.equal(use.use(), false);
  hand.id = 'arbol';
  assert.equal(key('Enter', { repeat: true }), true, 'armed: the key is taken (a held key does not repeat the build)');
  assert.equal(SA.habitat.list().length, 0);
  assert.equal(key('E'), true);
  assert.equal(SA.habitat.list().length, 1, 'E placed the tree at the ghost spot');
  assert.equal(key('Enter'), true);
  assert.equal(SA.habitat.list().length, 0, 'Enter on the same spot removed it again');
  assert.equal(key('e', { ctrlKey: true }), false, 'modified keys are never use keys');
  player = { ...player, climb: { y: 2 } };
  assert.equal(use.use(), false, 'up a tree it does not build');
  assert.equal(use.canBuild(), false, 'AS-0452: up a tree the touch Use button has nothing to build');
  player = { ...player, climb: null };
  use.update();
  assert.equal(use.canBuild(), true, 'AS-0452: armed on the ground the touch Use button can build');
  hand.id = null;
  assert.equal(use.canBuild(), false, 'AS-0452: disarmed, it cannot');
  hand.id = 'arbol';
  player = { ...player, climb: { y: 2 } };
  const near = { x: 5, z: 5, heading: 0 };
  player = near;
  const withBoard = SA.spaceUse.create({ getPlayer: () => player, boards: () => [{ x: 5, z: 6 }], root: {}, openBoard: (b) => { opened.push(b); return true; } });
  withBoard.setHabitat({ active: box.active, useAhead: box.useAhead });
  assert.equal(withBoard.use(), true);
  assert.equal(opened.length, 1, 'a board in reach is opened, not built on');
  assert.equal(SA.habitat.list().length, 0);
});

test('render: props.frontGhost shows the ghost ahead of the avatar while armed, hides when unarmed, yields to a recent hover', () => {
  const ctx = vm.createContext({ console });
  ctx.window = ctx;
  for (const f of ['game/vendor/three.min.js', ...LOGIC.slice(0, -2), 'game/render/props.js', 'game/render/prop-ghost.js']) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  }
  const { SA, THREE } = ctx;
  SA.save.reset();
  SA.save.update({ stars: 10 });
  const handlers = {};
  const canvas = { addEventListener: (t, f) => { handlers[t] = f; }, getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }) };
  const props = SA.render.createProps(THREE, { canvas, camera: new THREE.PerspectiveCamera() });
  const hand = { id: null };
  props.bind({ active: () => !!hand.id, selected: () => hand.id, onGround() {}, onPropTap() {} });
  const s = spot(SA, 'arbol', 'selva');
  const p = facing(SA, s);
  props.frontGhost(p);
  assert.equal(props.ghostVisible(), false, 'unarmed: hidden');
  hand.id = 'arbol';
  props.frontGhost(p);
  assert.equal(props.ghostVisible(), true, 'armed: the ghost shows ahead');
  const tile = props.ghostGroup.children[0];
  assert.deepEqual([tile.position.x, tile.position.z], [s.x, s.z]);
  hand.id = null;
  props.frontGhost(p);
  assert.equal(props.ghostVisible(), false, 'put away: hidden again');
  hand.id = 'arbol';
  handlers.pointermove({ pointerId: 1, clientX: 50, clientY: 50, pointerType: 'mouse' });
  props.hideGhost();
  props.frontGhost(p);
  assert.equal(props.ghostVisible(), false, 'a fresh mouse hover owns the ghost, so the per-frame anchor stays out');
});
