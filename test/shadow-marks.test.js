import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadGame } from './helpers/vm.js';

// AS-0293: mission-spawned animals and the research station join the sun's shadow casters.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const vec = () => ({ x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } });
const shadowOpts = (extra) => ({ renderer: { shadowMap: {} }, scene: { add() {} }, getPlayer: () => ({ x: 0, z: 0 }), world: { children: [] },
  sun: { position: vec(), target: { position: vec() }, shadow: { mapSize: {}, camera: {} } }, ...extra });

test('mission spawn: onSpawn hands the baby and mamá to sunShadow.mark, so their meshes cast', () => {
  class Obj3 {
    constructor() { this.children = []; this.position = vec(); this.scale = vec(); this.rotation = { x: 0, y: 0, z: 0 }; this.userData = {}; }
    add(...c) { c.forEach((o) => this.children.push(o)); }
    remove(o) { const i = this.children.indexOf(o); if (i >= 0) this.children.splice(i, 1); }
  }
  const THREE = { Group: class extends Obj3 {}, Mesh: class extends Obj3 { constructor() { super(); this.isMesh = true; } },
    SphereGeometry: class {}, ConeGeometry: class {}, MeshBasicMaterial: class {} };
  const SA = loadGame(['game/sa.js', (S) => {
    S.render = { animalBuilder: () => () => { const g = new THREE.Group(); g.add(new THREE.Mesh(), new THREE.Mesh()); return g; } };
    S.data = { get: () => ({}) };
  }, 'game/render/sun-shadow.js', 'game/render/mission-spawn.js']);
  const cur = { key: 'k', baby: { id: 'a', x: 0, y: 0, z: 0, rotY: 0 }, mama: { id: 'b', x: 9, y: 0, z: 9, rotY: 0 } };
  const spawn = { sync: () => cur, waiting: () => false };
  let sunShadow = null;
  const ms = SA.render.createMissionSpawn(THREE, { scene: new THREE.Group(), spawn, solids: null, onSpawn: (n) => sunShadow && sunShadow.mark(n) });
  sunShadow = SA.render.createSunShadow(THREE, shadowOpts());
  ms.update(0.016);
  const [baby, mama, tear] = ms.group.children;
  for (const a of [baby, mama]) {
    assert.equal(a.children.length, 2);
    a.children.forEach((m) => assert.equal(m.castShadow, true, 'animal meshes cast'));
  }
  assert.notEqual(tear.children[0] && tear.children[0].castShadow, true, 'the little tear does not');
  assert.equal(baby.castShadow, undefined, 'plain groups are untouched; only meshes are flagged');
});

test('the research station meshes cast the sun shadow when passed as a caster', () => {
  const ctx = vm.createContext({ console });
  ctx.window = ctx; ctx.self = ctx;
  for (const f of ['game/vendor/three.min.js', 'game/sa.js', 'game/data-registry.js', 'game/map.js', 'game/station.js', 'game/poster-layout.js', 'game/render/block-text.js',
    'game/render/station-board.js', 'game/render/station.js', 'game/render/sun-shadow.js']) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  }
  const station = ctx.SA.render.buildStation(ctx.THREE);
  let before = 0;
  station.traverse((o) => { if (o.isMesh && o.castShadow) before++; });
  assert.equal(before, 0, 'nothing is marked until it is handed to the sun');
  ctx.SA.render.createSunShadow(ctx.THREE, shadowOpts({ casters: [station] }));
  let cast = 0, meshes = 0;
  station.traverse((o) => {
    if (!o.isMesh) return;
    meshes++;
    if (o.castShadow) cast++;
    else assert.ok(o.visible === false || (o.userData && o.userData.pick), 'only invisible parts are skipped');
  });
  assert.ok(meshes >= 60 && cast >= 60, `station meshes cast (${cast}/${meshes})`);
});

test('scene.js passes the station as a caster and wires every placed-animal renderer to sunShadow.mark', () => {
  const scene = fs.readFileSync(path.join(ROOT, 'game/render/scene.js'), 'utf8');
  assert.match(scene, /casters: \[[^\]]*\bstation\b[^\]]*\]/);
  assert.match(scene, /function markCaster\(node\) \{ if \(sunShadow\) sunShadow\.mark\(node\); \}/);
  for (const f of ['createMissionSpawn', 'createMissionHatch', 'createMissionPantry', 'createMissionHome', 'createMissionFriends', 'createFriend']) {
    const at = scene.indexOf(`SA.render.${f}(THREE`);
    assert.ok(at > 0, `${f} is created in scene.js`);
    assert.match(scene.slice(at, scene.indexOf(': null;', at)), /onSpawn: markCaster/, `${f} gets the onSpawn hook`);
  }
});
