import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js',
  'game/data/vocab.js', 'game/animal-tap.js'];

function setup(extra = {}) {
  const SA = loadGame(FILES);
  const log = [];
  let t = 1000;
  const tap = SA.animalTap.create({
    say: (k) => log.push(['say', k]), toast: (s) => log.push(['toast', s]), hop: (id, r) => log.push(['hop', id, r]),
    track: (n, f) => log.push(['track', n, f.animalId]), now: () => t, ...extra,
  });
  return { SA, log, tap, advance: (ms) => { t += ms; } };
}

test('decide names the animal with its article, icon and the animal: vocab key', () => {
  const { SA } = setup();
  const d = SA.animalTap.decide({ animalId: 'zorrodesierto' });
  assert.equal(d.key, 'animal:zorrodesierto');
  assert.equal(d.es, 'el zorro del desierto');
  assert.equal(d.icon, '🦊');
  assert.equal(d.hop, 'boing');
});

test('decide ignores part picks, shutter shots, junk ids and unknown animals', () => {
  const { SA } = setup();
  assert.equal(SA.animalTap.decide({ animalId: 'zorrodesierto', part: 'cola' }), null);
  assert.equal(SA.animalTap.decide({ animalId: 'zorrodesierto', shutter: true }), null);
  assert.equal(SA.animalTap.decide({ animalId: 'nope-animal' }), null);
  assert.equal(SA.animalTap.decide({ animalId: '<b>' }), null);
  assert.equal(SA.animalTap.decide(null), null);
});

test('every real animal gets a name row with an article', () => {
  const { SA } = setup();
  SA.data.all('animals').forEach((a) => {
    const d = SA.animalTap.decide({ animalId: a.id });
    assert.ok(d, a.id);
    assert.match(d.es, /^(el|la|los|las) /, a.id);
  });
});

test('feedback speaks the clip, toasts icon + name, hops the tapped instance and tracks', () => {
  const { log, tap } = setup();
  const d = tap.feedback({ animalId: 'zorrodesierto', instanceId: 'zorrodesierto#2' });
  assert.ok(d);
  assert.deepEqual(log, [['say', 'animal:zorrodesierto'], ['toast', '🦊 el zorro del desierto'],
    ['hop', 'zorrodesierto#2', 'boing'], ['track', 'animal.tap', 'zorrodesierto']]);
});

test('a repeat tap within the cooldown stays quiet, a later one or another animal answers again', () => {
  const { SA, log, tap, advance } = setup();
  const other = SA.data.all('animals').map((a) => a.id).find((id) => id !== 'zorrodesierto');
  assert.ok(tap.feedback({ animalId: 'zorrodesierto' }));
  assert.equal(tap.feedback({ animalId: 'zorrodesierto' }), null);
  assert.ok(tap.feedback({ animalId: other }));
  advance(SA.animalTap.COOLDOWN_MS + 1);
  assert.ok(tap.feedback({ animalId: other }));
  assert.equal(log.filter((l) => l[0] === 'say').length, 3);
});

test('a part pick gives no feedback, and a throwing callback never breaks the tap', () => {
  const { log, tap } = setup({ say: () => { throw new Error('boom'); } });
  assert.equal(tap.feedback({ animalId: 'zorrodesierto', part: 'cola' }), null);
  assert.equal(log.length, 0);
  assert.ok(tap.feedback({ animalId: 'zorrodesierto' }));
  assert.deepEqual(log.map((l) => l[0]), ['toast', 'hop', 'track']);
});

test('wrong clue-round pick (AS-0642): names the animal even for a body-part pick, no hop, "¡Casi!" toast, tracked as wrong', () => {
  const { tap, log } = setup();
  const d = tap.feedback({ animalId: 'zorrodesierto', part: 'cola' }, { wrong: true });
  assert.equal(d.key, 'animal:zorrodesierto');
  assert.deepEqual(log, [['say', 'animal:zorrodesierto'], ['toast', '¡Casi! 🙈 🦊 el zorro del desierto'], ['track', 'animal.tap', 'zorrodesierto']]);
  assert.equal(tap.feedback({ animalId: 'zorrodesierto', part: 'cola' }), null, 'a plain part pick still gets no name');
  assert.equal(tap.feedback({ animalId: 'zorrodesierto', shutter: true }, { wrong: true }), null);
});
