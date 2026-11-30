import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js',
  'game/data/vocab.js', 'game/data/clues.js', 'game/clues.js', 'game/save.js', 'game/round.js', 'game/data/foods.js',
  'game/data/items.js', 'game/data/actions.js', 'game/data/care.js', 'game/care.js', 'game/scaffold.js', 'game/mission.js',
  'game/mission-card.js', 'game/hint-stage.js', 'game/level-cue.js', 'game/photo.js', 'game/data/missions.js', 'game/missions.js',
  'game/focus.js', 'game/mission-pill.js', 'game/ui/care-flow.js', 'game/ui/mission-flow.js', 'game/ui/prompt.js'];

// A tiny fake DOM: every created element remembers its text; the pill is the first element the view builds, its text span is the 4th.
function fakeDoc() {
  const made = [];
  const mk = (tag) => { const e = { tag, style: {}, textContent: '', attrs: {}, appendChild() {}, setAttribute() {}, addEventListener() {} }; made.push(e); return e; };
  return { made, doc: { createElement: mk, body: { appendChild() {} } } };
}

function setup() {
  const SA = loadGame(FILES);
  SA.save.reset();
  const said = [];
  SA.audio = { sfx() {}, say: (k) => said.push(k) };
  const { made, doc } = fakeDoc();
  const view = SA.prompt.createView(doc, {});
  const pillText = () => made[3].textContent;
  const pillIcon = () => made[1].textContent;
  const pill = SA.missionPill.create({ view, audio: SA.audio });
  const frame = () => { SA.focus.update(); pill.update(); };
  return { SA, said, view, pill, pillText, pillIcon, frame };
}

test('mission 1 has a short line + icon on every step (the AS-0223 examples)', () => {
  const { SA } = setup();
  const lines = JSON.parse(JSON.stringify(SA.data.get('missions', 'mama').steps.map((s) => [s.line.es, s.line.icon])));
  assert.deepEqual(lines, [['Busca al cerdito', '🐷'], ['Llévalo con mamá', '🐖'], ['Toma una foto', '📷']]);
});

test('every mission step line is at most 4 words', () => {
  const { SA } = setup();
  for (const m of SA.data.all('missions')) for (const s of m.steps) assert.ok(s.line.es.split(/\s+/).length <= 4, s.line.es);
});

test('the pill shows only the current step line + icon, updates and speaks on each step change', () => {
  const { SA, said, pillText, pillIcon, frame } = setup();
  SA.missions.start('mama');
  frame();
  assert.equal(pillText(), 'Busca al cerdito');
  assert.equal(pillIcon(), '🐷');
  assert.deepEqual(said, ['phrase:paso-busca-al-cerdito']);
  frame();
  assert.equal(said.length, 1, 'no repeat while the step stays the same');
  SA.missions.advance();
  frame();
  assert.equal(pillText(), 'Llévalo con mamá');
  assert.equal(pillIcon(), '🐖');
  SA.missions.advance();
  frame();
  assert.equal(pillText(), 'Toma una foto');
  assert.deepEqual(said, ['phrase:paso-busca-al-cerdito', 'phrase:paso-llevalo-con-mama', 'phrase:paso-toma-una-foto']);
});

test('Replay speaks the current step line again', () => {
  const { SA, said, pill, frame } = setup();
  assert.equal(pill.replay(), false, 'nothing to replay outside a mission: the free-roam replay handles it');
  SA.missions.start('mama');
  frame();
  assert.equal(pill.replay(), true);
  assert.deepEqual(said, ['phrase:paso-busca-al-cerdito', 'phrase:paso-busca-al-cerdito']);
});

test('every shipped mission step line has a phrase: vocab key with the same Spanish text (AS-0271)', () => {
  const { SA } = setup();
  let n = 0;
  for (const m of SA.data.all('missions')) {
    for (const s of m.steps) {
      const key = SA.vocab.keyForText(s.line.es);
      assert.ok(key && key.startsWith('phrase:'), m.id + ': no vocab key for "' + s.line.es + '"');
      assert.equal(SA.vocab.get(key).es, s.line.es);
      assert.equal(SA.missionPill.lineKey(s.line), key);
      assert.equal(s.line.key, key, 'the data carries the key it speaks (AS-0649)');
      n++;
    }
  }
  assert.ok(n >= 59);
  assert.equal(SA.vocab.keyForText('no existe esto'), null);
  assert.equal(SA.vocab.keyForText(42), null);
  assert.equal(SA.missionPill.lineKey({ es: 'no existe esto' }), null, 'a line without a key is never spoken as raw text (AS-0649)');
});

test('a step line without a key stays silent instead of speaking raw text (AS-0649)', () => {
  const { SA } = setup();
  const said = [];
  const pill = SA.missionPill.create({ view: { showStep() {} }, audio: { say: (k) => said.push(k) },
    focus: { active: () => 'mission' }, missions: { active: () => ({ id: 'x', seed: 1, step: 0, stepData: { kind: 'find', line: { es: 'Sin clave', icon: '❓' } } }) } });
  pill.update();
  assert.deepEqual(said, []);
});

test('after the mission ends the pill goes back to its free-roam text', () => {
  const { SA, view, pill, pillText, frame } = setup();
  // The same wiring as main.js: on 'free' the prompt controller begins a round (showRound with the clue text).
  const round = SA.round.create();
  SA.focus.onChange((mode) => {
    if (mode === 'mission') view.clear();
    else { const r = round.start(); view.showRound({ text: r.clue.text, icon: '❓', hintShown: false, stars: 0, camera: false }); }
  });
  SA.missions.start('mama');
  frame();
  assert.equal(pillText(), 'Busca al cerdito');
  SA.missions.complete();
  frame();
  assert.notEqual(pillText(), 'Toma una foto');
  assert.equal(pillText(), round.current().clue.text);
  assert.equal(pill.showing(), false);
  assert.equal(pill.replay(), false);
});

test('a mission without a line, a broken view or a missing audio never throws', () => {
  const SA = loadGame(FILES);
  assert.equal(SA.missionPill.lineFor(null), null);
  assert.equal(SA.missionPill.lineFor({ stepData: { kind: 'find' } }), null);
  const pill = SA.missionPill.create({ view: { showStep() { throw new Error('x'); } }, audio: { say() { throw new Error('y'); } },
    focus: { active: () => 'mission' }, missions: { active: () => ({ id: 'a', seed: 1, step: 0, stepData: { line: { es: 'Hola', key: 'phrase:vamos', icon: '👋' } } }) } });
  assert.equal(pill.update(), true);
  const none = SA.missionPill.create({ focus: { active: () => { throw new Error('z'); } } });
  assert.equal(none.update(), false);
});

test('the step view is a harmless no-op without a DOM', () => {
  const { SA } = setup();
  assert.doesNotThrow(() => SA.prompt.createView(null).showStep({ text: 'Hola', icon: '👋' }));
});

test('gated pill view (AS-0225): hidden until a nearby task shows it; a mission step shows it too; clear() puts the step away', () => {
  const SA = loadGame(FILES);
  const gated = fakeDoc();
  const view = SA.prompt.createView(gated.doc, { gated: true });
  const bar = gated.made[0];
  assert.equal(bar.style.display, 'none', 'no pill until the player is near a task');
  view.setPill(true);
  assert.equal(bar.style.display, 'flex');
  view.setPill(false);
  assert.equal(bar.style.display, 'none');
  view.showStep({ text: 'Busca al cerdito', icon: '🐷' });
  assert.equal(bar.style.display, 'flex', 'a story-mission step always shows');
  view.clear();
  assert.equal(bar.style.display, 'none');
  const plain = fakeDoc();
  SA.prompt.createView(plain.doc, {});
  assert.equal(plain.made[0].style.display, 'flex', 'an ungated view is visible from the start');
});
