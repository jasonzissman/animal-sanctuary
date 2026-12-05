import { loadGame } from './helpers/vm.js';
const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js','game/map.js', 'game/animal-plan.js', 'game/solids.js', 'game/footprint.js', 'game/spacing.js', 'game/wander.js'];
const SA = loadGame(FILES);
const part = (key, color, scale, count, offset, extra = {}) => ({ part: key, color, scale, count, offset, ...extra });
const GIRAFFE = { id: 'j', traits: { size: 'grande' }, parts: [
  part('cuerpo', '#d9a441', [1.0, 0.9, 1.8], 1, [0, 2.0, 0]),
  part('cuello', '#d9a441', [0.3, 2.0, 0.3], 1, [0, 3.2, 1.0], { rot: [0.7, 0, 0] }),
  part('cabeza', '#d9a441', [0.45, 0.45, 0.9], 1, [0, 4.1, 2.1]),
  part('cola', '#c28a2c', [0.1, 0.1, 0.5], 1, [0, 2.2, -1.0], { builder: 'tube' })] };
const fp = SA.footprint.of(GIRAFFE);
console.log(JSON.stringify(fp));
const trunk = { x: 70, z: -8, r: 1.6 };
SA.solids.build({ entries: [{ kind: 'giant', shape: 'circle', ...trunk }] });
const w = SA.wander.create({ movement: 'corre', biome: 'desierto', home: { x: 70, z: -10.2 }, seed: 1, radius: 4, bodyRadius: 1, footprint: fp });
let prev = null;
for (let t = 0; t < 120; t += 1 / 20) {
  const p = w.update(1 / 20);
  const d = SA.footprint.depth(fp, p.x, p.z, p.heading);
  if (d > 1e-6) { console.log('t', t.toFixed(2), JSON.stringify(p), d, 'prev', JSON.stringify(prev), 'state', w.state().mode); break; }
  prev = { ...p, d };
}
