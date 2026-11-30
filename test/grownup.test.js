// AS-0441: the station's "Para grandes 🔒" poster: the pure hold gate, the Use target, the 3D poster (real three.js, no WebGL) and the DOM page.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { loadGame } from './helpers/vm.js';

const BASE = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js', 'game/map.js', 'game/station.js',
  'game/station-board.js', 'game/save.js', 'game/settings.js', 'game/grownup-gate.js', 'game/ui/grownup-view.js'];

test('gate: a hold of 2 s opens it exactly once; letting go early starts over', () => {
  const SA = loadGame(['game/sa.js', 'game/grownup-gate.js']);
  const g = SA.grownupGate.create();
  assert.equal(SA.grownupGate.HOLD_MS, 2000);
  assert.equal(g.progress(500), 0, 'not holding = nothing');
  assert.equal(g.update(5000), false);
  assert.equal(g.press(1000), true); assert.equal(g.press(1200), false, 'a second press while holding is ignored');
  assert.equal(g.isHolding(), true);
  assert.equal(g.progress(2000), 0.5); assert.equal(g.update(2999), false);
  g.release(2500);
  assert.equal(g.isHolding(), false); assert.equal(g.progress(3000), 0);
  assert.equal(g.update(9000), false, 'a released hold never opens, however late');
  g.press(10000);
  assert.equal(g.update(11999), false); assert.equal(g.isOpen(), false);
  assert.equal(g.update(12000), true); assert.equal(g.isOpen(), true);
  assert.equal(g.update(12100), false, 'fires once');
  assert.equal(g.progress(0), 1); assert.equal(g.press(13000), false);
  g.release(); assert.equal(g.isOpen(), true, 'letting go after it opened keeps it open');
  g.reset(); assert.equal(g.isOpen(), false); assert.equal(g.progress(1), 0);
});

test('gate: junk times and a custom hold length are safe; the choices match SA.settings', () => {
  const SA = loadGame(['game/sa.js', 'game/save.js', 'game/settings.js', 'game/grownup-gate.js']);
  const g = SA.grownupGate.create({ holdMs: 100 });
  assert.equal(g.press(NaN), false); assert.equal(g.press('x'), false); assert.equal(g.isHolding(), false);
  g.press(0); assert.equal(g.progress(NaN), 0); assert.equal(g.progress(-50), 0); assert.equal(g.update(100), true);
  assert.equal(SA.grownupGate.create({ holdMs: -3 }).holdMs, 2000);
  assert.deepEqual(SA.grownupGate.DIFFICULTIES.map((d) => d.id), SA.settings.DIFFICULTIES);
  assert.deepEqual(SA.grownupGate.QUALITIES.map((d) => d.id), SA.settings.QUALITIES);
  assert.ok([...SA.grownupGate.DIFFICULTIES, ...SA.grownupGate.QUALITIES].every((c) => c.icon && c.es));
});

test('the poster is a Use target on the third free poster spot, in the chooser', () => {
  const SA = loadGame(BASE);
  const t = SA.station.grownupTarget(), spot = SA.station.grownupSpot();
  assert.deepEqual([t.id, t.kind, t.source], ['station-grownup', 'board', 'grownup']);
  assert.equal(spot.id, SA.station.posterSpots()[2].id);
  assert.ok(![SA.station.fotosSpot().id, SA.station.vistosSpot().id].includes(spot.id), 'its own spot');
  assert.deepEqual([t.x, t.y, t.z], [spot.x, spot.y, spot.z]);
  assert.equal(SA.station.grownupTarget(), t, 'one stable object');
  assert.ok(SA.station.boardTargets().includes(t));
});

function fakeDoc() {
  const mk = (tag) => {
    const n = { tag, style: {}, children: [], listeners: {}, attrs: {}, textContent: '', value: '',
      appendChild(c) { n.children.push(c); return c; },
      removeChild(c) { n.children.splice(n.children.indexOf(c), 1); return c; },
      setAttribute(k, v) { n.attrs[k] = v; },
      addEventListener(ev, fn) { (n.listeners[ev] = n.listeners[ev] || []).push(fn); },
      fire(ev, e = {}) { (n.listeners[ev] || []).forEach((fn) => fn({ stopPropagation() {}, preventDefault() {}, ...e })); },
      click() { n.fire('click'); } };
    return n;
  };
  return { createElement: mk, body: mk('body'), addEventListener() {} };
}
const walk = (n, out = []) => { out.push(n); n.children.forEach((c) => walk(c, out)); return out; };
const byText = (view, re) => walk(view.element).find((n) => n.tag === 'button' && re.test(n.textContent));

function boot() {
  const SA = loadGame(BASE, { SAT: { track() {}, feedback: (text, kind, ctx) => { sent.push({ text, kind, ctx }); return { text }; } } });
  const sent = [];
  SA.save.reset();
  return { SA, sent };
}

test('page: the controls stay hidden until the hold completes; releasing early locks nothing in', () => {
  const { SA } = boot();
  let t = 0; const toggles = [];
  const view = SA.grownupView.create(fakeDoc(), { now: () => t, onToggle: (on) => toggles.push(on) });
  assert.equal(SA.grownupView.open(), true); assert.equal(view.isOpen(), true); assert.deepEqual(toggles, [true]);
  assert.equal(view.open(), false, 'already open');
  assert.equal(byText(view, /Borrar progreso/), undefined, 'no reset button before the gate');
  const panel = view.element.children[2];
  assert.equal(panel.style.display, 'none'); assert.equal(panel.children.length, 0, 'no controls before the gate');
  view.press(); t = 1500; view.tick(t); view.release(); t = 3000; view.tick(t);
  assert.equal(view.isUnlocked(), false); assert.equal(panel.children.length, 0);
  t = 4000; view.press(); t = 5999; view.tick(t); assert.equal(view.isUnlocked(), false);
  t = 6000; view.tick(t);
  assert.equal(view.isUnlocked(), true); assert.equal(panel.style.display, 'flex'); assert.ok(panel.children.length > 5);
  view.close(); assert.equal(view.isOpen(), false); assert.deepEqual(toggles, [true, false]);
  assert.equal(panel.children.length, 0, 'closing locks it again'); assert.equal(view.isUnlocked(), false);
});

test('page: feedback, difficulty and graphics call the existing SA.settings functions; reset asks first', () => {
  const { SA, sent } = boot();
  let t = 0, reloaded = 0;
  const view = SA.grownupView.create(fakeDoc(), { now: () => t, reload: () => { reloaded++; } });
  view.open(); view.press(); t = 2000; view.tick(t);
  assert.equal(view.isUnlocked(), true);

  const area = walk(view.element).find((n) => n.tag === 'textarea');
  byText(view, /Enviar/).click(); assert.equal(sent.length, 0, 'empty feedback sends nothing');
  area.value = '  más animales  '; byText(view, /Enviar/).click();
  assert.equal(sent.length, 1); assert.deepEqual([sent[0].text, sent[0].kind], ['más animales', 'feedback']); assert.equal(area.value, '');

  byText(view, /Reto/).click(); assert.equal(SA.settings.get().difficulty, 'challenge'); assert.equal(SA.save.get().settings.scaffold, 3);
  byText(view, /Fácil/).click(); assert.equal(SA.settings.get().difficulty, 'beginner');
  const lows = walk(view.element).filter((n) => n.tag === 'button' && /Bajo/.test(n.textContent));
  lows[0].click(); assert.equal(SA.settings.get().quality, 'low');
  assert.match(byText(view, /Fácil/).style.cssText, /d9f5c9/, 'the chosen difficulty is highlighted after a click');

  SA.save.update({ stars: 7 });
  const reset = byText(view, /Borrar progreso/);
  reset.click(); assert.equal(SA.save.get().stars, 7, 'one tap erases nothing');
  assert.equal(byText(view, /No/).tag, 'button');
  byText(view, /No/).click(); assert.equal(SA.save.get().stars, 7); assert.equal(reloaded, 0);
  reset.click(); byText(view, /Sí, borrar/).click();
  assert.equal(SA.save.get().stars, 0, 'confirmed: progress is gone'); assert.equal(SA.settings.get().difficulty, 'beginner', 'grown-up settings are kept');
  assert.equal(reloaded, 1); assert.equal(view.isOpen(), false);
});

test('page: keyboard hold (Enter) works; no DOM is a harmless no-op', () => {
  const { SA } = boot();
  let t = 0;
  const view = SA.grownupView.create(fakeDoc(), { now: () => t });
  view.open();
  const hold = walk(view.element).find((n) => n.tag === 'button' && /Mantén/.test(n.textContent));
  hold.fire('keydown', { key: 'Enter' }); hold.fire('keydown', { key: 'Enter', repeat: true });
  t = 2100; view.tick(t); assert.equal(view.isUnlocked(), true);
  const none = loadGame(BASE).grownupView.create(null, {});
  assert.equal(none.open(), false); assert.equal(none.isOpen(), false);
});

test('the 3D poster builds with real three.js, hangs on the spot and carries an invisible tap volume', () => {
  const ctx = vm.createContext({ console });
  ctx.window = ctx; ctx.self = ctx;
  for (const f of ['game/vendor/three.min.js', ...BASE.slice(0, 8), 'game/poster-layout.js', 'game/render/block-text.js', 'game/render/station-grownup.js']) {
    vm.runInContext(fs.readFileSync(f, 'utf8'), ctx, { filename: f });
  }
  const { SA, THREE } = ctx;
  const p = SA.render.createStationGrownup(THREE), spot = SA.station.grownupSpot();
  assert.equal(p.group.name, 'grownupPoster');
  assert.deepEqual([p.group.position.x, p.group.position.y, p.group.position.z], [spot.x, spot.y - spot.height / 2 + SA.posterLayout.forPoster('grownup').H / 2 + 0.04, spot.z]);   // AS-0521: the sheet hangs with its bottom on the spot's bottom
  let picks = 0, meshes = 0;
  p.group.traverse((o) => { if (o.isMesh) meshes++; if (o.userData && o.userData.stationBoardPick) { picks++; assert.equal(o.visible, false); } });
  assert.equal(picks, 1); assert.ok(meshes > 10, 'paper, letters and the padlock');
});

test('index.html, the manifest, main.js and scene.js wire it in order', () => {
  const html = fs.readFileSync('index.html', 'utf8'), man = fs.readFileSync('game/manifest.js', 'utf8');
  for (const [src, after] of [['game/render/station-grownup.js', 'game/render/block-text.js'], ['game/grownup-gate.js', 'game/save.js'], ['game/ui/grownup-view.js', 'game/grownup-gate.js']]) {
    assert.ok(html.indexOf(`<script src="${src}"></script>`) > html.indexOf(`<script src="${after}"></script>`) && html.indexOf(src) > 0, src + ' in index.html');
    assert.ok(man.indexOf(`'${src}'`) > man.indexOf(`'${after}'`) && man.indexOf(`'${src}'`) > 0, src + ' in the manifest');
  }
  assert.match(fs.readFileSync('game/main.js', 'utf8'), /SA\.grownupView\.create/);
  const scene = fs.readFileSync('game/render/scene.js', 'utf8');
  assert.match(scene, /source === 'grownup'\) return openGrownup/); assert.match(scene, /station-grownup/);
  assert.match(fs.readFileSync('game/render/station.js', 'utf8'), /createStationGrownup/);
  assert.match(scene, /grownupPoster\.update\(\)/);
});

test('AS-0532: the poster title follows settings.english: Spanish by default, English when on, swapped in update() and fitting its band', () => {
  const store = new Map();
  const ctx = vm.createContext({ console, localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) } });
  ctx.window = ctx; ctx.self = ctx;
  for (const f of ['game/vendor/three.min.js', ...BASE.slice(0, 9), 'game/poster-layout.js', 'game/render/block-text.js', 'game/render/station-grownup.js']) {
    vm.runInContext(fs.readFileSync(f, 'utf8'), ctx, { filename: f });
  }
  const { SA, THREE } = ctx;
  SA.save.load();
  const p = SA.render.createStationGrownup(THREE), face = p.group.children[0];
  const count = face.children.length, before = face.children.slice();
  assert.equal(p.title(), 'es');
  p.update(); p.update();
  assert.deepEqual(face.children, before, 'no rebuild while the setting is unchanged');
  SA.save.update({ settings: { english: true } });
  p.update();
  assert.equal(p.title(), 'en'); assert.equal(face.children.length, count, 'the title group was swapped, not added');
  assert.equal(face.children.filter((c) => !before.includes(c)).length, 1, 'only the title group is new');
  SA.save.update({ settings: { english: false } });
  p.update();
  assert.equal(p.title(), 'es'); assert.equal(face.children.length, count);
  assert.equal(SA.posterLayout.linesFor('grownup', true)[0], 'For grown-ups');
  assert.equal(SA.posterLayout.linesFor('grownup', false)[0], 'Para grandes');
  const mat = new THREE.MeshBasicMaterial();
  for (const en of [false, true]) {
    const lay = SA.posterLayout.forPoster('grownup', en);
    const w = SA.render.blockText(THREE, mat, SA.posterLayout.linesFor('grownup', en)[0], SA.posterLayout.specs.grownup.px).width;
    assert.ok(w <= lay.parts.title.w + 1e-6, 'title fits its band (en=' + en + ')');
  }
});

test('AS-0601: the DOM header follows settings.english (same titles as the 3D poster), refreshed each time it opens', () => {
  const SA = loadGame([...BASE.slice(0, -1), 'game/poster-layout.js', BASE[BASE.length - 1]]);
  assert.equal(SA.posterLayout.titleFor('grownup', false), 'Para grandes');
  assert.equal(SA.posterLayout.titleFor('grownup', true), 'For grown-ups');
  const view = SA.grownupView.create(fakeDoc(), {});
  const head = () => view.element.children[0].children[0].textContent;
  assert.equal(head(), '🔒 Para grandes');
  SA.settings.setEnglish(true);
  view.open();
  assert.equal(head(), '🔒 ' + SA.posterLayout.linesFor('grownup', true)[0]);
  assert.equal(head(), '🔒 For grown-ups');
  view.close(); SA.settings.setEnglish(false); view.open();
  assert.equal(head(), '🔒 Para grandes');
});

test('AS-0601: without the poster layout the DOM header stays Spanish', () => {
  const SA = loadGame(BASE);
  const view = SA.grownupView.create(fakeDoc(), {});
  SA.settings.setEnglish(true); view.open();
  assert.equal(view.element.children[0].children[0].textContent, '🔒 Para grandes');
});
