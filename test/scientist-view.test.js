// AS-0713 (slice 1/4 of AS-0699): talking to the scientist opens the mission list (the station card, ui/missions-board-view.js
// renders SA.missionsBoard.cards) instead of her own reminder card. No THREE, no DOM, no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js', 'game/save.js',
  'game/data/vocab.js', 'game/data/foods.js', 'game/data/items.js', 'game/inventory.js', 'game/map.js', 'game/station.js', 'game/npc.js',
  'game/data/missions.js', 'game/missions.js', 'game/missions-board.js'];

function setup({ withStation = true } = {}) {
  const log = { opens: [], tracks: [], said: [], sfx: [] };
  const store = new Map();
  const SA = loadGame([...FILES, (S) => {
    if (withStation) {
      let src = null;
      S.station.isOpen = () => src !== null;
      S.station.openSource = () => src;
      S.station.open = (s) => { if (src !== null) return false; src = s; log.opens.push(s); return true; };
      S.station.close = () => { src = null; return true; };
    } else delete S.station;
    S.audio = { say: (k) => log.said.push(k), sfx: (n) => log.sfx.push(n), stopVoice() {} };
  }, 'game/ui/scientist-view.js'], {
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) },
    SAT: { track: (n, p) => log.tracks.push([n, { ...p }]) },
  });
  SA.save.load();
  const view = SA.scientistView.create(null, {});
  return { SA, view, log };
}

test('talking to her opens the mission list (source scientist); she has no reminder card of her own', () => {
  const { SA, view, log } = setup();
  assert.equal(view.element, null, 'no talk/reminder card element any more');
  assert.equal(SA.npc.talk('use'), true);
  assert.deepEqual(Array.from(log.opens), ['scientist']);
  assert.equal(view.isOpen(), true);
  assert.deepEqual(Array.from(log.sfx), ['pop']);
  assert.deepEqual(Array.from(log.said), ['phrase:eligeunamision']);
  assert.ok(SA.vocab.get('phrase:eligeunamision'), 'the spoken key is registered');
  assert.ok(!/estaci/i.test(SA.vocab.get('phrase:eligeunamision').es), 'AS-0719: no station in the phrase');
  assert.equal(SA.npc.talk('tap'), false, 'a card is already open: nothing else happens');
  assert.deepEqual(Array.from(log.opens), ['scientist']);
  view.close();
  assert.equal(view.isOpen(), false);
  assert.equal(SA.npc.talk('tap'), true, 'can open again');
});

test('the list she opens is the station board list: SA.missionsBoard.cards over SA.missions.list()', () => {
  const { SA } = setup();
  const cards = SA.missionsBoard.cards(SA.missions.list(), { english: false, isNight: false });
  assert.ok(cards.length > 5);
  assert.ok(cards.some((c) => c.state === 'next'), 'one card is ready to start');
});

test('mission.list.open { from: scientist } is tracked once per opening', () => {
  const { SA, log } = setup();
  SA.npc.talk('use');
  SA.npc.talk('use');   // already open: no second event
  assert.deepEqual(log.tracks.map((t) => t[0]), ['mission.list.open']);
  assert.deepEqual(log.tracks[0][1], { from: 'scientist' });
});

test('she never starts or changes a mission, and the save is untouched', () => {
  const { SA } = setup();
  const before = JSON.stringify(SA.save.get());
  SA.npc.talk('use');
  assert.equal(SA.missions.active(), null);
  assert.equal(SA.missions.status('mama'), 'available');
  assert.equal(JSON.stringify(SA.save.get()), before);
});

test('without SA.station the view is an inert no-op', () => {
  const { SA, view } = setup({ withStation: false });
  assert.equal(view.element, null);
  assert.equal(view.open(), false);
  assert.equal(SA.npc.talk('use'), false);
});
