import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// AS-0663: the chase camera sits 3.2 m over the avatar's feet and never moves for trees (docs/DIRECTION.md "Camera"), so the broad
// canopies of the woods and the jungle must hang above that eye height: walking among them never puts the lens inside a crown.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILES = ['game/vendor/three.min.js', 'game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/decor.js',
  'game/map.js', 'game/peaks.js', 'game/terrain-color.js', 'game/camera.js', 'game/chase-cam.js', 'game/perch.js', 'game/decor-plan.js', 'game/render/trees.js'];
const ctx = vm.createContext({ console });
ctx.window = ctx; ctx.self = ctx;
for (const f of FILES) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
const { SA, THREE } = ctx;

const EYE = SA.chaseCam.DEFAULTS.height;
const MARGIN = 0.1;                                    // the lens needs a little room under the leaves
const SMALLEST = 0.8;                                  // the smallest tree size SA.decorPlan hands out ('tree' sizes are 0.8..1.4)
const BROAD = ['jungle', 'oak', 'birch', 'palm', 'kapok'];   // the bosque and selva crowns the westward / jungle walks pass through

test('the smallest broad canopy of the bosque and selva still hangs above the chase camera eye', () => {
  const T = SA.render.trees.create(THREE);
  for (const kind of BROAD) {
    const g = T.build(kind, SMALLEST, 0.5);
    g.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(g.userData.foliage);
    assert.ok(box.min.y >= EYE + MARGIN, `${kind}: underside ${box.min.y.toFixed(2)} m at size ${SMALLEST} must clear the eye at ${EYE} m`);
  }
});

test('the planned tree sizes never go below the smallest the canopy check uses', () => {
  const trees = SA.decorPlan.plan().filter((e) => SA.data.get('decor', e.decor).kind);
  assert.ok(trees.length > 100);
  for (const e of trees) assert.ok(e.size >= SMALLEST - 1e-9, `${e.decor} size ${e.size}`);
});

test('every canopy still reaches its perch height (the standing surface is not buried or floating)', () => {
  const T = SA.render.trees.create(THREE);
  for (const kind of BROAD.filter((k) => k !== 'kapok')) {   // the kapok's high second tuft was always above its perch
    const g = T.build(kind, 1, 0.5);
    g.updateMatrixWorld(true);
    const top = new THREE.Box3().setFromObject(g.userData.foliage).max.y, h = SA.perch.KINDS[kind].height;
    assert.ok(Math.abs(top - h) <= 0.7 && top >= h - 0.15, `${kind}: foliage top ${top.toFixed(2)} vs perch ${h}`);
  }
});
