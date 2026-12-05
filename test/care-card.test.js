import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

// AS-0711: ONE merged, opaque care card (icon + short line + part word + progress bar) at a fixed top/bottom-centre spot.
const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js',
  'game/data/vocab.js', 'game/data/foods.js', 'game/data/props.js', 'game/data/clues.js', 'game/clues.js', 'game/save.js', 'game/audio.js', 'game/picking.js',
  'game/data/items.js', 'game/inventory.js', 'game/hotbar.js', 'game/tool-hint.js', 'game/data/actions.js', 'game/data/care.js', 'game/care.js',
  'game/hud.js', 'game/hud-avoid.js', 'game/care-hud-slot.js', 'game/care-card.js', 'game/text-fit.js', 'game/ui/care-card-view.js',
  'game/need-help.js', 'game/ui/care-flow.js', 'game/thorn-paw.js', 'game/ui/prompt.js'];

function clockCard(SA) {
  const clock = { t: 1000 };
  const card = SA.careCard.create({ now: () => clock.t, setTimeout: () => 0, clearTimeout: () => {} });
  return { card, advance: (ms) => { clock.t += ms; card.state(); } };
}

test('model: begin/end, temporary lines expire, the bar only fills', () => {
  const { card, advance } = clockCard(loadGame(['game/sa.js', 'game/care-card.js']));
  assert.equal(card.active(), false);
  assert.equal(card.state(), null);
  let n = 0;
  card.onChange(() => { n++; });
  card.begin({ icon: '🪡', text: 'Quita la espina', part: { icon: '🐾', es: 'las patas' }, total: 3 });
  let s = card.state();
  assert.deepEqual([s.icon, s.text, s.part.es, s.total, s.filled], ['🪡', 'Quita la espina', 'las patas', 3, 0]);
  card.instruct('Usa las pinzas');
  assert.equal(card.state().text, 'Usa las pinzas');
  advance(2000);
  assert.equal(card.state().text, 'Quita la espina', 'the task line comes back');
  card.flashPart({ icon: '👂', es: 'las orejas' });
  assert.equal(card.state().part.es, 'las orejas');
  advance(2000);
  assert.equal(card.state().part.es, 'las patas');
  card.setProgress(2); card.setProgress(1);
  assert.equal(card.state().filled, 2, 'never goes back');
  card.setProgress(99);
  assert.equal(card.state().filled, 3, 'capped at the total');
  card.end();
  assert.equal(card.state(), null);
  assert.ok(n >= 6);
  card.instruct('x'); card.setProgress(1);
  assert.equal(card.active(), false, 'nothing happens without a task');
  card.begin({ text: 'Dale agua', total: 1 });
  assert.equal(card.state().total, 0, 'a single tap has no bar');
});

test('layout: the card sits at the fixed top centre (or bottom centre) and never overlaps the animal, hotbar, snapshot or stars', () => {
  const SA = loadGame(['game/sa.js', 'game/hud.js', 'game/hud-avoid.js']);
  const { hud, hudAvoid: avoid } = SA;
  for (const [W, H] of [[1280, 800], [375, 667], [667, 375]]) {
    const base = hud.layout({ width: W, height: H }).careCard;
    assert.ok(base.top <= 12 && base.top + base.height < H / 3, `${W}x${H}: top row`);
    const centre = base.left + base.width / 2;
    if (W >= 560) assert.ok(Math.abs(centre - W / 2) <= 1, `${W}x${H}: centred`);
    for (const [cx, cy, w, h] of [[0.5, 0.5, 0.34, 0.45], [0.5, 0.3, 0.34, 0.4], [0.5, 0.65, 0.3, 0.35], [0.3, 0.4, 0.3, 0.4]]) {
      const box = { left: Math.round(W * (cx - w / 2)), top: Math.round(H * (cy - h / 2)), width: Math.round(W * w), height: Math.round(H * h) };
      avoid.set(box);
      for (const visible of [undefined, hud.IDS.filter((id) => id !== 'stepTop' && id !== 'stepCentre' && id !== 'prompt')]) {
        const r = hud.layout({ width: W, height: H }, visible);
        const label = `${W}x${H} animal ${cx},${cy}`;
        assert.ok(hud.onScreen(r.careCard, W, H), `${label}: on-screen`);
        const top = Math.abs(r.careCard.top - base.top) < 2, bottom = r.careCard.top > H / 2;
        assert.ok(top || bottom, `${label}: only the top or the bottom spot, got ${JSON.stringify(r.careCard)}`);
        if (bottom) assert.ok(Math.abs(r.careCard.left + r.careCard.width / 2 - W / 2) <= 1, `${label}: bottom spot is centred`);
        for (const id of ['hotbar', 'snapshot', 'stars']) assert.ok(!hud.overlaps(r.careCard, r[id]), `${label}: card vs ${id}`);
        // the centred animals leave the top row free at every size; when the animal is up there the card drops to the bottom
        if (cy >= 0.4 || bottom) assert.ok(!hud.overlaps(r.careCard, box), `${label}: card clear of the animal ${JSON.stringify(r.careCard)} vs ${JSON.stringify(box)}`);
      }
    }
    avoid.set(null);
    assert.deepEqual(JSON.parse(JSON.stringify(hud.layout({ width: W, height: H }).careCard)), JSON.parse(JSON.stringify(base)), 'back to the top centre');
  }
});

function fakeDom() {
  const made = [];
  const mk = (tag) => {
    const e = { tag, style: {}, children: [], textContent: '', attrs: {}, listeners: {},
      setAttribute(k, v) { this.attrs[k] = v; }, addEventListener(t, fn) { this.listeners[t] = fn; },
      appendChild(c) { this.children.push(c); return c; }, animate(f, o) { this.anims = (this.anims || []).concat([[f, o]]); } };
    made.push(e);
    return e;
  };
  return { made, doc: { createElement: mk, body: { appendChild() {} }, documentElement: { clientWidth: 1280, clientHeight: 800 } } };
}

test('view: an opaque card; part word + progress bar live inside it; Replay is the card', () => {
  const SA = loadGame(FILES);
  const { card, advance } = clockCard(SA);
  let replays = 0;
  const { doc, made } = fakeDom();
  const v = SA.careCardView.create(doc, { model: card, replay: () => { replays++; } });
  assert.equal(v.el.style.display, 'none', 'hidden outside a task');
  card.begin({ icon: '🪡', text: 'Quita la espina', part: { icon: '🐾', es: 'las patas' }, total: 3 });
  assert.equal(v.el.style.display, 'flex');
  const css = v.el.style.cssText;
  assert.match(css, /background:#[0-9a-f]{6};/i, 'a solid hex background, no rgba/alpha');
  assert.doesNotMatch(css.split('box-shadow')[0], /rgba|hsla|transparent/i, 'no alpha in the card colours (only the drop shadow is translucent)');
  assert.match(css, /opacity:1;/);
  assert.equal(SA.careCardView.CARD_BG.length, 7);
  const texts = made.map((e) => e.textContent).filter(Boolean);
  assert.ok(texts.includes('Quita la espina'));
  assert.ok(texts.includes('🐾 las patas'), 'the part word is inside the card');
  const bars = made.filter((e) => /flex:1 0 60%/.test(e.style.cssText || ''));
  assert.equal(bars.length, 1, 'one horizontal progress bar, at least 60% of the row');
  const fill = made.find((e) => e.style.width === '0%'), spark = made.find((e) => e.textContent === '✨' && /opacity:0/.test(e.style.cssText));
  assert.ok(fill && spark);
  assert.equal(bars[0].attrs['data-sa-filled'], '0/3');
  assert.match(fill.style.transition, /none/, 'a new task starts empty at once');
  card.setProgress(1);
  assert.equal(fill.style.width, '33%');
  assert.match(fill.style.transition, /width 2[0-9]{2}ms/, 'an eased fill of ~200-300 ms');
  assert.ok(spark.anims && spark.anims.length === 1, 'a sparkle pops at the fill edge');
  card.setProgress(2);
  assert.equal(fill.style.width, '67%');
  assert.equal(bars[0].attrs['data-sa-filled'], '2/3');
  card.setProgress(3);
  assert.equal(fill.style.width, '100%');
  assert.equal(fill.style.background, '#3fae6b', 'full bar turns green');
  assert.ok(fill.anims && fill.anims.length === 1, 'the full bar flashes');
  card.instruct('Usa las pinzas');
  assert.ok(made.some((e) => e.textContent === 'Usa las pinzas'));
  v.el.listeners.click();
  assert.equal(replays, 1);
  advance(0);
  card.end();
  assert.equal(v.el.style.display, 'none');
});

test('view: reduced motion fills instantly with no animation; the goal icon sits at the full end; a single-tap task has no bar', () => {
  const SA = loadGame(FILES);
  const { card } = clockCard(SA);
  const { doc, made } = fakeDom();
  const v = SA.careCardView.create(doc, { model: card, reducedMotion: () => true });
  card.begin({ icon: '🫗', text: 'Dale agua', part: { icon: '🐾', es: 'la cabeza' }, total: 3, goal: '💧' });
  assert.ok(made.some((e) => e.textContent === '💧'), 'the goal icon at the end of the bar');
  const fill = made.find((e) => e.style.width === '0%');
  card.setProgress(1);
  assert.equal(fill.style.width, '33%');
  assert.match(fill.style.transition, /none/, 'reduced motion: instant');
  card.setProgress(3);
  assert.equal(fill.style.width, '100%');
  assert.ok(made.every((e) => !e.anims), 'nothing animates');
  card.end();
  card.begin({ icon: '🫗', text: 'Dale agua', total: 1 });
  const barRow = made.filter((e) => /flex:1 0 60%/.test(e.style.cssText || ''))[0];
  assert.equal(barRow.style.display, 'none', 'one tap: no bar');
  assert.equal(v.el.style.display, 'flex');
});

test('care-flow: a thorn task shows ONE card with the tool icon and the part word; no part pill or tool toast', () => {
  const SA = loadGame(FILES, { setTimeout: () => 0, clearTimeout: () => {} });
  SA.save.reset();
  const shared = SA.careCard.shared;
  const toasts = [];
  const view = { showCare() {}, toast: (m) => toasts.push(m), instruct: (m) => toasts.push(m), celebrate() {}, confetti() {}, cheer() {} };
  const care = SA.care.create({ rng: SA.clues.makeRng(7), level: 1, track: () => {} });
  const flow = SA.careFlow.create({ care: { ...care, maybeStart: (id) => care.maybeStart(id, true, 'espina') }, view,
    fx: { show() {}, hide() {}, scrub() { return 0; }, point() {}, free() {} }, audio: { say() {}, sfx() {} }, later() {}, react() {} });
  const id = SA.data.all('animals').find((a) => !a.easterEgg && a.parts.some((p) => p.part === 'patas')).id;
  assert.equal(flow.offer(id), true);
  let s = shared.state();
  assert.ok(s, 'the card is up');
  assert.match(s.part.es, /patas/);
  assert.ok(s.icon, 'tool icon in the card');
  assert.ok(s.total >= 1);
  // empty hands: the "Usa las pinzas" hint goes INTO the card, not into a toast
  SA.inventory.remove('pinzas', 1); SA.inventory.unequip();
  flow.onPick({ animalId: id, part: 'patas' });
  assert.match(shared.state().text, /Usa las pinzas/);
  assert.deepEqual(toasts, [], 'no separate tool bubble / toast');
  // a good tug fills the bar inside the card
  SA.inventory.add('pinzas', 1);
  assert.equal(flow.onPick({ animalId: id, part: 'patas', item: 'pinzas' }).status, SA.careCard.shared.state().total > 1 ? 'scrub' : 'done');
  if (shared.state()) assert.ok(shared.state().filled >= 1);
  flow.cancel();
  assert.equal(shared.active(), false, 'the card ends with the task');
});

test('prompt view: the old prompt pill hides while the card is up', () => {
  const SA = loadGame(FILES);
  const { doc, made } = fakeDom();
  SA.prompt.createView(doc, {});
  const pill = made[0];
  assert.equal(pill.style.display, 'flex');
  SA.careCard.shared.begin({ text: 'Quita la espina', icon: '🪡' });
  assert.equal(pill.style.display, 'none');
  SA.careCard.shared.end();
  assert.equal(pill.style.display, 'flex');
});
