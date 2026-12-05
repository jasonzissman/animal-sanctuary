// AS-0726 (follow-up of AS-0721 / AS-0704): solid habitat props the player places are footprints in SA.solids, so wanderers keep clear of them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js', 'game/data/vocab.js',
  'game/map.js', 'game/save.js', 'game/data/props.js', 'game/animal-plan.js', 'game/solids.js', 'game/habitat.js', 'game/sandbox.js', 'game/wander.js'];

function setup(stars = 20) {
  const SA = loadGame(FILES);
  SA.save.reset();
  SA.save.update({ stars });
  SA.solids.build({ entries: [] });   // an empty static world: only the placed props are in it
  return SA;
}

// First grid cell in `biome` where the prop can be placed.
function spot(SA, propId, biome, skip = 0) {
  const G = SA.habitat.GRID;
  let n = 0;
  for (let x = -38; x <= 38; x += G) {
    for (let z = -22; z <= 22; z += G) {
      if (SA.map.biomeAt(x) === biome && SA.habitat.check(propId, x, z).ok && n++ === skip) return { x, z };
    }
  }
  throw new Error('no spot');
}

const placedEntries = (SA) => [...SA.solids.query(-1e4, -1e4, 2e4)].filter((e) => e.kind === 'prop').map((e) => ({ x: e.x, z: e.z, r: e.r }));

test('placing a solid prop adds its footprint to SA.solids; removing it takes it out', () => {
  const SA = setup();
  const s = spot(SA, 'arbol', 'bosque');
  assert.equal(SA.solids.blocked(s.x, s.z, 0.2), false);
  const res = SA.habitat.place('arbol', s.x, s.z);
  assert.equal(res.status, 'placed');
  assert.equal(SA.solids.blocked(s.x, s.z, 0.2), true);
  assert.deepEqual(placedEntries(SA), [{ x: s.x, z: s.z, r: SA.data.get('props', 'arbol').radius }]);
  assert.equal(SA.solids.list().length, 0, 'not in list(): the walking player already gets solid props through SA.blocking.solidProps');
  assert.equal(SA.habitat.remove(res.prop.id).status, 'removed');
  assert.equal(SA.solids.blocked(s.x, s.z, 0.2), false);
  assert.deepEqual(placedEntries(SA), []);
});

test('non-solid props (flowers, bridge) are never added', () => {
  const SA = setup();
  const f = spot(SA, 'flores', 'bosque');
  assert.equal(SA.habitat.place('flores', f.x, f.z).status, 'placed');
  assert.equal(SA.solids.blocked(f.x, f.z, 0.2), false);
  assert.deepEqual(placedEntries(SA), []);
  assert.equal(SA.solids.setPlaced([{ prop: 'flores', x: 1, z: 1 }, { prop: 'puente', x: 3, z: 3 }, { prop: 'nope', x: 5, z: 5 }, null, { prop: 'arbol', x: NaN, z: 0 }]).length, 0);
});

test('props restored from the save are added on load (sandbox.restore) and survive a world rebuild', () => {
  const SA = setup();
  const a = spot(SA, 'arbol', 'bosque'), b = spot(SA, 'charca', 'bosque', 3);
  SA.habitat.place('arbol', a.x, a.z);
  SA.habitat.place('charca', b.x, b.z);
  SA.solids.setPlaced([]);   // a fresh page load: the save holds the props, SA.solids does not know them yet
  assert.deepEqual(placedEntries(SA), []);
  const added = [];
  SA.sandbox.create({ view: {}, scene: { add: (r) => added.push(r.id) }, audio: {} }).restore();
  assert.equal(added.length, 2);
  assert.equal(placedEntries(SA).length, 2);
  assert.equal(SA.solids.blocked(a.x, a.z, 0.2), true);
  SA.solids.build({ entries: [{ kind: 'tree', shape: 'circle', x: 500, z: 500, r: 1 }] });
  assert.equal(SA.solids.blocked(b.x, b.z, 0.2), true, 'a rebuild of the static world keeps the placed props');
  assert.equal(SA.solids.blocked(500, 500, 0.2), true);
});

test('a low solid prop keeps its data height as h', () => {
  const SA = setup();
  SA.data.register('props', [{ ...SA.data.get('props', 'arbol'), id: 'piedra', height: 0.8 }]);
  const [e] = SA.solids.setPlaced([{ prop: 'piedra', x: 2, z: 4 }]);
  assert.equal(e.h, 0.8);
  assert.equal(SA.solids.list().length, 0);
});

test('wandering animals keep their body clear of a placed prop (no avoid list given)', () => {
  const SA = setup();
  const s = spot(SA, 'arbol', 'bosque');
  const R = SA.data.get('props', 'arbol').radius, body = 0.5;
  const home = { x: s.x + R + body + 0.6, z: s.z };
  const walk = (seed, movement) => {
    const w = SA.wander.create({ movement, biome: 'bosque', home, seed, bodyRadius: body, radius: 4 });
    let worst = 0, inside = false;
    for (let t = 0; t < 120; t += 1 / 20) {
      const p = w.update(1 / 20);
      worst = Math.max(worst, SA.solids.depth(p.x, p.z, body));
      if (Math.hypot(p.x - s.x, p.z - s.z) < R) inside = true;
    }
    return { worst, inside };
  };
  const seeds = [1, 2, 3, 4, 5, 6, 7, 8], moves = ['corre', 'salta', 'nada'];
  // Without the prop registered in SA.solids the same walks do wander into the tree's keep-clear circle (the bug).
  let bugSeen = 0;
  for (const seed of seeds) for (const m of moves) if (walk(seed, m).inside) bugSeen++;
  assert.equal(bugSeen > 0, true, 'sanity: unprotected animals do enter the prop circle');
  assert.equal(SA.habitat.place('arbol', s.x, s.z).status, 'placed');
  for (const seed of seeds) {
    for (const m of moves) {
      const r = walk(seed, m);
      assert.equal(r.worst, 0, `${m}/${seed}: body overlapped the placed tree by ${r.worst}`);
      assert.equal(r.inside, false, `${m}/${seed}: centre entered the tree circle`);
    }
  }
});
