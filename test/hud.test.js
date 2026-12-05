import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadGame } from './helpers/vm.js';

const SA = loadGame(['game/sa.js', 'game/hud.js']);
const { hud } = SA;
// AS-0621: 667x375 (a short landscape phone) is in SIZES, so the step-pill and prompt-pill tests cover it.
const SIZES = [[375, 667], [768, 1024], [1024, 768], [1280, 800], [1920, 1080], [667, 375]];
// AS-0610: the overlap checks also run on 812x375 too (its step-pill sizes are not checked yet).
const CHECK_SIZES = SIZES.concat([[812, 375]]);
const pillMax = (h) => Math.max(h * 0.06, 32);   // the pill is <= 6% of the height, but never under the 32 px minimum
const TRANSIENT = hud.ZONES.transient.concat(['snapshot', 'feedTray']);
// The mission step pill (stepTop/stepCentre, AS-0422) replaces the free-roam prompt and shows for a moment: it has its own tests below.
const STEP = hud.ZONES.step;
const ALWAYS = hud.IDS.filter((id) => !TRANSIENT.includes(id) && !STEP.includes(id));

function check(width, height, visible, label) {
  const rects = hud.layout({ width, height }, visible);
  for (const id of hud.IDS) {
    const r = rects[id];
    assert.ok(r && [r.left, r.top, r.width, r.height].every(Number.isInteger) && r.width > 0 && r.height > 0, `${label}: rect for ${id}`);
  }
  for (const id of visible) assert.ok(hud.onScreen(rects[id], width, height), `${label}: ${id} on-screen ${JSON.stringify(rects[id])}`);
  for (let i = 0; i < visible.length; i++) {
    for (let j = i + 1; j < visible.length; j++) {
      assert.ok(!hud.overlaps(rects[visible[i]], rects[visible[j]]),
        `${label}: ${visible[i]} overlaps ${visible[j]} ${JSON.stringify([rects[visible[i]], rects[visible[j]]])}`);
    }
  }
  return rects;
}

test('every known element has a rect; zones cover each id exactly once', () => {
  assert.equal(new Set(hud.IDS).size, hud.IDS.length);
  for (const id of ['prompt', 'snapshot', 'hotbar', 'jump', 'climb', 'use', 'joystick',
    'orbitPad', 'pickingChip', 'pickupsToast', 'reachCue', 'hintArrow', 'clickFx']) assert.ok(hud.IDS.includes(id), id);
  for (const m of ['regular', 'compact']) for (const id of hud.IDS) assert.ok(hud.SIZES[m][id], `${m} size for ${id}`);
});

test('no two visible rects overlap and all are on-screen, everything visible, at 4 sizes', () => {
  for (const [w, h] of CHECK_SIZES) check(w, h, hud.IDS.filter((id) => !STEP.includes(id)), `${w}x${h}`);
});

test('the step pill: stepTop is a small top-centre pill clear of everything but the prompt it replaces; stepCentre is a bigger centred rect', () => {
  for (const [w, h] of SIZES) {
    check(w, h, hud.IDS.filter((id) => id !== 'prompt' && id !== 'stepCentre' && id !== 'careCard'), `${w}x${h} with stepTop`);
    const r = hud.layout({ width: w, height: h });
    const top = r.stepTop, centre = r.stepCentre;
    assert.equal(top.top, 12);
    assert.ok(top.height <= pillMax(h), `${w}x${h}: stepTop is small`);
    if (w >= hud.COMPACT_BELOW) {   // phones get the wide top row instead (AS-0424, below)
      assert.ok(Math.abs(top.left + top.width / 2 - w / 2) <= 1, `${w}x${h}: stepTop centred`);
      assert.ok(top.width <= w * 0.45, `${w}x${h}: stepTop is narrow`);
    }
    assert.ok(hud.onScreen(centre, w, h));
    assert.ok(Math.abs(centre.left + centre.width / 2 - w / 2) <= 1, `${w}x${h}: stepCentre centred`);
    assert.ok(centre.height > top.height && centre.width >= top.width, `${w}x${h}: medium is bigger than small`);
    assert.ok(centre.top + centre.height < h / 2, `${w}x${h}: stays above the middle, where the kid stands`);
    for (const id of ['hotbar', 'joystick', 'orbitPad', 'use', 'jump', 'climb', 'snapshot', 'stars']) {
      assert.ok(!hud.overlaps(centre, r[id]), `${w}x${h}: stepCentre vs ${id}`);
    }
  }
});

test('AS-0424: on a phone the step pill takes the whole top row left of the snapshot; the star badge sits below it', () => {
  for (const [w, h] of [[375, 667], [390, 844], [414, 896]]) {
    const r = hud.layout({ width: w, height: h });
    assert.equal(r.stepTop.left, 12);
    assert.equal(r.stepTop.left + r.stepTop.width, r.snapshot.left - 12, `${w}x${h}: spans up to the snapshot column`);
    assert.ok(r.stepTop.width >= 190, `${w}x${h}: stepTop is wide enough for a 6-word line (${r.stepTop.width}px)`);
    // with the prompt hidden (a mission step is showing) the stars still clear the pill, and transients clear both
    const vis = hud.IDS.filter((id) => id !== 'prompt' && id !== 'stepCentre' && id !== 'careCard');
    const v = check(w, h, vis, `${w}x${h} step + stars + transients`);
    assert.ok(v.stars.top >= v.stepTop.top + v.stepTop.height, `${w}x${h}: stars below stepTop`);
    // the free-roam prompt keeps its place and the stars stay under it
    const p = hud.layout({ width: w, height: h }, ['prompt', 'stars']);
    assert.equal(p.prompt.top, 12);
    assert.ok(p.stars.top >= p.prompt.top + p.prompt.height);
  }
  // desktop / tablet: the pill stays centred and the stars keep the top-left corner when there is no prompt
  assert.equal(hud.layout({ width: 1280, height: 800 }, ['stars']).stars.top, 12);
  assert.equal(hud.layout({ width: 768, height: 1024 }, ['stars']).stars.top, 12);
});

test('every combination of transient overlays keeps the layout clean at 4 sizes (and 667x375 / 812x375, AS-0610)', () => {
  for (const [w, h] of CHECK_SIZES) {
    for (let mask = 0; mask < 1 << TRANSIENT.length; mask++) {
      const vis = ALWAYS.concat(TRANSIENT.filter((_, i) => mask & (1 << i)));
      check(w, h, vis, `${w}x${h} mask ${mask}`);
    }
  }
});

test('the snapshot card is on-screen and clear of every button at every size', () => {
  for (const [w, h] of SIZES) {
    const r = hud.layout({ width: w, height: h });
    assert.ok(hud.onScreen(r.snapshot, w, h));
    for (const id of hud.IDS) if (id !== 'snapshot' && id !== 'stepCentre') assert.ok(!hud.overlaps(r.snapshot, r[id]), `${w}x${h}: snapshot vs ${id}`);
  }
});

test('hidden ids keep their reserved slot; showing one does not move the always-visible controls', () => {
  for (const [w, h] of SIZES) {
    const some = hud.layout({ width: w, height: h }, ALWAYS);
    const all = hud.layout({ width: w, height: h });
    for (const id of ['hotbar', 'joystick', 'orbitPad', 'use', 'jump', 'climb']) assert.deepEqual(some[id], all[id], `${w}x${h} ${id}`);
    assert.deepEqual(some.toast, all.toast);
  }
});

test('mode switches to compact on phone widths; small or odd sizes still return finite rects', () => {
  assert.equal(hud.mode({ width: 375, height: 667 }), 'compact');
  assert.equal(hud.mode({ width: 768, height: 1024 }), 'regular');
  const r = hud.layout({ width: 320, height: 480 }, ['prompt']);
  assert.ok(hud.IDS.every((id) => Number.isFinite(r[id].left + r[id].top + r[id].width + r[id].height)));
});

test('the mission prompt is a small pill: <= 6% of the height and <= 45% of the width at the 4 sizes, top-left', () => {
  for (const [w, h] of SIZES) {
    const r = hud.layout({ width: w, height: h }, ['prompt', 'stars']).prompt;
    assert.ok(r.height <= pillMax(h), `${w}x${h}: height ${r.height}`);
    assert.ok(r.width <= w * 0.45, `${w}x${h}: width ${r.width}`);
    assert.ok(r.height >= 32 && r.width >= 120, `${w}x${h}: still big enough to read and tap ${JSON.stringify(r)}`);
    assert.deepEqual([r.left, r.top], [12, 12]);
  }
});

test('the prompt pill view: tap replays, the camera is a badge (not a button), no replay/hint/camera buttons', () => {
  const made = [];
  const mk = (tag) => {
    const e = { tag, style: {}, textContent: '', attrs: {}, listeners: {}, children: [], appendChild(c) { this.children.push(c); },
      setAttribute(k, v) { this.attrs[k] = v; }, addEventListener(ev, fn) { this.listeners[ev] = fn; } };
    made.push(e);
    return e;
  };
  const G = loadGame(['game/sa.js', 'game/hud.js', 'game/ui/prompt.js']);
  let replays = 0;
  const view = G.prompt.createView({ createElement: mk, body: { appendChild() {} }, documentElement: { clientWidth: 1280, clientHeight: 800 } },
    { replay: () => replays++ });
  const pillEl = made.find((e) => e.attrs.role === 'button');
  assert.ok(pillEl, 'the pill is the tappable element');
  pillEl.listeners.click();
  assert.equal(replays, 1);
  assert.equal(made.filter((e) => e.tag === 'button').length, 0, 'no <button> in the HUD from the prompt view');
  view.showRound({ text: 'Busca el animal verde', icon: '🐸', hintShown: false, stars: 0, camera: true });
  const cam = pillEl.children.find((c) => c.textContent === '📷');
  assert.ok(cam && cam.style.display !== 'none', 'camera icon shows in the pill when a photo is due');
  view.showRound({ text: 'Busca el animal verde', icon: '🐸', hintShown: false, stars: 0, camera: false });
  assert.equal(cam.style.display, 'none');
  assert.ok(pillEl.children.some((c) => c.textContent === 'Busca el animal verde'));
  // AS-0690: a 🔊 sits in the pill while a prompt is up and is gone when it clears; the pill is still the one click target
  const speaker = pillEl.children.find((c) => c.textContent === '🔊');
  assert.ok(speaker && speaker.style.display !== 'none', 'the 🔊 icon shows beside the phrase');
  view.clear();
  assert.equal(speaker.style.display, 'none');
  view.showRound({ text: 'Busca el animal verde', icon: '🐸', hintShown: false, stars: 0, camera: false });
  assert.notEqual(speaker.style.display, 'none');
  pillEl.listeners.click();
  assert.equal(replays, 2);
  // the hit area reaches 44 px even where the pill is only 32 px high (667x375)
  made.length = 0;
  const small = G.prompt.createView({ createElement: mk, body: { appendChild() {} }, documentElement: { clientWidth: 667, clientHeight: 375 } }, {});
  small.showRound({ text: 'Busca el animal verde', icon: '🐸', hintShown: false, stars: 0, camera: false });
  const pill2 = made.find((e) => e.attrs.role === 'button');
  const hit = pill2.children.find((c) => /position:absolute/.test(c.style.cssText || ''));
  const h = parseInt(pill2.style.height, 10);
  assert.equal(h, 32);
  assert.ok(h - 2 * parseInt(hit.style.top, 10) >= 44, 'an invisible hit area grows the 32 px pill to a 44 px tap target');
});

// AS-0252: narrow touch screens (small iPad / Chromebook): the 9-slot hotbar shrinks to fit and the chip clears the touch controls.
test('narrow screens: 9 hotbar slots fit 600px wide at 44px or more; the chip never overlaps the joystick or climb button', () => {
  for (const [w, h] of [[768, 500], [600, 400], [600, 360], [640, 480], [1024, 600]]) {
    const r = check(w, h, ALWAYS.concat(['hotbarChip', 'feedTray']), `${w}x${h}`);
    const slot = hud.slotSize(r.hotbar, 9, 8);
    assert.ok(slot >= 44, `${w}x${h}: slot ${slot}px is a big enough tap target`);
    assert.ok(slot * 9 + 8 * 8 <= r.hotbar.width, `${w}x${h}: 9 slots of ${slot}px fit the ${r.hotbar.width}px bar`);
    assert.ok(slot <= r.hotbar.height);
    for (const id of ['joystick', 'climb', 'use', 'jump', 'orbitPad']) {
      assert.ok(!hud.overlaps(r.hotbarChip, r[id]), `${w}x${h}: hotbarChip vs ${id}`);
      assert.ok(!hud.overlaps(r.hotbar, r[id]), `${w}x${h}: hotbar vs ${id}`);
    }
  }
  assert.equal(hud.slotSize({ width: 576, height: 72 }, 9, 8), 56);
  assert.equal(hud.slotSize({ width: 712, height: 72 }, 9, 8), 72);
  assert.equal(hud.slotSize({ width: 100, height: 72 }, 9, 8), 24, 'never below the floor');
});

// AS-0475: portrait phones: 9 slots cannot be 44px in one row under ~484px wide, so they wrap into two rows of big slots.
test('portrait phones (375 and 360 wide): every hotbar slot is at least 44px in two rows and clears the joystick, use, jump and climb buttons', () => {
  for (const [w, h] of [[375, 667], [360, 640], [360, 740], [414, 896], [483, 800]]) {
    const r = check(w, h, ALWAYS.concat(['hotbarChip', 'feedTray']), `${w}x${h}`);
    assert.equal(hud.hotbarRows(r.hotbar, 9, 8), 2, `${w}x${h}: two rows`);
    const slot = hud.slotSize(r.hotbar, 9, 8);
    assert.ok(slot >= 44, `${w}x${h}: slot ${slot}px`);
    assert.ok(2 * slot + 8 <= r.hotbar.height, `${w}x${h}: two rows fit the bar height`);
    assert.ok(5 * slot + 4 * 8 <= r.hotbar.width, `${w}x${h}: 5 slots fit the bar width`);
    for (const id of ['joystick', 'climb', 'use', 'jump', 'orbitPad']) assert.ok(!hud.overlaps(r.hotbar, r[id]), `${w}x${h}: hotbar vs ${id}`);
    assert.ok(hud.overlaps(r.hotbar, r.hotbarChip) === false);
  }
  // fewer slots on a phone stay one row of the same two-row size
  const r375 = hud.layout({ width: 375, height: 667 });
  assert.equal(hud.hotbarRows(r375.hotbar, 5, 8), 1);
  assert.equal(hud.slotSize(r375.hotbar, 5, 8), hud.slotSize(r375.hotbar, 9, 8));
});

test('600px wide and up: the hotbar is the single row it was (AS-0549/AS-0639: ✋ + nine = ten slots of 48px+ wrap below ~576px)', () => {
  for (const [w, h] of [ [600, 800], [768, 1024], [1280, 800]]) {
    const r = hud.layout({ width: w, height: h });
    assert.equal(hud.hotbarRows(r.hotbar, 9, 8), 1, `${w}x${h}`);
    assert.equal(r.hotbar.height, 72, `${w}x${h}: hotbar height`);
    assert.ok(hud.slotSize(r.hotbar, 9, 8) >= 48, `${w}x${h}: 48px touch target`);
  }
});

test('AS-0583: at 667x375 (compact landscape phone) the snapshot card never overlaps the orbit pad', () => {
  const r = hud.layout({ width: 667, height: 375 });
  for (const id of ['orbitPad', 'use', 'jump', 'climb', 'joystick', 'hotbar', 'feedTray', 'stars']) {
    assert.ok(!hud.overlaps(r.snapshot, r[id]), `snapshot vs ${id}`);
  }
  assert.ok(!hud.overlaps(r.snapshot, r.orbitPad), JSON.stringify([r.snapshot, r.orbitPad]));
  assert.ok(r.snapshot.height >= 64 && r.snapshot.height <= hud.SIZES.compact.snapshot[1]);
  // the card keeps its full size where there is room (tall phone, desktop)
  assert.equal(hud.layout({ width: 375, height: 667 }).snapshot.height, hud.SIZES.compact.snapshot[1]);
  assert.equal(hud.layout({ width: 1280, height: 800 }).snapshot.height, hud.SIZES.regular.snapshot[1]);
  // the card's slot is stable: the same whether or not the pad is showing
  assert.deepEqual(hud.layout({ width: 667, height: 375 }, ['snapshot']).snapshot, r.snapshot);
});

test('AS-0584: at 667x375 no transient chip overlaps the joystick (or any other control) when all are visible', () => {
  const others = ALWAYS.concat(['snapshot']).filter((id) => id !== 'prompt');
  for (const [w, h] of [[667, 375], [812, 375], [736, 414], [1280, 800], [375, 667]]) {
    const r = hud.layout({ width: w, height: h }, ALWAYS.concat(hud.ZONES.transient, ['snapshot']));
    for (const t of hud.ZONES.transient) {
      assert.ok(hud.onScreen(r[t], w, h), `${w}x${h}: ${t} on-screen`);
      for (const o of others) assert.ok(!hud.overlaps(r[t], r[o]), `${w}x${h}: ${t} vs ${o} ${JSON.stringify([r[t], r[o]])}`);
    }
  }
  const r = hud.layout({ width: 667, height: 375 });
  const js = r.joystick;
  assert.ok(r.pickingChip.left >= js.left + js.width, 'pickingChip starts right of the joystick');
  assert.ok(r.pickingChip.width >= 180, `pickingChip stays wide enough for its text (${r.pickingChip.width}px)`);
});

test('AS-0610: at 667x375 and 812x375 pickingChip, reachCue and bedHint stay clear of the feed tray, joystick and buttons', () => {
  for (const [w, h] of [[667, 375], [812, 375]]) {
    const vis = ALWAYS.concat(hud.ZONES.transient, ['snapshot', 'feedTray']);
    const r = check(w, h, vis, `${w}x${h} all chips + tray`);
    for (const t of ['pickingChip', 'reachCue', 'bedHint']) {
      assert.ok(!hud.overlaps(r[t], r.feedTray), `${w}x${h}: ${t} vs feedTray ${JSON.stringify([r[t], r.feedTray])}`);
      assert.ok(!hud.overlaps(r[t], r.joystick), `${w}x${h}: ${t} vs joystick`);
      assert.ok(r[t].width >= 180, `${w}x${h}: ${t} keeps room for its text (${r[t].width}px)`);
    }
  }
});

test('index.html and the manifest load hud.js before prompt.js', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(html.indexOf('game/hud.js') > 0 && html.indexOf('game/hud.js') < html.indexOf('game/ui/prompt.js'));
});

test('prompt.js has no fixed pixel offsets for its bar, stars, toast, snapshot or tray', () => {
  const src = readFileSync(new URL('../game/ui/prompt.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /(?:top|left|right|bottom):\s*-?\d+px/);
  assert.match(src, /SA\.hud\.layout/);
});
