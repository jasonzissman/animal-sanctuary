import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';
import { seededRng } from './helpers/rng.js';

const FILES = ['game/sa.js', 'game/data-registry.js', 'game/save.js', 'game/data/vocab.js', 'game/data/missions.js', 'game/missions.js', 'game/missions-dialogue.js'];
const plain = (o) => JSON.parse(JSON.stringify(o));

const row = (n) => ({ id: 'm' + n, n, es: 'Misión ' + n, en: 'Mission ' + n, icon: '⭐',
  steps: [{ kind: 'find' }], reward: { stars: 1 } });

function setup(count = 3) {
  const SA = loadGame(FILES);
  SA.save.reset();
  const rows = Array.from({ length: count }, (_, i) => row(i + 1));
  const missions = SA.missions.create({ rng: seededRng(37), missions: rows, track: () => {} });
  const dlg = SA.missionsDialogue.create({ missions: rows });
  const finish = (id) => { missions.start(id); missions.complete(); };
  return { SA, rows, missions, dlg, finish };
}

test('no mission row carries an intro line any more, and the dialogue has no begin/view (AS-0718)', () => {
  const SA = loadGame(FILES);
  const all = SA.data.all('missions');
  assert.ok(all.length >= 1);
  for (const m of all) assert.equal('intro' in m, false, m.id);
  assert.equal(SA.missionsDialogue.begin, undefined);
  assert.equal(SA.missionsDialogue.view, undefined);
  assert.equal(SA.missionsDialogue.VAMOS, undefined);
});

test('¡Lo lograste! and ¡Nueva misión! have a vocab phrase: key (AS-0496)', () => {
  const SA = loadGame(FILES);
  const D = SA.missionsDialogue;
  for (const t of [D.BRAVO, D.NUEVA]) {
    assert.match(D.keyFor(t) || '', /^phrase:/, t);
    assert.equal(SA.vocab.get(D.keyFor(t)).es, t);
  }
  assert.equal(D.keyFor('Sin clave'), null, 'unknown text has no key and is never spoken raw (AS-0649)');
});

test('data validation fails clearly when a mission step line has no voice key (AS-0649)', () => {
  const SA = loadGame(FILES.slice(0, 5));
  const good = { id: 'zz', n: 99, es: 'Prueba', en: 'Test', icon: '⭐',
    steps: [{ kind: 'find', line: { es: 'Toma una foto', key: 'phrase:paso-toma-una-foto', icon: '📷' } }], reward: { stars: 1 } };
  const clone = (f) => { const m = JSON.parse(JSON.stringify(good)); f(m); return m; };
  const reg = (m) => SA.data.register('missions', [m]);
  assert.throws(() => reg(clone((m) => { delete m.steps[0].line.key; })), /steps\[0\]\.line\.key.*required/);
  assert.throws(() => reg(clone((m) => { m.steps[0].line.key = 'phrase:no-existe'; })), /unknown vocab key/);
  assert.throws(() => reg(clone((m) => { m.steps[0].line.key = 'part:cola'; })), /required/);
});

test('no start or finish prompt in the game steps through lines with Siguiente', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) =>
    e.name === 'vendor' ? [] : e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.js') ? [path.join(d, e.name)] : []);
  for (const f of walk('game')) assert.doesNotMatch(fs.readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ''), /Siguiente/, f);
});

test('nothing to celebrate on a fresh save', () => {
  assert.equal(setup().dlg.celebration(), null);
});

test('the celebration names the card that unlocked, and plays once', () => {
  const { dlg, finish, SA } = setup();
  finish('m1');
  const c = dlg.celebration();
  assert.deepEqual(plain(c), { id: 'm1', unlockedId: 'm2', icon: '⭐', lines: ['¡Lo lograste!', '¡Nueva misión!'],
    keys: ['phrase:lograste', 'phrase:nuevamision'], sfx: 'fanfare' });
  dlg.markSeen();
  assert.equal(dlg.celebration(), null);
  assert.deepEqual(plain(SA.save.get().missions.celebrated), ['m1']);
  finish('m1');   // a replay never celebrates again
  assert.equal(dlg.celebration(), null);
  finish('m2');
  assert.equal(dlg.celebration().id, 'm2');
  assert.equal(dlg.celebration().unlockedId, 'm3');
});

test('finishing several before a visit celebrates the latest once; the last mission has nothing new to point at', () => {
  const { dlg, finish } = setup(2);
  finish('m1'); finish('m2');
  const c = dlg.celebration();
  assert.equal(c.id, 'm2');
  assert.equal(c.unlockedId, null);
  assert.deepEqual(plain(c.lines), ['¡Lo lograste!']);
  dlg.markSeen();
  assert.equal(dlg.celebration(), null);
});

test('the celebrated list survives the save round trip and is cleaned on load', () => {
  const { SA, dlg, finish } = setup();
  finish('m1');
  dlg.markSeen();
  SA.save.update({ missions: { celebrated: ['m1', 'm1', 'BAD ID', 3] } });
  assert.deepEqual(plain(SA.save.get().missions.celebrated), ['m1']);
  assert.deepEqual(plain(SA.save.get().missions.done), ['m1'], 'progress is untouched');
});
