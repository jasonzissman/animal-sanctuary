// Loads classic game scripts (game/*.js) into a node:vm context with a fake `window`,
// so pure game logic is unit-testable without a browser, THREE or a DOM.
//   const SA = loadGame(['game/sa.js', 'game/data-registry.js']);
// Paths are relative to the repo root. Each call returns a fresh, isolated SA.
// `extraGlobals` (optional) are added to the context, e.g. { localStorage: stub }.
import vm from 'node:vm';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

// AS-0739: the shipped map grew to 320 x 100. Most older tests pin coordinates, counts and camera spots measured on the 224 x 72 map, so by default
// `game/map.js` is loaded with that baseline BOUNDS line (every other module is the real file and follows BOUNDS). `loadShipped` loads the real map.
// New tests should be BOUNDS-relative and use loadShipped; world-density / world-scale / save-world check the shipped map explicitly.
const SHIPPED_BOUNDS = 'var BOUNDS = { minX: -160, maxX: 160, minZ: -50, maxZ: 50 };';
const BASELINE_BOUNDS = 'var BOUNDS = { minX: -112, maxX: 112, minZ: -36, maxZ: 36 };';
let baselineMap = null;
function baselineMapFile() {
  if (baselineMap) return baselineMap;
  const abs = path.resolve(ROOT, 'game/map.js'), src = fs.readFileSync(abs, 'utf8');
  if (!src.includes(SHIPPED_BOUNDS)) throw new Error('test/helpers/vm.js: the BOUNDS line in game/map.js changed; update SHIPPED_BOUNDS');
  baselineMap = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sa-baseline-map-')), 'map.js');
  fs.writeFileSync(baselineMap, src.replace(SHIPPED_BOUNDS, BASELINE_BOUNDS));
  return baselineMap;
}

/** The source of a game file (path relative to the repo root, or absolute) for tests that run scripts through their own vm context; game/map.js gets the baseline BOUNDS. */
export function gameSource(file) {
  const abs = path.resolve(ROOT, file), src = fs.readFileSync(abs, 'utf8');
  return abs === path.resolve(ROOT, 'game/map.js') ? src.replace(SHIPPED_BOUNDS, BASELINE_BOUNDS) : src;
}

export function loadShipped(files, extraGlobals = {}) { return loadGame(files, extraGlobals, true); }

export function loadGame(files, extraGlobals = {}, shipped = false) {
  const ctx = vm.createContext({ console, ...extraGlobals });
  ctx.window = ctx;
  for (const file of files) {
    if (typeof file === 'function') { file(ctx.window.SA); continue; }   // stub installer: (SA) => void
    const abs = !shipped && file === 'game/map.js' ? baselineMapFile() : path.resolve(ROOT, file);
    vm.runInContext(fs.readFileSync(abs, 'utf8'), ctx, { filename: abs });
  }
  return ctx.window.SA;
}
