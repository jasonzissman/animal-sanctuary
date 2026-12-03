// AS-0683: boards, posters, the friends board, the wardrobe, the door/window and the sign never intersect each other (3D bounds).
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const SA = loadGame(['game/sa.js', 'game/data-registry.js', 'game/map.js', 'game/peaks.js', 'game/station.js']);
const S = SA.station, L = S.layout();

function bounds() {   // every wall-mounted thing as { id, x0..z1 }
  const out = [], t = L.wallT / 2;
  const slab = (id, o) => out.push({ id, x0: o.x - o.width / 2, x1: o.x + o.width / 2, y0: o.y - o.height / 2, y1: o.y + o.height / 2, z0: o.z - o.depth / 2, z1: o.z + o.depth / 2 });
  for (const k of ['board', 'badgesBoard']) slab(k, L[k]);
  const P = L.photoBoard;
  out.push({ id: 'photoBoard', x0: P.x - P.depth / 2, x1: P.x + P.depth / 2, y0: P.y - P.height / 2, y1: P.y + P.height / 2, z0: P.z - P.width / 2, z1: P.z + P.width / 2 });
  for (const s of S.spots()) {
    if (s.id === 'armario') { out.push({ id: 'armario', x0: s.box.x0, x1: s.box.x1, z0: s.box.z0, z1: s.box.z1, y0: L.floorY, y1: L.floorY + S.ARMARIO_H }); continue; }
    const alongX = s.facing.z !== 0, h = 0.04;
    out.push({ id: s.id, x0: s.x - (alongX ? s.width / 2 : h), x1: s.x + (alongX ? s.width / 2 : h), y0: s.y - s.height / 2, y1: s.y + s.height / 2,
      z0: s.z - (alongX ? h : s.width / 2), z1: s.z + (alongX ? h : s.width / 2) });
  }
  const d = L.door, w = L.window;
  out.push({ id: 'door', x0: d.x - d.width / 2, x1: d.x + d.width / 2, y0: L.floorY, y1: L.floorY + d.height, z0: d.z - t, z1: d.z + t });
  out.push({ id: 'window', x0: w.x - w.width / 2, x1: w.x + w.width / 2, y0: w.y, y1: w.y + w.height, z0: w.z - t, z1: w.z + t });
  const g = L.sign, bw = 0.08 * 8 * 6 + 1.0;   // the Estación sign board (outside the front wall); width is generous
  out.push({ id: 'sign', x0: g.x - bw / 2, x1: g.x + bw / 2, y0: g.y - 0.3, y1: g.y + 0.3, z0: g.z - 0.04, z1: g.z + 0.08 });
  return out;
}

const hit = (a, b) => a.x0 < b.x1 - 1e-6 && b.x0 < a.x1 - 1e-6 && a.y0 < b.y1 - 1e-6 && b.y0 < a.y1 - 1e-6 && a.z0 < b.z1 - 1e-6 && b.z0 < a.z1 - 1e-6;

test('no board, poster, sign, door or window intersects another', () => {
  const all = bounds(), bad = [];
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) if (hit(all[i], all[j])) bad.push(`${all[i].id} x ${all[j].id}`);
  assert.ok(all.length >= 8, `enough items checked (${all.length})`);
  assert.deepEqual(bad, []);
});

test('everything stays above the floor and below the roof', () => {
  for (const b of bounds()) assert.ok(b.y0 >= L.floorY - 1e-6 && b.y1 <= L.floorY + L.wallH, b.id);
});
