import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

// AS-0703: during a care task the task card (prompt), toast and "🐾 las patas" pill (pickingChip) never cover the animal.
function fresh() {
  const SA = loadGame(['game/sa.js', 'game/hud.js', 'game/hud-avoid.js']);
  return { hud: SA.hud, avoid: SA.hudAvoid };
}

const SIZES = [[1280, 800], [375, 667], [768, 1024], [1920, 1080], [667, 375]];
// Where a helped animal can be on screen: centred (chase camera), high (head at the top), low, left, right. Size is a share of the viewport.
const SPOTS = [
  { name: 'centre', cx: 0.5, cy: 0.45, w: 0.34, h: 0.42 },
  { name: 'high', cx: 0.5, cy: 0.3, w: 0.34, h: 0.4 },
  { name: 'low', cx: 0.5, cy: 0.62, w: 0.34, h: 0.34 },
  { name: 'left', cx: 0.3, cy: 0.45, w: 0.3, h: 0.4 },
  { name: 'right', cx: 0.7, cy: 0.45, w: 0.3, h: 0.4 },
];
const boxFor = (W, H, s) => ({ left: Math.round(W * (s.cx - s.w / 2)), top: Math.round(H * (s.cy - s.h / 2)), width: Math.round(W * s.w), height: Math.round(H * s.h) });
const MOVING = ['prompt', 'toast', 'pickingChip'];

test('without a care animal the layout is unchanged', () => {
  const { hud, avoid } = fresh();
  assert.equal(avoid.get(), null);
  const base = JSON.stringify(hud.layout({ width: 1280, height: 800 }));
  avoid.set({ left: 400, top: 200, width: 400, height: 350 });
  assert.notEqual(JSON.stringify(hud.layout({ width: 1280, height: 800 })), base, 'moves something when the animal is under the toast');
  avoid.set(null);
  assert.equal(JSON.stringify(hud.layout({ width: 1280, height: 800 })), base);
});

test('the task card, toast and part pill never overlap the animal, each other or the controls (1280x800, 375x667, more)', () => {
  for (const [W, H] of SIZES) {
    for (const s of SPOTS) {
      const { hud, avoid } = fresh();
      const box = boxFor(W, H, s);
      avoid.set(box);
      const label = `${W}x${H} ${s.name}`;
      for (const visible of [undefined, hud.IDS.filter((id) => id !== 'stepCentre' && id !== 'stepTop' && id !== 'pickupsToast' && id !== 'hotbarChip' && id !== 'reachCue' && id !== 'bedHint')]) {
        const r = hud.layout({ width: W, height: H }, visible);
        for (const id of MOVING) {
          assert.ok(!hud.overlaps(r[id], box), `${label}: ${id} clear of the animal ${JSON.stringify(r[id])} vs ${JSON.stringify(box)}`);
          assert.ok(hud.onScreen(r[id], W, H), `${label}: ${id} on-screen`);
        }
        for (let i = 0; i < MOVING.length; i++) {
          for (let j = i + 1; j < MOVING.length; j++) assert.ok(!hud.overlaps(r[MOVING[i]], r[MOVING[j]]), `${label}: ${MOVING[i]} vs ${MOVING[j]}`);
          // the hotbar, star badge and snapshot are never covered; the touch controls too when they are really on screen
          // (a phone has no room for a 255 px box beside a big animal AND the touch controls: there the animal and the essentials win)
          const cramped = (W < 560 || H < 560) && s.name !== 'centre';
          const must = visible && !cramped ? ['hotbar', 'snapshot', 'stars', 'joystick', 'orbitPad', 'use', 'jump', 'climb'].filter((id) => visible.includes(id)) : ['hotbar', 'snapshot', 'stars'];
          for (const id of must) assert.ok(!hud.overlaps(r[MOVING[i]], r[id]), `${label}: ${MOVING[i]} vs ${id}`);
        }
      }
    }
  }
});

test('stepTop (a mission step pill) also steers clear; rects of other ids are untouched', () => {
  const { hud, avoid } = fresh();
  const base = hud.layout({ width: 1280, height: 800 });
  const box = { left: 440, top: 8, width: 400, height: 300 };   // the head right under the top-centre step pill
  avoid.set(box);
  const r = hud.layout({ width: 1280, height: 800 });
  assert.ok(!hud.overlaps(r.stepTop, box));
  for (const id of ['hotbar', 'stars', 'snapshot', 'joystick', 'orbitPad', 'use', 'jump', 'climb', 'feedTray']) assert.deepEqual(r[id], base[id], id);
});

test('bounds(): the screen box of projected points, grown by the pad and clamped to the screen', () => {
  const { avoid } = fresh();
  assert.equal(avoid.bounds([], { width: 100, height: 100 }), null);
  const plain = (r) => JSON.parse(JSON.stringify(r));      // (objects made inside the vm context have another Object prototype)
  assert.deepEqual(plain(avoid.bounds([{ x: 40, y: 50 }, { x: 60, y: 70 }], { width: 100, height: 100 }, 5)), { left: 35, top: 45, width: 30, height: 30 });
  assert.deepEqual(plain(avoid.bounds([{ x: 2, y: 3 }, { x: 98, y: 99 }], { width: 100, height: 100 }, 10)), { left: 0, top: 0, width: 100, height: 100 });
  assert.equal(avoid.bounds([{ x: -50, y: 10 }, { x: -20, y: 20 }], { width: 100, height: 100 }, 5), null, 'off-screen: nothing to avoid');
  assert.equal(avoid.bounds([{ x: NaN, y: 1 }], { width: 100, height: 100 }), null);
});

test('set(): small moves are ignored (no flicker) and listeners hear real changes only', () => {
  const { avoid } = fresh();
  let n = 0;
  avoid.onChange(() => { n++; });
  assert.equal(avoid.set({ left: 100, top: 100, width: 200, height: 200 }), true);
  assert.equal(avoid.set({ left: 110, top: 105, width: 200, height: 200 }), false);
  assert.equal(avoid.set({ left: 300, top: 100, width: 200, height: 200 }), true);
  assert.equal(avoid.set(null), true);
  assert.equal(avoid.set(null), false);
  assert.equal(n, 3);
  assert.equal(avoid.get(), null);
});

// AS-0706: on a small portrait phone the toast / pill that moves off the animal is a narrower box that never covers the joystick or hotbar.
test('375x667: a toast or pill moved off the animal is compact and clears the joystick, touch buttons, hotbar, snapshot and stars', () => {
  const [W, H] = [375, 667];
  const shown = ['prompt', 'toast', 'pickingChip', 'hotbar', 'snapshot', 'stars', 'joystick', 'orbitPad', 'use', 'jump', 'climb'];
  const spots = SPOTS.concat([{ name: 'large-high', cx: 0.5, cy: 0.3, w: 0.5, h: 0.4 }]);
  for (const s of spots) {
    const { hud, avoid } = fresh();
    const box = boxFor(W, H, s), base = hud.layout({ width: W, height: H }, shown);
    avoid.set(box);
    const r = hud.layout({ width: W, height: H }, shown);
    for (const id of MOVING) {
      assert.ok(hud.onScreen(r[id], W, H), `${s.name}: ${id} on-screen`);
      if (!hud.overlaps(base[id], box)) { assert.deepEqual(r[id], base[id], `${s.name}: ${id} clear of the animal already: unchanged`); continue; }
      assert.ok(r[id].width <= 168, `${s.name}: ${id} is the compact variant (${r[id].width}px)`);
      assert.ok(!hud.overlaps(r[id], box), `${s.name}: ${id} clear of the animal`);
      for (const o of ['hotbar', 'snapshot', 'stars', 'joystick', 'orbitPad', 'use', 'jump', 'climb']) assert.ok(!hud.overlaps(r[id], r[o]), `${s.name}: ${id} vs ${o} ${JSON.stringify(r[id])} ${JSON.stringify(r[o])}`);
    }
  }
});

test('the desktop (1280x800), a tablet and a landscape phone keep their full-width boxes', () => {
  for (const [W, H] of [[1280, 800], [667, 375], [768, 1024]]) {
    const { hud, avoid } = fresh();
    const base = hud.layout({ width: W, height: H });
    avoid.set({ left: Math.round(W * 0.3), top: Math.round(H * 0.15), width: Math.round(W * 0.4), height: Math.round(H * 0.5) });
    const r = hud.layout({ width: W, height: H });
    for (const id of ['toast', 'pickingChip']) assert.ok(r[id].width >= Math.min(base[id].width, 180), `${W}x${H}: ${id} keeps its width`);
  }
});
