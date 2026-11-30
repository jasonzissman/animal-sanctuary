import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadGame } from './helpers/vm.js';

const DATA = ['game/sa.js', 'game/icons.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js',
  'game/data/vocab.js', 'game/data/foods.js', 'game/data/clues.js', 'game/clues.js', 'game/data/items.js', 'game/data/hand-models.js',
  'game/data/actions.js', 'game/data/care.js', 'game/data/needs.js', 'game/data/badges.js'];

// A tiny element stand-in: textContent / innerHTML are plain properties.
const el = () => ({ textContent: '', innerHTML: '' });

test('AS-0461: the thorn tool and the thorn need use the drawn tweezers icon, never 🌵 or 🪡', () => {
  const SA = loadGame(DATA);
  const pinzas = SA.data.get('items', 'pinzas');
  const espina = SA.data.get('needs', 'espina');
  for (const icon of [pinzas.icon, espina.icon]) {
    assert.ok(!icon.includes('🌵') && !icon.includes('🪡'), 'no cactus or needle');
    assert.equal(icon, SA.icons.PINZAS);
    assert.ok(SA.icons.isDrawn(icon));
  }
  // nothing else that is about thorns or the pinzas uses them either
  const thornBadge = SA.data.all('badges').find((b) => b.rule && b.rule.need === 'thorn');
  assert.equal(thornBadge.icon, SA.icons.PINZAS);
  const items = SA.data.all('items'), needs = SA.data.all('needs');
  assert.deepEqual([...items.filter((i) => /🌵|🪡/.test(i.icon)).map((i) => i.id)], []);
  assert.deepEqual([...needs.filter((n) => /🌵|🪡/.test(n.icon)).map((n) => n.id)], []);
});

test('🌵 stays only for real cacti and the desert badge', () => {
  const SA = loadGame(DATA);
  const cactus = SA.data.all('badges').filter((b) => b.icon.includes('🌵')).map((b) => b.id);
  assert.deepEqual([...cactus], ['explorador-del-desierto']);
});

test('SA.icons.svg draws two metal arms meeting at a point; set() puts the SVG inline next to text', () => {
  const SA = loadGame(['game/sa.js', 'game/icons.js']);
  const svg = SA.icons.svg('pinzas');
  assert.match(svg, /^<svg [^>]*viewBox="0 0 24 24"/);
  assert.equal((svg.match(/<path d="M12 2 L8\.6 13 L11\.4 22 M12 2 L15\.4 13 L12\.6 22"/g) || []).length, 2, 'two arms (edge + steel) as one path');
  assert.equal(SA.icons.svg('nope'), '');
  const a = el();
  SA.icons.set(a, 'icon:pinzas Usa las pinzas');
  assert.ok(a.innerHTML.startsWith('<svg') && a.innerHTML.endsWith(' Usa las pinzas'));
  const b = el();
  SA.icons.set(b, '🪮 <b>&');                       // plain text stays text (no HTML injection)
  assert.deepEqual([b.textContent, b.innerHTML], ['🪮 <b>&', '']);
  const c = el();
  SA.icons.set(c, 'icon:pinzas <i>');               // text around a token is escaped
  assert.ok(c.innerHTML.endsWith(' &lt;i&gt;'));
  assert.equal(SA.icons.isDrawn('icon:nope'), false);
  assert.equal(SA.icons.isDrawn('🥢'), false);
});

test('SA.icons.draw paints the tweezers on a canvas, and leaves emoji to fillText', () => {
  const SA = loadGame(['game/sa.js', 'game/icons.js']);
  const calls = [];
  const ctx = new Proxy({}, { get: (_, k) => (...a) => calls.push([k, ...a]), set: (_, k, v) => { calls.push(['set', k, v]); return true; } });
  assert.equal(SA.icons.draw(ctx, 'icon:pinzas', 32, 32, 40), true);
  assert.ok(calls.filter((c) => c[0] === 'stroke').length >= 4, 'two arms outlined and filled, plus the grip');
  assert.equal(SA.icons.draw(ctx, '🍓', 32, 32, 40), false);
  assert.equal(SA.icons.draw({}, 'icon:pinzas', 32, 32, 40), false, 'a canvas without drawing calls never throws');
  assert.equal(SA.icons.draw(null, 'icon:pinzas', 1, 1, 1), false);
});

test('AS-0525: the water bottle is the drawn icon:botella token, never 🫗, in items, needs, care and missions', () => {
  const SA = loadGame([...DATA, 'game/data/missions.js']);
  assert.equal(SA.icons.BOTELLA, 'icon:botella');
  assert.equal(SA.data.get('items', 'botella').icon, SA.icons.BOTELLA);
  assert.ok(SA.icons.isDrawn(SA.icons.BOTELLA));
  for (const kind of ['items', 'needs', 'careTasks', 'actions', 'badges', 'missions']) {
    assert.ok(!JSON.stringify(SA.data.all(kind)).includes('🫗'), kind + ' never use 🫗');
  }
});

test('AS-0525: no 🫗 anywhere under game/', () => {
  const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === 'vendor' ? [] : walk(join(dir, e.name))) : [join(dir, e.name)]));
  const hits = walk('game').filter((f) => /\.(js|html|css)$/.test(f) && readFileSync(f, 'utf8').includes('🫗'));
  assert.deepEqual(hits, []);
});

test('AS-0525: the bottle SVG has a light body, darker water, a white cap, and set() inlines it; canvas draws it', () => {
  const SA = loadGame(['game/sa.js', 'game/icons.js']);
  const svg = SA.icons.svg('botella');
  assert.match(svg, /^<svg [^>]*viewBox="0 0 24 24"/);
  assert.ok(svg.includes('#cdeeff') && svg.includes('#2f8fe0') && svg.includes('fill="#ffffff"'), 'glass, water and cap colours');
  const a = el();
  SA.icons.set(a, 'icon:botella');
  assert.ok(a.innerHTML.startsWith('<svg'));
  const calls = [];
  const ctx = new Proxy({}, { get: (_, k) => (...x) => calls.push([k, ...x]), set: (_, k, v) => { calls.push(['set', k, v]); return true; } });
  assert.equal(SA.icons.draw(ctx, 'icon:botella', 32, 32, 40), true);
  assert.ok(calls.filter((c) => c[0] === 'fill').length >= 4 && calls.filter((c) => c[0] === 'stroke').length >= 3, 'body, water, drop, cap filled; outlines stroked');
  assert.ok(calls.some((c) => c[0] === 'bezierCurveTo') && calls.some((c) => c[0] === 'quadraticCurveTo'), 'rounded shoulder and base');
  assert.equal(SA.icons.draw({}, 'icon:botella', 1, 1, 1), false);
});

test('holding las pinzas has a small tweezers hand model of simple primitives', () => {
  const SA = loadGame(DATA);
  const m = SA.data.get('handmodels', 'pinzas');
  assert.ok(m && m.parts.length >= 3 && m.parts.length <= 8);
  assert.ok(m.parts.every((p) => p.shape === 'capsule' && Math.max(...p.size) <= 0.2), 'small silver and blue rounded capsules (AS-0597)');
});
