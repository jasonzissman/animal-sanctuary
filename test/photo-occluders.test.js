import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadGame } from './helpers/vm.js';

// AS-0708: the photo line of sight uses real 3D volumes (trunks + canopies, rocks, buildings, terrain), from the camera AND from the player.
const SA = loadGame(['game/sa.js', 'game/data-registry.js', 'game/data/decor.js', 'game/perch.js', 'game/photo.js', 'game/photo-frame.js', 'game/photo-occluders.js', 'game/photo-shutter.js']);

const sub = (from, to, fov = 60) => {
  const d = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z }, l = Math.hypot(d.x, d.y, d.z);
  return { position: from, forward: { x: d.x / l, y: d.y / l, z: d.z / l }, fov, aspect: 16 / 9, player: from };
};
const animal = (x, z, y = 0.6) => [{ id: 'oso', size: 'grande', position: { x, y, z } }];
const counted = (cam, an, vols, opts) => SA.photo.subjects(cam, an, vols, opts).filter((s) => s.inRange).length === 1;
const tree = (x, z, decor = 'roble') => ({ x, y: 0, z, decor, scale: 1 });

test('a tree becomes a trunk box plus a canopy sphere at its perch height; a rock a box at its real height; junk is skipped', () => {
  const v = SA.photoOccluders.build({ decor: [tree(0, 0), { x: 5, y: 0, z: 5, decor: 'roca', scale: 1.5 }, { x: 1, z: 1, decor: 'nope' }, null, { x: 'a' }, tree(9, 9, 'flor')] });
  assert.equal(v.length, 3);
  assert.ok(v[0].half && v[0].half.y > 1.5, 'trunk box');
  const c = v[1];
  assert.ok(c.radius > 1 && c.centre.y > 3 && c.centre.y + c.radius >= 5.5, 'canopy ball reaches the oak perch height');
  assert.ok(Math.abs(v[2].half.y * 2 - 0.8 * 1.5) < 1e-9, 'rock box is data height x scale');
  assert.equal(SA.photoOccluders.build().length, 0);
  assert.equal(SA.photoOccluders.build({ decor: 7, giants: 'x', solids: [[1, 2]], towers: [null], boxes: [null] }).length, 0);
});

test('the player on a tree top cannot photograph an animal behind another tree\'s trunk', () => {
  const me = { x: 0, y: 6.8, z: 0 }, cam = sub({ x: 0, y: 7.5, z: -1 }, { x: 0, y: 0.6, z: 3 });
  cam.player = me;
  const an = animal(0, 3);
  assert.equal(counted(cam, an, []), true, 'clear line counts');
  assert.equal(counted(cam, an, SA.photoOccluders.build({ decor: [tree(0, 1.5)] })), false, 'trunk in the way');
  assert.equal(counted(cam, an, SA.photoOccluders.build({ decor: [tree(0, 9)] })), true, 'the tree elsewhere does not block');
});

test('a canopy blocks even when the ray misses the trunk', () => {
  const cam = sub({ x: 0, y: 6.8, z: 0 }, { x: 0, y: 0.6, z: 3 }), an = animal(0, 3);
  const vols = SA.photoOccluders.build({ decor: [tree(1.0, 1.5)] });
  assert.equal(vols.filter((o) => o.half && Math.abs(o.centre.x - 1) < 0.01).some((o) => SA.photo.blocks(o, cam.position, an[0].position)), false, 'trunk alone misses');
  assert.equal(counted(cam, an, vols), false, 'the crown hides it');
});

test('the player ray matters too: a clear camera line is not enough', () => {
  const cam = { position: { x: 0, y: 7, z: 0 }, forward: { x: 0, y: -0.9, z: 0.44 }, fov: 60, aspect: 1.7, player: { x: 2.5, y: 0.8, z: 0 } };
  const an = animal(2.5, 3, 0.6);
  // a rock between the PLAYER (low) and the animal, nowhere near the high camera's ray
  const vols = SA.photoOccluders.build({ decor: [{ x: 2.5, y: 0, z: 1.5, decor: 'roca', scale: 1.8 }] });
  assert.equal(SA.photo.subjects(cam, an, []).length, 1, 'visible with no rock');
  assert.equal(SA.photo.subjects(cam, an, vols).length, 0);
});

test('a rock between a low camera and the animal blocks it; the same layout without it counts', () => {
  const cam = sub({ x: 0, y: 0.8, z: 0 }, { x: 0, y: 0.6, z: 4 }), an = animal(0, 4);
  const rock = SA.photoOccluders.build({ decor: [{ x: 0, y: 0, z: 2, decor: 'roca', scale: 1.5 }] });
  assert.equal(counted(cam, an, rock), false);
  assert.equal(counted(cam, an, SA.photoOccluders.build({ decor: [{ x: 6, y: 0, z: 2, decor: 'roca', scale: 1.5 }] })), true);
  const logs = SA.photoOccluders.build({ solids: [[0, 2, 0.5, 1.2], [0, 2.4, 0.5, 1.2]] });
  assert.equal(counted(cam, an, logs), false, 'a log / boulder [x, z, r, h] is a box');
});

test('a building box (and its roof) blocks; a doorway gap does not', () => {
  const cam = sub({ x: 0, y: 1.5, z: 0 }, { x: 0, y: 0.6, z: 6 }), an = animal(0, 6);
  const wall = { x0: -3, x1: 3, z0: 2.7, z1: 3.0, y0: 0, y1: 3 };
  assert.equal(counted(cam, an, SA.photoOccluders.build({ boxes: [wall] })), false);
  const gap = [{ ...wall, x1: -0.6 }, { ...wall, x0: 0.6 }];
  assert.equal(counted(cam, an, SA.photoOccluders.build({ boxes: gap })), true);
  const high = sub({ x: 0, y: 6, z: 0 }, { x: 0, y: 0.6, z: 6 });
  assert.equal(counted(high, an, SA.photoOccluders.build({ roof: { x0: -3, x1: 3, z0: 1, z1: 4, y: 3, thickness: 0.3 } })), false);
});

test('a lookout tower slab blocks a shot from below; a giant tree trunk and canopy slab block', () => {
  const an = animal(0, 6, 5.6), low = sub({ x: 0, y: 1.5, z: 0 }, { x: 0, y: 5.6, z: 6 });
  const tower = { x: 0, z: 3, groundY: 0, topY: 4.4, base: 2, platform: 4 };
  assert.equal(counted(low, an, SA.photoOccluders.build({ towers: [tower] })), false);
  assert.equal(counted(low, an, SA.photoOccluders.build({ towers: [{ ...tower, x: 20 }] })), true);
  const giant = { x: 0, y: 0, z: 3, trunkR: 1.9, topY: 15, canopyR: 5 };
  assert.equal(counted(sub({ x: 0, y: 1, z: 0 }, { x: 0, y: 1, z: 8 }), animal(0, 8, 1), SA.photoOccluders.build({ giants: [giant] })), false);
});

test('a terrain ridge between the camera/player and the animal blocks; flat ground and the animal\'s own slope do not', () => {
  const cam = sub({ x: 0, y: 1.5, z: 0 }, { x: 0, y: 0.6, z: 8 }), an = animal(0, 8);
  const ridge = (x, z) => (z > 3 && z < 5 ? 4 : 0);
  assert.equal(counted(cam, an, [], { ground: ridge }), false);
  assert.equal(counted(cam, an, [], { ground: () => 0 }), true);
  assert.equal(counted(cam, an, []), true, 'no terrain function: unchanged');
  assert.equal(counted(cam, an, [], { ground: (x, z) => (z > 7.7 ? 5 : 0) }), true, 'the last stretch (the animal\'s own spot) is ignored');
  assert.equal(SA.photo.terrainBlocks((x, z) => (z > 3 && z < 5 ? 2 : 0), { x: 0, y: 8, z: 0 }, { x: 0, y: 0.6, z: 8 }), false, 'a high eye sees over a low ridge');
  assert.equal(SA.photo.terrainBlocks(null, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 9 }), false);
  assert.equal(SA.photo.terrainBlocks(ridge, { x: 0, y: 1, z: 0 }, { x: 0, y: 1, z: 0.5 }), false, 'a tiny segment is never terrain-blocked');
  const cam2 = { ...cam, position: { x: 0, y: 1.5, z: 0 }, player: { x: 0, y: 0.8, z: 3.5 } };   // the player stands IN the ridge's foot: only the camera ray crosses it
  assert.equal(counted(cam2, an, [], { ground: ridge }), false);
});

test('photo missions use the same occluders: a hidden subject gives no photo, no announcement and no cue; a clear one does', () => {
  const world = { vols: [] };
  const cam = sub({ x: 0, y: 6.8, z: 0 }, { x: 0, y: 0.6, z: 3 });
  const emitted = [], cues = [];
  const shutter = SA.photoShutter.create({
    camera: () => cam, animals: () => animal(0, 3), occluders: () => world.vols, ground: () => 0,
    emit: (p) => emitted.push(p), cue: () => cues.push('cue'), targets: () => ['oso'], many: () => false,
  });
  shutter.shoot();
  assert.equal(emitted.length, 1, 'clear: the photo counts');
  world.vols = SA.photoOccluders.build({ decor: [tree(0, 1.5)] });
  emitted.length = 0;
  shutter.shoot();
  assert.deepEqual([emitted.length, cues.length], [0, 0], 'blocked: nothing announced');
  // the walk list still works beside the volumes (placed props, big animals)
  world.vols = [];
  emitted.length = 0;
  const low = sub({ x: 0, y: 1, z: 0 }, { x: 0, y: 0.6, z: 4 });
  const withCircle = SA.photoShutter.create({ camera: () => low, animals: () => animal(0, 4), obstacles: () => [[0, 2, 0.8]], occluders: () => [], emit: (p) => emitted.push(p), targets: () => ['oso'] });
  withCircle.shoot();
  assert.equal(emitted.length, 0);
});

test('the real world data builds real volumes (jungle giants, logs, desert, mountain, grotto, towers, the station and its roof)', () => {
  const man = fs.readFileSync('game/manifest.js', 'utf8');
  const files = [...man.matchAll(/'(game\/[^']+\.js)'/g)].map((m) => m[1]).filter((f) => !/\/render\/|\/ui\/|main\.js|vendor/.test(f));
  const W = loadGame(files);
  const lay = W.station.layout(), o = lay.roof.overhang;
  const vols = W.photoOccluders.build({
    giants: W.junglePlan.get().giants,
    solids: [].concat(W.fallenLogs.solids(), W.desertPlan.solids(), W.mountainPlan.solids(), W.grottoPlan.solids().map((s) => [s[0], s[1], s[2], 2.4])),
    towers: W.lookouts.towers(), boxes: W.station.collisionBoxes(), ground: W.map.groundHeight,
    roof: { x0: lay.cx - lay.halfW - o, x1: lay.cx + lay.halfW + o, z0: lay.cz - lay.halfD - o, z1: lay.cz + lay.halfD + o, y: lay.roof.y, thickness: lay.roof.thickness },
  });
  assert.ok(W.junglePlan.get().giants.length > 0 && W.lookouts.towers().length > 0);
  assert.ok(vols.length > W.junglePlan.get().giants.length * 2 + W.lookouts.towers().length * 5);
  assert.ok(vols.every((v) => (v.half ? v.half.x > 0 && v.half.y > 0 && v.half.z > 0 : v.radius > 0) && Number.isFinite(v.centre.y)));
});

test('the module is pure, listed in index.html and the bundle manifest, and wired in the scene and main', () => {
  const src = fs.readFileSync('game/photo-occluders.js', 'utf8');
  assert.ok(!/THREE|document\./.test(src.replace(/\/\*[\s\S]*?\*\//, '')));
  assert.ok(fs.readFileSync('index.html', 'utf8').includes('game/photo-occluders.js'));
  assert.ok(fs.readFileSync('game/manifest.js', 'utf8').includes('game/photo-occluders.js'));
  assert.ok(/photoOccluders: photoOccluders/.test(fs.readFileSync('game/render/scene.js', 'utf8')));
  assert.ok(/occluders: stage\.photoOccluders/.test(fs.readFileSync('game/main.js', 'utf8')));
});
