// AS-0422: a mission step's line shows centred (medium) for ~2.5 s, then settles into a small top-centre pill.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadGame } from './helpers/vm.js';

const FILES = ['game/sa.js', 'game/hud.js', 'game/mission-step-stage.js', 'game/ui/step-pill-view.js', 'game/ui/prompt.js'];

test('stage: centre for 2.5 s after a step starts, then top for the whole step', () => {
  const { missionStepStage: S } = loadGame(FILES);
  assert.equal(S.CENTRE_MS, 2500);
  assert.deepEqual({ ...S.view({ startMs: 1000, nowMs: 1000 }) }, { state: 'centre', animate: false, remainingMs: 2500 });
  assert.equal(S.view({ startMs: 1000, nowMs: 3499 }).state, 'centre');
  assert.equal(S.view({ startMs: 1000, nowMs: 3499 }).remainingMs, 1);
  assert.deepEqual({ ...S.view({ startMs: 1000, nowMs: 3500 }) }, { state: 'top', animate: true, remainingMs: 0 });
  assert.equal(S.view({ startMs: 1000, nowMs: 600000 }).state, 'top');
  assert.equal(S.rectKey('centre'), 'stepCentre');
  assert.equal(S.rectKey('top'), 'stepTop');
  assert.equal(S.interactive('centre'), false, 'the centred moment never blocks input');
  assert.equal(S.interactive('top'), true);
});

test('stage: reduced motion never animates (appear, then swap); bad input counts as just started', () => {
  const { missionStepStage: S } = loadGame(FILES);
  assert.equal(S.view({ startMs: 0, nowMs: 100, reducedMotion: true }).animate, false);
  assert.deepEqual({ ...S.view({ startMs: 0, nowMs: 9000, reducedMotion: true }) }, { state: 'top', animate: false, remainingMs: 0 });
  assert.equal(S.view({ startMs: 5000, nowMs: 1000 }).state, 'centre', 'clock went backwards');
  assert.equal(S.view({}).state, 'centre');
  assert.equal(S.view().state, 'centre');
});

// A fake DOM + fake timers for the real prompt view.
function setup({ reduced = false } = {}) {
  const made = [], timers = [];
  let clock = 1000;
  const mk = (tag) => {
    const e = { tag, style: {}, textContent: '', attrs: {}, listeners: {}, children: [], appendChild(c) { this.children.push(c); },
      setAttribute(k, v) { this.attrs[k] = v; }, addEventListener(ev, fn) { this.listeners[ev] = fn; } };
    made.push(e);
    return e;
  };
  const SA = loadGame(FILES, {
    innerWidth: 1280, innerHeight: 800,
    Date: { now: () => clock },      // the view's clock
    matchMedia: (q) => ({ matches: reduced && /reduced-motion/.test(q) }),
    setTimeout: (fn, ms) => { timers.push({ fn, at: clock + ms }); return timers.length; },
    clearTimeout: (id) => { if (timers[id - 1]) timers[id - 1].fn = null; },
  });
  const view = SA.prompt.createView({ createElement: mk, body: { appendChild() {} }, documentElement: { clientWidth: 1280, clientHeight: 800 } }, { gated: true });
  const bar = made.find((e) => e.attrs.role === 'button');
  const advance = (ms) => {
    clock += ms;
    for (const t of timers.slice()) if (t.fn && t.at <= clock) { const f = t.fn; t.fn = null; f(); }
  };
  return { SA, view, bar, advance, done: () => {}, rect: () => SA.hud.layout({ width: 1280, height: 800 }) };
}
const at = (bar) => ({ left: parseInt(bar.style.left, 10), top: parseInt(bar.style.top, 10), width: parseInt(bar.style.width, 10), height: parseInt(bar.style.height, 10) });

test('prompt view: a step shows centred and non-blocking, then glides to the small top-centre pill', () => {
  const t = setup();
  try {
    const R = t.rect();
    t.view.showStep({ text: 'Toma una foto', icon: '📷' });
    assert.deepEqual(at(t.bar), { left: R.stepCentre.left, top: R.stepCentre.top, width: R.stepCentre.width, height: R.stepCentre.height });
    assert.equal(t.bar.style.pointerEvents, 'none');
    assert.equal(t.bar.style.transition, 'none', 'it appears; no glide yet');
    t.advance(2499);
    assert.equal(at(t.bar).top, R.stepCentre.top);
    t.advance(1);
    assert.deepEqual(at(t.bar), { left: R.stepTop.left, top: R.stepTop.top, width: R.stepTop.width, height: R.stepTop.height });
    assert.equal(t.bar.style.pointerEvents, '', 'the settled pill is tappable (Replay)');
    assert.match(t.bar.style.transition, /left .*top .*width/, 'a smooth CSS transition');
    assert.ok(R.stepTop.height < R.stepCentre.height);
    // the next step starts centred again
    t.view.showStep({ text: 'Otra cosa', icon: '🐾' });
    assert.equal(at(t.bar).top, R.stepCentre.top);
    assert.equal(t.bar.style.pointerEvents, 'none');
  } finally { t.done(); }
});

test('prompt view: reduced motion appears, then swaps with no transition', () => {
  const t = setup({ reduced: true });
  try {
    const R = t.rect();
    t.view.showStep({ text: 'Toma una foto', icon: '📷' });
    assert.equal(at(t.bar).top, R.stepCentre.top);
    t.advance(2500);
    assert.equal(at(t.bar).top, R.stepTop.top);
    assert.equal(t.bar.style.transition, 'none');
  } finally { t.done(); }
});

test('prompt view: census chips ride the same pill; the free-roam prompt takes the top-left back and only one prompt exists', () => {
  const t = setup();
  try {
    const R = t.rect();
    t.view.showStep({ text: 'Fotos', icon: '📋' });
    t.advance(2500);
    t.view.showChecklist([{ text: '🩶 0/3', done: false }], []);
    assert.equal(at(t.bar).top, R.stepTop.top, 'chips stay in the settled top-centre pill');
    assert.equal(t.bar.style.display, 'flex');
    t.view.showRound({ text: 'Busca el animal verde', icon: '🐸', hintShown: false, stars: 0, camera: false });
    assert.deepEqual(at(t.bar), { left: R.prompt.left, top: R.prompt.top, width: R.prompt.width, height: R.prompt.height });
    assert.equal(t.bar.style.pointerEvents, '');
    t.advance(5000);      // no stale timer moves it back
    assert.equal(at(t.bar).left, R.prompt.left);
    // the same bar element is used for both: never two prompts at once
    t.view.showStep({ text: 'Fotos', icon: '📋' });
    t.view.clear();
    assert.equal(t.bar.style.display, 'none');
    assert.equal(at(t.bar).left, R.prompt.left);
  } finally { t.done(); }
});

test('prompt view: a resize while a step shows keeps the current state; the scripts load in order', () => {
  const t = setup();
  try {
    t.view.showStep({ text: 'x', icon: '📷' });
    t.advance(2500);
    assert.equal(at(t.bar).top, t.rect().stepTop.top);
  } finally { t.done(); }
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const i = (f) => html.indexOf(`game/${f}`);
  assert.ok(i('hud.js') < i('mission-step-stage.js') && i('mission-step-stage.js') < i('ui/step-pill-view.js') && i('ui/step-pill-view.js') < i('ui/prompt.js'));
});
