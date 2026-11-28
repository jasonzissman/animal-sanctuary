import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const fresh = () => loadGame(['game/sa.js', 'game/quality.js', 'game/quality-detail.js']);

test('count maps density to instances: proportional, clamped, never zero for a non-empty list', () => {
  const { qualityDetail: d, quality: q } = fresh();
  assert.equal(d.count(1000, 1), 1000);
  assert.equal(d.count(1000, 0.7), 700);
  assert.equal(d.count(1000, 0.4), 400);
  assert.equal(d.count(1000, 5), 1000);
  assert.equal(d.count(1000, -1), 1);
  assert.equal(d.count(3, 0.1), 1);
  assert.equal(d.count(0, 1), 0);
  assert.ok(d.count(500, q.params('low').grass) < d.count(500, q.params('medium').grass));
  assert.ok(d.count(500, q.params('medium').grass) < d.count(500, q.params('high').grass));
});

test('radius shrinks with density so the covered area follows it', () => {
  const { qualityDetail: d } = fresh();
  assert.equal(d.radius(30, 1), 30);
  assert.ok(Math.abs(d.radius(30, 0.25) - 15) < 1e-9);
  assert.equal(d.radius(30, 0), 0);
});

test('order is a deterministic permutation', () => {
  const { qualityDetail: d } = fresh();
  const a = d.order(200, 7), b = d.order(200, 7), c = d.order(200, 8);
  assert.deepEqual([...a], [...b]);
  assert.notDeepEqual([...a], [...c]);
  assert.deepEqual([...a].sort((x, y) => x - y), Array.from({ length: 200 }, (_, i) => i));
  assert.notDeepEqual([...a.slice(0, 20)], Array.from({ length: 20 }, (_, i) => i));
  assert.equal(d.order(0, 1).length, 0);
});

test('fog scale and camera far follow the level and shrink on low', () => {
  const { qualityDetail: d, quality: q } = fresh();
  assert.equal(d.fogScale(q.params('high')), 1);
  assert.ok(Math.abs(d.fogScale(q.params('low')) - 0.6) < 1e-9);
  assert.ok(d.cameraFar(q.params('low')) < d.cameraFar(q.params('high')));
  assert.ok(d.cameraFar(q.params('low')) > 110);   // the sky dome sits within ~110 m
  assert.equal(d.fogScale(null), 1);
});

test('subscribe fires now and on each level change, and unsubscribes', () => {
  const { qualityDetail: d, quality: q } = fresh();
  const seen = [];
  const off = d.subscribe(p => seen.push(p.grass));
  assert.deepEqual(seen, [1]);
  q.pin('low');
  assert.deepEqual(seen, [1, 0.4]);
  off();
  q.pin('high');
  assert.equal(seen.length, 2);
});

test('a prefix reveal changes the drawn count without touching the list (stub mesh)', () => {
  const { qualityDetail: d, quality: q } = fresh();
  const mesh = { count: 0 }, total = 800;
  d.subscribe(p => { mesh.count = d.count(total, p.grass); });
  assert.equal(mesh.count, 800);
  q.pin('low');
  assert.equal(mesh.count, 320);
  q.pin('medium');
  assert.equal(mesh.count, 560);
});
