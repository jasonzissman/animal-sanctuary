import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

// AS-0467: the pure "Mis amigos" board model (SA.friendsBoard) and the saved explicit "none" friend choice.
const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js', 'game/data/vocab.js',
  'game/save.js', 'game/map.js', 'game/follow-unstick.js', 'game/follow.js', 'game/sleep.js', 'game/data/names.js', 'game/names.js', 'game/data/badges.js', 'game/badges.js',
  'game/rescue-log.js', 'game/friend.js', 'game/friends-board.js'];

function fakeStorage(initial = {}) {
  const m = new Map(Object.entries(initial));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), _m: m };
}
function setup(storage = fakeStorage()) {
  const calls = [];
  const SA = loadGame(FILES, { localStorage: storage, SAT: { track: (t, f) => calls.push([t, f]) }, setTimeout: (fn) => { fn(); return 1; }, clearTimeout() {} });
  SA.save.load();
  return { SA, calls, storage };
}
const rescue = (SA, ...ids) => ids.forEach((animalId, i) => SA.rescueLog.record({ animalId, need: 'thorn', biome: 'bosque', night: false, date: '2026-11-0' + (i + 1) }));
const player = { x: -10, z: 10, heading: 0, lift: 0 };

test('cards lists every rescued animal plus a final Ninguno card; nothing is current before a choice', () => {
  const { SA } = setup();
  assert.deepEqual(Array.from(SA.friendsBoard.cards(), (c) => c.id), ['none'], 'locked: only Ninguno');
  rescue(SA, 'conejo', 'tortuga', 'pato');
  const cards = SA.friendsBoard.cards();
  assert.deepEqual(Array.from(cards, (c) => c.animalId), ['conejo', 'tortuga', 'pato', '']);
  assert.equal(cards[0].icon, '🐰');
  assert.equal(cards[0].name, cards[0].es);
  const none = cards[cards.length - 1];
  assert.equal(none.es, 'Ninguno');
  assert.equal(none.none, true);
  assert.ok(cards.every((c) => c.current === false));
  assert.equal(SA.friendsBoard.TITLE, 'Mis amigos');
});

test('choosing an animal makes it the one follower and marks its card current; a name shows on the card', () => {
  const { SA, calls } = setup();
  rescue(SA, 'conejo', 'conejo', 'tortuga');
  SA.names.give('conejo#2', 'luna', 'valiente');
  assert.equal(SA.friendsBoard.choose('conejo#2'), true);
  let cards = SA.friendsBoard.cards();
  assert.deepEqual(Array.from(cards.filter((c) => c.current), (c) => c.id), ['conejo#2']);
  assert.equal(cards[0].name, 'Luna el valiente');
  SA.names.give('conejo#2', 'coco');                                  // renaming still flows through SA.names
  assert.equal(SA.friendsBoard.cards()[0].name, 'Coco');
  assert.equal(SA.friendsBoard.choose('tortuga'), true);
  cards = SA.friendsBoard.cards();
  assert.deepEqual(Array.from(cards.filter((c) => c.current), (c) => c.id), ['tortuga']);
  assert.equal(SA.friend.current().animalId, 'tortuga');
  assert.equal(SA.friendsBoard.choose('aguila'), false, 'not rescued');
  assert.equal(SA.friendsBoard.choose(null), false);
  assert.ok(calls.some(([t, f]) => t === 'friend.chosen' && f.animalId === 'tortuga'));
});

test('choosing Ninguno sends the friend home: nobody follows, current() is null, pending() is false', () => {
  const { SA, calls } = setup();
  rescue(SA, 'conejo', 'tortuga', 'pato');
  assert.equal(SA.friend.pending(), true);
  SA.friendsBoard.choose('conejo');
  assert.ok(SA.friend.step(1 / 30, player, []), 'the rabbit follows');
  let changed = 0;
  SA.friend.onChange(() => { changed += 1; });
  assert.equal(SA.friendsBoard.choose('none'), true);
  assert.equal(SA.friend.current(), null);
  assert.equal(SA.friend.isNone(), true);
  assert.equal(SA.friend.step(1 / 30, player, []), null, 'no follower view');
  assert.equal(SA.friend.pending(), false);
  assert.equal(changed, 1);
  const cards = SA.friendsBoard.cards();
  assert.deepEqual(Array.from(cards.filter((c) => c.current), (c) => c.id), ['none']);
  assert.ok(calls.some(([t, f]) => t === 'friend.chosen' && f.animalId === '' && f.none === true));
  assert.equal(SA.friendsBoard.choose('tortuga'), true, 'an animal can be chosen again');
  assert.equal(SA.friend.isNone(), false);
  assert.equal(SA.friend.current().animalId, 'tortuga');
});

test('pending() is false after none even on a fresh start; clear() makes the scientist offer possible again', () => {
  const { SA } = setup();
  rescue(SA, 'conejo', 'tortuga', 'pato');
  SA.friend.chooseNone();
  assert.equal(SA.friend.pending(), false);
  SA.friend.clear();
  assert.equal(SA.friend.isNone(), false);
  assert.equal(SA.friend.pending(), true);
});

test('the none choice is saved, restored and normalized; old saves with or without a friend row load unchanged', () => {
  const { SA, storage } = setup();
  rescue(SA, 'conejo', 'tortuga', 'pato');
  SA.friend.choose('conejo');
  SA.friend.chooseNone();
  assert.deepEqual({ ...SA.save.get().friend }, { none: true }, 'the old id is gone');
  SA.save.flush && SA.save.flush();
  const again = setup(storage).SA;
  assert.equal(again.friend.isNone(), true);
  assert.equal(again.friend.current(), null);
  assert.equal(again.friend.pending(), false);
  assert.equal(again.save.get().version, SA.save.get().version, 'no version bump');

  const { SA: s2 } = setup();
  s2.save.update({ friend: { none: 'yes' } });
  assert.equal(s2.save.get().friend, undefined, 'only a real true counts');
  s2.save.update({ friend: { id: 'conejo#2', animalId: 'conejo' } });
  assert.deepEqual({ ...s2.save.get().friend }, { id: 'conejo#2', animalId: 'conejo' }, 'an old { id, animalId } row is untouched');
  assert.equal(s2.friend.current().animalId, 'conejo');
  const { SA: s3 } = setup();
  assert.equal(s3.save.get().friend, undefined, 'no friend row');
  assert.equal(s3.friend.current(), null);
  assert.equal(s3.friend.isNone(), false);
});

test('a separate board instance works from injected deps and an absent friend gives no cards', () => {
  const { SA } = setup();
  assert.deepEqual(Array.from(SA.friendsBoard.build({ friend: null }).cards()), []);
  assert.equal(SA.friendsBoard.build({ friend: null }).choose('none'), false);
  const calls = [];
  const fake = { current: () => null, isNone: () => false, candidates: () => [{ id: 'pato', animalId: 'pato', icon: '🦆', es: 'el pato', text: '', named: false }],
    choose: (id) => { calls.push(id); return true; }, chooseNone: () => { calls.push('none'); return true; } };
  const board = SA.friendsBoard.build({ friend: fake });
  assert.equal(board.cards().length, 2);
  board.choose('pato'); board.choose('none');
  assert.deepEqual(calls, ['pato', 'none']);
});
