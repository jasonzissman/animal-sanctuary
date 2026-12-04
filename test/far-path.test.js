import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { loadGame } from './helpers/vm.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/vocab.js', 'game/map.js', 'game/player.js', 'game/perch.js', 'game/reach.js',
  'game/climb.js', 'game/guide.js', 'game/far-path.js'];
const load = () => loadGame(FILES);
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

test('a ground animal: the spot is on the kid\'s side, inside SA.reach, and clear of obstacles', () => {
  const SA = load();
  const player = { x: -60, z: 0 }, animal = { x: -50, y: SA.map.groundHeight(-50, 0), z: 0 };
  const s = SA.farPath.spot(player, animal, [], []);
  assert.equal(s.kind, 'ground');
  assert.ok(s.x < animal.x, 'between the kid and the animal');
  assert.ok(SA.reach.canReach({ x: s.x, z: s.z, y: 0 }, animal, null, { ignoreHeight: true }), 'standing there reaches the animal');
  const s2 = SA.farPath.spot(player, animal, [], [[s.x, s.z, 1.5]]);
  assert.ok(dist(s2, s) > 0.5, 'moved off the blocked spot');
  assert.ok(dist(s2, animal) < SA.reach.HORIZONTAL, 'still within reach of the animal');
});

test('a treetop animal: the spot is at the foot of the nearest tree, within climbing range, outside its trunk obstacle', () => {
  const SA = load();
  const tree = { x: -50, z: 0, kind: 'jungle' };
  const far = { x: -45, z: 20, kind: 'jungle' };
  const top = SA.climb.fromTree(tree);
  const animal = { x: -50.4, y: top.topY, z: 0.3 };
  const player = { x: -60, z: 4 };
  const trunk = [tree.x, tree.z, 1];
  const s = SA.farPath.spot(player, animal, [SA.climb.fromTree(far), tree], [trunk]);
  assert.equal(s.kind, 'base');
  assert.equal(s.target, tree, 'the tree it sits in, not the farther one');
  const e = SA.climb.edgeDistance(tree, s.x, s.z);
  assert.ok(e >= SA.farPath.BASE_GAP - 1e-6 && e <= 2.2, 'where SA.climb can start: ' + e);
  assert.ok(dist(s, tree) >= 1 + 0.6, 'not inside the trunk obstacle');
  assert.equal(SA.climb.nearest({ x: s.x, z: s.z, y: 0, heading: 0 }, [tree]), tree, 'standing there the climb prompt is available');
  assert.ok(s.x < tree.x, 'on the kid\'s side');
});

test('a blocked bearing at the foot of the tree slides to the next free one; no tree near = stand under it', () => {
  const SA = load();
  const tree = { x: -50, z: 0, kind: 'jungle' }, animal = { x: -50, y: SA.climb.fromTree(tree).topY, z: 0 };
  const player = { x: -60, z: 0 };
  const a = SA.farPath.spot(player, animal, [tree], [[-50, 0, 1]]);
  const wall = [[-50, 0, 1], [a.x, a.z, 2]];
  const b = SA.farPath.spot(player, animal, [tree], wall);
  assert.equal(b.kind, 'base');
  assert.ok(dist(a, b) > 1, 'a different bearing');
  assert.ok(wall.slice(1).every((o) => dist(b, { x: o[0], z: o[1] }) >= o[2] + 0.6 - 1e-6));
  const lone = SA.farPath.spot(player, animal, [], []);
  assert.equal(lone.kind, 'ground', 'nothing to climb nearby');
  const distant = SA.farPath.spot(player, animal, [{ x: 40, z: 0, kind: 'jungle' }], []);
  assert.equal(distant.kind, 'ground', 'the only tree is too far from the animal');
});

test('water and junk input never throw and never pick a wet spot', () => {
  const SA = load();
  assert.doesNotThrow(() => SA.farPath.spot(null, null, null, null));
  assert.doesNotThrow(() => SA.farPath.spot({ x: NaN, z: 'a' }, { x: 'q' }, [null], [null]));
  const p = { x: 0, z: 0 };
  for (let x = -100; x < 100; x += 17) {
    const a = { x, y: SA.map.groundHeight(x, 5), z: 5 }, s = SA.farPath.spot(p, a, [], []);
    if (!SA.map.isWater(a.x, a.z)) assert.ok(!SA.map.isWater(s.x, s.z) || s.kind === 'ground');
  }
});

test('the cue runs about 4 s, pulses, and fades out at the end', () => {
  const SA = load(), fp = SA.farPath.create();
  assert.equal(fp.update(0.1), null);
  assert.equal(fp.active(), false);
  const cue = fp.trigger({ x: -50, y: 0, z: 0, animalId: 'conejo' }, { x: -60, z: 0 }, {});
  assert.ok(cue.spot);
  const early = fp.update(0.05);
  assert.ok(early.alpha > 0 && early.alpha < 1, 'fades in');
  const mid = fp.update(1);
  assert.equal(mid.alpha, 1);
  assert.ok(mid.glow >= 0 && mid.glow <= 1);
  const late = fp.update(SA.farPath.SECONDS - 1.05 - SA.farPath.FADE / 2);
  assert.ok(late.alpha < 1 && late.alpha > 0, 'fading');
  assert.equal(fp.update(10), null, 'gone');
  assert.equal(fp.active(), false);
  fp.trigger({ x: 1, z: 1 }, { x: 0, z: 0 }, {});
  assert.equal(fp.active(), true, 'a new tap restarts it');
});

test('markers lead from the kid to the spot, scaled by the fade, and none when already there', () => {
  const SA = load();
  const cue = { spot: { x: -40, z: 0 }, alpha: 0.5, clock: 0.3 };
  const m = SA.farPath.markers({ x: -60, z: 0 }, cue);
  assert.ok(m.length >= 2);
  assert.ok(m.every((k) => k.alpha <= 0.5 && k.x > -60 && k.x < -40));
  assert.equal(SA.farPath.markers({ x: -40.5, z: 0 }, cue).length, 0);
  assert.equal(SA.farPath.markers({ x: 0, z: 0 }, null).length, 0);
});

test('the view glows the tapped animal and shows ground arrows on a far tap, then hides', () => {
  const ctx = vm.createContext({ console });
  ctx.window = ctx; ctx.self = ctx;
  for (const f of ['game/vendor/three.min.js', ...FILES, 'game/render/instances.js', 'game/render/guide-path.js', 'game/render/far-cue.js']) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  }
  const SA = ctx.SA, T = ctx.THREE;
  const scene = new T.Scene(), animals = new T.Group(), g = new T.Group();
  g.name = 'conejo#1'; g.userData.animalId = 'conejo';
  g.add(new T.Mesh(new T.BoxGeometry(1, 1, 1), new T.MeshBasicMaterial()));
  g.position.set(-50, 0, 0);
  animals.add(g); scene.add(animals);
  const player = { x: -60, y: 0, z: 0 };
  const view = SA.render.createFarCue(T, { scene, animals, getPlayer: () => player, targets: () => [], obstacles: () => [] });
  assert.equal(view.active(), false);
  SA.reach.notifyFar({ animalId: 'conejo', instanceId: 'conejo#1' });
  assert.equal(view.active(), true);
  view.update(1);
  const halo = g.children.find((c) => c.geometry && c.geometry.type === 'SphereGeometry');
  assert.ok(halo && halo.visible && halo.material.opacity > 0, 'the animal glows');
  const guide = scene.children.find((c) => c !== animals);
  assert.ok(guide.visible && guide.children.some((h) => h.visible), 'ground arrows are shown');
  view.update(10);
  assert.equal(view.active(), false);
  assert.equal(halo.visible, false);
  assert.equal(guide.visible, false);
  SA.reach.notifyFar({ animalId: 'nobody' });   // unknown animal: ignored
  assert.equal(view.active(), false);
});

test('it is wired into index.html, the bundle manifest and the scene (a far tap passes the instance)', () => {
  const html = fs.readFileSync('index.html', 'utf8'), man = fs.readFileSync('game/manifest.js', 'utf8');
  for (const f of ['game/far-path.js', 'game/render/far-cue.js']) assert.ok(html.includes(f) && man.includes("'" + f + "'"), f);
  assert.ok(html.indexOf('game/guide.js') < html.indexOf('game/far-path.js'));
  assert.match(fs.readFileSync('game/render/scene.js', 'utf8'), /createFarCue/);
  assert.match(fs.readFileSync('game/render/picking.js', 'utf8'), /notifyFar\(\{ animalId: hit\.animalId, instanceId: hit\.instanceId/);
});
