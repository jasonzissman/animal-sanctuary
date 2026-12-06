import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadShipped } from './helpers/vm.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOGIC = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js',
  'game/data/vocab.js', 'game/map.js', 'game/save.js', 'game/picking.js', 'game/data/props.js', 'game/habitat.js', 'game/sandbox.js',
  'game/ui/sandbox-view.js'];

function setup(stars = 10) {
  const SA = loadShipped(LOGIC);
  SA.save.reset();
  SA.save.update({ stars });
  return SA;
}

// The middle of the map as grid cells (stepping by GRID): about a third of the width and 60% of the depth, BOUNDS-relative.
function centreCells(SA) {
  const G = SA.habitat.GRID, B = SA.map.BOUNDS, xs = [], zs = [];
  for (let x = Math.ceil(B.minX * 0.34 / G) * G; x <= B.maxX * 0.34; x += G) xs.push(x);
  for (let z = Math.ceil(B.minZ * 0.6 / G) * G; z <= B.maxZ * 0.6; z += G) zs.push(z);
  return { xs, zs };
}

// First grid cell (stepping by GRID) inside `biome` where the prop is allowed.
function spot(SA, propId, biome, skip = 0) {
  const { xs, zs } = centreCells(SA);
  let n = 0;
  for (const x of xs) {
    for (const z of zs) {
      if (SA.map.biomeAt(x) !== biome) continue;
      const c = SA.habitat.check(propId, x, z);
      if (c.ok || c.reason === 'stars' || c.reason === 'full') { if (n++ === skip) return { x, z }; }
    }
  }
  throw new Error('no spot');
}

test('props data: six sandbox props plus the hollow-tree mission prop, with Spanish article names, costs, builders, biomes and vocab entries', () => {
  const SA = setup();
  const props = SA.data.all('props');
  assert.deepEqual([...props.map((p) => p.id)].sort(), ['arbol', 'arbolhueco', 'charca', 'flores', 'puente', 'sombrilla']);
  assert.equal(SA.data.get('props', 'ro' + 'ca'), null, 'no placeable rock (AS-0450)');
  assert.deepEqual([...props.filter((p) => p.mission).map((p) => p.id)], ['arbolhueco'], 'only the hollow tree is a mission prop (never in the tray)');
  assert.equal(SA.data.get('props', 'arbol').name.es, 'el árbol');
  for (const p of props) {
    assert.ok(p.cost >= 1 && p.builder && p.biomes.length);
    assert.equal(SA.vocab.get('prop:' + p.id).es, p.name.es);
  }
});

test('props validation rejects bad data with a clear error', () => {
  const SA = setup();
  const good = SA.data.get('props', 'flores');
  const bad = (patch, field) => assert.throws(() => SA.data.register('props', [{ ...good, id: 'x' + Math.random().toString(36).slice(2).replace(/[0-9]/g, 'q'), ...patch }]), new RegExp(field));
  bad({ cost: 0 }, 'cost');
  bad({ cost: 1.5 }, 'cost');
  bad({ name: { es: 'flor', en: 'flower' } }, 'name.es');
  bad({ biomes: ['luna'] }, 'biomes\\[0\\]');
  bad({ where: 'sky' }, 'where');
  bad({ builder: '' }, 'builder');
  bad({ icon: '' }, 'icon');
});

test('check: snaps to the grid and reports stars, biome, terrain, bounds, occupied and unknown', () => {
  const SA = setup(10);
  const s = spot(SA, 'flores', 'bosque');
  assert.equal(SA.habitat.snap(s.x + 0.4), s.x);
  const c = SA.habitat.check('flores', s.x + 0.4, s.z - 0.3);
  assert.deepEqual([c.ok, c.x, c.z], [true, s.x, s.z]);
  assert.equal(SA.habitat.check('nope', s.x, s.z).reason, 'unknown');
  assert.equal(SA.habitat.check('flores', SA.map.BOUNDS.minX - 20, 0).reason, 'bounds');
  assert.equal(SA.habitat.check('flores', NaN, 0).reason, 'bounds');
  // the river centre is water: land props cannot go there, a bridge can
  const wet = { x: SA.map.riverX(0), z: 0 };
  assert.equal(SA.habitat.check('flores', wet.x, wet.z).reason, 'terrain');
  assert.equal(SA.habitat.check('puente', wet.x, wet.z).ok, true);
  // the bridge is bosque-only, and needs water
  const sel = spot(SA, 'flores', 'selva');
  assert.equal(SA.habitat.check('puente', sel.x, sel.z).reason, 'biome');
  assert.equal(SA.habitat.check('puente', s.x, s.z).reason, 'terrain');
  SA.save.update({ stars: 0 });
  assert.equal(SA.habitat.check('flores', s.x, s.z).reason, 'stars');
});

test('place spends stars, saves the record, and refuses an occupied cell', () => {
  const SA = setup(5);
  const s = spot(SA, 'arbol', 'selva');
  const r = SA.habitat.place('arbol', s.x, s.z);
  assert.equal(r.status, 'placed');
  assert.equal(r.stars, 3);
  assert.deepEqual({ ...r.prop }, { id: 'p1', prop: 'arbol', x: s.x, z: s.z });
  assert.equal(SA.save.get().stars, 3);
  assert.equal(SA.save.get().placedProps.length, 1);
  assert.deepEqual({ ...SA.habitat.place('flores', s.x + 0.2, s.z) }, { status: 'rejected', reason: 'occupied' });
  assert.equal(SA.save.get().stars, 3, 'a rejected placement costs nothing');
});

test('cannot place when unaffordable; exactly affordable works and leaves 0', () => {
  const SA = setup(2);
  const s = spot(SA, 'charca', 'bosque');
  assert.equal(SA.habitat.place('charca', s.x, s.z).reason, 'stars');
  assert.equal(SA.habitat.place('arbol', s.x, s.z).status, 'placed');
  assert.equal(SA.save.get().stars, 0);
  assert.equal(SA.habitat.list().length, 1);
});

test('remove refunds the stars; a second removal is "missing"; ids stay unique', () => {
  const SA = setup(5);
  const a = spot(SA, 'arbol', 'bosque', 0), b = spot(SA, 'arbol', 'bosque', 1);
  SA.habitat.place('arbol', a.x, a.z);
  SA.habitat.place('flores', b.x, b.z);
  const r = SA.habitat.remove('p2');
  assert.deepEqual([r.status, r.refund, r.stars], ['removed', 1, 3]);
  assert.equal(SA.habitat.remove('p2').status, 'missing');
  assert.equal(SA.habitat.place('flores', b.x, b.z).prop.id, 'p2');
  SA.habitat.remove('p1');
  assert.equal(SA.habitat.place('flores', a.x, a.z).prop.id, 'p3');
});

test('placed props persist across a reload of the save (and survive a corrupt entry)', () => {
  const store = {};
  const localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
  const a = loadShipped(LOGIC, { localStorage });
  a.save.reset();
  a.save.update({ stars: 3 });
  const s = spot(a, 'arbol', 'selva');
  assert.equal(a.habitat.place('arbol', s.x, s.z).status, 'placed');
  a.save.flush();
  const b = loadShipped(LOGIC, { localStorage });
  b.save.load();
  assert.deepEqual(JSON.parse(JSON.stringify(b.habitat.list().map((r) => [r.prop, r.x, r.z]))), [['arbol', s.x, s.z]]);
  assert.equal(b.save.get().stars, 1);
  b.save.update({ placedProps: [...b.save.get().placedProps, { id: 'bad', prop: 'dragon', x: 0, z: 0 }, null, { id: 'p9' }] });
  assert.equal(b.habitat.list().length, 1, 'invalid entries are skipped');
});

test('limits the number of props', () => {
  const SA = setup(1000);
  const rec = [];
  for (let i = 0; i < SA.habitat.MAX_PROPS; i++) rec.push({ id: 'p' + (i + 1), prop: 'flores', x: -2000 - i, z: 0 });
  SA.save.update({ placedProps: rec });
  const s = spot(SA, 'flores', 'bosque');
  assert.equal(SA.habitat.check('flores', s.x, s.z).reason, 'full');
});

test('rayToGround finds the terrain point under a camera ray', () => {
  const SA = setup();
  const target = { x: 10, z: -4 };
  const y = SA.map.groundHeight(target.x, target.z);
  const origin = { x: 10, y: 30, z: 20 };
  const len = Math.hypot(target.x - origin.x, y - origin.y, target.z - origin.z);
  const dir = { x: (target.x - origin.x) / len, y: (y - origin.y) / len, z: (target.z - origin.z) / len };
  const hit = SA.habitat.rayToGround(origin, dir);
  assert.ok(Math.hypot(hit.x - target.x, hit.z - target.z) < 0.05);
  assert.equal(SA.habitat.rayToGround(origin, { x: 0, y: 1, z: 0 }), null);
  assert.equal(SA.habitat.rayToGround(null, dir), null);
});

// AS-0448: the controller is driven by the armed hotbar item, so the tests arm it through `hand.id` (the same shape as SA.hotbar.armedProp).
function controller(SA, scene = {}) {
  const log = [];
  const spoken = [];
  const sfx = [];
  const hand = { id: null };
  const box = SA.sandbox.create({
    scene: { add: (r) => log.push(['add', r.id]), remove: (id) => log.push(['remove', id]), ...scene },
    view: { setStars: (n) => log.push(['stars', n]), toast: (m) => log.push(['toast', m]) },
    audio: { say: (k) => spoken.push(k), sfx: (n) => sfx.push(n) },
    armed: () => hand.id,
  });
  return { box, log, spoken, sfx, hand };
}

test('sandbox: with nothing armed (or a non-habitat item) every tap is ignored', () => {
  const SA = setup();
  const { box, log, hand } = controller(SA);
  assert.equal(box.active(), false);
  assert.equal(box.onGround({ x: 0, z: 0 }), null);
  assert.equal(box.onPropTap('p1'), null);
  hand.id = 'dragon';
  assert.equal(box.active(), false, 'unknown prop ids are never armed');
  assert.equal(box.onGround({ x: 0, z: 0 }), null);
  assert.deepEqual(log, []);
  assert.equal(typeof box.toggle, 'undefined', 'no sandbox mode any more');
  assert.equal(typeof box.select, 'undefined');
});

test('sandbox: the real hotbar arms it (SA.hotbar.armedProp is the default) and a ground tap places and says the Spanish name', () => {
  const SA = loadShipped([...LOGIC, 'game/inventory.js', 'game/data/foods.js', 'game/data/items.js', 'game/hotbar.js']);
  SA.save.reset();
  SA.save.update({ stars: 5 });
  const log = [], spoken = [];
  const box = SA.sandbox.create({ scene: { add: (r) => log.push(r.id), remove() {} }, view: { toast() {} }, audio: { say: (k) => spoken.push(k), sfx() {} } });
  const s = spot(SA, 'arbol', 'selva');
  assert.equal(box.active(), false);
  assert.equal(box.onGround(s), null, 'hands empty: nothing happens');
  SA.hotbar.pressKey('1');
  assert.equal(box.onGround(s), null, 'the camera in hand: nothing happens');
  SA.hotbar.pressKey('6');                                  // 🌳
  assert.deepEqual([box.active(), box.selected()], [true, 'arbol']);
  assert.equal(box.onGround({ x: s.x + 0.3, z: s.z }).status, 'placed');
  assert.deepEqual([log, spoken], [['p1'], ['prop:arbol']]);
  assert.equal(SA.save.get().stars, 3);
  assert.equal(SA.hotbar.armedProp(), 'arbol', 'the item stays armed');
});

test('sandbox: a ground tap places the armed prop, says its Spanish name, charges stars and keeps it armed', () => {
  const SA = setup(5);
  const { box, log, spoken, sfx, hand } = controller(SA);
  const s = spot(SA, 'arbol', 'selva');
  hand.id = 'arbol';
  assert.equal(box.active(), true);
  const res = box.onGround({ x: s.x + 0.3, z: s.z });
  assert.equal(res.status, 'placed');
  assert.deepEqual(spoken, ['prop:arbol']);
  assert.ok(sfx.includes('pop'));
  assert.ok(log.some((l) => l[0] === 'add' && l[1] === 'p1'));
  assert.ok(log.some((l) => l[0] === 'toast' && l[1] === '🌳 el árbol'));
  assert.ok(log.some((l) => l[0] === 'stars' && l[1] === 3));
  assert.equal(box.selected(), 'arbol', 'still armed so the child can keep building');
  assert.equal(SA.habitat.list().length, 1);
});

test('sandbox: every habitat item places under the existing biome/terrain rules, with its own cost', () => {
  const SA = setup(20);
  const { box, hand } = controller(SA);
  const want = { arbol: ['selva', 2], flores: ['bosque', 1], charca: ['selva', 3] };
  for (const [id, [biome, cost]] of Object.entries(want)) {
    hand.id = id;
    const before = SA.save.get().stars;
    assert.equal(box.onGround(spot(SA, id, biome)).status, 'placed', id);
    assert.equal(before - SA.save.get().stars, cost, id);
  }
  hand.id = 'puente';
  const shore = [];
  const { xs, zs } = centreCells(SA);
  for (const x of xs) for (const z of zs) if (SA.habitat.check('puente', x, z).ok) shore.push({ x, z });
  assert.ok(shore.length, 'a bridge has a legal shore spot');
  assert.equal(box.onGround(shore[0]).status, 'placed');
});

test('sandbox: unaffordable or invalid spots get a gentle phrase, no change, no speech', () => {
  const SA = setup(0);
  const { box, log, spoken, sfx, hand } = controller(SA);
  const s = spot(SA, 'arbol', 'selva');
  hand.id = 'arbol';
  assert.equal(box.onGround(s).reason, 'stars');
  assert.ok(log.some((l) => l[0] === 'toast' && l[1] === '⭐ Necesitas más'));
  assert.deepEqual(spoken, []);
  assert.ok(sfx.includes('boing'));
  assert.equal(box.selected(), 'arbol', 'still armed so the child can try elsewhere');
  assert.equal(SA.habitat.list().length, 0);
  // wrong biome, wrong terrain and occupied: the 🙈 phrases, never a penalty
  SA.save.update({ stars: 10 });
  log.length = 0;
  let wrong = null;
  const B = SA.map.BOUNDS;
  for (let x = B.minX; x <= B.maxX && !wrong; x += 2) for (let z = B.minZ; z <= B.maxZ && !wrong; z += 2) if (SA.habitat.check('arbol', x, z).reason === 'biome') wrong = { x, z };
  assert.ok(wrong, 'a spot outside the tree biomes exists');
  assert.equal(box.onGround(wrong).reason, 'biome');
  assert.ok(log.some((l) => l[0] === 'toast' && l[1] === '🙈 Aquí no'));
  hand.id = 'puente';
  log.length = 0;
  let dry = null;
  for (let x = B.minX; x <= B.maxX && !dry; x += 2) for (let z = B.minZ; z <= B.maxZ && !dry; z += 2) if (SA.habitat.check('puente', x, z).reason === 'terrain') dry = { x, z };
  assert.ok(dry, 'dry ground in the bridge biome exists');
  assert.equal(box.onGround(dry).reason, 'terrain', 'a bridge needs water');
  assert.ok(log.some((l) => l[0] === 'toast' && l[1] === '🙈 Aquí no'));
  hand.id = 'arbol';
  box.onGround(s);
  log.length = 0;
  assert.equal(box.onGround(s).reason, 'occupied');
  assert.ok(log.some((l) => l[0] === 'toast' && l[1] === '🙈 Ya hay algo'));
  assert.equal(SA.habitat.list().length, 1);
  assert.equal(box.onGround(null), null);
});

test('sandbox: tapping a placed prop of the armed kind removes it and refunds; another kind is left alone', () => {
  const SA = setup(5);
  const { box, log, hand } = controller(SA);
  const s = spot(SA, 'arbol', 'selva');
  hand.id = 'arbol';
  box.onGround(s);
  assert.equal(SA.save.get().stars, 3);
  hand.id = 'flores';
  assert.equal(box.onPropTap('p1'), null, 'flowers in hand do not take a tree away');
  assert.equal(SA.habitat.list().length, 1);
  hand.id = null;
  assert.equal(box.onPropTap('p1'), null, 'nothing armed: the tap does nothing');
  hand.id = 'arbol';
  const r = box.onPropTap('p1');
  assert.deepEqual([r.status, r.refund, r.stars], ['removed', 2, 5]);
  assert.ok(log.some((l) => l[0] === 'remove' && l[1] === 'p1'));
  assert.ok(log.some((l) => l[0] === 'toast' && l[1] === '+2 ⭐'));
  assert.equal(SA.save.get().stars, 5);
  assert.equal(box.onPropTap('p1').status, 'missing');
});

test('sandbox: restore adds every saved prop to the scene', () => {
  const SA = setup(5);
  const s = spot(SA, 'flores', 'bosque');
  SA.habitat.place('flores', s.x, s.z);
  const { box, log } = controller(SA);
  box.restore();
  assert.deepEqual(log.filter((l) => l[0] === 'add'), [['add', 'p1']]);
});

test('picking.setPaused silences emit', () => {
  const SA = setup();
  const seen = [];
  SA.picking.onPick((p) => seen.push(p.part));
  SA.picking.setPaused(true);
  SA.picking.emit({ animalId: 'conejo', part: 'cola' });
  SA.picking.setPaused(false);
  SA.picking.emit({ animalId: 'conejo', part: 'orejas' });
  assert.deepEqual(seen, ['orejas']);
});

test('sandbox view: no tray and no buttons any more, just a toast line (fake DOM)', () => {
  const SA = setup();
  const made = [];
  const mk = (tag) => {
    const e = { tag, style: {}, children: [], textContent: '', attrs: {},
      appendChild(c) { this.children.push(c); }, setAttribute(k, v) { this.attrs[k] = v; }, addEventListener() {} };
    made.push(e);
    return e;
  };
  const view = SA.sandboxView.create({ createElement: mk, body: { appendChild() {} } });
  assert.equal(made.filter((e) => e.tag === 'button').length, 0, 'the prop tray is gone (AS-0448)');
  assert.equal(made.length, 1);
  view.toast('🌳 el árbol');
  assert.equal(made[0].textContent, '🌳 el árbol');
  assert.equal(made[0].style.display, 'flex');
  assert.deepEqual(Object.keys(SA.sandboxView.create(null)), ['toast']);
  assert.equal(typeof SA.sandboxView.create(null).toast, 'function');
});

// ---- 3D with the real vendored three.js (geometry needs no WebGL) ----
test('render props: builds each prop from data, removes it, and 50 props stay light', () => {
  const ctx = vm.createContext({ console });
  ctx.window = ctx;
  ctx.self = ctx;
  for (const f of ['game/vendor/three.min.js', ...LOGIC.slice(0, -1), 'game/render/props.js', 'game/render/hollow-tree.js']) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  }
  const { SA, THREE } = ctx;
  const listeners = {};
  const canvas = { addEventListener: (ev, fn) => { listeners[ev] = fn; }, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }) };
  const camera = new THREE.PerspectiveCamera(50, 800 / 600, 0.5, 400);
  camera.position.set(0, 40, 30);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(true);
  const props = SA.render.createProps(THREE, { canvas, camera });
  for (const p of SA.data.all('props')) assert.ok(SA.render.propBuilders[p.builder], 'builder for ' + p.id);
  SA.data.all('props').forEach((p, i) => assert.ok(props.add({ id: 'q' + i, prop: p.id, x: i * 2, z: 0 })));
  assert.equal(props.count(), 6);
  assert.equal(props.add({ id: 'q0', prop: 'flores', x: 0, z: 0 }), null, 'duplicate id ignored');
  assert.equal(props.add({ id: 'zz', prop: 'dragon', x: 0, z: 0 }), null, 'unknown prop ignored');
  assert.equal(props.remove('q0'), true);
  assert.equal(props.remove('q0'), false);
  assert.equal(props.count(), 5);
  for (let i = 0; i < 50; i++) props.add({ id: 'b' + i, prop: SA.data.all('props')[i % 4].id, x: -30 + (i % 10) * 2, z: -10 + Math.floor(i / 10) * 2 });
  assert.equal(props.count(), 55);
  assert.ok(props.group.children.length < 100);

  // taps: dragging never acts; a tap on a placed prop removes it, a tap on empty ground goes to onGround
  const got = [];
  let selected = false;
  // (like SA.sandbox: onPropTap answers a removal only when the armed kind matches, otherwise null and the tap falls through to the ground)
  props.bind({ active: () => true, selected: () => selected, onGround: (pt) => got.push(['ground', Math.round(pt.x)]),
    onPropTap: (id) => { got.push(['prop', id]); return selected ? null : { status: 'removed' }; } });
  const ev = (x, y) => ({ pointerId: 1, clientX: x, clientY: y });
  listeners.pointerdown(ev(400, 300)); listeners.pointermove(ev(500, 300)); listeners.pointerup(ev(500, 300));
  assert.deepEqual(got, []);
  [...props.group.children].forEach((c) => props.remove(c.userData.placedId));
  assert.equal(props.count(), 0);
  props.add({ id: 'mid', prop: 'arbol', x: 0, z: 0 });
  listeners.pointerdown(ev(400, 300)); listeners.pointerup(ev(400, 300));
  assert.deepEqual(got.pop(), ['prop', 'mid']);
  selected = true;
  listeners.pointerdown(ev(400, 300)); listeners.pointerup(ev(400, 300));
  assert.equal(got.pop()[0], 'ground', 'a tap on a prop of another kind places instead');
  assert.deepEqual(got.pop(), ['prop', 'mid']);
  listeners.pointercancel();
});

// ---- placement preview (ghost) ----
test('habitat.preview: snapped spot with green/red validity, null without a usable point', () => {
  const SA = setup(5);
  const s = spot(SA, 'arbol', 'selva');
  const ok = SA.habitat.preview('arbol', { x: s.x + 0.4, z: s.z - 0.3 });
  assert.deepEqual([ok.x, ok.z, ok.valid], [s.x, s.z, true]);
  assert.ok(!ok.reason);
  const far = SA.habitat.preview('arbol', { x: 500, z: 0 });
  assert.deepEqual([far.valid, far.reason], [false, 'bounds']);
  const other = spot(SA, 'flores', 'bosque');
  assert.equal(SA.habitat.preview('arbol', other).valid, SA.habitat.check('arbol', other.x, other.z).ok);
  SA.habitat.place('arbol', s.x, s.z);
  const taken = SA.habitat.preview('arbol', s);
  assert.deepEqual([taken.valid, taken.reason], [false, 'occupied']);
  SA.save.update({ stars: 0 });
  assert.equal(SA.habitat.preview('arbol', spot(SA, 'arbol', 'selva', 1)).reason, 'stars', 'unaffordable is red');
  assert.equal(SA.habitat.preview('arbol', null), null);
  assert.equal(SA.habitat.preview('arbol', { x: NaN, z: 0 }), null);
  assert.equal(SA.habitat.preview('dragon', s), null);
  assert.equal(SA.habitat.preview(null, s), null);
});

test('sandbox: arming, switching, putting away and placing all clear the ghost (sync is called every frame)', () => {
  const SA = setup(5);
  let hides = 0;
  const { box, hand } = controller(SA, { hideGhost: () => hides++ });
  const s = spot(SA, 'arbol', 'selva');
  box.sync();
  assert.equal(hides, 0, 'nothing armed, nothing changed');
  hand.id = 'arbol';
  box.sync(); box.sync();
  assert.equal(hides, 1, 'arming clears it once');
  box.onGround(s);
  assert.equal(hides, 2, 'placing clears it');
  hand.id = 'flores';
  box.sync();
  assert.equal(hides, 3, 'switching item clears it');
  hand.id = null;
  box.sync();
  assert.equal(hides, 4, 'putting the item away clears it');
});

test('render ghost: green on valid spots, red on invalid, hidden on touch release and when selection ends', () => {
  const ctx = vm.createContext({ console });
  ctx.window = ctx;
  ctx.self = ctx;
  for (const f of ['game/vendor/three.min.js', ...LOGIC.slice(0, -1), 'game/render/props.js', 'game/render/prop-ghost.js']) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  }
  const { SA, THREE } = ctx;
  SA.save.reset();
  SA.save.update({ stars: 10 });
  const listeners = {};
  const canvas = { addEventListener: (ev, fn) => { listeners[ev] = fn; }, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }) };
  const camera = new THREE.PerspectiveCamera(50, 800 / 600, 0.5, 400);
  camera.position.set(0, 40, 30);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(true);
  const props = SA.render.createProps(THREE, { canvas, camera });
  assert.ok(props.ghostGroup, 'ghost group is exposed for the scene');
  let selected = 'arbol', active = true;
  props.bind({ active: () => active, selected: () => selected, onGround() {}, onPropTap() {} });
  const colors = () => {
    const meshes = [];
    props.ghostGroup.traverse((o) => { if (o.isMesh && o.name !== 'starCue') meshes.push(o); });
    return [...new Set(meshes.map((m) => m.material.color.getHexString()))];
  };
  const ev = (x, y, type = 'mouse') => ({ pointerId: 1, pointerType: type, clientX: x, clientY: y });

  // find screen points whose ground spot is valid and one that is not
  let good = null, bad = null;
  for (let sx = 20; sx < 800 && !(good && bad); sx += 20) {
    for (let sy = 20; sy < 600 && !(good && bad); sy += 20) {
      listeners.pointermove(ev(sx, sy));
      if (!props.ghostVisible()) continue;
      const c = colors();
      if (c.length === 1 && c[0] === '3ddc57') good = good || [sx, sy];
      else if (c.length === 1 && c[0] === 'ff4a4a') bad = bad || [sx, sy];
    }
  }
  assert.ok(good && bad, 'both a green and a red ghost appear while hovering');
  listeners.pointermove(ev(...good));
  assert.deepEqual(colors(), ['3ddc57']);
  listeners.pointermove(ev(...bad));
  assert.deepEqual(colors(), ['ff4a4a']);

  listeners.pointerleave();
  assert.equal(props.ghostVisible(), false, 'mouse leaving hides it');
  listeners.pointermove(ev(...good));
  props.hideGhost();
  assert.equal(props.ghostVisible(), false);

  listeners.pointerdown(ev(...good, 'touch'));
  assert.equal(props.ghostVisible(), true, 'touch shows it on pointer-down');
  listeners.pointerup(ev(...good, 'touch'));
  assert.equal(props.ghostVisible(), false, 'and hides it on release');

  selected = null;
  listeners.pointermove(ev(...good));
  assert.equal(props.ghostVisible(), false, 'no selection, no ghost');
  selected = 'arbol'; active = false;
  listeners.pointermove(ev(...good));
  assert.equal(props.ghostVisible(), false, 'placement mode off, no ghost');
  active = true;
  listeners.pointermove(ev(...good));
  listeners.pointercancel();
  assert.equal(props.ghostVisible(), false);
});

// ---- ghost shows straight after tray selection (AS-0060) ----
test('ghostRefresh.decide: show only when active, selected and a finite pointer position is known', () => {
  const SA = loadShipped(['game/sa.js', 'game/ghost-refresh.js']);
  const d = SA.ghostRefresh.decide;
  assert.deepEqual({ ...d({ active: true, selected: 'arbol', last: { x: 10, y: 20 } }) }, { show: true, propId: 'arbol', x: 10, y: 20 });
  assert.equal(d({ active: true, selected: 'arbol', last: null }).show, false, 'no known pointer (touch)');
  assert.equal(d({ active: true, selected: null, last: { x: 1, y: 1 } }).show, false);
  assert.equal(d({ active: false, selected: 'arbol', last: { x: 1, y: 1 } }).show, false);
  assert.equal(d({ active: true, selected: 'arbol', last: { x: NaN, y: 1 } }).show, false);
  assert.equal(d(null).show, false);
});

test('sandbox: arming a habitat item asks the scene to refresh its ghost; putting it away does not', () => {
  const SA = setup(5);
  const calls = [];
  const { box, hand } = controller(SA, { hideGhost: () => calls.push('hide'), refreshGhost: () => calls.push('refresh') });
  hand.id = 'arbol';
  box.sync();
  assert.deepEqual(calls, ['hide', 'refresh']);
  calls.length = 0;
  hand.id = null;
  box.sync();
  assert.deepEqual(calls, ['hide']);
});

test('render ghost: tray selection shows it at the last mouse position without a move; unknown/touch does nothing', () => {
  const ctx = vm.createContext({ console });
  ctx.window = ctx;
  ctx.self = ctx;
  for (const f of ['game/vendor/three.min.js', ...LOGIC.slice(0, -1), 'game/ghost-refresh.js', 'game/render/props.js', 'game/render/prop-ghost.js']) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  }
  const { SA, THREE } = ctx;
  SA.save.reset();
  SA.save.update({ stars: 10 });
  const listeners = {};
  const canvas = { addEventListener: (ev, fn) => { listeners[ev] = fn; }, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }) };
  const camera = new THREE.PerspectiveCamera(50, 800 / 600, 0.5, 400);
  camera.position.set(0, 40, 30);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(true);
  const props = SA.render.createProps(THREE, { canvas, camera });
  let selected = null;
  props.bind({ active: () => true, selected: () => selected, onGround() {}, onPropTap() {} });
  const ev = (type) => ({ pointerId: 1, pointerType: type, clientX: 400, clientY: 300 });

  selected = 'arbol';
  props.refreshGhost();
  assert.equal(props.ghostVisible(), false, 'no known pointer position: nothing happens, no error');

  selected = null;
  listeners.pointermove(ev('mouse'));
  listeners.pointerleave();            // the mouse moved off the canvas onto the tray
  assert.equal(props.ghostVisible(), false);
  selected = 'arbol';
  props.refreshGhost();
  assert.equal(props.ghostVisible(), true, 'ghost appears straight away at the remembered spot');

  selected = null;
  props.hideGhost();
  props.refreshGhost();
  assert.equal(props.ghostVisible(), false, 'nothing selected, nothing shown');

  listeners.pointerdown(ev('touch'));
  listeners.pointerup(ev('touch'));
  selected = 'arbol';
  props.refreshGhost();
  assert.equal(props.ghostVisible(), false, 'touch forgets the mouse position');
});

// ---- star cue on unaffordable ghost (AS-0061) ----
test('ghostState.of: valid, blocked (not here) and unaffordable (not enough stars)', () => {
  const SA = loadShipped(['game/sa.js', 'game/ghost-state.js']);
  assert.equal(SA.ghostState.of({ x: 0, z: 0, valid: true }), 'valid');
  assert.equal(SA.ghostState.of({ x: 0, z: 0, valid: false, reason: 'stars' }), 'unaffordable');
  for (const reason of ['bounds', 'terrain', 'biome', 'occupied', 'full', 'unknown', undefined]) {
    assert.equal(SA.ghostState.of({ x: 0, z: 0, valid: false, reason }), 'blocked', String(reason));
  }
  assert.equal(SA.ghostState.of(null), 'blocked');
});

test('ghostState.of agrees with habitat.preview for real spots', () => {
  const SA = loadShipped([...LOGIC.slice(0, -1), 'game/ghost-state.js']);
  SA.save.reset();
  SA.save.update({ stars: 0 });
  const s = spot(SA, 'arbol', SA.data.get('props', 'arbol').biomes[0]);
  assert.equal(SA.ghostState.of(SA.habitat.preview('arbol', s)), 'unaffordable');
  SA.save.update({ stars: 10 });
  assert.equal(SA.ghostState.of(SA.habitat.preview('arbol', s)), 'valid');
  assert.equal(SA.ghostState.of(SA.habitat.preview('arbol', { x: 9999, z: 0 })), 'blocked');
});

test('render ghost: star cue shows only when the prop is unaffordable; missing THREE pieces do not break it', () => {
  const load = (strip) => {
    const ctx = vm.createContext({ console });
    ctx.window = ctx;
    ctx.self = ctx;
    for (const f of ['game/vendor/three.min.js', ...LOGIC.slice(0, -1), 'game/ghost-state.js', 'game/render/props.js', 'game/render/prop-ghost.js']) {
      vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
    }
    if (strip) ctx.THREE.Shape = undefined;
    ctx.SA.save.reset();
    return ctx;
  };
  const ctx = load(false);
  const { SA, THREE } = ctx;
  const s = spot(SA, 'arbol', SA.data.get('props', 'arbol').biomes[0]);
  const ghost = SA.render.createPropGhost(THREE);
  SA.save.update({ stars: 0 });
  ghost.show('arbol', SA.habitat.preview('arbol', s));
  assert.equal(ghost.visible(), true);
  assert.equal(ghost.starVisible(), true, 'not enough stars: star cue');
  ghost.show('arbol', SA.habitat.preview('arbol', { x: 9999, z: 0 }));
  assert.equal(ghost.starVisible(), false, 'blocked spot: red but no star');
  SA.save.update({ stars: 10 });
  ghost.show('arbol', SA.habitat.preview('arbol', s));
  assert.equal(ghost.starVisible(), false, 'affordable: no star');
  SA.save.update({ stars: 0 });
  ghost.show('arbol', SA.habitat.preview('arbol', s));
  ghost.hide();
  assert.equal(ghost.starVisible(), false, 'hidden ghost shows no star');

  const bare = load(true);
  const g2 = bare.SA.render.createPropGhost(bare.THREE);
  bare.SA.save.update({ stars: 0 });
  g2.show('arbol', bare.SA.habitat.preview('arbol', s));
  assert.equal(g2.visible(), true, 'still shows the red ghost');
  assert.equal(g2.starVisible(), false);
});

test('rayToGround works with a low chase-camera ray: a pointed spot ahead of the player is hit, the sky is not', () => {
  const SA = setup();
  // Chase camera 7 units from the look-at point at pitch 16 (what SA.camera.position gives; inlined: camera.js is not loaded here).
  const t16 = (16 * Math.PI) / 180, h = 7 * Math.cos(t16);
  const cam = { x: -9, y: 7 * Math.sin(t16), z: 8 + h };
  const target = { x: -7, z: -2 };
  const y = SA.map.groundHeight(target.x, target.z);
  const len = Math.hypot(target.x - cam.x, y - cam.y, target.z - cam.z);
  const dir = { x: (target.x - cam.x) / len, y: (y - cam.y) / len, z: (target.z - cam.z) / len };
  const hit = SA.habitat.rayToGround(cam, dir);
  assert.ok(Math.hypot(hit.x - target.x, hit.z - target.z) < 0.05);
  assert.equal(SA.habitat.rayToGround(cam, { x: 0, y: 0.2, z: -1 }), null, 'a tap on the sky places nothing');
});
