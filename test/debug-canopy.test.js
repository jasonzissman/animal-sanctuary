import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

// AS-0628: index.html#canopy=<animalId> starts up the nearest palm with that animal perched in it (debug only).
const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js',
  'game/map.js', 'game/perch.js', 'game/debug.js'];
const setup = () => loadGame(FILES, {});
const palm = (x, z) => ({ x, z, y: 0, scale: 1, kind: 'palm' });
// A selva x (the palm's biome decides its perch spots)
const selvaX = (SA) => { for (let x = -100; x < 100; x++) if (SA.map.biomeAt(x) === 'selva') return x; throw new Error('no selva'); };

test('parseCanopy returns a known animal id, else null', () => {
  const D = setup().debug;
  assert.equal(D.parseCanopy('#canopy=tucan'), 'tucan');
  assert.equal(D.parseCanopy('#at=1,2&canopy=mono'), 'mono');
  assert.equal(D.parseCanopy('canopy=mono&open=grownup'), 'mono');
  for (const bad of [undefined, null, 42, '', '#', '#canopy=', '#canopy=nope', '#canopy=Tucan', '#canopy=1tucan', '#canopy=tucan!', '#xcanopy=tucan', '#canopy=crow'])
    assert.equal(D.parseCanopy(bad), null, String(bad));
  assert.equal(D.parseCanopy('#canopy=zzz', (id) => id === 'zzz'), 'zzz');
  assert.equal(D.parseCanopy('#canopy=tucan', () => { throw new Error('boom'); }), null);
});

test('canopySpot picks the palm nearest the reference, with a ground point in climbing range and a perch spot on it', () => {
  const SA = setup(), D = SA.debug, x = selvaX(SA);
  const trees = [{ x, z: 0, kind: 'jungle' }, palm(x + 10, 0), palm(x + 30, 0)];
  const s = D.canopySpot(trees, { x: x + 12, z: 4 });
  assert.equal(s.tree, trees[1]);                                             // the nearer palm, never the non-palm
  assert.ok(Math.abs(Math.hypot(s.ground.x - s.tree.x, s.ground.z - s.tree.z) - 2) < 1e-9);
  assert.ok(s.ground.z > 0, 'on the ref side of the trunk');
  assert.ok(Math.hypot(s.perch.x - s.tree.x, s.perch.z - s.tree.z) < 1);      // on the palm's branch ring
  assert.ok(Math.abs(s.perch.y - SA.perch.KINDS.palm.height) < 1e-9);
  assert.ok(D.canopySpot(trees, null).tree.kind === 'palm');                   // no ref: measured from the origin
  assert.equal(D.canopySpot([{ x, z: 0, kind: 'jungle' }], null), null);       // no palm
  assert.equal(D.canopySpot(null, null), null);
  assert.equal(D.canopySpot([palm(NaN, 0), null], null), null);
});

test('applyCanopy perches the animal, stands the player at the palm and climbs it; never throws', () => {
  const SA = setup(), D = SA.debug, x = selvaX(SA), trees = [palm(x, 0)];
  const log = [];
  const deps = () => ({ trees, ref: { x, z: 5 }, rig: { teleport: (a, b) => log.push(['tp', a, b]), climbTree: (t) => log.push(['climb', t]) },
    perch: (id, t) => { log.push(['perch', id, t]); return true; } });
  assert.equal(D.applyCanopy('', deps()), false);
  assert.equal(D.applyCanopy('#canopy=nope', deps()), false);
  assert.equal(D.applyCanopy('#canopy=tucan', null), false);
  assert.equal(D.applyCanopy('#canopy=tucan', { ...deps(), trees: [] }), false);
  assert.equal(D.applyCanopy('#canopy=tucan', { ...deps(), perch: () => false }), false);
  assert.deepEqual(log, []);                                                   // nothing moved on any no-op
  assert.equal(D.applyCanopy('#canopy=tucan', deps()), true);
  assert.deepEqual(log.map((l) => l[0]), ['perch', 'tp', 'climb']);
  assert.equal(log[0][1], 'tucan');
  assert.equal(log[2][1], trees[0]);
  log.length = 0;
  assert.equal(D.applyCanopy(`#at=${x},-9&canopy=mono`, deps()), true);        // #at is the reference for the nearest palm
  assert.ok(log[1][2] < 0, 'ground point on the #at side');
  assert.equal(D.applyCanopy('#canopy=tucan', { ...deps(), rig: { teleport() { throw new Error('boom'); }, climbTree() {} } }), false);
});
