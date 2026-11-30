// AS-0587: the hollow tree, the mission home and the monkey's tree hand their root nodes to the optional opts.onProp hook (scene.js wires it to
// sunShadow.mark), and every renderer still builds without it. Scene-graph only, no WebGL.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILES = ['game/vendor/three.min.js', 'game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js',
  'game/data/vocab.js', 'game/data/props.js', 'game/map.js', 'game/spacing.js', 'game/animal-plan.js', 'game/gait.js',
  'game/render/instances.js', 'game/render/animals.js', 'game/render/props.js', 'game/render/hollow-tree.js', 'game/render/home-build.js',
  'game/render/mission-pantry.js', 'game/render/mission-home.js', 'game/render/mission-friends.js', 'game/render/sun-shadow.js'];

function world() {
  const ctx = vm.createContext({ console });
  ctx.window = ctx; ctx.self = ctx;
  for (const f of FILES) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  return { SA: ctx.window.SA, THREE: ctx.THREE };
}

const family = (animals, x) => animals.map(([role, animal, dx, z]) => ({ role, animal, x: x + dx, y: 1, z, rotY: 0, scale: 0.8 }));
const meshes = (node) => { const out = []; node.traverse((o) => { if (o.isMesh) out.push(o); }); return out; };

const CASES = {
  pantry(SA, THREE, extra) {
    const cur = { key: 'ladrones:1', spec: { tree: 'arbolhueco', place: 'despensa' }, tree: { x: -30, y: 1, z: 10, r: 3.2, face: 0 },
      family: family([['mama', 'ratoncampo', -0.5, 10]], -30) };
    return SA.render.createMissionPantry(THREE, { scene: new THREE.Scene(), thing: { current: () => cur }, ...extra });
  },
  home(SA, THREE, extra) {
    const cur = { key: 'hogar:1', spec: { place: 'hogar' }, spot: { x: -30, y: 1, z: 10, r: 3.2, face: 0 }, family: family([['adult', 'conejo', 4, 10]], -30) };
    return SA.render.createMissionHome(THREE, { scene: new THREE.Scene(), thing: { current: () => cur }, ...extra });
  },
  friends(SA, THREE, extra) {
    const cur = { key: 'fiesta:1', friends: [{ id: 'conejo', x: 10, z: 4, y: 1, rotY: 0 }], tree: { id: 'arbol-mono', x: 40, z: 10, y: 1, monkey: 'mono' } };
    const views = cur.friends.map((f) => ({ id: f.id, x: f.x, z: f.z, heading: 0, lift: 0, moving: false, following: false, pop: null }));
    return SA.render.createMissionFriends(THREE, { scene: new THREE.Scene(), thing: { current: () => cur, step: () => views }, getPlayer: () => ({ x: 0, z: 0 }), ...extra });
  },
};
const POS = { pantry: [-30, 10], home: [-30, 10], friends: [40, 10] };

for (const name of Object.keys(CASES)) {
  test(`${name}: the prop's root node is passed to onProp (and no animal is)`, () => {
    const { SA, THREE } = world();
    const seen = [];
    const r = CASES[name](SA, THREE, { onProp: (node) => seen.push(node) });
    r.update(0.1);
    assert.equal(seen.length, 1, 'one prop root');
    assert.deepEqual([seen[0].position.x, seen[0].position.z], POS[name]);
    assert.ok(!seen[0].userData.animalId, 'not an animal');
    assert.ok(r.group.children.includes(seen[0]), 'it is the node in the scene group');
    r.update(0.1);
    assert.equal(seen.length, 1, 'built once, not every frame');
  });

  test(`${name}: builds and updates without an onProp hook`, () => {
    const { SA, THREE } = world();
    const r = CASES[name](SA, THREE, {});
    assert.doesNotThrow(() => { r.update(0.1); r.update(0.1); });
    assert.ok(r.group.children.length >= 1);
  });
}

test('sunShadow.mark through onProp makes the tree meshes cast', () => {
  const { SA, THREE } = world();
  const vec = () => ({ x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } });
  const sun = SA.render.createSunShadow(THREE, { renderer: { shadowMap: {} }, scene: { add() {} }, getPlayer: () => ({ x: 0, z: 0 }), world: { children: [] },
    sun: { position: vec(), target: { position: vec() }, shadow: { mapSize: {}, camera: {} } } });
  const r = CASES.pantry(SA, THREE, { onProp: (n) => sun.mark(n) });
  r.update(0.1);
  const tree = r.group.children[0];
  const ms = meshes(tree);
  assert.ok(ms.length > 5);
  ms.filter((m) => m.visible !== false).forEach((m) => assert.equal(m.castShadow, true));
});

test('home: layers that start hidden are marked as they pop in, so the finished home casts', () => {
  const { SA, THREE } = world();
  const vec = () => ({ x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } });
  const sun = SA.render.createSunShadow(THREE, { renderer: { shadowMap: {} }, scene: { add() {} }, getPlayer: () => ({ x: 0, z: 0 }), world: { children: [] },
    sun: { position: vec(), target: { position: vec() }, shadow: { mapSize: {}, camera: {} } } });
  const cur = { key: 'hogar:1', spec: { place: 'hogar' }, spot: { x: -30, y: 1, z: 10, r: 3.2, face: 0 }, family: [] };
  let view = { layers: [], wobbles: 0, built: false, place: true };
  const r = SA.render.createMissionHome(THREE, { scene: new THREE.Scene(), thing: { current: () => cur, view: () => view }, onProp: (n) => sun.mark(n) });
  r.update(0.1);
  const house = r.group.children.find((c) => c.children.some((k) => k.userData && k.userData.homePick));
  const abajo = house.children[0];
  assert.ok(meshes(abajo).every((m) => !m.castShadow), 'hidden layer not marked yet');
  view = { ...view, layers: ['abajo'] };
  r.update(0.05);
  assert.ok(meshes(abajo).length >= 5 && meshes(abajo).every((m) => m.castShadow === true), 'revealed layer casts');
  assert.ok(meshes(house.children[1]).every((m) => !m.castShadow), 'layers not yet placed still do not');
});

test('scene.js wires onProp: markCaster into the pantry, home and friends renderers', () => {
  const scene = fs.readFileSync(path.join(ROOT, 'game/render/scene.js'), 'utf8');
  for (const f of ['createMissionPantry', 'createMissionHome', 'createMissionFriends']) {
    const at = scene.indexOf(`SA.render.${f}(THREE`);
    assert.ok(at > 0, f);
    assert.match(scene.slice(at, scene.indexOf(': null;', at)), /onProp: markCaster/, `${f} gets the onProp hook`);
  }
});
