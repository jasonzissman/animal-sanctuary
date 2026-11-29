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

test('posterSpots: the first two (Mis fotos, Animales vistos) are big, the rest and the amigos anchor are ~1.5x; bottoms stay put; amigos still exists', () => {
  const ps = SA.station.posterSpots(), L = SA.station.layout();
  assert.ok(ps.length >= 3, 'the third poster (Para grandes) still has a spot');
  assert.ok(ps[0].width > 2.4 && ps[1].width > 2.4 && ps[2].width >= 2.3 && ps[2].width < ps[0].width, 'AS-0521: the rest are ~1.5x the old 1.5 x 1.1 (2.4 x 1.8)');
  for (const s of ps) assert.ok(Math.abs(s.y - s.height / 2 - L.floorY - 0.85) < 1e-9, 'the bottom edge is where it was');
  const am = SA.station.spots().find((s) => s.id === 'amigos');
  assert.ok(am && am.width >= 2.3 && am.height >= 1.7 && ['west', 'east', 'back', 'front'].includes(am.wall), 'the friends board keeps an anchor (AS-0521: the photo board fills the west wall, so it may hang on another)');
  // Use from the floor: the targets are the spot's x/z and a tap from 2 m in front of the poster is within reach.
  for (const [t, s] of [[SA.station.fotosTarget(), SA.station.fotosSpot()], [SA.station.vistosTarget(), SA.station.vistosSpot()]]) {
    assert.deepEqual([t.x, t.z], [s.x, s.z]);
    assert.equal(SA.station.canTapBoard({ x: s.x + s.facing.x * 2, z: s.z + s.facing.z * 2 }, t), true);
  }
});

// AS-0521 (slice 4 of AS-0517): every other station poster and board uses the same layout function. host = the board panel / poster spot it hangs on.
const L = SA.station.layout(), spotOf = (id) => SA.station.spots().find((s) => s.id === id), poster3 = () => SA.station.posterSpots()[2];
const HOSTS = {
  misiones: () => ({ w: L.board.width - 0.2, h: L.board.height - 0.2, old: [3.2, 1.8] }),
  insignias: () => ({ w: L.badgesBoard.width - 0.2, h: L.badgesBoard.height - 0.2, old: [1.6, 1.4] }),
  fotosBoard: () => ({ w: L.photoBoard.width - 0.2, h: L.photoBoard.height - 0.2, old: [3.6, 2.2] }),
  amigos: () => ({ w: spotOf('amigos').width - 0.08, h: spotOf('amigos').height - 0.08, old: [1.6, 1.2] }),
  grownup: () => ({ w: poster3().width - 0.08, h: poster3().height - 0.08, old: [1.5, 1.1] }),
};
const MORE = ['misiones', 'insignias', 'fotosBoard', 'amigos', 'grownup'];

for (const name of MORE) {
  test(`${name}: every part is inside the sheet with a margin and no two overlap, in Spanish and in English; the sheet fits its board or spot`, () => {
    const host = HOSTS[name](), sp = PL.specs[name];
    for (const english of [false, true]) {
      const lay = PL.forPoster(name, english);
      assertClean(lay, `${name} ${english ? 'en' : 'es'}`);
      (lay.parts.sides || []).forEach((b, i) => {
        const e = E(b), hw = lay.W / 2 - lay.margin + 1e-9;
        assert.ok(e.x0 >= -hw && e.x1 <= hw, `${name}: side box ${i} is inside the sheet`);
        assert.ok(!PL.overlaps(b, lay.parts.title), `${name}: side box ${i} clears the title`);
      });
      const lines = PL.linesFor(name, english);
      assert.equal(lay.parts.anchors.length, lines.length);
      // Each title line sits inside the title box (top to bottom, one line step apart), so lines never overlap each other.
      const px = sp.px, tb = E(lay.parts.title);
      lines.forEach((l, i) => {
        const a = lay.parts.anchors[i], x0 = a.x - SA.render.blockTextBlocks(l) * px / 2, x1 = a.x + SA.render.blockTextBlocks(l) * px / 2;
        assert.ok(x0 >= tb.x0 - 1e-9 && x1 <= tb.x1 + 1e-9 && a.y - 2.5 * px >= tb.y0 - 1e-9 && a.y + 3.9 * px <= tb.y1 + 1e-9, `${name}: line ${i} is inside the title box`);
        if (i) assert.ok(lay.parts.anchors[i - 1].y - a.y >= 6.4 * px - 1e-9, `${name}: line ${i} clears the line above`);
      });
      assert.ok(lay.W <= host.w + 1e-9 && lay.H <= host.h + 1e-9, `${name}: the ${lay.W.toFixed(2)} x ${lay.H.toFixed(2)} sheet fits its ${host.w.toFixed(2)} x ${host.h.toFixed(2)} host`);
    }
    const es = PL.forPoster(name, false), en = PL.forPoster(name, true);
    assert.deepEqual([es.W, es.H], [en.W, en.H], 'the sheet is the same size in both languages');
  });

  test(`${name}: its board or spot is about 1.5 to 2x the old size`, () => {
    const host = HOSTS[name](), [ow, oh] = host.old, w = host.w + (name === 'amigos' || name === 'grownup' ? 0.08 : 0.2), h = host.h + (name === 'amigos' || name === 'grownup' ? 0.08 : 0.2);
    assert.ok(w / ow >= 1.49 && w / ow <= 2.05 && h / oh >= 1.49 && h / oh <= 2.05, `${name}: ${w} x ${h} vs ${ow} x ${oh}`);
  });
}

test('the photo board slots and arrows come from the layout: 8 cards, two arrows flanking the title, none overlapping', () => {
  const PB = loadGame(['game/sa.js', 'game/data-registry.js', 'game/map.js', 'game/peaks.js', 'game/station.js', 'game/poster-layout.js', 'game/render/block-text.js', 'game/photo-board.js']).photoBoard;
  const sl = PB.slots(), ar = PB.arrows(), lay = PL.forPoster('fotosBoard', false);
  assert.equal(sl.length, 8);
  assert.ok(sl[0].w >= 1.0 && sl[0].h >= 0.9, 'the cards are ~1.5x bigger');
  assert.ok(sl[0].x < sl[1].x && sl[0].y > sl[4].y, 'row-major from the top left');
  for (const a of ar) assert.ok(!PL.overlaps({ x: a.x, y: a.y, w: a.size, h: a.size }, lay.parts.title) && sl.every((c) => !PL.overlaps({ x: a.x, y: a.y, w: a.size, h: a.size }, c)), 'an arrow touches neither the title nor a card');
  assert.ok(ar[0].dir === -1 && ar[0].x < 0 && ar[1].x > 0);
});

test('Use from the floor still works for every board: bottom edges are unchanged and each target is within reach of a spot 2 m in front', () => {
  const S = SA.station, bottoms = { board: 0.7, badgesBoard: 0.8, photoBoard: 0.4 };
  for (const [k, b] of Object.entries(bottoms)) assert.ok(Math.abs(L[k].y - L[k].height / 2 - L.floorY - b) < 1e-9, `${k}: bottom edge is where it was`);
  const front = (t, f) => ({ x: t.x + f.x * 2, z: t.z + f.z * 2 });
  for (const [t, f] of [[S.boardTarget(), L.board.facing], [S.badgesTarget(), L.badgesBoard.facing]]) assert.equal(S.canTapBoard(front(t, f), t), true);
  for (const t of [S.fotosTarget(), S.vistosTarget(), S.amigosTarget(), S.grownupTarget()]) {
    const sp = SA.station.spots().concat(SA.station.posterSpots()).find((s) => s.x === t.x && s.z === t.z);
    assert.ok(sp, `${t.id} is on a valid anchor`);
    assert.equal(S.canTapBoard(front(t, sp.facing), t), true);
  }
  const ar = S.spots().find((x) => x.id === 'armario');
  assert.ok(ar.w >= 2.3 && ar.d >= 0.85 && SA.station.ARMARIO_H >= 2.9, 'the wardrobe is ~1.5x (2.4 x 0.9 x 3.0)');
  assert.ok(S.boardTargets().every((t) => Number.isFinite(t.x) && Number.isFinite(t.z)), 'every Use target is valid');
});
