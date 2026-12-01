import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// AS-0664 (AS-0663 follow-up): beside the raised station pad (floorY 0.6 over natural ground ~ -0.7) the chase-camera eye is 3.2 m over the pad, so an oak
// crown there can sit AT the eye and hide the avatar's legs. SA.decorPlan keeps such crowns away from the station (fix in the scene, not the camera).
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILES = ['game/vendor/three.min.js', 'game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/decor.js',
  'game/map.js', 'game/peaks.js', 'game/terrain-color.js', 'game/camera.js', 'game/chase-cam.js', 'game/perch.js', 'game/station.js', 'game/decor-plan.js', 'game/render/trees.js'];
const ctx = vm.createContext({ console });
ctx.window = ctx; ctx.self = ctx;
for (const f of FILES) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
const { SA, THREE } = ctx;

const SEEDS = [42, 7, 99, 1234, 2026];
const FLOOR = SA.station.layout().floorY;
const EYE = FLOOR + SA.chaseCam.DEFAULTS.height;
const T = SA.render.trees.create(THREE);
const oaks = (seed) => SA.decorPlan.plan({ seed }).filter((e) => e.decor === 'roble');

test('the eye over the station pad is 3.2 m above the pad', () => {
  assert.ok(Math.abs(SA.chaseCam.DEFAULTS.height - 3.2) < 1e-9);
  assert.ok(EYE > FLOOR);
});

test('no oak crown covers the chase eye height within the clearance around the station pad (several seeds)', () => {
  for (const seed of SEEDS) {
    const list = oaks(seed);
    assert.ok(list.length > 5, 'oaks are still planted elsewhere');
    for (const e of list) {
      if (!SA.station.inFootprint(e.x, e.z, SA.decorPlan.CAM_CLEAR)) continue;
      const g = T.build('oak', e.size, e.tint);
      g.position.y = e.y; g.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(g.userData.foliage);
      assert.ok(!(box.min.y <= EYE && box.max.y >= EYE), `seed ${seed}: oak at (${e.x.toFixed(1)}, ${e.z.toFixed(1)}) crown ${box.min.y.toFixed(2)}..${box.max.y.toFixed(2)} covers eye ${EYE}`);
    }
  }
});

test('the rule is what keeps them out: crownCoversEye is true for a low oak spot beside the pad and false far away', () => {
  const L = SA.station.layout(), near = SA.decorPlan.crownCoversEye(L.cx + L.halfW + 3, L.cz, [4.1, 5.6]);
  assert.equal(near, true);
  assert.equal(SA.decorPlan.crownCoversEye(L.cx + L.halfW + 3, L.cz, null), false);
  assert.equal(SA.decorPlan.crownCoversEye(L.cx + 60, L.cz, [4.1, 5.6]), false);
});

test('the decor plan keeps its own station clearance (1 m past the footprint); the 1.5 m rule for habitat props is untouched', () => {
  for (const seed of SEEDS) for (const e of SA.decorPlan.plan({ seed })) assert.ok(!SA.station.inFootprint(e.x, e.z, 1), `seed ${seed}: ${e.decor} at (${e.x.toFixed(1)}, ${e.z.toFixed(1)})`);
});
