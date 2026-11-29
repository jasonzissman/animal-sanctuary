// AS-0520: the shared poster layout (game/poster-layout.js): the sheet is sized to its content, parts sit in separate bands inside it with a margin,
// in Spanish and in English, and the two big station posters (Mis fotos, Animales vistos) are ~1.5-2x bigger and fit their wall spots.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const SA = loadGame(['game/sa.js', 'game/data-registry.js', 'game/map.js', 'game/peaks.js', 'game/station.js', 'game/station-board.js', 'game/poster-layout.js', 'game/render/block-text.js']);
const PL = SA.posterLayout, E = PL.edges;
const OLD = { w: 1.5, h: 1.1 };   // the old fixed sheet (W = 1.5, H = 1.1)

const partList = (lay) => {
  const p = lay.parts, out = [['title', p.title]];
  if (p.icon) out.push(['icon', p.icon]);
  (p.previews || []).forEach((b, i) => out.push([`preview${i}`, b]));
  if (p.counts) out.push(['counts', p.counts]);
  return out;
};

function assertClean(lay, label) {
  const parts = partList(lay), hw = lay.W / 2 - lay.margin + 1e-9, hh = lay.H / 2 - lay.margin + 1e-9;
  for (const [n, b] of parts) {
    const e = E(b);
    assert.ok(e.x0 >= -hw && e.x1 <= hw && e.y0 >= -hh && e.y1 <= hh, `${label}: ${n} is inside the sheet with a margin`);
    assert.ok(b.w > 0 && b.h > 0, `${label}: ${n} has a size`);
  }
  for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) {
    assert.ok(!PL.overlaps(parts[i][1], parts[j][1]), `${label}: ${parts[i][0]} overlaps ${parts[j][0]}`);
  }
}

test('compute: a title-only sheet is the title plus margins; boxes are centre based and never overlap', () => {
  const lay = PL.compute({ titles: { es: 'Hola', en: 'Hi' }, px: 0.05, margin: 0.2 });
  const w = SA.render.blockTextBlocks('Hola') * 0.05;
  assert.ok(Math.abs(lay.W - (w + 0.4)) < 1e-9);
  assert.ok(Math.abs(lay.H - (6.4 * 0.05 + 0.4)) < 1e-9);
  assertClean(lay, 'title only');
  assert.deepEqual(JSON.parse(JSON.stringify(lay.bands)), ['title']);
  assert.ok(PL.overlaps({ x: 0, y: 0, w: 2, h: 2 }, { x: 1.5, y: 0, w: 2, h: 2 }));
  assert.ok(!PL.overlaps({ x: 0, y: 0, w: 2, h: 2 }, { x: 2, y: 0, w: 2, h: 2 }), 'touching edges do not overlap');
});

test('compute: a long title in either language widens the sheet, so switching language never resizes it', () => {
  const a = PL.compute({ titles: { es: 'Animales vistos', en: 'Seen' }, px: 0.04, english: false });
  const b = PL.compute({ titles: { es: 'Animales vistos', en: 'Seen' }, px: 0.04, english: true });
  assert.equal(a.W, b.W); assert.equal(a.H, b.H);
  assert.ok(a.parts.title.w > b.parts.title.w, 'the title box follows the language');
  const c = PL.compute({ titles: { es: 'Sí', en: 'A much longer english title' }, px: 0.04 });
  assert.ok(c.W >= SA.render.blockTextBlocks('A much longer english title') * 0.04 + 2 * c.margin - 1e-9);
  assertClean(PL.compute({ titles: { es: 'Sí', en: 'A much longer english title' }, px: 0.04, english: true }), 'long english');
});

test('compute: bands stack top to bottom (title, icon, previews, footer) with the gap between them', () => {
  const lay = PL.compute({ titles: { es: 'Mis fotos', en: 'My photos' }, px: 0.05, icon: { w: 0.7, h: 0.6, band: 'top' }, previews: { count: 5, cols: 3, cellW: 0.5, cellH: 0.4, gap: 0.05 }, counts: { w: 0.8, h: 0.3 }, gap: 0.1 });
  const p = lay.parts;
  assertClean(lay, 'all bands');
  assert.deepEqual(JSON.parse(JSON.stringify(lay.bands)), ['title', 'icon', 'previews', 'footer']);
  assert.equal(p.previews.length, 5);
  assert.ok(E(p.title).y0 >= E(p.icon).y1 + 0.1 - 1e-9 && E(p.icon).y0 >= E(p.preview).y1 + 0.1 - 1e-9 && E(p.preview).y0 >= E(p.counts).y1 + 0.1 - 1e-9, 'separate, ordered bands');
  assert.equal(PL.compute({}).parts.title.w >= 0, true, 'an empty spec never throws');
});

for (const name of ['fotos', 'vistos']) {
  test(`${name}: no two parts overlap and every part is inside the sheet with a margin, in Spanish and in English`, () => {
    for (const english of [false, true]) {
      const lay = PL.forPoster(name, english), sp = PL.specs[name];
      assertClean(lay, `${name} ${english ? 'en' : 'es'}`);
      const text = english ? sp.titles.en : sp.titles.es;
      assert.ok(Math.abs(lay.parts.title.w - SA.render.blockTextBlocks(text) * sp.px) < 1e-9, 'the title box is the block-letter width');
      assert.ok(lay.parts.title.w <= lay.W - 2 * lay.margin + 1e-9, 'the title fits the sheet');
    }
    const es = PL.forPoster(name, false), en = PL.forPoster(name, true);
    assert.deepEqual([es.W, es.H], [en.W, en.H], 'the sheet is the same size in both languages');
  });

  test(`${name}: about 1.5 to 2x bigger than the old 1.5 x 1.1 sheet, and it fits its (big) wall spot`, () => {
    const lay = PL.forPoster(name, false), spot = SA.station.posterSpots()[name === 'fotos' ? 0 : 1];
    for (const [v, old] of [[lay.W, OLD.w], [lay.H, OLD.h]]) assert.ok(v / old >= 1.5 && v / old <= 2.05, `${name}: ${v.toFixed(2)} vs ${old}`);
    assert.ok(lay.W + 0.08 <= spot.width && lay.H + 0.08 <= spot.height, `${name}: sheet and card fit the ${spot.width} x ${spot.height} spot`);
  });
}

test('posterSpots: the first two (Mis fotos, Animales vistos) are big, the rest and the amigos anchor stay small; bottoms stay put; amigos still exists', () => {
  const ps = SA.station.posterSpots(), L = SA.station.layout();
  assert.ok(ps.length >= 3, 'the third poster (Para grandes) still has a spot');
  assert.ok(ps[0].width > 2.4 && ps[1].width > 2.4 && ps[2].width <= 1.6);
  for (const s of ps) assert.ok(Math.abs(s.y - s.height / 2 - L.floorY - 0.85) < 1e-9, 'the bottom edge is where it was');
  const am = SA.station.spots().find((s) => s.id === 'amigos');
  assert.ok(am && am.wall === 'west', 'the friends board keeps its west-wall anchor');
  // Use from the floor: the targets are the spot's x/z and a tap from 2 m in front of the poster is within reach.
  for (const [t, s] of [[SA.station.fotosTarget(), SA.station.fotosSpot()], [SA.station.vistosTarget(), SA.station.vistosSpot()]]) {
    assert.deepEqual([t.x, t.z], [s.x, s.z]);
    assert.equal(SA.station.canTapBoard({ x: s.x + s.facing.x * 2, z: s.z + s.facing.z * 2 }, t), true);
  }
});
