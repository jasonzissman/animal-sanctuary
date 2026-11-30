// AS-0641: the scientist view's mission-board branch (AS-0636). No mission running: close to the board she opens it at once;
// farther away the card shows and the board cue pings. Fake DOM + SA.station / SA.npc / SA.scientistTalk stubs: no THREE, no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const BOARD = { x: 10, z: 10, facing: { x: 0, z: -1 } };

function fakeDoc() {
  const mk = (tag) => {
    const n = { tag, style: {}, children: [], listeners: {}, attrs: {}, textContent: '',
      appendChild(c) { n.children.push(c); return c; },
      removeChild(c) { n.children.splice(n.children.indexOf(c), 1); return c; },
      setAttribute(k, v) { n.attrs[k] = v; },
      addEventListener(ev, fn) { (n.listeners[ev] = n.listeners[ev] || []).push(fn); } };
    return n;
  };
  return { createElement: mk, body: mk('body') };
}

// state: 'choose' = no mission running (the board branch); anything else = a mission is on (never the board branch).
function setup(state = 'choose') {
  const log = { station: [], sfx: [], said: [], pings: 0, toggles: [], tracks: [] };
  const SA = loadGame(['game/sa.js', (S) => {
    let talkFn = null;
    S.npc = { onTalk: (fn) => { talkFn = fn; return () => {}; }, talk: (src) => talkFn(src) };
    S.scientistTalk = { reminder: () => ({ state, lines: [{ role: 'general', icon: '🔬', es: 'Hola', key: 'phrase:hola' }, { role: 'step', es: 'Elige una misión', key: 'phrase:eligemision' }] }) };
    S.station = { layout: () => ({ board: BOARD }), isOpen: () => false, open: (src) => { log.station.push(src); } };
    S.missions = { active: () => null, next: () => ({ id: 'm1' }) };
    S.audio = { say: (key) => log.said.push(key), sfx: (n) => log.sfx.push(n), stopVoice() {} };
  }, 'game/board-cue.js', 'game/ui/scientist-view.js']);
  const realPing = SA.boardCue.ping;
  SA.boardCue.ping = (...a) => { log.pings++; return realPing(...a); };   // spy that still runs the real ping
  const player = { x: 0, z: 0 };
  const view = SA.scientistView.create(fakeDoc(), { getPlayer: () => player, onToggle: (on) => log.toggles.push(on) });
  return { SA, view, log, player };
}

test('close to the board: the scientist opens the mission board and does not show the card or ping', () => {
  const { SA, view, log, player } = setup();
  player.x = BOARD.x + 2; player.z = BOARD.z;   // within AUTO_REACH
  assert.ok(SA.boardCue.isClose(player));
  assert.equal(SA.npc.talk('use'), true);
  assert.deepEqual(log.station, ['scientist'], 'the board opens, attributed to the scientist');
  assert.equal(log.pings, 0, 'no ping when she opens it');
  assert.equal(view.isOpen(), false, 'the card stays hidden');
  assert.notEqual(view.element.style.display, 'flex');
  assert.deepEqual(log.toggles, []);
  assert.deepEqual(log.sfx, ['pop']);
  assert.deepEqual(log.said, ['phrase:eligemision'], 'she says "choose a mission"');
});

test('far from the board: the board pings and the card shows with its lines spoken', () => {
  const { SA, view, log, player } = setup();
  player.x = BOARD.x + 40; player.z = BOARD.z;
  assert.equal(SA.boardCue.isClose(player), false);
  assert.equal(SA.npc.talk('use'), true);
  assert.equal(log.pings, 1, 'the ping fires once');
  assert.deepEqual(log.station, [], 'the board does not open');
  assert.equal(view.isOpen(), true);
  assert.equal(view.element.style.display, 'flex', 'the card shows');
  assert.deepEqual(log.toggles, [true]);
  const card = view.element.children[0];
  const texts = card.children.flatMap((row) => row.children.map((c) => c.textContent));
  assert.ok(texts.includes('Hola') && texts.includes('Elige una misión'), 'the reminder lines are on the card');
  assert.equal(log.said[0], 'phrase:hola', 'the lines are spoken');
});

test('the ping makes the board glow beat harder than the idle pulse', () => {
  const { SA, player } = setup();
  player.x = 99; player.z = 99;
  const t = 1e9;
  const idle = SA.boardCue.glow(t);
  SA.npc.talk('use');   // far: pings with Date.now(); read the glow at "now"
  const now = Date.now();
  let peak = 0;
  for (let ms = 0; ms < 1000; ms += 50) peak = Math.max(peak, SA.boardCue.glow(now + ms));
  assert.ok(peak > 0.9, 'a strong beat right after the ping, got ' + peak);
  assert.ok(idle <= 0.75 + 1e-9, 'idle pulse stays within 0.35..0.75');
});

test('with no player position the scientist counts as far (ping, card), and a running mission skips the board branch', () => {
  const a = setup();
  a.player.x = NaN;
  a.SA.npc.talk('tap');
  assert.equal(a.log.pings, 1);
  assert.equal(a.view.isOpen(), true);
  assert.deepEqual(a.log.station, []);

  const b = setup('mission');   // a mission is running: she only repeats the prompt, even when standing at the board
  b.player.x = BOARD.x; b.player.z = BOARD.z;
  b.SA.npc.talk('use');
  assert.equal(b.log.pings, 0);
  assert.deepEqual(b.log.station, []);
  assert.equal(b.view.isOpen(), true);
});
