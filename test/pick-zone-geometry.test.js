import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

// AS-0473: an offline stand-in for "try it in a browser". Each animal is seen from its left side with a pinhole camera (like the
// chase camera), every part's enlarged tap zone (SA.pickZone, mouse or touch) is projected to the screen, and SA.animalPlan.choosePick
// picks with the same nearness the renderer uses (plain pointer distance, or SA.pickZone.weighted by the zone's own size).
// Drawn legs must still pick as legs, and the visible body must stay the body, mouse and touch, near and far.
const SA = loadGame(['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js',
  'game/map.js', 'game/animal-plan.js', 'game/pick-zone.js']);
const Z = SA.pickZone;
const FOV = 50, VIEW_H = 700;
const OVERLAY = new Set(['pelo', 'barriga', 'manchas']);   // surface parts that live ON the body: picking them there is right
const SIBLINGS = new Set(['patas', 'garras']);             // a sloth's claws are drawn legs too

function view(animal, depth, touch) {
  const pxPerM = VIEW_H / (2 * depth * Math.tan(FOV * Math.PI / 360));
  const scale = animal.scale || 1;
  return SA.animalPlan.plan(animal).map((s) => {
    const w = s.worldSize.map((n) => n * scale);
    const base = s.pickSize.map((n, i) => n / (s.size[i] || 1) * (s.worldSize[i] || 0));   // pick box in animal space (unrotated approx.)
    const zone = Z.forView(base.map((n) => n * scale), { depth, fov: FOV, viewH: VIEW_H, touch });
    const radius = Z.zoneRadiusPx(zone, { depth, fov: FOV, viewH: VIEW_H });
    // screen = (z forward, y up) seen from the left side; x is depth
    const c = { x: s.position[2] * scale * pxPerM, y: -s.position[1] * scale * pxPerM };
    return { s, c, radius, drawn: [w[2] * pxPerM / 2, w[1] * pxPerM / 2], zone: [zone[2] * pxPerM / 2, zone[1] * pxPerM / 2], vol: zone[0] * zone[1] * zone[2] };
  });
}

function pickAt(parts, p, weighted) {
  const hits = parts.filter((q) => Math.abs(p.x - q.c.x) <= q.zone[0] && Math.abs(p.y - q.c.y) <= q.zone[1])
    .map((q) => ({ distance: 5, object: { userData: { part: q.s.part, pickVolume: q.vol, q } } }));
  const near = (h) => { const q = h.object.userData.q, d = Z.screenDist(q.c, p); return weighted ? Z.weighted(d, q.radius) : d; };
  const hit = SA.animalPlan.choosePick(hits, near);
  return hit ? hit.object.userData.part : null;
}

const inDrawn = (q, p) => Math.abs(p.x - q.c.x) <= q.drawn[0] && Math.abs(p.y - q.c.y) <= q.drawn[1];

function survey(depth, touch, weighted) {
  const out = { legs: 0, legOk: 0, bodies: 0, bodyOk: 0 };
  for (const a of SA.data.all('animals')) {
    const parts = view(a, depth, touch);
    for (const q of parts) {
      if (q.s.extra || q.s.part !== 'patas') continue;
      // the middle of a drawn leg, and its lower edge/corners (the part hanging below the body)
      for (const [fx, fy] of [[0, 0], [0, 0.8], [-0.8, 0.8], [0.8, 0.8], [-0.8, 0], [0.8, 0]]) {
        const p = { x: q.c.x + fx * q.drawn[0], y: q.c.y + fy * q.drawn[1] };
        if (fy < 0.5 && fx !== 0 && parts.some((o) => o.s.part === 'cuerpo' && inDrawn(o, p))) continue;   // that bit of the leg is hidden in the body
        out.legs++;
        if (SIBLINGS.has(pickAt(parts, p, weighted))) out.legOk++;
      }
    }
    const body = parts.find((q) => q.s.part === 'cuerpo' && !q.s.extra);
    if (!body) continue;
    // a grid over the drawn body, skipping points another drawn part covers (what is left is visible body)
    for (let fx = -0.8; fx <= 0.8; fx += 0.2) for (let fy = -0.8; fy <= 0.8; fy += 0.2) {
      const p = { x: body.c.x + fx * body.drawn[0], y: body.c.y + fy * body.drawn[1] };
      if (parts.some((q) => q !== body && q.s.part !== 'cuerpo' && inDrawn(q, p))) continue;
      out.bodies++;
      const got = pickAt(parts, p, weighted);
      if (got === 'cuerpo' || OVERLAY.has(got)) out.bodyOk++;
    }
  }
  return out;
}

test('zoneRadiusPx and weighted: a zone is measured in its own size, never below MIN_PX / 2', () => {
  const o = { depth: 8, fov: 50, viewH: 700 };
  const big = Z.zoneRadiusPx([2, 1, 1], o), small = Z.zoneRadiusPx([0.1, 0.1, 0.1], o);
  assert.ok(big > small && small > 0);
  assert.ok(Math.abs(Z.zoneRadiusPx([2, 1, 1], { ...o, scale: 0.5 }) - big / 2) < 1e-9, 'honours the group scale');
  assert.equal(Z.zoneRadiusPx(null, o), 0);
  assert.equal(Z.zoneRadiusPx([1, 1, 1], { ...o, depth: 0 }), 0);
  assert.equal(Z.weighted(60, 120), 0.5, 'half-way out of a big zone');
  assert.equal(Z.weighted(11, 5), 0.5, 'a tiny zone counts as MIN_PX / 2 (22 px) wide');
  assert.equal(Z.weighted(10, NaN), 10 / (Z.MIN_PX / 2));
});

test('weighting: a tap inside a big body stays the body even when a leg zone is nearer in pixels', () => {
  const part = (key, vol, c, radius, half) => ({ s: { part: key }, c, radius, vol, zone: half, drawn: half });
  const parts = [part('cuerpo', 2, { x: 0, y: 0 }, 150, [140, 70]), part('patas', 0.02, { x: 90, y: 50 }, 30, [30, 40])];
  const p = { x: 70, y: 30 };   // 36 px from the leg's centre, 76 px from the body's, inside both zones
  assert.equal(pickAt(parts, p, false), 'patas', 'plain distance: the leg wins');
  assert.equal(pickAt(parts, p, true), 'cuerpo', 'weighted: the tap is deep inside the body, the edge of the leg zone');
  assert.equal(pickAt(parts, { x: 92, y: 62 }, true), 'patas', 'on the leg it is still the leg');
});

test('every animal, mouse and touch, near and far: weighting keeps legs pickable and the body at least as sticky as before', () => {
  let gain = 0;
  for (const touch of [false, true]) for (const depth of [4, 8, 14]) {
    const plain = survey(depth, touch, false), w = survey(depth, touch, true);
    gain += w.bodyOk - plain.bodyOk;
    const label = `touch=${touch} depth=${depth}`;
    assert.ok(w.legOk / w.legs >= 0.97, `${label}: legs ${w.legOk}/${w.legs}`);
    assert.ok(plain.legOk - w.legOk <= 0.01 * w.legs, `${label}: weighting must not cost legs (${plain.legOk} -> ${w.legOk})`);
    assert.ok(plain.bodyOk - w.bodyOk <= 0.01 * w.bodies, `${label}: body ${plain.bodyOk} -> ${w.bodyOk}`);   // far away every zone is the 44 px floor: no gain, no loss
    assert.ok(w.bodyOk / w.bodies >= 0.65, `${label}: body ${w.bodyOk}/${w.bodies}`);
  }
  assert.ok(gain > 500, `weighting wins back visible-body taps overall (+${gain})`);
});
