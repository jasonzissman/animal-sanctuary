import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync, readdirSync } from 'node:fs';

const SIZES = [[375, 667], [768, 1024], [1280, 800], [1920, 1080]];
const url = (p) => new URL('../' + p, import.meta.url);

// Fresh context with a resizable viewport (innerWidth/innerHeight) and a captured 'resize' listener.
function boot(w, h) {
  const handlers = {};
  const ctx = vm.createContext({ console, innerWidth: w, innerHeight: h });
  ctx.window = ctx;
  ctx.addEventListener = (t, f) => { handlers[t] = f; };
  for (const f of ['game/sa.js', 'game/hud.js', 'game/ui/hud-place.js']) vm.runInContext(readFileSync(url(f), 'utf8'), ctx, { filename: f });
  return { ctx, SA: ctx.window.SA, resize(nw, nh) { ctx.innerWidth = nw; ctx.innerHeight = nh; handlers.resize(); } };
}
const px = (r) => ({ left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
const styleRect = (el) => ({ left: parseInt(el.style.left, 10), top: parseInt(el.style.top, 10), width: parseInt(el.style.width, 10), height: parseInt(el.style.height, 10) });

test('a registered element takes its rect from SA.hud and follows window resizes', () => {
  const { SA, resize } = boot(1280, 800);
  const el = { style: {} };
  SA.hudPlace.register('jump', el, { reserve: true });
  assert.deepEqual({ left: el.style.left, top: el.style.top, width: el.style.width, height: el.style.height },
    px(SA.hud.layout({ width: 1280, height: 800 }).jump));
  resize(375, 667);
  assert.deepEqual({ left: el.style.left, top: el.style.top, width: el.style.width, height: el.style.height },
    px(SA.hud.layout({ width: 375, height: 667 }).jump));
  assert.equal(el.style.width, '52px', 'phones get the compact size');
});

test('onPlace gets the rect and mode; unknown ids and missing elements are ignored', () => {
  const { SA } = boot(375, 667);
  const seen = [];
  SA.hudPlace.register('jump', { style: {} }, { onPlace: (r, m) => seen.push([r.width, m]) });
  assert.deepEqual(seen, [[52, 'compact']]);
  assert.doesNotThrow(() => { SA.hudPlace.register('nope', { style: {} }); SA.hudPlace.register('jump', null); });
  assert.doesNotThrow(() => SA.hudPlace.register('album', { style: {} }), 'the removed 📖/🏡/⚙️/🔊/🎒 ids are unknown now');
});

test('hiding an element frees its slot for the next one; showing it again pushes the next back down', () => {
  const { SA } = boot(1280, 800);
  const first = { style: { display: 'none' } }, second = { style: {} };
  SA.hudPlace.register('toast', first, {});
  SA.hudPlace.register('pickupsToast', second, {});
  const packed = styleRect(second);
  first.style.display = 'block';
  SA.hudPlace.refresh();
  assert.ok(styleRect(second).top > packed.top, 'the second toast drops below the first once it is shown');
  // reserve keeps the slot while hidden, so a neighbour never jumps
  first.style.display = 'none';
  SA.hudPlace.register('toast', first, { reserve: true });
  assert.ok(styleRect(second).top > packed.top);
});

test('the removed menu ids (menu, audioUi, settings, sandbox, album) are gone from SA.hud (AS-0438)', () => {
  const { SA } = boot(1280, 800);
  for (const id of ['menu', 'audioUi', 'settings', 'sandbox', 'album']) {
    assert.ok(!SA.hud.IDS.includes(id), id);
    assert.equal(SA.hud.SIZES.regular[id], undefined, id);
    assert.equal(SA.hud.SIZES.compact[id], undefined, id);
  }
  assert.deepEqual([...SA.hud.ZONES.topRight], ['snapshot']);
});

test('nudge keeps the hint arrow on-screen and clear of every HUD element wherever it points', () => {
  for (const [w, h] of SIZES) {
    const { SA } = boot(w, h);
    const others = SA.hud.IDS.filter((id) => !SA.hud.ZONES.floating.includes(id)).map((id) => SA.hud.layout({ width: w, height: h })[id]);
    const size = SA.hud.SIZES[SA.hud.mode({ width: w })].hintArrow[0];
    for (const ex of [-1, -0.5, 0, 0.5, 1]) {
      for (const ey of [-1, -0.5, 0, 0.5, 1]) {
        const r = SA.hud.nudge({ left: Math.round((ex + 1) / 2 * w - size / 2), top: Math.round((1 - ey) / 2 * h - size / 2), width: size, height: size }, others, w, h);
        assert.ok(SA.hud.onScreen(r, w, h), `${w}x${h} (${ex},${ey}) on-screen`);
        assert.ok(others.every((o) => !SA.hud.overlaps(r, o)), `${w}x${h} (${ex},${ey}) clear ${JSON.stringify(r)}`);
      }
    }
  }
});

test('the hint arrow module places itself through SA.hud (pixels, on-screen)', () => {
  const { SA, ctx } = boot(1280, 800);
  vm.runInContext(readFileSync(url('game/ui/hint-arrow.js'), 'utf8'), ctx);
  const el = { style: {}, setAttribute() {}, addEventListener() {} };
  const a = SA.hintArrow.create({ body: { appendChild() {} }, createElement: () => el });
  a.show(1, 1, 0);   // top-right corner: where the buttons live
  const r = styleRect(el);
  assert.ok(SA.hud.onScreen(r, 1280, 800));
  assert.equal(r.width, 72);
  assert.ok(Object.values(SA.hud.layout({ width: 1280, height: 800 })).every((o) => o === undefined || !SA.hud.overlaps(r, o) || SA.hud.ZONES.floating.some((id) => SA.hud.layout({ width: 1280, height: 800 })[id] === o)));
});

const FIXED_FILES = [
  ...readdirSync(url('game/ui/')).filter((n) => n.endsWith('.js')).map((n) => 'game/ui/' + n),
  'game/render/picking.js', 'game/render/pickups.js', 'game/render/reach-cue.js', 'game/audio-ui.js',
];

test('no numeric top/left/right/bottom offsets on position:fixed elements in game/ui, the render overlays and audio-ui (positions come from SA.hud)', () => {
  const bad = [];
  for (const f of FIXED_FILES) {
    const lines = readFileSync(url(f), 'utf8').split('\n');
    lines.forEach((line, i) => {
      // style.top = '12px' / style.left = '50%' style assignments count too (SA.hudPlace.register sets them from the layout)
      const asg = /\.style\.(top|left|right|bottom)\s*=\s*['"]-?(?:0*[1-9]|0*\.\d*[1-9])/.exec(line);
      if (asg) bad.push(`${f}:${i + 1} ${asg[0]}`);
      if (!line.includes('position:fixed')) return;
      let a = i, b = i;
      while (a > 0 && lines[a - 1].trimEnd().endsWith('+')) a--;
      while (b < lines.length - 1 && lines[b].trimEnd().endsWith('+')) b++;
      const stmt = lines.slice(a, b + 1).join('\n');
      const m = /(?<![-\w])(?:top|left|right|bottom):\s*-?(?:0*[1-9]\d*|0*\.\d*[1-9])/.exec(stmt);
      if (m) bad.push(`${f}:${i + 1} ${m[0]}`);
    });
  }
  assert.deepEqual(bad, []);
});

// A tiny DOM: elements with a style object and a cssText setter that records display, children and listeners.
function fakeDoc() {
  const mk = () => {
    const el = { style: {}, children: [], setAttribute() {}, addEventListener() {}, appendChild(c) { el.children.push(c); }, set textContent(v) { el._t = v; }, get textContent() { return el._t; }, set innerHTML(v) { el.children = []; } };
    let css = '';
    Object.defineProperty(el.style, 'cssText', { get: () => css, set: (v) => { css = v; const d = /display:(\w+)/.exec(v); if (d) el.style.display = d[1]; } });
    return el;
  };
  return { createElement: mk, body: mk() };
}

test('the render overlays and audio-ui register in SA.hud and, all shown together, overlap nothing at the 4 sizes', () => {
  for (const [w, h] of SIZES) {
    const { SA, ctx } = boot(w, h);
    ctx.document = fakeDoc();
    ctx.THREE = { Vector3: function () { this.set = () => this; this.project = () => this; } };
    SA.audio = { isMuted: () => false, unlock() {}, toggleMute() {}, sfx() {} };
    SA.reach = { cue: () => ({ icon: '🚶', es: '¡Acércate!' }) };
    SA.vocab = { get: () => ({ es: 'la fresa' }) };
    SA.data = { get: () => ({ icon: '🍓', name: { es: 'fresa' } }) };
    for (const f of ['game/audio-ui.js', 'game/render/reach-cue.js', 'game/render/pickups.js']) vm.runInContext(readFileSync(url(f), 'utf8'), ctx, { filename: f });
    assert.equal(SA.audioUI.mount(ctx.document), null);
    const cue = SA.render.createReachCue(ctx.THREE, { container: ctx.document.body, camera: {} });
    cue.show();
    assert.equal(ctx.document.body.children.length, 1, 'only the reach cue element is added (no mute button, AS-0438)');
    // every id of the transient zone plus every corner/zone element shown at once: no overlaps, all on-screen
    const all = SA.hud.layout({ width: w, height: h });
    // (the step pill replaces the prompt and shows for a moment: tested in hud.test.js)
    const ids = SA.hud.IDS.filter((id) => !SA.hud.ZONES.floating.includes(id) && !SA.hud.ZONES.step.includes(id));
    for (let i = 0; i < ids.length; i++) {
      assert.ok(SA.hud.onScreen(all[ids[i]], w, h), `${w}x${h} ${ids[i]} on-screen`);
      for (let j = i + 1; j < ids.length; j++) assert.ok(!SA.hud.overlaps(all[ids[i]], all[ids[j]]), `${w}x${h}: ${ids[i]} vs ${ids[j]}`);
    }
  }
});

// AS-0485: the bed hint chip stacks with a toast / reach cue / hotbar chip in compact mode (phone and short tablet) without touching
// each other, the hotbar, the touch buttons or the mission step pill, and every box stays on-screen.
test('compact mode: the bed hint chip, toast, reach cue and hotbar chip stack clear of the hotbar, buttons and step pill', () => {
  for (const [w, h] of [[375, 667], [768, 500]]) {
    const { SA } = boot(w, h);
    assert.equal(SA.hud.mode({ width: w, height: h }), 'compact');
    for (const shown of [['bedHint', 'toast'], ['bedHint', 'reachCue'], ['bedHint', 'toast', 'reachCue', 'hotbarChip', 'pickingChip', 'pickupsToast']]) {
      const vis = ['hotbar', 'stars', 'stepTop', 'snapshot', 'joystick', 'orbitPad', 'use', 'jump', 'climb'].concat(shown);
      const lay = SA.hud.layout({ width: w, height: h }, vis);
      for (const id of vis) assert.ok(SA.hud.onScreen(lay[id], w, h), `${w}x${h} ${id} on-screen`);
      for (let i = 0; i < vis.length; i++) for (let j = i + 1; j < vis.length; j++) {
        assert.ok(!SA.hud.overlaps(lay[vis[i]], lay[vis[j]]), `${w}x${h} [${shown}]: ${vis[i]} vs ${vis[j]}`);
      }
      assert.ok(lay.bedHint.width >= 180 && lay.bedHint.height >= 28, `${w}x${h} bedHint size`);
    }
  }
});

test('the reach cue only takes its transient slot while shown (nothing is pushed when hidden)', () => {
  const { SA, ctx } = boot(1280, 800);
  ctx.document = fakeDoc();
  SA.reach = { cue: () => ({ icon: '🚶', es: '¡Acércate!' }) };
  vm.runInContext(readFileSync(url('game/render/reach-cue.js'), 'utf8'), ctx);
  const cue = SA.render.createReachCue({}, { container: ctx.document.body });
  cue.show();
  const el = ctx.document.body.children[0];
  const shown = styleRect(el);
  assert.ok(SA.hud.onScreen(shown, 1280, 800));
  assert.deepEqual(shown, { ...SA.hudPlace.layout().reachCue });
  cue.update(5);
  assert.equal(el.style.display, 'none');
});

test('index.html and the manifest load hud-place.js right after hud.js', () => {
  for (const f of ['index.html', 'game/manifest.js']) {
    const src = readFileSync(url(f), 'utf8');
    assert.ok(src.indexOf('game/hud.js') > 0 && src.indexOf('game/ui/hud-place.js') > src.indexOf('game/hud.js'), f);
    assert.ok(src.indexOf('game/ui/hud-place.js') < src.indexOf('game/ui/prompt.js'), f);
    for (const m of ['hotbar-view', 'joystick-view', 'orbit-pad', 'hint-arrow', 'sandbox-view']) {
      assert.ok(src.indexOf('game/ui/hud-place.js') < src.indexOf('game/ui/' + m + '.js'), `${f}: ${m}`);
    }
  }
});
