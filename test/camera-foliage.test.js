import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

// AS-0662: the chase camera is never left inside a bush / low foliage volume. Plants are soft for the player, so they are not in SA.blocking;
// the camera gets them through SA.groundCoverPlan.foliageNear (data `volume`) and SA.camera.foliageBlockers -> clearPath.
const SA = loadGame(['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/decor.js', 'game/data/plants.js',
  'game/map.js', 'game/peaks.js', 'game/save.js', 'game/station.js', 'game/player.js', 'game/decor-plan.js', 'game/ground-cover-plan.js', 'game/camera.js']);
const C = SA.camera;
const G = SA.groundCoverPlan;
const plain = (o) => JSON.parse(JSON.stringify(o));   // arrays made inside the vm are from another realm: compare plain copies
const player = { x: 0, z: 0 };
const want = { x: 0, z: 8 };   // the camera wants to sit 8 m behind (south of) the player

test('a bush between the player and the wanted camera spot pulls the camera in short of it', () => {
  const bush = [0, 5, 0.7, 1.1];   // x, z, radius, top (1.1 m up)
  const blockers = C.foliageBlockers({ y: 0.6 }, [bush]);   // an eye on a slope, 0.6 m up: inside the bush's height band
  assert.deepEqual(plain(blockers), [[0, 5, 0.7]]);
  const d = C.clearPath(player, want, blockers);
  assert.ok(d < 5 - 0.7, `camera stops short of the bush: ${d}`);
  assert.ok(d >= C.DEFAULTS.minClear, 'but never closer than minClear');
  assert.ok(Math.abs(d - (5 - 0.7 - C.DEFAULTS.camMargin)) < 1e-9, `just outside it with the margin: ${d}`);
});

test('a camera high above the foliage (open ground, ~3 m up) is untouched: framing unchanged', () => {
  const bush = [0, 5, 0.7, 1.1];
  assert.deepEqual(plain(C.foliageBlockers({ y: 3.2 }, [bush])), []);
  assert.equal(C.clearPath(player, want, C.foliageBlockers({ y: 3.2 }, [bush])), 8);
  assert.equal(C.clearPath(player, want, C.foliageBlockers({ y: 3.2 }, [])), 8);
});

test('bushes off to the side or behind the player do not move the camera; junk is ignored', () => {
  const side = [4, 5, 0.7, 1.1], behind = [0, -5, 0.7, 1.1];
  assert.equal(C.clearPath(player, want, C.foliageBlockers({ y: 0.6 }, [side, behind])), 8);
  assert.deepEqual(plain(C.foliageBlockers({ y: 0.6 }, null)), []);
  assert.deepEqual(plain(C.foliageBlockers(null, [[0, 5, 0.7, 1.1]])), []);
  assert.deepEqual(plain(C.foliageBlockers({ y: 0.6 }, [null, [0, 5, 0.7, NaN]])), []);
});

test('the data marks the bosque bush and low foliage with a volume; flowers stay out', () => {
  const byId = (id) => SA.data.all('plant').find((p) => p.id === id);
  assert.deepEqual(plain(byId('arbusto').volume), [0.7, 0.75]);
  for (const id of ['helecho', 'hojagrande', 'matorral']) assert.ok(byId(id).volume, id);
  assert.equal(byId('floralpina').volume, undefined);
  assert.throws(() => SA.data.register('plant', [{ id: 'bad', biome: 'bosque', family: 'bush', shape: 'bush', count: 50, scale: [1, 1.2],
    tints: ['#112233', '#223344', '#334455'], sway: 0.1, volume: [0, 1] }]), /volume/);
});

test('foliageNear lists the planned bushes around a point, sized by their placed scale, and is deterministic', () => {
  const entry = G.plan().find((e) => e.plant === 'arbusto');
  const near = G.foliageNear(entry.x, entry.z, 1);
  const hit = near.find((v) => v[0] === entry.x && v[1] === entry.z);
  assert.ok(hit, 'the bush itself is listed');
  assert.ok(Math.abs(hit[2] - 0.7 * entry.scale) < 1e-9);
  assert.ok(Math.abs(hit[3] - (entry.y + 0.75 * entry.scale)) < 1e-9);
  assert.deepEqual(plain(G.foliageNear(entry.x, entry.z, 1)), plain(near));
  assert.ok(near.every((v) => Math.hypot(v[0] - entry.x, v[1] - entry.z) <= 1));
  assert.deepEqual(plain(G.foliageNear(1e5, 1e5, 5)), [], 'far outside the map there is nothing');
});

test('in the real plan, a low camera looking back through bosque cover is stopped before every bush on its line', () => {
  const entry = G.plan().find((e) => e.plant === 'arbusto');
  const p = { x: entry.x, z: entry.z - 6 }, w = { x: entry.x, z: entry.z + 2 };   // the bush sits between the player and the camera
  const blockers = C.foliageBlockers({ y: entry.y + 0.6 }, G.foliageNear(p.x, p.z, 12));
  const d = C.clearPath(p, w, blockers);
  assert.ok(d < 8, `pulled in: ${d}`);
});
