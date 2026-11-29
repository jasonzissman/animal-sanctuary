// AS-0501: every renderer that places animals in its own group (mission hatch / pantry / home / friends, and your friend) hands each animal node
// to the optional opts.onSpawn hook (scene.js wires it to sunShadow.mark), and runs fine without the hook. Scene-graph only, no WebGL.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILES = ['game/vendor/three.min.js', 'game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js',
  'game/data/vocab.js', 'game/data/props.js', 'game/map.js', 'game/spacing.js', 'game/animal-plan.js', 'game/gait.js', 'game/mission-hatch.js',
  'game/render/instances.js', 'game/render/animals.js', 'game/render/props.js', 'game/render/hollow-tree.js', 'game/render/mission-carry.js',
  'game/render/mission-hatch.js', 'game/render/mission-pantry.js', 'game/render/mission-home.js', 'game/render/mission-friends.js', 'game/render/friend.js'];

function world() {
  const ctx = vm.createContext({ console });
  ctx.window = ctx; ctx.self = ctx;
  for (const f of FILES) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  return { SA: ctx.window.SA, THREE: ctx.THREE };
}

const family = (animals, x) => animals.map(([role, animal, dx, z]) => ({ role, animal, x: x + dx, y: 1, z, rotY: 0, scale: 0.8 }));

// Each case builds a renderer with the given extra opts, runs one update, and returns it plus the animal ids it created.
const CASES = {
  hatch(SA, THREE, extra) {
    const nest = { id: 'nido', x: 30, z: 12, y: 1 }, egg = { id: 'huevo', x: 35, z: 12, y: 1 };
    const fam = SA.missionHatch.family(nest, 3), spec = { baby: 'patito', mama: 'pato', seconds: 5 };
    SA.missionCarry = { current: () => ({ key: 'huevo:1', spec: { item: 'huevo', to: 'nido', hatch: spec }, item: egg, to: nest, phase: 'ground' }) };
    const hatch = { trail: SA.missionHatch.trail, update() {}, view: () => ({ key: 'huevo:1', phase: 'none', crack: 0, t: 0, spec, nest, mama: fam.mama, baby: fam.baby }) };
    return { r: SA.render.createMissionHatch(THREE, { scene: new THREE.Scene(), hatch, getPlayer: () => ({ x: 0, z: 0 }), ...extra }), ids: ['pato', 'patito'] };
  },
  pantry(SA, THREE, extra) {
    const cur = { key: 'ladrones:1', spec: { tree: 'arbolhueco', place: 'despensa' }, tree: { x: -30, y: 1, z: 10, r: 3.2, face: 0 },
      family: family([['mama', 'ratoncampo', -0.5, 10], ['baby', 'ratoncito', 0.5, 11]], -30) };
    return { r: SA.render.createMissionPantry(THREE, { scene: new THREE.Scene(), thing: { current: () => cur }, ...extra }), ids: ['ratoncampo', 'ratoncito'] };
  },
  home(SA, THREE, extra) {
    const cur = { key: 'hogar:1', spec: { place: 'hogar' }, spot: { x: -30, y: 1, z: 10, r: 3.2, face: 0 }, family: family([['adult', 'conejo', 4, 10], ['baby', 'conejito', 3, 11]], -30) };
    return { r: SA.render.createMissionHome(THREE, { scene: new THREE.Scene(), thing: { current: () => cur }, ...extra }), ids: ['conejo', 'conejito'] };
  },
  friends(SA, THREE, extra) {
    const cur = { key: 'fiesta:1', friends: [{ id: 'conejo', x: 10, z: 4, y: 1, rotY: 0 }, { id: 'ciervo', x: 20, z: -4, y: 1, rotY: 1 }], tree: { id: 'arbol-mono', x: 40, z: 10, y: 1, monkey: 'mono' } };
    const views = cur.friends.map((f) => ({ id: f.id, x: f.x, z: f.z, heading: 0, lift: 0, moving: false, following: false, pop: null }));
    return { r: SA.render.createMissionFriends(THREE, { scene: new THREE.Scene(), thing: { current: () => cur, step: () => views }, getPlayer: () => ({ x: 0, z: 0 }), ...extra }), ids: ['mono', 'conejo', 'ciervo'] };
  },
  friend(SA, THREE, extra) {
    const view = { x: 3, z: 3, heading: 0, lift: 0, mode: 'sit', moving: false, pop: null };
    const thing = { current: () => ({ id: 'a', animalId: 'conejo' }), step: () => view };
    return { r: SA.render.createFriend(THREE, { scene: new THREE.Scene(), thing, getPlayer: () => ({ x: 0, z: 0 }), solids: [], ...extra }), ids: ['conejo'] };
  },
};

for (const name of Object.keys(CASES)) {
  test(`${name}: each animal it builds is passed to onSpawn`, () => {
    const { SA, THREE } = world();
    const seen = [];
    const { r, ids } = CASES[name](SA, THREE, { onSpawn: (node) => seen.push(node.userData.animalId) });
    r.update(0.1);
    assert.deepEqual([...seen].sort(), [...ids].sort());
  });

  test(`${name}: works without an onSpawn hook`, () => {
    const { SA, THREE } = world();
    const { r } = CASES[name](SA, THREE, {});
    assert.doesNotThrow(() => r.update(0.1));
  });
}
