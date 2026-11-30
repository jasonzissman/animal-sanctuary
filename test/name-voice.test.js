import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

// AS-0648 (slice 2/3 of AS-0645): the name card, friend card, friends board and badges board speak vocab keys, not runtime-built Spanish.
const BASE = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js', 'game/data/vocab.js',
  'game/save.js', 'game/data/names.js', 'game/word-sequence.js', 'game/name-voice.js', 'game/names.js'];
const BOARDS = ['game/map.js', 'game/follow-unstick.js', 'game/follow.js', 'game/sleep.js', 'game/data/badges.js', 'game/badges.js', 'game/rescue-log.js',
  'game/friend.js', 'game/friends-board.js', 'game/badges-board.js', 'game/data/badge-vocab.js'];

function fakeStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
}
function boot(files = BASE) {
  const SA = loadGame(files, { localStorage: fakeStorage(), SAT: { track() {} }, setTimeout: (fn) => { fn(); return 1; }, clearTimeout() {} });
  SA.save.reset();
  return SA;
}
const text = (SA, key) => SA.vocab.get(key).es;

test('every name and every adjective form has a vocab key whose text is exactly what compose() says', () => {
  const SA = boot();
  for (const n of SA.data.all('names')) assert.equal(text(SA, 'petname:' + n.id), n.es);
  for (const a of SA.data.all('nameAdjectives')) {
    assert.equal(text(SA, 'petadj:' + a.id + '-m'), 'el ' + a.m, a.id);
    assert.equal(text(SA, 'petadj:' + a.id + '-f'), 'la ' + a.f, a.id);
    for (const g of ['m', 'f']) {   // the spoken keys, joined, read as the composed name ('Luna la rápida')
      const said = SA.nameVoice.items({ name: 'luna', adj: a.id, gender: g }).map((k) => text(SA, k)).join(' ');
      assert.equal(said, SA.names.compose('luna', a.id, g));
    }
  }
});

test('items(): feminine and masculine animals get the agreeing adjective; a typed name is the one text item; junk is empty', () => {
  const SA = boot();
  assert.deepEqual(Array.from(SA.nameVoice.items({ name: 'coco', adj: 'dormilon', gender: 'm' })), ['petname:coco', 'petadj:dormilon-m']);
  assert.deepEqual(Array.from(SA.nameVoice.items({ name: 'pipo', adj: 'dormilon', gender: 'f' })), ['petname:pipo', 'petadj:dormilon-f']);
  assert.deepEqual(Array.from(SA.nameVoice.items({ name: 'luna' })), ['petname:luna'], 'a name alone');
  assert.deepEqual(JSON.parse(JSON.stringify(SA.nameVoice.items({ custom: 'Max', adj: 'valiente', gender: 'm' }))), [{ text: 'Max' }, 'petadj:valiente-m']);
  assert.deepEqual(Array.from(SA.nameVoice.items({ name: 'nope', adj: 'rapido' })), [], 'an unknown name has no keys');
  assert.deepEqual(Array.from(SA.nameVoice.items(null)), []);
  assert.deepEqual(Array.from(SA.nameVoice.greeting({ name: 'luna', adj: 'rapido', gender: 'f' })), ['phrase:hola', 'petname:luna', 'petadj:rapido-f']);
  assert.deepEqual(Array.from(SA.nameVoice.greeting({})), [], 'no name, no greeting');
  assert.equal(text(SA, 'phrase:hola'), '¡Hola!');
});

test('forId() reads a saved name: a conejo (masculine) and a tortuga (feminine) agree; speak() says each word in order, typed text last-resort', () => {
  const SA = boot();
  SA.names.give('conejo#1', 'coco', 'rapido');
  SA.names.give('tortuga#1', { custom: 'Max' }, 'valiente');
  assert.deepEqual(Array.from(SA.nameVoice.forId('conejo#1', true)), ['phrase:hola', 'petname:coco', 'petadj:rapido-m']);
  assert.deepEqual(JSON.parse(JSON.stringify(SA.nameVoice.forId('tortuga#1'))), [{ text: 'Max' }, 'petadj:valiente-f']);
  assert.deepEqual(Array.from(SA.nameVoice.forId('pato#9', true)), [], 'an unnamed animal');
  const said = [];
  const queue = [];
  SA.nameVoice.speak(SA.nameVoice.forId('tortuga#1', true), { say: (k, done) => { said.push(k); if (done) done(); } }, { later: (f) => queue.push(f) });
  while (queue.length) queue.shift()();
  assert.deepEqual(said, ['phrase:hola', 'Max', 'petadj:valiente-f']);
  assert.doesNotThrow(() => SA.nameVoice.speak([], null));
  assert.doesNotThrow(() => SA.nameVoice.speak('petname:luna', { say() { throw new Error('boom'); } }));
});

test('friends board cards carry their voice keys: a named friend speaks its name, an unnamed one its species, Ninguno its own key', () => {
  const SA = boot(BASE.concat(BOARDS));
  ['conejo', 'tortuga', 'pato'].forEach((animalId, i) => SA.rescueLog.record({ animalId, need: 'thorn', biome: 'bosque', night: false, date: '2026-11-0' + (i + 1) }));
  SA.names.give('tortuga#1', 'luna', 'lento');
  const cards = SA.friendsBoard.cards();
  const byAnimal = Object.fromEntries(cards.map((c) => [c.animalId, c]));
  assert.deepEqual(Array.from(byAnimal.conejo.voice), ['animal:conejo']);
  assert.deepEqual(Array.from(cards[cards.length - 1].voice), ['phrase:ninguno']);
  const named = SA.friend.candidates().find((c) => c.animalId === 'tortuga');
  assert.equal(named.named, true);
  assert.deepEqual(Array.from(cards.find((c) => c.id === named.id).voice), ['petname:luna', 'petadj:lento-f']);
  for (const c of cards) for (const k of c.voice) assert.ok(SA.vocab.get(k), 'registered key ' + k);
  assert.equal(text(SA, 'phrase:ninguno'), 'Ninguno');
});

test('every shipped badge speaks two registered keys whose texts are the old spoken name and goal', () => {
  const SA = boot(BASE.concat(BOARDS));
  const shipped = SA.data.all('badges');
  assert.ok(shipped.length > 50);
  const all = SA.badgesBoard.build({ badges: { progress: () => shipped.map((b) => ({ id: b.id, have: 0, need: 1, earned: true })) } }).rows();
  assert.equal(all.length, shipped.length);
  for (const r of all) {
    assert.equal(r.keys.length, 2);
    assert.match(r.keys[0], /^badge:[a-z0-9-]+$/);
    assert.match(r.keys[1], /^goal:[a-z0-9-]+$/);
    assert.equal(text(SA, r.keys[0]), r.es, r.id);
    assert.equal(text(SA, r.keys[1]), r.goal, r.id);
    assert.equal(r.say, text(SA, r.keys[0]) + '. ' + text(SA, r.keys[1]), 'the spoken words are unchanged');
  }
  assert.equal(text(SA, 'badge:amigo-de-las-aguilas'), 'Amigo de las águilas', 'accents stay in the text, not the key');
  assert.equal(SA.badgesBoard.keyOf('badge', 'Héroe del agua'), 'badge:heroe-del-agua');
  assert.equal(SA.badgesBoard.keyOf('goal', 'Rescata 5 cóndores'), 'goal:rescata-5-condores');
  // two different texts must never share a key
  const byKey = new Map();
  for (const r of all) for (const [k, t] of [[r.keys[0], r.es], [r.keys[1], r.goal]]) { assert.equal(byKey.get(k) ?? t, t, 'key collision ' + k); byKey.set(k, t); }
});
