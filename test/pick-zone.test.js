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

test('choosePick with a wanted part (AS-0491): the task\'s part wins overlapping volumes; otherwise the smallest / nearest as before', () => {
  const hit = (part, volume, distance, px, animalId = 'a') => ({ distance, px, object: { userData: { part, pickVolume: volume, animalId } } });
  const near = (h) => h.px;
  const part = (hits, n, want) => SA.animalPlan.choosePick(hits, n, want).object.userData.part;
  const hits = [hit('orejas', 0.05, 5, 3), hit('cola', 0.01, 5.1, 40), hit('cuerpo', 2, 5, 9)];
  assert.equal(part(hits, near), 'orejas', 'no task: nearest (as before)');
  assert.equal(part(hits, near, { animalId: 'a', part: 'cola' }), 'cola', 'the wanted cola beats the nearer orejas');
  assert.equal(part(hits, null, { part: 'cuerpo' }), 'cuerpo', 'works without a nearness fn and without an animal id');
  assert.equal(part(hits, near, { animalId: 'a', part: 'alas' }), 'orejas', 'wanted part not hit: nothing is blocked');
  assert.equal(part(hits, near, { animalId: 'b', part: 'cola' }), 'orejas', 'a same-named part of another animal is not wanted');
  assert.equal(part(hits, near, null), 'orejas');
  assert.equal(part([hit('cuerpo', 2, 5, 1), hit('cola', 0.01, 7, 0)], near, { part: 'cola' }), 'cuerpo', 'a wanted part far behind the surface is not eligible');
  assert.equal(part([hit('cuerpo', 2, 5, 1), hit('cola', 0.01, 5.8, 30)], near, { part: 'cola' }), 'cola', 'but a tail behind the enlarged body volume is');
  assert.equal(part([hit('patas', 0.02, 5, 9), hit('patas', 0.01, 5, 9), hit('garras', 0.005, 5, 1)], near, { part: 'patas' }), 'patas');
  assert.equal(SA.animalPlan.choosePick([hit('patas', 0.02, 5, 9), hit('patas', 0.01, 5, 9)], near, { part: 'patas' }).object.userData.pickVolume, 0.01, 'ties among wanted hits: smallest volume');
});

test('choosePick without a task: the smallest overlapping volume wins over a larger one (AS-0491)', () => {
  const hit = (part, volume, distance) => ({ distance, object: { userData: { part, pickVolume: volume } } });
  assert.equal(SA.animalPlan.choosePick([hit('cuerpo', 2, 5), hit('cola', 0.01, 5.1), hit('patas', 0.3, 5.1)]).object.userData.part, 'cola');
  assert.equal(SA.animalPlan.choosePick([hit('cuerpo', 2, 5), hit('cola', 0.01, 5.1)], null, null).object.userData.part, 'cola');
});

test('drawnRadiusPx: the mean half-extent in pixels; 0 when unknown (AS-0490)', () => {
  const o = { depth: 8, fov: 50, viewH: 600 };
  assert.ok(Math.abs(Z.drawnRadiusPx([0.3, 0.6, 0.9], o) - pxOf(0.3)) < 1e-9, 'mean 0.6 m -> 0.3 m radius');
  assert.ok(Math.abs(Z.drawnRadiusPx([1, 1, 1], { ...o, scale: 2 }) - pxOf(1)) < 1e-9, 'the group scale counts');
  assert.equal(Z.drawnRadiusPx(null, o), 0);
  assert.equal(Z.drawnRadiusPx([1, 1, 1], { ...o, depth: 0 }), 0);
});

test('nearScore: distance as a fraction of the part\'s own tap radius (floor = half the minimum zone)', () => {
  assert.equal(Z.nearScore(0, 100), 0);
  assert.equal(Z.nearScore(50, 100), 0.5);
  assert.equal(Z.nearScore(22, 3), 1, 'a tiny part uses MIN_PX / 2 = 22 px');
  assert.equal(Z.nearScore(32, 3, true), 1, 'and TOUCH_PX / 2 = 32 px for a finger');
  assert.equal(Z.nearScore(10, undefined), 10 / 22);
  assert.equal(Z.nearScore(NaN, 5), Infinity);
  // The point of it: a tap 30 px off a 120 px-wide head's centre is the head's, but one 4 px off a small eye's centre is the eye's.
  assert.ok(Z.nearScore(30, 60) < Z.nearScore(40, 3), 'cheek -> head');
  assert.ok(Z.nearScore(4, 3) < Z.nearScore(26, 60), 'on the eye -> eye');
});

test('choosePick: a fractional score is ranked like any other; NaN never wins', () => {
  const hit = (part, volume, s) => ({ distance: 5, s, object: { userData: { part, pickVolume: volume } } });
  const part = (hits) => SA.animalPlan.choosePick(hits, (h) => h.s).object.userData.part;
  assert.equal(part([hit('cabeza', 1, 0.5), hit('ojos', 0.01, 0.9)]), 'cabeza');
  assert.equal(part([hit('cabeza', 1, 0.5), hit('ojos', 0.01, 0.2)]), 'ojos');
  assert.equal(part([hit('cabeza', 1, 0.5), hit('ojos', 0.01, NaN)]), 'cabeza');
  assert.equal(part([hit('cabeza', 1, -3), hit('ojos', 0.01, 0.1)]), 'cabeza', 'a negative score is just nearer');
});
