import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const FILES = ['game/sa.js', 'game/data-registry.js', 'game/save.js', 'game/data/vocab.js', 'game/map.js', 'game/station.js', 'game/station-board.js', 'game/data/missions.js', 'game/missions.js',
  'game/missions-board.js', 'game/missions-dialogue.js', 'game/ui/station-menu-view.js', 'game/ui/missions-board-view.js'];

const row = (n) => ({ id: 'm' + n, n, es: 'Misión ' + n + ' nombre', en: 'Mission ' + n, icon: '🐷', intro: { es: 'Hola ' + n + '.', key: 'phrase:vamos', icon: '👋', en: 'Hi ' + n },
  steps: [{ kind: 'find' }, { kind: 'photo' }], reward: { stars: n } });
const plain = (o) => JSON.parse(JSON.stringify(o));

function setup(count = 4) {
  const SA = loadGame(FILES);
  SA.save.reset();
  const rows = Array.from({ length: count }, (_, i) => row(i + 1));
  SA.missions = SA.missions.create({ missions: rows, rng: () => 0.5, track: () => {} });
  Object.assign(SA.missionsDialogue, SA.missionsDialogue.create({ missions: rows }));   // celebration reads these rows, not SA.data
  const said = [];
  SA.audio = { say: (t, done) => { said.push(t); if (done) done(); }, sfx: () => {} };
  return { SA, said };
}

// --- pure mapping -----------------------------------------------------------------------------------------------------

test('cards map status to done / next / active / locked with glyphs, icons and silhouettes', () => {
  const { SA } = setup();
  SA.missions.start('m1'); SA.missions.complete();
  const cards = SA.missionsBoard.cards(SA.missions.list());
  assert.deepEqual(cards.map((c) => c.state), ['done', 'next', 'locked', 'locked']);
  assert.deepEqual(cards.map((c) => c.glyph), ['✓', '⭐', '🔒', '🔒']);
  assert.deepEqual(cards.map((c) => c.action), ['restart', 'start', null, null]);
  assert.deepEqual(cards.map((c) => c.label), ['Otra vez ↻', 'Empezar', '', '']);
  assert.deepEqual(cards.map((c) => c.n), [1, 2, 3, 4]);
  assert.equal(cards[0].icon, '🐷');
  assert.equal(cards[0].es, 'Misión 1 nombre');
  assert.equal(cards[0].speak, 'Misión 1 nombre');
  assert.equal(cards[2].silhouette, true);
  assert.equal(cards[2].icon, '', 'a locked card hides its picture');
  assert.equal(cards[2].es, '', 'and has no title text at all');
  assert.equal(cards[2].tappable, false);
  assert.equal(cards[2].speak, 'Misión 3', 'a locked card says only its number: the title stays a surprise');
  assert.equal(cards[0].en, null, 'English is off by default');
  assert.equal(SA.missionsBoard.cards(SA.missions.list(), { english: true })[0].en, 'Mission 1');
  SA.missions.start('m2');
  const running = SA.missionsBoard.cards(SA.missions.list());
  assert.equal(running[1].state, 'active');
  assert.equal(running[1].note, 'En curso');
  assert.equal(running[1].action, 'active');
  assert.deepEqual(running.map((c) => c.busy), [true, false, true, true], 'every other row knows a mission is running');
  assert.deepEqual(plain(SA.missionsBoard.cards(null)), []);
});

test('restartPlan: a done mission starts at once, asks first when ANOTHER one runs, and other rows are not restartable', () => {
  const { SA } = setup();
  SA.missions.start('m1'); SA.missions.complete();
  assert.equal(SA.missionsBoard.restartPlan(SA.missions.list(), 'm1'), 'start');
  SA.missions.start('m2');
  assert.equal(SA.missionsBoard.restartPlan(SA.missions.list(), 'm1'), 'confirm');
  assert.equal(SA.missionsBoard.restartPlan(SA.missions.list(), 'm2'), 'none', 'the running one is not done');
  assert.equal(SA.missionsBoard.restartPlan(SA.missions.list(), 'm3'), 'none');
  assert.equal(SA.missionsBoard.restartPlan(null, 'm1'), 'none');
});

test('layout never overflows the width, never overlaps, and scrolls when too tall', () => {
  const { SA } = setup();
  for (const [w, h] of [[360, 640], [768, 1024], [1280, 720], [1920, 1080], [0, 0]]) {
    for (const count of [0, 1, 3, 8, 12, 30]) {
      const L = SA.missionsBoard.layout(count, w, h);
      assert.ok(L.rowH >= 64, `${w}x${h}/${count}: row ${L.rowH}`);
      assert.ok(L.availW >= 200 && L.availW <= (w || 800), 'one column that fits the screen');
      assert.ok(L.maxH <= (h || 600) * 0.9 || L.maxH === L.rowH, 'the list cap stays inside the screen');
      assert.equal(L.needed, count * L.rowH + Math.max(0, count - 1) * L.gap);
      assert.ok(L.scroll === (L.needed > L.maxH));
    }
  }
  assert.equal(SA.missionsBoard.layout(30, 360, 640).scroll, true);
  assert.equal(SA.missionsBoard.layout(2, 1280, 720).scroll, false);
});

// --- DOM wiring -------------------------------------------------------------------------------------------------------

function fakeDom() {
  const mk = () => ({ style: {}, children: [], listeners: {}, attrs: {}, textContent: '',
    appendChild(c) { this.children.push(c); }, removeChild(c) { this.children.splice(this.children.indexOf(c), 1); },
    setAttribute(k, v) { this.attrs[k] = v; }, addEventListener(t, f) { this.listeners[t] = f; } });
  const body = mk();
  const keys = [];
  return { doc: { createElement: mk, body, addEventListener(t, f, cap) { if (t === 'keydown') keys.push({ f, cap }); } }, body, keys };
}
const texts = (n) => [n.textContent, ...n.children.flatMap(texts)];
const find = (n, pred) => (pred(n) ? n : n.children.map((c) => find(c, pred)).find(Boolean));

function board(count) {
  const { SA, said } = setup(count);
  const { doc, keys } = fakeDom();
  const menu = SA.stationMenuView.create(doc, {});
  const view = SA.missionsBoardView.create(doc, { body: menu.body });
  return { SA, said, menu, view, keys, cards: () => view.element.children };   // one list of rows (AS-0445)
}
// the row's button (Empezar / Otra vez ↻ / 🌙): the first clickable child of a non-running row
const go = (row) => find({ children: row.children, listeners: {}, textContent: '' }, (n) => n.listeners.click).listeners.click({ stopPropagation() {} });

// a row's children: 0 number, 1 glyph, 2 icon, 3 text, then its button(s)
test('AS-0445: the board is ONE list in order: ✓ + Otra vez ↻, Empezar on the next row, 🔒 with no title on locked rows', () => {
  const { SA, menu, cards } = board(4);
  SA.missions.start('m1'); SA.missions.complete(); SA.missionsDialogue.markSeen();   // (the celebration has its own test)
  SA.station.open('use');
  assert.equal(menu.isOpen(), true);
  assert.equal(cards().length, 4);
  assert.deepEqual(cards().map((c) => c.children[0].textContent), ['1', '2', '3', '4'], 'numbers in order');
  assert.deepEqual(cards().map((c) => c.children[1].textContent), ['✓', '⭐', '🔒', '🔒']);
  assert.deepEqual(cards().map((c) => c.children[2].textContent), ['🐷', '🐷', '', ''], 'locked: no picture');
  assert.equal(cards()[0].children[3].textContent, 'Misión 1 nombre');
  assert.match(cards()[0].children[1].style.cssText, /color:#2f9e44/, 'a green ✓');
  assert.ok(texts(cards()[0]).includes('Otra vez ↻'));
  assert.ok(texts(cards()[1]).includes('⭐ Empezar'));
  assert.match(cards()[1].style.cssText, /box-shadow/, 'the next row glows');
  for (const i of [2, 3]) {
    assert.equal(cards()[i].children[3].textContent, '', 'locked: no title text');
    assert.equal(cards()[i].children.length, 4, 'and no button');
    assert.match(cards()[i].style.cssText, /opacity:\.65/, 'dimmed');
    assert.match(cards()[i].style.cssText, /grayscale/);
    assert.ok(!texts(cards()[i]).some((t) => /nombre/.test(t)), 'nothing spoiled');
  }
  assert.ok(cards().every((c) => /min-height:7\dpx/.test(c.style.cssText)), 'rows are at least 64px tall');
});

test('it re-renders each time the station opens', () => {
  const { SA, cards } = board(3);
  SA.station.open('use');
  assert.equal(cards()[0].children[1].textContent, '⭐');
  SA.station.close();
  SA.missions.start('m1'); SA.missions.complete();
  SA.station.open('use');
  assert.equal(cards()[0].children[1].textContent, '✓');
});

const clickText = (root, re) => find(root, (n) => re.test(n.textContent) && n.listeners.click && n.children.length === 0).listeners.click({ stopPropagation() {} });
const shown = (n) => !/display:none/.test(n.style.cssText);

test('tapping the next card shows ONE start card; one press of ¡Vamos! starts it and closes the menu', () => {
  const { SA, said, menu, view, cards } = board(3);
  SA.station.open('use');   // the scientist's panels are siblings of the grid inside the menu body
  const body = menu.element.children[0].children[1];
  const panel = body.children[1];
  go(cards()[0]);
  assert.equal(SA.missions.active(), null, 'does not start straight away');
  assert.equal(menu.isOpen(), true);
  assert.equal(shown(panel), true);
  assert.equal(shown(view.element), false, 'the talk replaces the grid: nothing overlaps');
  assert.deepEqual(said, ['phrase:vamos']);
  assert.ok(texts(panel).includes('🐷') && texts(panel).includes('Hola 1.'), 'picture card + phrase');
  clickText(panel, /Otra vez/);
  assert.deepEqual(said, ['phrase:vamos', 'phrase:vamos'], 'Replay says the line again');
  assert.ok(texts(panel).includes('Misión 1 nombre'), 'the title is on the card');
  assert.equal(texts(panel).some((t) => /Siguiente|Empezar/.test(t)), false, 'no next step');
  assert.equal(SA.missions.active(), null);
  clickText(panel, /¡Vamos!/);
  assert.equal(SA.missions.active().id, 'm1');
  assert.equal(menu.isOpen(), false);
});

test('Enter and E press ¡Vamos! while the card shows; ✕ goes back to the board; keys do nothing otherwise', () => {
  const { SA, keys, cards } = board(3);
  const kd = keys.find((k) => k.cap);
  assert.ok(kd, 'a capture-phase keydown listener');
  const press = (key) => { let stopped = false; kd.f({ key, preventDefault() {}, stopPropagation() { stopped = true; } }); return stopped; };
  SA.station.open('use');
  assert.equal(press('Enter'), false, 'no card showing: the key is left alone');
  assert.equal(SA.missions.active(), null);
  go(cards()[0]);
  assert.equal(press('x'), false, 'other keys are ignored');
  assert.equal(SA.missions.active(), null);
  assert.equal(press('e'), true, 'E starts it and is swallowed');
  assert.equal(SA.missions.active().id, 'm1');
  SA.missions.abandon();
  SA.station.open('use');
  go(cards()[0]);
  assert.equal(press('Enter'), true);
  assert.equal(SA.missions.active().id, 'm1');
});

test('after ¡Vamos! or closing the station, E / Enter in the world are left alone and start nothing', () => {
  const { SA, keys, cards } = board(3);
  const kd = keys.find((k) => k.cap);
  const press = (key) => { let stopped = false; kd.f({ key, preventDefault() { stopped = true; }, stopPropagation() { stopped = true; } }); return stopped; };
  SA.station.open('use');
  go(cards()[0]);
  assert.equal(press('e'), true, 'the card is showing: E starts it');
  assert.equal(SA.missions.active().id, 'm1');
  assert.equal(press('e'), false, 'the next E (use key in the world) is not swallowed');
  assert.equal(press('Enter'), false);
  SA.missions.abandon();
  SA.station.open('use');
  go(cards()[0]);
  SA.station.close();   // Esc / ✕ with the start card still showing
  assert.equal(press('Enter'), false, 'a closed station never starts a mission');
  assert.equal(press('e'), false);
  assert.equal(SA.missions.active(), null);
});

test('✕ on the start card goes back to the board without starting', () => {
  const { SA, menu, view, cards } = board(3);
  SA.station.open('use');
  const panel = menu.element.children[0].children[1].children[1];
  go(cards()[0]);
  clickText(panel, /✕/);
  assert.equal(SA.missions.active(), null);
  assert.equal(shown(view.element), true);
  assert.equal(shown(panel), false);
});

test('opening the station again drops a half-heard intro and shows the board', () => {
  const { SA, view, menu } = board(3);
  SA.station.open('use');
  go(view.element.children[0]);
  SA.station.close();
  SA.station.open('use');
  assert.equal(shown(view.element), true);
  assert.equal(shown(menu.element.children[0].children[1].children[1]), false);
});

test('after finishing a mission the next visit celebrates once and points at the new card', () => {
  const { SA, said, view, cards } = board(3);
  const sfx = [];
  SA.audio.sfx = (n) => sfx.push(n);
  SA.missions.start('m1'); SA.missions.complete();
  SA.station.open('use');
  assert.deepEqual(sfx.includes('fanfare'), true);
  assert.deepEqual(said, ['phrase:lograste', 'phrase:nuevamision'], 'the celebration speaks vocab keys (recorded clips), one after the other');
  assert.match(cards()[1].style.cssText, /ff922b/, 'the unlocked row is highlighted');
  assert.match(cards()[1].children[1].textContent, /👇/);
  assert.doesNotMatch(cards()[0].style.cssText, /ff922b/);
  SA.station.close();
  sfx.length = 0; said.length = 0;
  SA.station.open('use');
  assert.deepEqual(sfx.filter((n) => n === 'fanfare'), [], 'plays only once');
  assert.deepEqual(said, []);
  assert.doesNotMatch(cards()[1].style.cssText, /ff922b/);
  assert.ok(view);
});

test('pointAndStartFirst opens the board, points at mission 1 and runs its intro', () => {
  const { SA, said, menu } = board(3);
  assert.equal(menu.isOpen(), false);
  const r = SA.missionsBoard.pointAndStartFirst();
  assert.deepEqual(plain(r), { ok: true, id: 'm1' });
  assert.equal(menu.isOpen(), true);
  assert.deepEqual(said, ['phrase:vamos']);
  const panel = menu.element.children[0].children[1].children[1];
  clickText(panel, /¡Vamos!/);
  assert.equal(SA.missions.active().id, 'm1');
  assert.deepEqual(plain(SA.missionsBoard.pointAndStartFirst()), { ok: false, reason: 'busy' });
});

test('pointAndStartFirst without a mounted board is a safe no-op', () => {
  const { SA } = setup(2);
  assert.deepEqual(plain(SA.missionsBoard.pointAndStartFirst()), { ok: false, reason: 'no-board' });
});

test('tapping a done card replays it', () => {
  const { SA, said, cards } = board(3);
  SA.missions.start('m1'); SA.missions.complete(); SA.missionsDialogue.markSeen();
  SA.station.open('use');
  go(cards()[0]);
  assert.equal(SA.missions.active().id, 'm1');
  assert.equal(SA.missions.active().replay, true);
  assert.equal(said[0], 'Misión 1 nombre');
});

test('a locked card speaks its number but never starts', () => {
  const { SA, said, menu, cards } = board(3);
  SA.station.open('use');
  cards()[2].listeners.click();
  assert.deepEqual(said, ['phrase:mision-numero-3'], 'AS-0612: the Misión N vocab key (recorded clip), not plain text');
  assert.equal(SA.missions.active(), null);
  assert.equal(menu.isOpen(), true);
});

test('the active mission shows En curso with Continuar and Abandonar that work', () => {
  const { SA, said, menu, cards } = board(3);
  SA.missions.start('m1');
  SA.station.open('use');
  const act = cards()[0];
  assert.ok(texts(act).includes('En curso'));
  assert.match(act.style.cssText, /background:#d9f5c9/, 'highlighted');
  assert.ok(texts(act).includes('En curso'), 'the one-line note is on the same row');
  assert.equal(cards().length, 3, 'no separate current card: still one row per mission');
  const cont = find(act, (n) => /Continuar/.test(n.textContent) && n.listeners.click);
  const aband = find(act, (n) => /Abandonar/.test(n.textContent) && n.listeners.click);
  assert.ok(cont && aband);
  assert.match(cont.style.cssText, /min-height:64px/, 'big touch targets');
  // AS-0446: at 360px the pair wraps inside the row and never outgrows it
  for (const b of [cont, aband]) assert.match(b.style.cssText, /min-width:0;max-width:100%/, 'a button may shrink to the row');
  assert.match(act.style.cssText, /flex-wrap:wrap/, 'the row wraps');
  assert.match(cont.parentNode ? cont.parentNode.style.cssText : find(act, (n) => n.children.includes(cont)).style.cssText, /flex-wrap:wrap;[^"]*min-width:0/, 'the pair wraps');
  // another card while busy: speaks, does not start, stays open
  cards()[1].listeners.click();
  assert.equal(SA.missions.active().id, 'm1');
  assert.equal(menu.isOpen(), true);
  cont.listeners.click({ stopPropagation() {} });
  assert.equal(menu.isOpen(), false, 'Continuar closes the menu');
  assert.equal(SA.missions.active().id, 'm1', 'and keeps the mission');
  SA.station.open('use');
  const aband2 = find(cards()[0], (n) => /Abandonar/.test(n.textContent) && n.listeners.click);
  aband2.listeners.click({ stopPropagation() {} });
  assert.equal(SA.missions.active(), null);
  assert.equal(plain(SA.missions.list()).map((m) => m.status).join(), 'available,locked,locked');
  assert.equal(cards()[0].children[1].textContent, '⭐', 'the board refreshes');
  assert.deepEqual(said, ['phrase:mision-numero-2', 'phrase:continuar']);
});

test('AS-0267: Abandonar tells SA.focus at once so the small-task flow restarts and frees a pinned animal', () => {
  const { SA, cards } = board(3);
  const calls = [];
  SA.focus = { update: () => { calls.push(SA.missions.active()); } };
  SA.missions.start('m1');
  SA.station.open('use');
  find(cards()[0], (n) => /Abandonar/.test(n.textContent) && n.listeners.click).listeners.click({ stopPropagation() {} });
  assert.deepEqual(calls, [null], 'focus.update ran after the mission was dropped');
});

test('AS-0267: a throwing SA.focus never breaks Abandonar', () => {
  const { SA, cards } = board(3);
  SA.focus = { update: () => { throw new Error('x'); } };
  SA.missions.start('m1');
  SA.station.open('use');
  assert.doesNotThrow(() => find(cards()[0], (n) => /Abandonar/.test(n.textContent) && n.listeners.click).listeners.click({ stopPropagation() {} }));
  assert.equal(SA.missions.active(), null);
});

test('AS-0445: Otra vez ↻ restarts a done mission at once when nothing else runs', () => {
  const { SA, said, menu, cards } = board(3);
  SA.missions.start('m1'); SA.missions.complete(); SA.missionsDialogue.markSeen();
  SA.station.open('use');
  go(cards()[0]);
  assert.equal(SA.missions.active().id, 'm1');
  assert.equal(SA.missions.active().replay, true);
  assert.equal(menu.isOpen(), false);
  assert.deepEqual(said, ['Misión 1 nombre']);
});

test('AS-0445: Otra vez ↻ asks first when another mission runs; ✕ keeps it, ✔️ Sí switches', () => {
  const { SA, said, menu, view, cards } = board(3);
  SA.missions.start('m1'); SA.missions.complete(); SA.missionsDialogue.markSeen();
  SA.missions.start('m2');
  SA.station.open('use');
  go(cards()[0]);
  assert.equal(SA.missions.active().id, 'm2', 'nothing changed yet');
  assert.equal(menu.isOpen(), true);
  assert.equal(shown(view.confirm), true, 'a short question replaces the list');
  assert.equal(shown(view.element), false);
  assert.ok(texts(view.confirm).includes('¿Cambiar de misión?'));
  assert.ok(texts(view.confirm).includes('🔄 🐷'), 'with icons');
  assert.deepEqual(said, ['phrase:cambiar-mision']);
  clickText(view.confirm, /✕/);
  assert.equal(SA.missions.active().id, 'm2', 'No: the running mission stays');
  assert.equal(shown(view.element), true);
  assert.equal(shown(view.confirm), false);
  go(cards()[0]);
  clickText(view.confirm, /Sí/);
  assert.equal(SA.missions.active().id, 'm1', 'Sí: the restarted mission runs');
  assert.equal(SA.missions.active().replay, true);
  assert.equal(menu.isOpen(), false);
  assert.equal(plain(SA.missions.list()).find((m) => m.id === 'm2').status, 'available', 'the old one went back, not lost');
});

test('AS-0445: a pending question is dropped when the station reopens or nothing is running any more', () => {
  const { SA, view, cards } = board(3);
  SA.missions.start('m1'); SA.missions.complete(); SA.missionsDialogue.markSeen();
  SA.missions.start('m2');
  SA.station.open('use');
  go(cards()[0]);
  SA.station.close();
  SA.station.open('use');
  assert.equal(shown(view.confirm), false);
  assert.equal(shown(view.element), true);
  go(cards()[0]);
  SA.missions.abandon();
  view.render();
  assert.equal(shown(view.confirm), false, 'no mission runs: nothing to ask');
});

test('AS-0445: a busy Empezar only says the name and starts nothing', () => {
  const { SA, said, cards } = board(3);
  SA.missions.start('m1'); SA.missions.complete(); SA.missionsDialogue.markSeen();
  SA.missions.start('m1');   // replay running; m2 is next but busy
  SA.station.open('use');
  go(cards()[1]);
  assert.equal(SA.missions.active().id, 'm1');
  assert.deepEqual(said, ['Misión 2 nombre']);
});

test('English shows only when the setting is on; the board is a no-op without a DOM or body', () => {
  const { SA } = setup(2);
  SA.settings = { get: () => ({ english: true }) };
  const { doc } = fakeDom();
  const menu = SA.stationMenuView.create(doc, {});
  const v = SA.missionsBoardView.create(doc, { body: menu.body });
  assert.ok(texts(v.element).includes('Mission 1'));
  assert.equal(SA.missionsBoardView.create(null, { body: {} }).element, null);
  assert.equal(SA.missionsBoardView.create(doc, {}).element, null);
});

// --- AS-0376: the board never overflows the station card ------------------------------------------------------------------

test('AS-0376: the station card is capped at 90vh and only the tile grid scrolls inside it, at any mission count', () => {
  for (const count of [3, 12, 30]) {
    const { SA, menu, view } = board(count);
    SA.missions.start('m1');
    SA.station.open('use');
    const card = menu.element.children[0];
    const body = card.children[1];
    assert.match(card.style.cssText, /max-height:90vh/, 'the station card fits the viewport');
    assert.match(card.style.cssText, /max-width:96vw/);
    assert.match(body.style.cssText, /min-height:0/, 'the body may shrink inside the card');
    assert.match(body.style.cssText, /overflow-y:auto/, 'and scrolls rather than drawing past the border');
    assert.match(view.element.style.cssText, /overflow-y:auto/, 'the list scrolls');
    assert.match(view.element.style.cssText, /overflow-x:hidden/);
    assert.match(view.element.style.cssText, /min-height:0/);
    assert.match(view.element.style.cssText, /padding:12px/, 'with its own padding');
    assert.match(view.element.style.cssText, /max-height:\d+px/);
    assert.equal(view.element.children.length, count, 'every mission is a row in the scrolling list');
    assert.ok(texts(view.element).includes('En curso'), 'the running mission is a row too');
    assert.ok(view.element.children.every((r) => /flex:0 0 auto/.test(r.style.cssText) && /width:100%/.test(r.style.cssText)), 'rows keep their size and fit the list');
    assert.ok(body.children.includes(view.element));
    assert.match(card.children[2].style.cssText, /position:absolute/, 'the ✕ sits on the card corner, outside the scroll area');
  }
});

test('AS-0444: the Misiones board shows only a small "Misiones" title on the ✕ row, no ⚛️ and no "La estación"', () => {
  const { SA } = setup(3);
  const { doc } = fakeDom();
  const menu = SA.stationMenuView.create(doc, {});
  SA.missionsBoardView.create(doc, { body: menu.body, setTitle: menu.setTitle });
  const card = menu.element.children[0], title = card.children[0];
  assert.equal(title.style.display, 'none', 'no title until a board opens');
  SA.station.open('use');
  assert.equal(title.textContent, 'Misiones');
  assert.equal(title.style.display, 'block');
  assert.match(title.style.cssText, /font-size:clamp\(\.9rem/, 'small');
  const all = texts(card).concat(card.children.map((c) => c.textContent));
  assert.ok(!all.some((t) => /⚛|estaci/i.test(t)), 'no icon or header phrase anywhere on the card');
  assert.equal(card.children.length, 3, 'title, body, ✕ only');
  SA.station.close();
  assert.equal(title.textContent, '', 'cleared on close');
});

test('AS-0376 / AS-0445: rows keep tap targets of at least 64px and the list stays inside the screen at desktop, tablet and phone sizes', () => {
  const { SA } = setup();
  for (const [w, h] of [[1920, 1080], [1366, 768], [1024, 768], [768, 1024], [390, 844], [667, 375], [320, 568]]) {
    for (const count of [12, 20, 40]) {
      const L = SA.missionsBoard.layout(count, w, h);
      assert.ok(L.rowH >= 64, `${w}x${h}/${count}: tap target ${L.rowH}`);
      assert.ok(L.maxH <= h * 0.9, `${w}x${h}: list cap ${L.maxH} stays inside 90% of the screen`);
      assert.ok(L.availW <= w, 'no row sticks out sideways');
      assert.equal(L.scroll, true, 'a long list scrolls inside the board');
    }
  }
  assert.equal(SA.missionsBoard.layout(2, 1280, 720).scroll, false, 'a short list does not need to');
});

test('AS-0376 / AS-0445: with no mission running there is no confirm and every mission is a row in the list', () => {
  const { view } = board(12);
  assert.match(view.confirm.style.cssText, /display:none/);
  assert.equal(view.element.children.length, 12);
});

test('AS-0265: a locked "Próximamente" card trails the list only when every built mission is done, and tapping it does nothing', () => {
  const { SA, said, cards } = board(2);
  SA.station.open('use');
  assert.equal(cards().length, 2, 'missions left: no trailing card');
  SA.station.close();
  SA.missions.start('m1'); SA.missions.complete(); SA.missionsDialogue.markSeen();
  SA.station.open('use');
  assert.equal(cards().length, 2, 'one mission still left: no trailing card');
  SA.station.close();
  SA.missions.start('m2'); SA.missions.complete(); SA.missionsDialogue.markSeen();
  assert.equal(SA.missions.comingSoon(), true);
  SA.station.open('use');
  assert.equal(cards().length, 3, 'two done rows + the trailing card');
  const soon = cards()[2];
  assert.ok(texts(soon).includes('Próximamente'));
  assert.ok(texts(soon).includes('🔒'), 'has an icon');
  assert.match(soon.style.cssText, /grayscale/, 'locked look');
  assert.equal(find(soon, (n) => n.listeners.click), undefined, 'no tap handler anywhere on it');
  assert.equal(soon.listeners.click, undefined);
  assert.equal(said.length, 0, 'nothing is spoken');
  assert.equal(SA.missions.active(), null);
});
