import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

// AS-0617: index.html#follow=<animalId> starts with that animal following you, by a tree and a rock (debug only).
const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js', 'game/data/vocab.js',
  'game/data/decor.js', 'game/save.js', 'game/map.js', 'game/follow-unstick.js', 'game/follow.js', 'game/sleep.js', 'game/data/names.js', 'game/names.js',
  'game/data/badges.js', 'game/badges.js', 'game/rescue-log.js', 'game/friend.js', 'game/debug.js'];
const storage = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };
const setup = () => { const SA = loadGame(FILES, { localStorage: storage(), setTimeout: (fn) => { fn(); return 1; }, clearTimeout() {} }); SA.save.load(); return SA; };
const kindOf = (id) => (id === 'pino' ? 'tree' : id === 'roca' ? 'rock' : null);

test('parseFollow returns a known animal id, else null', () => {
  const SA = setup(), D = SA.debug;
  assert.equal(D.parseFollow('#follow=conejo'), 'conejo');
  assert.equal(D.parseFollow('#at=1,2&follow=conejo'), 'conejo');
  assert.equal(D.parseFollow('follow=conejo&open=grownup'), 'conejo');
  for (const bad of [undefined, null, 5, '', '#', '#follow=', '#follow=nope', '#follow=Conejo', '#follow=conejo2', '#follow=conejo;x', '#follow=__proto__', '#refollow=conejo', '#follow=../x'])
    assert.equal(D.parseFollow(bad), null, String(bad));
  assert.equal(D.parseFollow('#follow=zzz', (id) => id === 'zzz'), 'zzz');   // an injected check wins over the data
  assert.equal(D.parseFollow('#follow=conejo', () => { throw new Error('boom'); }), null);
});

test('parseFollow says no when the animal data is not loaded', () => {
  const D = loadGame(['game/sa.js', 'game/debug.js']).debug;
  assert.equal(D.parseFollow('#follow=conejo'), null);
});

test('followSpot picks the tree + rock pair nearest the reference, with the player 3 m off the middle', () => {
  const D = setup().debug;
  const plan = [{ decor: 'pino', x: 0, z: 0 }, { decor: 'roca', x: 2, z: 0 }, { decor: 'pino', x: 20, z: 0 }, { decor: 'roca', x: 22, z: 0 }, { decor: 'flor', x: 21, z: 1 }];
  const s = D.followSpot(plan, kindOf, { x: 30, z: 0 });
  assert.deepEqual([s.tree.x, s.rock.x, s.x, s.z], [20, 22, 21, 0]);
  assert.deepEqual({ ...s.player }, { x: 24, z: 0 });
  assert.equal(D.followSpot(plan, kindOf, { x: -5, z: 0 }).x, 1);
  assert.equal(D.followSpot(plan, kindOf, null).x, 1);                      // no ref: the origin
  assert.equal(D.followSpot(plan, kindOf, { x: 0, z: 0 }, 1), null);        // pairs too far apart
  assert.equal(D.followSpot([{ decor: 'pino', x: 0, z: 0 }], kindOf, null), null);   // a tree but no rock
  assert.equal(D.followSpot(null, kindOf, null), null);
  assert.equal(D.followSpot(plan, null, null), null);
});

test('applyFollow starts the friend by the pair, teleports only without #at, and never throws', () => {
  const SA = setup(), D = SA.debug;
  const plan = [{ decor: 'pino', x: 10, z: 10 }, { decor: 'roca', x: 12, z: 10 }];
  const tp = [];
  const deps = { friend: SA.friend, plan, kindOf, ref: { x: 0, z: 0 }, teleport: (x, z) => tp.push([x, z]) };
  assert.equal(D.applyFollow('', deps), false);
  assert.equal(D.applyFollow('#follow=nope', deps), false);
  assert.equal(D.applyFollow('#follow=conejo', { ...deps, plan: [] }), false);
  assert.equal(D.applyFollow('#follow=conejo', null), false);
  assert.equal(SA.friend.current(), null);
  assert.equal(D.applyFollow('#follow=conejo', deps), true);
  assert.equal(tp.length, 1);
  assert.equal(SA.friend.current().animalId, 'conejo');
  assert.equal(SA.save.get().friend, undefined);                              // never saved
  assert.equal(D.applyFollow('#at=5,5&follow=conejo', deps), true);
  assert.equal(tp.length, 1);                                                 // #at already placed the player
  assert.equal(D.applyFollow('#follow=conejo', { ...deps, friend: { debugFollow() { throw new Error('boom'); } } }), false);
});

test('a debug friend starts at the spot, follows the player, and the board choice replaces it', () => {
  const SA = setup();
  assert.equal(SA.friend.debugFollow('nope', { x: 1, z: 1 }), false);
  assert.equal(SA.friend.debugFollow('conejo', { x: -8, z: 12 }), true);
  const p = { x: -8, z: 14.5, heading: 0, lift: 0 };
  const v = SA.friend.step(1 / 30, p, []);
  assert.equal(v.animalId, 'conejo');
  assert.ok(Math.hypot(v.x - -8, v.z - 12) < 0.5, 'starts by the tree and rock, not behind the player');
  SA.friend.chooseNone();
  assert.equal(SA.friend.current(), null);
  assert.equal(SA.friend.step(1 / 30, p, []), null);
  SA.friend.debugFollow('conejo');
  SA.friend.clear();
  assert.equal(SA.friend.current(), null);
});
