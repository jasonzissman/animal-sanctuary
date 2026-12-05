// AS-0263: a low visual rail round the station roof edge with one gap on the front (approach) side; collision and standing height unchanged.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const SA = loadGame(['game/sa.js', 'game/data-registry.js', 'game/map.js', 'game/peaks.js', 'game/station.js', 'game/render/station-rail.js']);
const L = SA.station.layout(), R = SA.render.stationRail, P = R.plan(L);
const edge = { x0: L.cx - L.halfW - L.roof.overhang, x1: L.cx + L.halfW + L.roof.overhang, z0: L.cz - L.halfD - L.roof.overhang, z1: L.cz + L.halfD + L.roof.overhang };

test('rails run along all four roof edges, inside the roof, and stand low on the roof surface', () => {
  const top = L.roof.y + L.roof.thickness;
  assert.equal(P.top, top);
  assert.ok(P.rails.length >= 5 && P.posts.length > 0);
  for (const b of P.rails.concat(P.posts)) {
    assert.ok(b.x0 >= edge.x0 && b.x1 <= edge.x1 && b.z0 >= edge.z0 && b.z1 <= edge.z1, 'inside the roof slab');
    assert.ok(b.y0 >= top - 1e-9 && b.y1 - top <= 0.5, 'low (under half a unit)');
  }
  const near = (v, e) => Math.abs(v - e) < 0.3;
  assert.ok(P.rails.some((b) => near(b.z0, edge.z1) && b.x1 - b.x0 > 2), 'back');
  assert.ok(P.rails.some((b) => near(b.x0, edge.x0) && b.z1 - b.z0 > 2), 'west');
  assert.ok(P.rails.some((b) => near(b.x1, edge.x1) && b.z1 - b.z0 > 2), 'east');
  assert.ok(P.rails.some((b) => near(b.z0, edge.z0) && b.x1 - b.x0 > 2), 'front');
});

test('exactly one gap, in the front edge on the door line, with no rail or post across it', () => {
  assert.ok(P.gap.x1 - P.gap.x0 >= 2 && P.gap.x0 < L.cx && P.gap.x1 > L.cx);
  const front = (b) => Math.abs(b.z0 - edge.z0) < 0.3;
  const across = P.rails.concat(P.posts).filter(front).filter((b) => (b.x0 + b.x1) / 2 > P.gap.x0 + 1e-9 && (b.x0 + b.x1) / 2 < P.gap.x1 - 1e-9);   // by centre: the end posts stand at the gap edge
  assert.equal(across.length, 0);
  assert.equal(P.rails.filter(front).filter((b) => b.x1 - b.x0 > 1).length, 2, 'the front edge is two runs either side of the gap');
  // The other three edges are continuous: one bar each.
  assert.equal(P.rails.length, 5);
});

test('it is visual only: layout, collision boxes and the climb target are unchanged', () => {
  const T = SA.station.climbTarget();
  assert.equal(T.topY, L.roof.y + L.roof.thickness);
  assert.equal(T.top.solids.length, 3, 'only the dish, antenna and telescope are solid on the roof');
  assert.equal(SA.station.collisionBoxes().length, 11, '5 walls, 2 crates, the bed, Insignias, photo board and wardrobe (the missions board was removed, AS-0716)');
});

test('build() makes one box mesh per rail and post from a stub THREE', () => {
  class Group { constructor() { this.children = []; } add(c) { this.children.push(c); } }
  class Mesh { constructor(geo, mat) { this.geo = geo; this.mat = mat; this.position = { set: (x, y, z) => { this.p = [x, y, z]; } }; } }
  class BoxGeometry { constructor(w, h, d) { this.size = [w, h, d]; } }
  const mat = {}, g = R.build({ Group, Mesh, BoxGeometry }, mat, L);
  assert.equal(g.name, 'station-rail');
  assert.equal(g.children.length, P.rails.length + P.posts.length);
  assert.ok(g.children.every((c) => c.mat === mat && c.size === undefined && c.geo.size.every((v) => v > 0)));
});
