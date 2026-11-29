import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const SA = loadGame(['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js',
  'game/map.js', 'game/animal-plan.js', 'game/pick-zone.js']);
const Z = SA.pickZone;
const VIEW = { depth: 8, fov: 50, viewH: 600 };
const pxOf = (world, o = VIEW) => world * o.viewH / (2 * o.depth * Math.tan(o.fov * Math.PI / 360));

test('minWorld: the zone spans MIN_PX on screen and grows with distance; unknown inputs give 0', () => {
  assert.ok(Math.abs(pxOf(Z.minWorld(Z.MIN_PX, 8, 50, 600)) - Z.MIN_PX) < 1e-9);
  assert.ok(Z.minWorld(Z.MIN_PX, 12, 50, 600) > Z.minWorld(Z.MIN_PX, 6, 50, 600));
  assert.equal(Z.minWorld(44, 0, 50, 600), 0);
  assert.equal(Z.minWorld(44, 5, 50, 0), 0);
  assert.equal(Z.minWorld(44, 5, NaN, 600), 0);
  assert.equal(Z.minWorld(44, 500, 50, 600), Z.MAX_WORLD, 'capped in metres');
});

test('grow: thin sides reach the minimum, big sides are never shrunk, the animal scale is honoured', () => {
  const g = (...a) => Array.from(Z.grow(...a));
  assert.deepEqual(g([0.1, 0.5, 2], 0.4), [0.4, 0.5, 2]);
  assert.deepEqual(g([0.1, 0.5, 2], 0.4, 0.5), [0.8, 0.8, 2], 'local = world / group scale');
  assert.deepEqual(g([0.3, 0.3, 0.3], 0), [0.3, 0.3, 0.3]);
  assert.deepEqual(g(null, 0.2), [0.2, 0.2, 0.2]);
  assert.deepEqual(g([0.1, 0.1, 0.1], 99), [Z.MAX_WORLD, Z.MAX_WORLD, Z.MAX_WORLD]);
});

test('every part of every animal gets a pick volume of at least 44 px on screen (64 for touch); thin parts grow, big masses do not', () => {
  let grown = 0, same = 0, legs = 0;
  for (const a of SA.data.all('animals')) {
    for (const s of SA.animalPlan.plan(a)) {
      for (const touch of [false, true]) {
        const size = Z.forView(s.pickSize, { ...VIEW, touch });
        const need = touch ? Z.TOUCH_PX : Z.MIN_PX;
        for (let i = 0; i < 3; i++) {
          assert.ok(pxOf(size[i]) >= need - 1e-6, `${a.id}.${s.part} side ${i}`);
          assert.ok(size[i] >= s.pickSize[i] - 1e-12, 'never smaller than the planned volume');
        }
      }
      const m = Z.forView(s.pickSize, VIEW);
      if (s.part === 'patas' && m.some((n, i) => n > s.pickSize[i])) legs++;
      if (m.every((n, i) => n === s.pickSize[i])) same++; else grown++;
    }
  }
  assert.ok(legs > 0, 'thin legs grow');
  assert.ok(grown > 0 && same > 0, 'thin parts grow, big ones stay');
});

test('screenDist is the pixel distance, Infinity when unknown', () => {
  assert.equal(Z.screenDist({ x: 3, y: 4 }, { x: 0, y: 0 }), 5);
  assert.equal(Z.screenDist(null, { x: 0, y: 0 }), Infinity);
  assert.equal(Z.screenDist({ x: NaN, y: 0 }, { x: 0, y: 0 }), Infinity);
});

test('choosePick with a nearness function: overlapping zones pick the part nearest the pointer, not the smallest volume', () => {
  const hit = (part, volume, distance, px) => ({ distance, px, object: { userData: { part, pickVolume: volume } } });
  const near = (h) => h.px;
  const part = (hits, n) => SA.animalPlan.choosePick(hits, n).object.userData.part;
  const hits = [hit('cuerpo', 2, 5, 30), hit('patas', 0.01, 5.1, 10), hit('cola', 0.005, 5.2, 25)];
  assert.equal(part(hits, near), 'patas');
  assert.equal(part(hits), 'cola', 'without it the smallest volume wins, as before');
  assert.equal(part([hit('cuerpo', 2, 5, 4), hit('patas', 0.01, 5.1, 20)], near), 'cuerpo', 'a big part keeps taps that are on it');
  assert.equal(part([hit('ojos', 0.1, 5, 7), hit('cabeza', 1, 5, 7)], near), 'ojos', 'ties: smaller volume');
  assert.equal(part([hit('a', 1, 5, NaN), hit('b', 2, 5, 3)], near), 'b', 'unknown distance loses');
  assert.equal(part([hit('cuerpo', 2, 5, 1), hit('patas', 0.01, 6, 0)], near), 'cuerpo', 'hits far behind the nearest surface are ignored');
});
