import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

// AS-0662 / AS-0677: the chase camera is never left inside a bush / low foliage volume. Plants are soft for the player, so they are not in
// SA.blocking; the camera gets them through SA.groundCoverPlan.foliageNear (data `volume`) and SA.camera.foliageLift (a bounded eye lift:
// pulling the camera in raised it to a near top-down shot).
const SA = loadGame(['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/decor.js', 'game/data/plants.js',
  'game/map.js', 'game/peaks.js', 'game/save.js', 'game/station.js', 'game/player.js', 'game/decor-plan.js', 'game/ground-cover-plan.js', 'game/camera.js']);
const C = SA.camera;
const G = SA.groundCoverPlan;
const plain = (o) => JSON.parse(JSON.stringify(o));   // arrays made inside the vm are from another realm: compare plain copies

test('an eye standing over a bush is lifted just above its top; the lift never exceeds the ceiling', () => {
  const bush = [0, 8, 0.7, 1.1];   // x, z, radius, top (1.1 m up)
  const lifted = C.foliageLift({ x: 0, y: 0.6, z: 8 }, [bush], 5);   // an eye on a slope, 0.6 m up: inside the bush's height band
  assert.ok(Math.abs(lifted - (1.1 + C.DEFAULTS.foliageMargin)) < 1e-9, `just over the top: ${lifted}`);
  assert.equal(C.foliageLift({ x: 0, y: 0.6, z: 8 }, [[0, 8, 0.7, 50]], 2), 2, 'a huge volume only lifts to the ceiling');
  assert.equal(C.foliageLift({ x: 0, y: 3, z: 8 }, [[0, 8, 0.7, 50]], 2), 3, 'an eye already above the ceiling is never lowered');
});

test('a camera high above the foliage (open ground, ~3 m up), or beside it, is untouched: framing unchanged', () => {
  const bush = [0, 8, 0.7, 1.1];
  assert.equal(C.foliageLift({ x: 0, y: 3.2, z: 8 }, [bush], 5), 3.2);
  assert.equal(C.foliageLift({ x: 4, y: 0.6, z: 8 }, [bush], 5), 0.6, 'a bush off to the side');
  assert.equal(C.foliageLift({ x: 0, y: 0.6, z: 8 }, [], 5), 0.6);
});

test('junk is ignored', () => {
  assert.equal(C.foliageLift({ x: 0, y: 0.6, z: 8 }, null, 5), 0.6);
  assert.ok(Number.isNaN(C.foliageLift(null, [[0, 8, 0.7, 1.1]], 5)));
  assert.equal(C.foliageLift({ x: 0, y: 0.6, z: 8 }, [null, [0, 8, 0.7, NaN]], 5), 0.6);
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

test('in the real plan, a low eye over bosque cover is lifted above the bush it stands in', () => {
  const entry = G.plan().find((e) => e.plant === 'arbusto');
  const vols = G.foliageNear(entry.x, entry.z, 3);
  const y = C.foliageLift({ x: entry.x, y: entry.y + 0.2, z: entry.z }, vols, entry.y + 5);
  assert.ok(y > entry.y + 0.2, `lifted: ${y}`);
});
