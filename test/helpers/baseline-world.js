// A reference world for density tests that compare the shipped map against the pre-growth baseline (the 224 x 72 map the placement counts were tuned on,
// SA.map.BASE). It loads the real game/map.js with only the BOUNDS line replaced, through loadShipped, so tests do not depend on loadGame's baseline swap.
//   const base = loadBaseline(FILES);   // same files, 224 x 72 BOUNDS
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadShipped } from './vm.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const BOUNDS_LINE = /var BOUNDS = \{[^}]*\};/;
export const BASELINE_SIZE = { width: 224, depth: 72 };   // = SA.map.BASE (width x depth)
let baselineMap = null;

function baselineMapFile() {
  if (baselineMap) return baselineMap;
  const src = fs.readFileSync(path.resolve(ROOT, 'game/map.js'), 'utf8');
  if (!BOUNDS_LINE.test(src)) throw new Error('test/helpers/baseline-world.js: no BOUNDS line in game/map.js');
  const hw = BASELINE_SIZE.width / 2, hd = BASELINE_SIZE.depth / 2;
  baselineMap = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sa-baseline-world-')), 'map.js');
  fs.writeFileSync(baselineMap, src.replace(BOUNDS_LINE, `var BOUNDS = { minX: ${-hw}, maxX: ${hw}, minZ: ${-hd}, maxZ: ${hd} };`));
  return baselineMap;
}

export function loadBaseline(files, extraGlobals = {}) {
  return loadShipped(files.map((f) => (f === 'game/map.js' ? baselineMapFile() : f)), extraGlobals);
}
