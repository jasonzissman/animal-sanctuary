// AS-0468: the "Mis amigos" board on the station's 'amigos' wall spot: the Use target, the 3D board (real three.js, no WebGL) and the DOM view.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILES = ['game/vendor/three.min.js', 'game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js', 'game/data/vocab.js',
  'game/save.js', 'game/map.js', 'game/station.js', 'game/station-board.js', 'game/follow-unstick.js', 'game/follow.js', 'game/sleep.js', 'game/data/names.js', 'game/word-sequence.js', 'game/name-voice.js', 'game/names.js',
  'game/data/badges.js', 'game/badges.js', 'game/rescue-log.js', 'game/friend.js', 'game/friends-board.js', 'game/space-target.js',
  'game/poster-layout.js', 'game/render/block-text.js', 'game/render/station-amigos.js', 'game/ui/friends-board-view.js'];

function fakeStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
}
function boot(storage = fakeStorage()) {
  const ctx = vm.createContext({ console, localStorage: storage, SAT: { track() {} }, setTimeout: (fn) => { fn(); return 1; }, clearTimeout() {} });
  ctx.window = ctx; ctx.self = ctx;
  for (const f of FILES) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  ctx.window.SA.save.load();
  return { SA: ctx.window.SA, THREE: ctx.THREE, ctx, storage };
}
const rescue = (SA, ...ids) => ids.forEach((animalId, i) => SA.rescueLog.record({ animalId, need: 'thorn', biome: 'bosque', night: false, date: '2026-11-0' + (i + 1) }));

function fakeDoc() {
  const mk = (tag) => {
    const n = { tag, style: {}, children: [], listeners: {}, attrs: {}, textContent: '',
      appendChild(c) { n.children.push(c); return c; },
      removeChild(c) { n.children.splice(n.children.indexOf(c), 1); return c; },
      setAttribute(k, v) { n.attrs[k] = v; },
      addEventListener(ev, fn) { (n.listeners[ev] = n.listeners[ev] || []).push(fn); },
      click() { (n.listeners.click || []).forEach((fn) => fn({ stopPropagation() {} })); } };
    Object.defineProperty(n, 'firstChild', { get: () => n.children[0] || null });
    return n;
  };
  return { createElement: mk, body: mk('body') };
}
const walk = (n, out = []) => { out.push(n); n.children.forEach((c) => walk(c, out)); return out; };
const cardsOf = (view) => view.element.children[1].children;
const textOf = (n) => walk(n).map((x) => x.textContent).join('|');

test('the board is a Use target on the amigos wall spot, in the chooser, tappable from close by', () => {
  const { SA } = boot();
  const t = SA.station.amigosTarget(), spot = SA.station.spots().find((s) => s.id === 'amigos');
  assert.deepEqual([t.id, t.kind, t.source], ['station-amigos', 'board', 'amigos']);
  assert.deepEqual([t.x, t.y, t.z], [spot.x, spot.y, spot.z]);
  assert.equal(t.reach, SA.station.BOARD_REACH);
  assert.equal(SA.station.amigosTarget(), t, 'one stable object');
  assert.equal(SA.station.amigosSpot().id, 'amigos');
  assert.ok(SA.station.boardTargets().includes(t));
  assert.equal(SA.station.canTapBoard({ x: spot.x + spot.facing.x * 2, z: spot.z + spot.facing.z * 2 }, t), true, 'close: the tap opens it');
  assert.equal(SA.station.canTapBoard({ x: spot.x + 60, z: spot.z }, t), false, 'far away: it does not');
  assert.equal(SA.station.canTapBoard(null, t), false);
});

test('standing in front of the board facing it, E / Enter chooses it (the glow target)', () => {
  const { SA } = boot();
  const t = SA.station.amigosTarget(), spot = SA.station.amigosSpot();
  const c = SA.spaceTarget.create();
  const player = { x: spot.x + spot.facing.x * 1.2, z: spot.z + spot.facing.z * 1.2, heading: Math.atan2(-spot.facing.x, -spot.facing.z) };
  const got = c.choose({ player, boards: SA.station.boardTargets() });
  assert.equal(got && got.kind, 'board');
  assert.equal(got.ref, t);
  assert.equal(c.choose({ player: { x: spot.x + spot.facing.x * 9, z: spot.z + spot.facing.z * 9, heading: player.heading }, boards: SA.station.boardTargets() }), null, 'too far');
});

test('the 3D board hangs on the spot, faces into the room and carries an invisible tap volume', () => {
  const { SA, THREE } = boot();
  const spot = SA.station.amigosSpot(), b = SA.render.createStationAmigos(THREE);
  assert.equal(b.group.name, 'amigosBoard');
  assert.deepEqual([b.group.position.x, b.group.position.y, b.group.position.z], [spot.x, spot.y - spot.height / 2 + SA.posterLayout.forPoster('amigos').H / 2 + 0.04, spot.z]);   // AS-0521: the sheet hangs with its bottom on the spot's bottom
  let pick = null, meshes = 0;
  b.group.traverse((o) => { if (o.isMesh) meshes++; if (o.userData && o.userData.stationBoardPick) pick = o; });
  assert.ok(meshes > 10, 'paper, title letters, paw and hearts');
  assert.ok(pick && pick.visible === false, 'an enlarged invisible pick volume (never outlined)');
  assert.ok(Math.abs(b.group.rotation.y - Math.atan2(-spot.facing.x, -spot.facing.z)) < 1e-9);
});

test('the view lists a card per rescued animal plus Ninguno; the choice is marked, tapping changes it and it persists', () => {
  const storage = fakeStorage();
  const { SA, ctx } = boot(storage);
  rescue(SA, 'conejo', 'tortuga', 'pato');
  const said = [], toggles = [];
  SA.audio = { say: (t) => said.push(t) };
  const doc = fakeDoc();
  const view = SA.friendsBoardView.create(doc, { onToggle: (on) => toggles.push(on) });
  assert.equal(view.isOpen(), false);
  assert.equal(SA.friendsBoardView.open(), true);
  assert.deepEqual(toggles, [true]);
  let cards = cardsOf(view);
  assert.equal(cards.length, 4, 'three animals and Ninguno');
  assert.match(textOf(cards[0]), /🐰/);
  assert.match(textOf(cards[3]), /Ninguno/);
  assert.ok(cards.every((c) => !textOf(c).includes('✓')), 'nothing chosen yet: no mark');

  cards[1].click();   // the tortuga
  assert.equal(SA.friend.current().animalId, 'tortuga');
  cards = cardsOf(view);
  assert.match(textOf(cards[1]), /✓/);
  assert.match(cards[1].style.cssText, /#2f9e44/, 'the current card has the green ring');
  assert.equal(cards[1].attrs['aria-pressed'], 'true');
  assert.ok(!textOf(cards[0]).includes('✓'));
  assert.deepEqual(said, ['animal:tortuga'], 'AS-0648: a tap speaks the species key, not text');

  cards[3].click();   // Ninguno: nobody follows
  assert.equal(SA.friend.current(), null);
  assert.equal(SA.friend.isNone(), true);
  cards = cardsOf(view);
  assert.match(textOf(cards[3]), /✓/);
  assert.ok(!textOf(cards[3]).includes('✏️'), 'no rename button on Ninguno');
  assert.ok(!cards.slice(0, 3).some((c) => textOf(c).includes('✓')));

  // Reload: a new game on the same storage still has the choice, and the board shows it.
  cardsOf(view)[0].click();
  SA.save.flush();
  const again = boot(storage);
  assert.equal(again.SA.friend.current().animalId, 'conejo');
  const view2 = again.SA.friendsBoardView.create(fakeDoc(), {});
  view2.open();
  assert.match(textOf(cardsOf(view2)[0]), /✓/);
  assert.ok(ctx);
});

test('the current friend has a ✏️ that closes the board and opens the existing name card', () => {
  const { SA } = boot();
  rescue(SA, 'conejo', 'tortuga', 'pato');
  let renamed = 0;
  SA.friendCard = { rename: () => { renamed++; return true; } };
  const view = SA.friendsBoardView.create(fakeDoc(), {});
  view.open();
  const findPencil = (card) => walk(card).find((n) => n.textContent === '✏️');
  assert.ok(cardsOf(view).every((c) => !findPencil(c)), 'no friend chosen: nothing to rename');
  cardsOf(view)[2].click();
  const cards = cardsOf(view);
  assert.ok(!findPencil(cards[0]) && !findPencil(cards[1]));
  const pencil = findPencil(cards[2]);
  assert.ok(pencil && pencil.tag === 'button' && pencil.attrs['aria-label']);
  pencil.click();
  assert.equal(view.isOpen(), false, 'the board closes first so the name card sits on top');
  assert.equal(renamed, 1);
  assert.equal(SA.friend.current().animalId, 'pato', 'renaming does not change who follows');
});

test('close, a second open (rebuilds) and a missing DOM never throw; names stay inside the card', () => {
  const { SA } = boot();
  rescue(SA, 'conejo', 'tortuga', 'pato');
  const view = SA.friendsBoardView.create(fakeDoc(), {});
  view.open(); view.open();
  assert.equal(cardsOf(view).length, 4, 'a re-open rebuilds, no duplicates');
  const closeBtn = view.element.children[0].children[1];
  closeBtn.click();
  assert.equal(view.isOpen(), false);
  view.toggle(); assert.equal(view.isOpen(), true); view.toggle(); assert.equal(view.isOpen(), false);
  for (const c of cardsOf(view)) {
    assert.match(c.style.cssText, /overflow:hidden/);
    assert.ok(walk(c).filter((n) => n.tag === 'div' && n.textContent.length > 2).every((n) => /overflow-wrap:anywhere/.test(n.style.cssText)), 'names wrap');
  }
  const none = SA.friendsBoardView.create(null, {});
  assert.equal(none.open(), false);
  assert.equal(none.isOpen(), false);
});

test('index.html loads the board render and the view, and main.js and scene.js wire them', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const at = (s) => html.indexOf(`<script src="${s}"></script>`);
  assert.ok(at('game/render/station-amigos.js') > at('game/render/block-text.js') && at('game/render/station-amigos.js') > 0);
  assert.ok(at('game/ui/friends-board-view.js') > at('game/friends-board.js') && at('game/ui/friends-board-view.js') > 0);
  assert.match(fs.readFileSync(path.join(ROOT, 'game/main.js'), 'utf8'), /SA\.friendsBoardView\.create/);
  const scene = fs.readFileSync(path.join(ROOT, 'game/render/scene.js'), 'utf8');
  assert.match(scene, /source === 'amigos'\) return openAmigos/);
  assert.match(scene, /station-amigos/);
  assert.match(scene, /amigosBoard\.update\(\)/);
});

test('AS-0532: the board title follows settings.english: Spanish by default, English when on, swapped in update() and fitting its band', () => {
  const { SA, THREE } = boot();
  const b = SA.render.createStationAmigos(THREE), face = b.group.children[0];
  const count = face.children.length, before = face.children.slice();
  assert.equal(b.title(), 'es');
  b.update(); b.update();
  assert.deepEqual(face.children, before, 'no rebuild while the setting is unchanged');
  SA.save.update({ settings: { english: true } });
  b.update();
  assert.equal(b.title(), 'en'); assert.equal(face.children.length, count, 'the title group was swapped, not added');
  assert.equal(face.children.filter((c) => !before.includes(c)).length, 1, 'only the title group is new');
  SA.save.update({ settings: { english: false } });
  b.update();
  assert.equal(b.title(), 'es'); assert.equal(face.children.length, count);
  assert.equal(SA.posterLayout.linesFor('amigos', true)[0], 'My friends');
  assert.equal(SA.posterLayout.linesFor('amigos', false)[0], 'Mis amigos');
  const mat = new THREE.MeshBasicMaterial();
  for (const en of [false, true]) {
    const lay = SA.posterLayout.forPoster('amigos', en);
    const w = SA.render.blockText(THREE, mat, SA.posterLayout.linesFor('amigos', en)[0], SA.posterLayout.specs.amigos.px).width;
    assert.ok(w <= lay.parts.title.w + 1e-6, 'title fits its band (en=' + en + ')');
  }
});

test('AS-0601: the DOM header follows settings.english (same titles as the 3D poster), refreshed on open and redraw', () => {
  const { SA } = boot();
  assert.equal(SA.posterLayout.titleFor('amigos', false), 'Mis amigos');
  assert.equal(SA.posterLayout.titleFor('amigos', true), 'My friends');
  assert.equal(SA.posterLayout.titleFor('nope', true), '');
  const view = SA.friendsBoardView.create(fakeDoc(), {});
  const head = () => view.element.children[0].children[0].textContent;
  assert.equal(head(), '🐾 Mis amigos');
  SA.save.update({ settings: { english: true } });
  view.open();
  assert.equal(head(), '🐾 ' + SA.posterLayout.linesFor('amigos', true)[0]);
  assert.equal(head(), '🐾 My friends');
  SA.save.update({ settings: { english: false } });
  view.render();
  assert.equal(head(), '🐾 Mis amigos');
});
