import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const FILES = ['game/sa.js', 'game/data-registry.js', 'game/save.js', 'game/data/vocab.js', 'game/data/missions.js', 'game/missions.js', 'game/missions-board.js'];

test('every shipped mission name has a vocab phrase: key whose text is the name (AS-0586)', () => {
  const SA = loadGame(FILES);
  const rows = SA.data.all('missions');
  assert.ok(rows.length >= 12);
  const cards = SA.missionsBoard.cards(rows.map((m) => ({ id: m.id, n: m.n, es: m.es, en: m.en, icon: m.icon, status: 'available' })));
  for (const m of rows) {
    const k = SA.vocab.keyForText(m.es);
    assert.match(k || '', /^phrase:/, 'no vocab key for mission name: ' + m.id + ' ' + m.es);
    assert.equal(SA.vocab.get(k).es, m.es);
    assert.equal(cards.find((c) => c.id === m.id).key, k, 'the row speaks the key');
  }
});

test('CONTINUAR, CAMBIAR and ESPERA_NOCHE have vocab keys; unknown text and a locked row fall back to text', () => {
  const SA = loadGame(FILES);
  const B = SA.missionsBoard;
  for (const t of [B.CONTINUAR, B.CAMBIAR, B.ESPERA_NOCHE]) {
    const k = B.keyFor(t);
    assert.match(k, /^phrase:/, t);
    assert.equal(SA.vocab.get(k).es, t);
  }
  assert.equal(B.keyFor('Sin clave'), 'Sin clave');
  const locked = B.cards([{ id: 'x', n: 3, es: 'Secreto', en: 'Secret', icon: '⭐', status: 'locked' }])[0];
  assert.equal(locked.key, 'phrase:mision-numero-3', 'AS-0612: a locked row speaks its Misión N key');
});

// AS-0612: every label the board can speak resolves to an existing vocab key.
test('every board label has a vocab key: locked Misión N, ¡Vamos!, Otra vez ↻, Próximamente and the rest', () => {
  const SA = loadGame(FILES);
  const B = SA.missionsBoard;
  const labels = B.labels();
  for (const t of ['¡Vamos!', 'Otra vez ↻', 'Próximamente']) assert.ok(labels.includes(t), t + ' is a board label');
  for (const t of labels) {
    const k = B.keyFor(t);
    assert.match(k, /^phrase:/, 'no vocab key for board label: ' + t);
    assert.ok(SA.vocab.get(k), 'key exists in vocab: ' + k);
  }
  // Locked rows: one "Misión N" per built mission, plus a row's worth of headroom beyond the shipped list.
  const built = SA.data.all('missions').length;
  for (let n = 1; n <= built + 1; n++) {
    const locked = B.cards([{ id: 'x' + n, n, es: 'Secreto', en: 'Secret', icon: '⭐', status: 'locked' }])[0];
    assert.match(locked.key, /^phrase:/, 'no vocab key for locked row Misión ' + n);
    assert.equal(SA.vocab.get(locked.key).es, 'Misión ' + n);
  }
  // Every row state's own key: next / done rows speak a mission-name key, never plain text.
  const rows = SA.data.all('missions').map((m, i) => ({ id: m.id, n: m.n, es: m.es, en: m.en, icon: m.icon, status: ['done', 'available', 'locked', 'active'][i % 4] }));
  for (const c of B.cards(rows)) assert.match(c.key, /^phrase:/, 'row ' + c.id + ' speaks a key');
});
