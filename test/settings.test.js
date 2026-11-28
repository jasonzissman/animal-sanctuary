import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const plain = (o) => JSON.parse(JSON.stringify(o));
const BASE = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/save.js', 'game/scaffold.js',
  'game/stats.js', 'game/settings.js'];

function load(extra = {}, files = BASE) {
  const SA = loadGame(files, extra);
  SA.save.reset();
  return SA;
}

// ---- SA.stats (pure miss rates) ----

test('missRates: per-part rate, sorted by rate then taps; ignores junk', () => {
  const SA = load();
  const rates = plain(SA.stats.missRates({ parts: {
    orejas: { taps: 4, misses: 1 }, cola: { taps: 2, misses: 2 }, pico: { taps: 10, misses: 5 },
    patas: { taps: 0, misses: 3 }, alas: 'x', ojos: { taps: 3, misses: 9 },
  } }));
  assert.deepEqual(rates.map((r) => r.part), ['ojos', 'cola', 'pico', 'orejas']);
  assert.equal(rates[1].missRate, 1);
  assert.equal(rates[0].misses, 3, 'misses are capped at taps');
  assert.equal(rates[2].missRate, 0.5);
  assert.equal(rates[3].missRate, 0.25);
  assert.deepEqual(plain(SA.stats.missRates(undefined)), []);
  assert.deepEqual(plain(SA.stats.missRates({ parts: [] })), []);
});

test('recordTap accumulates in the save; summary and text report accuracy and most-missed parts', () => {
  const SA = load();
  SA.stats.recordTap('orejas', true);
  SA.stats.recordTap('orejas', false);
  SA.stats.recordTap('cola', false);
  SA.stats.recordTap('pico', true);
  assert.equal(SA.stats.recordTap('Bad Key!', true), false);
  assert.deepEqual(plain(SA.save.get().stats.parts.orejas), { taps: 2, misses: 1 });
  SA.save.update({ rounds: { completed: 3 } });
  const s = SA.stats.summary(SA.save.get());
  assert.equal(s.rounds, 3);
  assert.equal(s.taps, 4);
  assert.equal(s.accuracy, 0.5);
  assert.deepEqual(plain(s.mostMissed.map((r) => r.part)), ['cola', 'orejas']);
  const text = SA.stats.toText(SA.save.get(), (p) => `<${p}>`);
  assert.match(text, /Rondas: 3/);
  assert.match(text, /Aciertos: 50% \(4 toques\)/);
  assert.match(text, /<cola>: 100% \(1\/1\)/);
});

test('summary/toText on an empty save; recordTap stops adding new part keys at the cap', () => {
  const SA = load();
  const s = SA.stats.summary(SA.save.get());
  assert.equal(s.accuracy, null);
  assert.match(SA.stats.toText(SA.save.get()), /Aciertos: - \(0 toques\)/);
  assert.deepEqual(plain(SA.stats.summary(null).mostMissed), []);
  for (let i = 0; i < 45; i++) SA.stats.recordTap('p' + i, false);
  assert.equal(Object.keys(SA.save.get().stats.parts).length, 40);
  assert.equal(SA.stats.recordTap('p0', true), true);
});

// ---- SA.settings ----

test('english defaults off and persists; mute persists through the save', () => {
  const SA = load();
  assert.equal(SA.settings.get().english, false);
  SA.settings.setEnglish(true);
  assert.equal(SA.save.get().settings.english, true);
  assert.equal(SA.settings.setMuted(true), true);
  assert.equal(SA.save.get().settings.muted, true);
  assert.equal(SA.settings.get().muted, true);
});

test('difficulty: auto by default; fixed levels pin scaffold and stop adaptation', () => {
  const SA = load();
  assert.equal(SA.settings.get().difficulty, 'auto');
  assert.equal(SA.settings.setDifficulty('nonsense'), false);
  assert.equal(SA.settings.setDifficulty('challenge'), true);
  assert.equal(SA.save.get().settings.scaffold, 3);
  assert.equal(SA.settings.get().difficulty, 'challenge');
  for (let i = 0; i < 6; i++) SA.scaffold.record({ seconds: 30, misses: 2, hints: 1 });
  assert.equal(SA.save.get().settings.scaffold, 3, 'slow rounds do not lower a pinned level');
  SA.settings.setDifficulty('beginner');
  assert.equal(SA.save.get().settings.scaffold, 1);
  SA.settings.setDifficulty('auto');
  assert.equal(SA.save.get().settings.scaffold, 1, 'auto keeps the current level');
  for (let i = 0; i < 3; i++) SA.scaffold.record({ seconds: 3, misses: 0, hints: 0 });
  assert.equal(SA.save.get().settings.scaffold, 2, 'auto adapts again');
});

test('quality (AS-0414): auto by default; Bajo/Alto pin SA.quality, Auto hands it back; persists; tracked; junk ignored', () => {
  const pins = [], tracked = [];
  const SA = load({ SAT: { track: (n, d) => tracked.push([n, d]) } });
  SA.quality = { pin: (l) => pins.push(l) };
  assert.equal(SA.settings.get().quality, 'auto');
  assert.equal(SA.settings.setQuality('nonsense'), false);
  assert.equal(SA.settings.setQuality('low'), true);
  assert.equal(SA.save.get().settings.quality, 'low');
  assert.equal(SA.settings.get().quality, 'low');
  SA.settings.setQuality('high');
  SA.settings.setQuality('auto');
  assert.deepEqual(pins, ['low', 'high', null]);
  assert.deepEqual(tracked.map((t) => t[0]), ['settings.quality', 'settings.quality', 'settings.quality']);
  assert.deepEqual(tracked.map((t) => t[1].value), ['low', 'high', 'auto']);
  // On boot the saved choice is applied again.
  SA.settings.setQuality('low');
  pins.length = 0;
  assert.equal(SA.settings.applyQuality(), 'low');
  assert.deepEqual(pins, ['low']);
  SA.settings.setQuality('auto'); pins.length = 0;
  SA.settings.applyQuality();
  assert.deepEqual(pins, [null]);
  // A bad saved value reads as auto; no SA.quality / SAT is fine.
  SA.save.update({ settings: { quality: 'weird' } });
  assert.equal(SA.settings.get().quality, 'auto');
  delete SA.quality;
  assert.equal(SA.settings.setQuality('high'), true);
});

test('quality pin drives the real SA.quality: Bajo holds low against fast fps, Auto resumes', () => {
  const SA = load({}, [...BASE, 'game/quality.js']);
  SA.settings.setQuality('low');
  assert.equal(SA.quality.level(), 'low');
  assert.equal(SA.quality.isPinned(), true);
  for (let i = 0; i < 80; i++) SA.quality.sample(120, false, 1);
  assert.equal(SA.quality.level(), 'low');
  SA.settings.setQuality('auto');
  assert.equal(SA.quality.isPinned(), false);
});

test('resetProgress clears progress but keeps grown-up settings, and the save stays usable', () => {
  const SA = load();
  SA.save.update({ stars: 7, unlockedAnimals: ['gato'], placedProps: [{ id: 'arbol' }], rounds: { completed: 5, streak: 2 } });
  SA.stats.recordTap('cola', false);
  SA.settings.setEnglish(true);
  SA.settings.setDifficulty('intermediate');
  const fresh = plain(SA.settings.resetProgress());
  assert.equal(fresh.stars, 0);
  assert.deepEqual(fresh.placedProps, []);
  assert.deepEqual(fresh.rounds, { completed: 0, streak: 0 });
  assert.deepEqual(fresh.stats, { unlocks: {} });
  assert.equal(fresh.settings.english, true);
  assert.equal(fresh.settings.difficulty, 'intermediate');
  SA.save.update({ stars: 1 });
  assert.equal(SA.save.get().stars, 1);
});

test('feedback carries level, stars and round context; blank text sends nothing', () => {
  const calls = [];
  const SA = load({ SAT: { feedback: (...a) => (calls.push(a), { ok: true }) } });
  SA.save.update({ stars: 4, rounds: { completed: 6 }, settings: { scaffold: 2 } });
  assert.equal(SA.settings.sendFeedback('   '), null);
  assert.deepEqual(calls, []);
  assert.deepEqual(plain(SA.settings.sendFeedback('  muy bien  ')), { ok: true });
  assert.equal(calls[0][0], 'muy bien');
  assert.equal(calls[0][1], 'feedback');
  assert.deepEqual(plain(calls[0][2]), { level: 2, stars: 4, round: 6 });
  const noSat = load();
  assert.equal(noSat.settings.sendFeedback('hi'), null);
});

test('round and care taps are recorded into stats (part.tap hook)', () => {
  const SA = loadGame([...BASE, 'game/data/biomes.js', 'game/data/animals.js', 'game/data/vocab.js', 'game/data/clues.js',
    'game/clues.js', 'game/data/clue-levels.js', 'game/clue-levels.js', 'game/picking.js', 'game/round.js']);
  SA.save.reset();
  const game = SA.round.create({ level: 1, track() {} });
  const r = game.start();
  const wrong = SA.data.all('animals').find((a) => !r.answerIds.includes(a.id));   // any animal that fits the clue is right
  game.pick({ animalId: wrong.id, part: 'cola' });
  game.pick({ animalId: r.answerId, part: 'orejas' });
  assert.deepEqual(plain(SA.save.get().stats.parts), { cola: { taps: 1, misses: 1 }, orejas: { taps: 1, misses: 0 } });
});
