import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadGame } from './helpers/vm.js';

const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/vocab.js', 'game/guide.js'];
const load = () => loadGame(FILES);
const player = { x: 0, z: 0 };
const needs = [{ animalId: 'conejo', instanceId: 'conejo#1', x: 30, z: 0 }, { animalId: 'pato', x: 10, z: 5 }];
const input = (o = {}) => ({ player, needs, busy: false, done: 0, ...o });

test('the guide phrase is Spanish, at most 6 words, has a vocab key and a voice clip', () => {
  const SA = load();
  const v = SA.vocab.get(SA.guide.KEY);
  assert.ok(v && v.es, 'vocab key exists');
  assert.ok(v.es.split(/\s+/).length <= 6);
  assert.match(v.es, /animales/);
  const clips = fs.readFileSync('game/data/voice-clips.js', 'utf8');
  assert.ok(clips.includes('"' + SA.guide.KEY + '"'), 'a clip is rendered for the key (no speechSynthesis fallback)');
});

test('a new session points at the nearest needy animal on the first frame and speaks once', () => {
  const SA = load(), g = SA.guide.create({ track: () => {} });
  const r = g.update(0.016, input());
  assert.equal(r.active, true);
  assert.equal(r.target.role, 'help');
  assert.equal(r.target.animalId, 'pato', 'the nearer one');
  assert.equal(r.speak, true);
  assert.equal(r.key, SA.guide.KEY);
  const r2 = g.update(0.016, input());
  assert.equal(r2.speak, false, 'spoken only once');
  assert.equal(r2.target.animalId, 'pato');
});

test('it stays on its animal unless another is clearly nearer, and ignores far or broken needs', () => {
  const SA = load(), g = SA.guide.create({ track: () => {} });
  g.update(0.1, input());
  const close = [{ animalId: 'pato', x: 10, z: 5 }, { animalId: 'conejo', instanceId: 'c', x: 8, z: 0 }];
  assert.equal(g.update(0.1, input({ needs: close })).target.animalId, 'pato', 'a tiny difference does not flip the arrow');
  const much = [{ animalId: 'pato', x: 40, z: 0 }, { animalId: 'conejo', instanceId: 'c', x: 5, z: 0 }];
  assert.equal(g.update(0.1, input({ needs: much })).target.animalId, 'conejo');
  assert.equal(g.update(0.1, input({ needs: [{ animalId: 'x', x: 500, z: 0 }, { animalId: 'y', x: NaN, z: 0 }] })).target, null);
  assert.equal(g.update(0.1, input({ needs: [] })).active, false);
});

test('it waits while busy and for a missing player, and the window ends after the first minute', () => {
  const SA = load(), g = SA.guide.create({ track: () => {} });
  assert.equal(g.update(0.1, input({ busy: true })).target, null);
  assert.equal(g.update(0.1, { needs, done: 0 }).target, null);
  assert.equal(g.update(0.1, input()).active, true);
  assert.equal(g.update(SA.guide.FIRST_S, input()).active, false, 'past the first minute (and a half) it is quiet');
});

test('after a finished round it re-points at the next task at once, and speaks again', () => {
  const SA = load(), events = [], g = SA.guide.create({ track: (t, f) => events.push({ t, ...f }) });
  g.update(0.1, input());
  g.update(SA.guide.FIRST_S + 5, input());
  assert.equal(g.update(0.1, input()).active, false);
  const r = g.update(0.1, input({ done: 1, needs: [{ animalId: 'cabra', x: 12, z: 0 }] }));
  assert.equal(r.active, true);
  assert.equal(r.target.animalId, 'cabra');
  assert.equal(r.speak, true);
  assert.deepEqual(events.map((e) => e.kind), ['first', 'next']);
  assert.equal(g.update(SA.guide.CHAIN_S + 1, input({ done: 1 })).active, false, 'the chain window closes by itself');
});

test('with no open need the guide offers nothing, so the board cue stays the fallback', () => {
  const SA = load(), g = SA.guide.create({ track: () => {} });
  const r = g.update(0.1, input({ needs: [] }));
  assert.deepEqual([r.active, r.target, r.speak], [false, null, false]);
});

test('AS-0675: no needy animal but a mission left to start: speaks the board phrase once, the board cue keeps the arrow', () => {
  const SA = load(), events = [], g = SA.guide.create({ track: (t, f) => events.push({ t, ...f }) });
  const v = SA.vocab.get(SA.guide.BOARD_KEY);
  assert.ok(v && v.es.split(/\s+/).length <= 6, 'short Spanish phrase');
  const clips = fs.readFileSync('game/data/voice-clips.js', 'utf8');
  assert.equal(v.es, 'Habla con la científica', 'AS-0719: points at the scientist, not the station');
  assert.ok(!/estaci/i.test(v.es), 'no mention of the removed station board');
  assert.ok(!clips.includes('"' + SA.guide.BOARD_KEY + '"'), 'AS-0719: clipless (speechSynthesis fallback) until the next hand Piper render');
  assert.ok(!SA.vocab.get('phrase:eligemision'), 'the stale key is gone');
  const r = g.update(0.016, input({ needs: [], board: true }));
  assert.deepEqual([r.active, r.board, r.target, r.speak, r.key], [true, true, null, true, SA.guide.BOARD_KEY]);
  assert.equal(r.es, v.es);
  const r2 = g.update(0.016, input({ needs: [], board: true }));
  assert.deepEqual([r2.active, r2.board, r2.speak], [true, true, false], 'spoken once');
  assert.equal(events[0].animalId, 'board');
});

test('AS-0675: after a finished round the board phrase is offered again at once; an animal in need wins over it', () => {
  const SA = load(), g = SA.guide.create({ track: () => {} });
  g.update(0.1, input({ needs: [], board: true }));
  g.update(SA.guide.FIRST_S + 5, input({ needs: [], board: true }));
  assert.equal(g.update(0.1, input({ needs: [], board: true })).active, false, 'quiet after the window');
  const r = g.update(0.1, input({ needs: [], board: true, done: 1 }));
  assert.deepEqual([r.active, r.board, r.speak], [true, true, true]);
  const h = g.update(0.1, input({ board: true, done: 1 }));
  assert.equal(h.board, undefined);
  assert.equal(h.target.role, 'help');
  assert.equal(g.update(0.1, input({ needs: [], board: false, done: 1 })).active, false, 'no board cue, no need: nothing');
});

test('index.html and the manifest load guide.js after home-cue.js', () => {
  const html = fs.readFileSync('index.html', 'utf8'), man = fs.readFileSync('game/manifest.js', 'utf8');
  assert.ok(html.indexOf('game/guide.js') > html.indexOf('game/home-cue.js'));
  assert.ok(man.indexOf("'game/guide.js'") > man.indexOf("'game/home-cue.js'"));
});
