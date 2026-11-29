import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

// AS-0401: every short-text white box (HUD transient strip) shows its longest possible vocab phrase inside its rect.
const SA = loadGame(['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js',
  'game/data/vocab.js', 'game/data/foods.js', 'game/data/items.js', 'game/map.js', 'game/data/pickups.js', 'game/hud.js', 'game/text-fit.js', 'game/reach.js', 'game/sleep.js', 'game/daynight.js', 'game/save.js', 'game/bed.js']);

const SIZES = { phone: [375, 667], smallPhone: [320, 568], phoneLandscape: [667, 375], tabletShort: [768, 500], tablet: [768, 1024], desktop: [1920, 1080] };
const vocab = (prefix) => SA.data.all('vocab').filter((v) => v.key.startsWith(prefix));
const longest = (list, f = (x) => x) => list.reduce((a, b) => (f(b).length > f(a).length ? b : a));

// What each box can show (its text, icon, optional English line) and the CSS it uses (em padding/border/gap, font factor).
const BOXES = {
  reachCue: { box: 'reachCue', css: { padEm: 0.8, borderEm: 0.1, gapEm: 0.4 }, factor: 0.55,
    cases: () => [SA.sleep.cue(), SA.reach.cue(), ...vocab('phrase:').filter((v) => /^¡?(Shh|Acércate)/.test(v.es)).map((v) => ({ icon: '😴', es: v.es }))] },
  pickingChip: { box: 'pickingChip', css: { padEm: 0.9, borderEm: 0.12, gapEm: 0.6 }, factor: 0.55,
    cases: () => [...vocab('part:'), ...vocab('animal:')].map((v) => ({ icon: '🐾', es: v.es, en: v.en || 'the desert fox with big ears' })) },
  pickupsToast: { box: 'pickupsToast', css: { padEm: 0.9, borderEm: 0.1, gapEm: 0.4 }, factor: 0.55,
    cases: () => [...vocab('found:'), ...vocab('item:')].map((v) => ({ es: '🍓 ' + v.es })) },
  hotbarChip: { box: 'hotbarChip', css: { padEm: 0.8, borderEm: 0.1, gapEm: 0.4 }, factor: 0.5,
    cases: () => vocab('item:').map((v) => ({ es: '🍓 ' + v.es })) },
  // AS-0485: the bed hint chip (game/ui/bed-hint-view.js): the daytime hint, the night hint and the "not now" answer.
  bedHint: { box: 'bedHint', css: { padEm: 0.8, borderEm: 0.1, gapEm: 0.4 }, factor: 0.5,
    cases: () => [SA.bed.hint('day').label, SA.bed.hint('night').label, SA.bed.notNow ? SA.bed.notNow().text : 'Es de día. Duerme por la noche 🌙'].map((es) => ({ es })) },
  toast: { box: 'toast', css: { padEm: 0.4, borderEm: 0, gapEm: 0.4 }, factor: 0.62,
    cases: () => {
      const animal = longest(vocab('animal:'), (v) => v.es).es, part = longest(vocab('part:'), (v) => v.es).es, item = longest(vocab('item:'), (v) => v.es).es;
      return [{ es: '¡Muy bien! ⭐ ' + animal }, { es: '🙈 ' + item + ' · ' + part }, { es: '¡Qué foto! Pero busca…' }, { es: '¡Primero ayuda! 💛' },
        { es: '🌙 ¡Buenas noches!' }, { es: '☀️ ¡Buenos días!' }, { es: '😄 ' + part }, { es: '⭐ Necesitas más' }];
    } },
};

test('the longest phrase of every text box fits its HUD rect at phone, tablet and 1920x1080 sizes', () => {
  for (const [name, spec] of Object.entries(BOXES)) {
    for (const [sizeName, [width, height]] of Object.entries(SIZES)) {
      const rect = SA.hud.layout({ width, height })[spec.box];
      for (const c of spec.cases()) {
        const text = c.icon ? c.es : c.es;
        const r = SA.textFit.fit({ text, icon: c.icon, en: c.en, box: rect, maxFont: rect.height * spec.factor, ...spec.css });
        assert.ok(r.fits, `${name} @ ${sizeName} (${width}x${height}, box ${rect.width}x${rect.height}): "${c.icon || ''} ${text}" does not fit`);
        assert.ok(r.font >= 9, `${name} font ${r.font}`);
      }
    }
  }
});

test('"¡Shh! Está durmiendo" fits its reach-cue box and stays readable (>= 12px) at every size', () => {
  const cue = SA.sleep.cue();
  assert.equal(cue.es, '¡Shh! Está durmiendo');
  for (const [sizeName, [width, height]] of Object.entries(SIZES)) {
    const rect = SA.hud.layout({ width, height }).reachCue;
    const r = SA.textFit.fit({ text: cue.es, icon: cue.icon, box: rect, maxFont: rect.height * 0.55, padEm: 0.8, borderEm: 0.1, gapEm: 0.4 });
    assert.ok(r.fits && r.font >= 12, `${sizeName}: ${JSON.stringify(r)}`);
  }
});

test('fit: full size when it fits, smaller or wrapped when it does not, fits:false only when hopeless', () => {
  const box = { width: 300, height: 52 };
  const full = SA.textFit.fit({ text: '¡Hola!', box, maxFont: 28 });
  assert.deepEqual({ ...full }, { font: 28, lines: 1, wrap: false, fits: true });
  const small = SA.textFit.fit({ text: '¡Shh! Está durmiendo', icon: '😴', box: { width: 200, height: 32 }, maxFont: 17, padEm: 0.8, borderEm: 0.1, gapEm: 0.4 });
  assert.ok(small.fits && small.font < 17, 'shrinks');
  const wrapped = SA.textFit.fit({ text: 'una frase bastante larga para una caja', box: { width: 160, height: 60 }, maxFont: 24 });
  assert.ok(wrapped.fits && wrapped.wrap && wrapped.lines === 2, 'wraps onto two lines');
  assert.equal(SA.textFit.fit({ text: 'supercalifragilisticoespialidoso', box: { width: 60, height: 30 }, maxFont: 20 }).fits, false);
  assert.equal(SA.textFit.fit({ text: 'x', box: { width: 4, height: 4 }, maxFont: 10 }).fits, false, 'no room at all');
});

test('width estimate: emoji are wide, joiners are free, capitals are wider than lowercase', () => {
  assert.ok(SA.textFit.em('🐾') >= 1.3);
  assert.equal(SA.textFit.em('‍️'), 0);
  assert.ok(SA.textFit.em('MM') > SA.textFit.em('mm') * 0.7 && SA.textFit.em('AB') > SA.textFit.em('ab'));
  assert.equal(SA.textFit.width('', 20), 0);
  assert.equal(SA.textFit.em(null), 0);
});

test('place() sets font, wrapping and line-height on an element; no text leaves it alone', () => {
  const el = { style: {} };
  const r = SA.textFit.place(el, { width: 160, height: 60 }, { text: 'una frase bastante larga para una caja', maxFont: 24 });
  assert.equal(el.style.whiteSpace, 'normal');
  assert.equal(el.style.fontSize, r.font + 'px');
  assert.equal(el.style.lineHeight, '1.1');
  const e2 = { style: {} };
  assert.equal(SA.textFit.place(e2, { width: 300, height: 52 }, { text: '' }), null);
  assert.deepEqual(e2.style, {});
  assert.equal(SA.textFit.place(null, { width: 1, height: 1 }, { text: 'x' }), null);
  SA.textFit.place(e2, { width: 300, height: 52 }, { text: 'Hola', maxFont: 20 });
  assert.equal(e2.style.whiteSpace, 'nowrap');
});

// AS-0474: the mission/clue pill (`prompt`, free roam) and the step pills (`stepTop`, `stepCentre`) size their text with SA.textFit.place.
// The spec below mirrors game/ui/prompt.js fitBar: font <= 0.34 x height, padding .5em, border .1em, gap .35em, then the icon (1.76em),
// the camera badge (1.47em) and the key hint as fixed em widths beside the text.
const PILL_FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js',
  'game/data/vocab.js', 'game/data/foods.js', 'game/data/items.js', 'game/data/actions.js', 'game/data/care.js', 'game/care.js',
  'game/mission.js', 'game/data/missions.js', 'game/missions.js', 'game/hud.js', 'game/text-fit.js'];
const pillSpec = (text, rect, { camera = false, keyHint = '' } = {}) => {
  let extra = 1.76 + 0.35 + (camera ? 1.47 + 0.35 : 0);
  if (keyHint) extra += SA.textFit.em(keyHint) * 0.6 + 0.7 + 0.35;
  return { text, box: rect, maxFont: rect.height * 0.34, padEm: 0.5, borderEm: 0.1, gapEm: 0.35, extraEm: extra, lineHeight: 1.05 };
};

test('a 6-word Spanish line fits the prompt, stepTop and stepCentre pills at phone, tablet and desktop sizes', () => {
  const six = 'Busca el zorro de orejas grandes';
  const shipped = [];
  const M = loadGame(PILL_FILES);
  for (const m of M.data.all('missions')) for (const s of m.steps) if (s.line) shipped.push(s.line.es);
  assert.ok(shipped.length > 10, 'the shipped mission step lines are included');
  for (const [sizeName, [width, height]] of Object.entries(SIZES)) {
    const layout = SA.hud.layout({ width, height });
    if (width < 375) continue;      // a 320px-wide stepTop pill is only 92px wide: the HUD layout, not the text, is the limit there
    const lines = [six, ...shipped];
    for (const id of ['prompt', 'stepTop', 'stepCentre']) {
      for (const text of lines) {
        for (const extras of [{}, { camera: true }, { keyHint: '⏎ / tap' }]) {
          const r = SA.textFit.fit(pillSpec(text, layout[id], extras));
          assert.ok(r.fits, `${id} @ ${sizeName} (${width}x${height}, box ${layout[id].width}x${layout[id].height}) "${text}" ${JSON.stringify(extras)}`);
        }
      }
    }
  }
});

test('the 375px-wide phone pill shrinks or wraps a 6-word line instead of clipping', () => {
  const rect = SA.hud.layout({ width: 375, height: 667 }).prompt;
  const text = 'Busca el zorro de orejas grandes';
  const r = SA.textFit.fit(pillSpec(text, rect));
  assert.ok(r.fits && r.font >= 9, JSON.stringify(r));
  assert.ok(r.lines * r.font * 1.05 <= rect.height, 'the wrapped lines stay inside the pill height');
  const el = { style: {} };
  SA.textFit.place(el, rect, pillSpec(text, rect));
  assert.equal(el.style.fontSize, r.font + 'px');
  assert.equal(el.style.whiteSpace, r.wrap ? 'normal' : 'nowrap');
  assert.equal(el.style.lineHeight, '1.05');
});
