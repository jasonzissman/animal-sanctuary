import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

// AS-0735: index.html#stats shows renderer.info draw calls and triangles (debug only, off by default).
const load = () => loadGame(['game/sa.js', 'game/render/render-stats.js']).renderStats;
const info = (calls, triangles) => ({ render: { calls, triangles, points: 0, lines: 0 }, memory: { geometries: 7, textures: 3 } });
const fakeDoc = () => {
  const el = { style: {}, attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } }, added = [];
  return { el, added, body: { appendChild: (e) => added.push(e) }, createElement: () => el };
};

test('wanted: only an explicit #stats turns it on', () => {
  const R = load();
  for (const ok of ['#stats', 'stats', '#stats=1', '#at=1,2&stats', '#stats&open=friends']) assert.equal(R.wanted(ok), true, ok);
  for (const bad of [undefined, null, 5, '', '#', '#at=1,2', '#stats=0', '#stats=off', '#stats=false', '#xstats', '#statsx', '#flat=stats'])
    assert.equal(R.wanted(bad), false, String(bad));
});

test('read: calls, triangles and memory from renderer.info; missing data counts as 0', () => {
  const R = load();
  assert.deepEqual({ ...R.read(info(120, 45000)) }, { calls: 120, triangles: 45000, points: 0, lines: 0, geometries: 7, textures: 3 });
  assert.deepEqual({ ...R.read(undefined) }, { calls: 0, triangles: 0, points: 0, lines: 0, geometries: 0, textures: 0 });
});

test('create: overlay + window.SA_STATS refresh at most every 500 ms, so at least twice a second', () => {
  const R = load(), doc = fakeDoc(), win = {}, renderer = { info: info(10, 100) };
  const s = R.create({ renderer, document: doc, window: win, now: () => 42 });
  assert.equal(doc.added.length, 1);
  assert.equal(doc.el.attrs['aria-hidden'], 'true');
  assert.equal(doc.el.style.cssText.includes('pointer-events:none'), true);
  assert.ok(s.update(0), 'first frame samples');
  assert.equal(win.SA_STATS.calls, 10);
  assert.equal(win.SA_STATS.triangles, 100);
  assert.equal(win.SA_STATS.updatedAt, 42);
  assert.equal(doc.el.textContent, '10 calls · 100 tris');
  renderer.info = info(20, 200);
  assert.equal(s.update(100), null, 'too soon: no work');
  assert.equal(win.SA_STATS.calls, 10);
  assert.ok(s.update(R.EVERY_MS));
  assert.equal(win.SA_STATS.calls, 20);
  assert.equal(doc.el.textContent, '20 calls · 200 tris');
  assert.ok(R.EVERY_MS <= 1000);
});

test('create turns autoReset off and begin() resets once per call so the shadow pass is counted', () => {
  const R = load();
  let resets = 0;
  const renderer = { info: { autoReset: true, reset() { resets++; }, render: { calls: 5, triangles: 50 }, memory: {} } };
  const s = R.create({ renderer, document: null, window: {} });
  assert.equal(renderer.info.autoReset, false);
  assert.equal(resets, 0, 'creating does not reset');
  s.begin(); s.begin();
  assert.equal(resets, 2);
  assert.doesNotThrow(() => R.create({ renderer: {}, document: null, window: {} }).begin());
});

test('without create() the renderer is left alone (no hash, no cost)', () => {
  const R = load();
  const renderer = { info: { autoReset: true } };
  R.wanted('#at=1,2');
  assert.equal(renderer.info.autoReset, true);
});

test('create works without a DOM (values only) and survives a renderer without info', () => {
  const R = load(), win = {};
  const s = R.create({ renderer: {}, document: null, window: win });
  assert.equal(s.el, null);
  s.update(0);
  assert.equal(win.SA_STATS.calls, 0);
});
