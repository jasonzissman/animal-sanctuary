// AS-0174: the hidden grottos behind both waterfalls (plan, walkable route, treasure state, stickers, riddle, renderer against the real THREE).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { gameSource } from './helpers/vm.js';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/plants.js', 'game/data/animals.js', 'game/data/badges.js',
  'game/data/vocab.js', 'game/mountain-trail.js', 'game/map.js', 'game/peaks.js', 'game/save.js', 'game/station.js', 'game/player.js', 'game/rocks.js', 'game/surfaces.js',
  'game/lookouts.js', 'game/forest-streams.js', 'game/mountain-plan.js', 'game/jungle-plan.js', 'game/grotto-plan.js', 'game/grotto-shell.js', 'game/badges.js', 'game/stickers.js',
  'game/treasure.js', 'game/scientist-talk.js', 'game/badges-board.js', 'game/chunks.js', 'game/render/chunked-instances.js', 'game/render/waterfall.js', 'game/render/grotto.js'];

function boot(extra = []) {
  const ctx = vm.createContext({ console });
  ctx.window = ctx;
  for (const f of ['game/vendor/three.min.js', ...FILES, ...extra]) {
    const abs = path.resolve(ROOT, f);
    vm.runInContext(gameSource(abs), ctx, { filename: abs });
  }
  return { SA: ctx.window.SA, THREE: ctx.THREE };
}
const same = (a, b, m) => assert.equal(JSON.stringify(a), JSON.stringify(b), m);   // the game runs in its own vm realm: compare by value
const { SA, THREE } = boot();
const GP = SA.grottoPlan;

function memStore(initial = {}) {
  return { data: { ...initial }, get() { return this.data; }, update(p) { Object.assign(this.data, p); } };
}
function treasureKit(initial) {
  const save = memStore(initial), told = [];
  const badges = SA.badges.create({ save, album: () => null, track() {} });
  const treasure = SA.treasure.create({ save, badges, stickers: { notify: (rows) => told.push(...rows.map((r) => r.id)) }, track() {} });
  return { save, badges, treasure, told };
}

test('each waterfall hides one grotto: tunnel through the middle block, a cave and a chest behind it', () => {
  const sites = GP.sites();
  same(sites.map((s) => s.id), ['montana', 'selva']);
  assert.equal(GP.get('selva'), sites[1]);
  assert.equal(GP.get('nope'), null);
  for (const s of sites) {
    assert.ok(s.tunnel.top > SA.map.groundHeight(s.origin.x, s.origin.z) + 1.5, 'the tunnel is tall enough to walk through');
    assert.ok(s.chamber.lx < -GP.TUNNEL_LEN, 'the cave lies beyond the tunnel');
    assert.ok(s.ring.length >= 6 && s.ring.every((r) => r[3] >= 99), 'rock walls round the cave, never jumped');
    assert.ok(Math.hypot(s.chest.x - s.chamber.x, s.chest.z - s.chamber.z) < s.chamber.r, 'the chest stands inside the cave');
    assert.ok(SA.map.biomeAt(s.chamber.x) === s.biome && SA.map.biomeAt(s.chest.x) === s.biome, 'inside its own biome');
    assert.ok(s.ring.every((r) => !SA.map.isWater(r[0], r[1])), 'on dry ground');
  }
  assert.equal(GP.solids().length, sites.reduce((n, s) => n + s.ring.length + s.walls.length, 0));
});

test('the montaña cave keeps off the trail, the peaks and the selva cave off every giant tree', () => {
  const m = GP.get('montana'), j = GP.get('selva'), T = SA.mountainTrail;
  for (const r of m.ring.concat(m.walls, [[m.chamber.x, m.chamber.z]])) {
    assert.ok(T.distance(r[0], r[1]) > (r[2] || 0) + 0.6, 'a walker on the trail line never touches a wall');
    for (const p of SA.peaks.LIST) assert.ok(Math.hypot(r[0] - p.x, r[1] - p.z) > SA.peaks.BASE_R, 'off the peaks');
  }
  for (const b of SA.mountainPlan.get().boulders) assert.ok(Math.hypot(b.x - m.chamber.x, b.z - m.chamber.z) > b.r + m.chamber.r, 'no boulder inside the cave');
  for (const g of SA.junglePlan.get().giants) assert.ok(Math.hypot(j.chamber.x - g.x, j.chamber.z - g.z) > g.canopyR, 'clear of every canopy');
  assert.ok(!SA.player.inSpawnZone(j.chamber.x, j.chamber.z, 2) && !SA.station.inFootprint(j.chamber.x, j.chamber.z, 2));
});

test('scenery keeps out: both plans report the cave footprint as near / in the field', () => {
  const m = GP.get('montana'), j = GP.get('selva');
  assert.ok(GP.near(m.chamber.x, m.chamber.z) && GP.near(j.chamber.x, j.chamber.z));
  assert.ok(!GP.near(m.chamber.x + 60, m.chamber.z + 60));
  assert.ok(SA.mountainPlan.inField(m.chamber.x, m.chamber.z, 0));
  assert.ok(SA.junglePlan.near(j.chamber.x, j.chamber.z, 0));
});

test('you can really walk in: through the curtain, along the tunnel, into the cave and up to the chest (real player physics)', () => {
  for (const s of GP.sites()) {
    const obstacles = SA.mountainPlan.solids().concat(SA.junglePlan.solids(), GP.solids());
    let st = { x: GP.toWorld(s, 3, 0).x, z: GP.toWorld(s, 3, 0).z, heading: 0 };
    const route = [[-0.5, 0], [-2.0, 0], [s.chamber.lx, s.chamber.lz], [s.chest.lx + 0.9 * Math.cos(s.chamber.open), s.chest.lz + 0.9 * Math.sin(s.chamber.open)]];
    const seen = new Set();
    for (const [lx, lz] of route) {
      const target = GP.toWorld(s, lx, lz);
      for (let i = 0; i < 400 && Math.hypot(target.x - st.x, target.z - st.z) > 0.25; i++) {
        const heading = Math.atan2(target.x - st.x, target.z - st.z);
        st = SA.player.step({ ...st, heading }, { forward: 1 }, 0.05, obstacles);
        seen.add(GP.zone(st.x, st.z).zone);
      }
      assert.ok(Math.hypot(target.x - st.x, target.z - st.z) <= 0.25, `${s.id}: reached local (${lx.toFixed(1)}, ${lz.toFixed(1)})`);
    }
    assert.ok(['sheet', 'tunnel', 'chamber'].every((z) => seen.has(z)), `${s.id}: passed the curtain, the tunnel and entered the cave`);
    assert.equal(GP.nearChest(st.x, st.z), s, `${s.id}: close enough to open the chest`);
  }
});

test('the cliff stays solid either side of the tunnel, and the tunnel line itself is free', () => {
  for (const s of GP.sites()) {
    const solids = (s.id === 'montana' ? SA.mountainPlan : SA.junglePlan).get().waterfall.cliffSolids;
    assert.equal(solids.length, 2, 'two side walls (the middle block is the tunnel)');
    const sides = solids.map((o) => GP.toLocal(s, o[0], o[1])).map((l) => l.lz).sort((a, b) => a - b);
    assert.ok(sides[0] < -1.5 && sides[1] > 1.5, `${s.id}: one wall each side`);
    const all = SA.mountainPlan.solids().concat(SA.junglePlan.solids(), GP.solids());
    for (let lx = 1; lx >= -2.4; lx -= 0.2) {
      const w = GP.toWorld(s, lx, 0);
      for (const o of all) assert.ok(Math.hypot(o[0] - w.x, o[1] - w.z) >= o[2] + SA.player.RADIUS, `${s.id}: free at local x ${lx.toFixed(1)}`);
    }
  }
});

// AS-0572: the cave and tunnel are sealed; the only walkable way in is through the water sheet.
const cliffOf = (s) => (s.id === 'montana' ? SA.mountainPlan : SA.junglePlan).get().waterfall.cliffSolids;
const inSheet = (lx, lz) => Math.abs(lz) < GP.HALF_W + 0.3 && lx > -0.5 && lx < 0.5;   // the same box as zone()'s 'sheet'

/** Flood-fill the ground (local frame, 0.1 m cells) that a walker of `radius` can stand on, starting in front of the fall; the sheet counts as a wall. */
function reachable(s, solids, radius) {
  const obs = solids.map((o) => ({ ...GP.toLocal(s, o[0], o[1]), r: o[2] + radius })), X0 = -16, X1 = 9, Z0 = -13, Z1 = 13, H = 0.1;
  const nx = Math.round((X1 - X0) / H) + 1, nz = Math.round((Z1 - Z0) / H) + 1, seen = new Uint8Array(nx * nz), stack = [];
  const free = (i, j) => {
    const lx = X0 + i * H, lz = Z0 + j * H;
    if (inSheet(lx, lz)) return false;
    for (const o of obs) if ((lx - o.lx) ** 2 + (lz - o.lz) ** 2 < o.r * o.r) return false;
    return true;
  };
  const start = [Math.round((4 - X0) / H), Math.round((0 - Z0) / H)];
  assert.ok(free(...start), 'the fill starts on free ground in front of the fall');
  seen[start[0] * nz + start[1]] = 1; stack.push(start);
  while (stack.length) {
    const [i, j] = stack.pop();
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = i + a, y = j + b;
      if (x < 0 || y < 0 || x >= nx || y >= nz || seen[x * nz + y] || !free(x, y)) continue;
      seen[x * nz + y] = 1; stack.push([x, y]);
    }
  }
  return (lx, lz) => seen[Math.round((lx - X0) / H) * nz + Math.round((lz - Z0) / H)] === 1;
}

test('sealed: even a small follower (0.3 m) cannot reach the tunnel, cave or chest except through the sheet', () => {
  for (const s of GP.sites()) {
    assert.ok(s.walls.length >= 6 && s.walls.every((w) => w[3] >= 99 && w[2] > 0), `${s.id}: rock walls down the tunnel sides, never jumped`);
    assert.equal(GP.solids().filter((o) => s.walls.includes(o)).length, s.walls.length, 'exported through solids()');
    for (const radius of [0.3, 0.6]) {
      const reach = reachable(s, cliffOf(s).concat(GP.solids()), radius);
      assert.ok(reach(s.chamber.lx - 9, s.chamber.lz), 'control: open ground behind the cave is reachable');
      for (const [lx, lz] of [[-1.5, 0], [-2.2, 0], [s.chamber.lx, s.chamber.lz], [s.chest.lx, s.chest.lz]]) assert.ok(!reach(lx, lz), `${s.id} r=${radius}: local (${lx.toFixed(1)}, ${lz.toFixed(1)}) is walled off`);
    }
    // control: the montaña's cave sits bent aside, and without the tunnel walls it can be reached from the side (the straight selva ring already touches the cliff)
    if (s.id === 'montana') assert.ok(reachable(s, cliffOf(s).concat(s.ring), 0.3)(s.chamber.lx, s.chamber.lz), 'the fill really finds a side way in when the walls are missing');
  }
});

test('sealed: walking straight at the cave centre from 24 directions is blocked unless the path goes through the sheet (real player physics)', () => {
  for (const s of GP.sites()) {
    const obstacles = SA.mountainPlan.solids().concat(SA.junglePlan.solids(), GP.solids());
    let blocked = 0;
    for (let d = 0; d < 24; d++) {
      const a = d / 24 * Math.PI * 2, start = { x: s.chamber.x + Math.cos(a) * 9, z: s.chamber.z + Math.sin(a) * 9 };
      if (obstacles.some((o) => Math.hypot(start.x - o[0], start.z - o[1]) < o[2] + SA.player.RADIUS)) continue;   // a tree or rock stands there: not a valid start
      let st = { ...start, heading: 0 }, sheet = false, cave = false;
      for (let i = 0; i < 600; i++) {
        st = SA.player.step({ ...st, heading: Math.atan2(s.chamber.x - st.x, s.chamber.z - st.z) }, { forward: 1 }, 0.05, obstacles);
        const z = GP.zone(st.x, st.z);
        if (z && z.zone === 'sheet') sheet = true;
        if (z && (z.zone === 'tunnel' || z.zone === 'chamber')) { cave = true; assert.ok(sheet, `${s.id} direction ${d}: entered the ${z.zone} without crossing the sheet`); }
      }
      if (!cave) blocked++;
    }
    assert.ok(blocked >= 12, `${s.id}: most approaches are simply blocked (${blocked})`);
  }
});

test('the tunnel walls are chained: rocks overlap each other, the cliff blocks and the ring, and keep off the trail', () => {
  for (const s of GP.sites()) {
    const all = cliffOf(s).concat(s.ring, s.walls), T = SA.mountainTrail;
    for (const w of s.walls) assert.ok(all.some((o) => o !== w && Math.hypot(o[0] - w[0], o[1] - w[1]) < o[2] + w[2]), `${s.id}: no gap round a wall rock`);
    if (s.id === 'montana') for (const w of s.walls) assert.ok(T.distance(w[0], w[1]) > w[2] + 0.6, 'a walker on the trail line never touches a tunnel wall');
    assert.ok(GP.near(s.walls[0][0], s.walls[0][1]), 'scenery keeps off the walls too');
  }
});

test('zone(): outside, curtain, tunnel, cave; null far away', () => {
  const s = GP.get('montana'), at = (lx, lz) => { const w = GP.toWorld(s, lx, lz); return GP.zone(w.x, w.z); };
  assert.equal(at(3, 0).zone, 'outside');
  assert.equal(at(0, 0).zone, 'sheet');
  assert.equal(at(-1.5, 0).zone, 'tunnel');
  assert.equal(at(s.chamber.lx, s.chamber.lz).zone, 'chamber');
  assert.equal(at(3, 0).site, s);
  assert.equal(GP.zone(0, 0), null);
  assert.equal(GP.nearChest(0, 0), null);
});

test('treasure: a chest gives its unique reward once, the secret sticker, and stays open after a reload', () => {
  const k = treasureKit();
  assert.equal(k.treasure.isOpen('montana'), false);
  const a = k.treasure.open('montana');
  assert.ok(a.first && a.reward.id === 'sombrero-explorador' && a.reward.kind === 'hat');
  same(a.earned.map((r) => r.id), ['buscador-de-tesoros']);
  same(k.told, ['buscador-de-tesoros'], 'the sticker book celebrates it');
  same(k.save.data.treasure, { opened: ['montana'], cosmetics: ['sombrero-explorador'] });
  assert.ok(k.save.data.badges.includes('buscador-de-tesoros'));
  const again = k.treasure.open('montana');
  assert.ok(!again.first && again.earned.length === 0 && k.save.data.treasure.cosmetics.length === 1, 'once per save');
  const b = k.treasure.open('selva');
  assert.ok(b.first && b.reward.id === 'collar-dorado' && b.reward.kind === 'collar');
  same(b.earned.map((r) => r.id), ['dos-cofres']);
  same(k.treasure.cosmetics(), ['sombrero-explorador', 'collar-dorado']);
  assert.ok(k.treasure.has('collar-dorado') && !k.treasure.has('nada'));
  same(k.treasure.open('desconocido'), { first: false, reward: null, earned: [] });
  const reloaded = SA.treasure.create({ save: memStore(JSON.parse(JSON.stringify(k.save.data))), track() {} });
  assert.ok(reloaded.isOpen('montana') && reloaded.isOpen('selva'), 'opened chests stay open');
});

test('save: treasure is normalised (junk, duplicates and bad ids dropped); absent stays absent', () => {
  const save = boot().SA.save;   // no localStorage in the vm: the in-memory fallback
  assert.equal(save.get().treasure, undefined, 'absent until the first chest');
  save.update({ treasure: { opened: ['montana', 'montana', 'Bad Id', 3], cosmetics: ['collar-dorado'] } });
  same(save.get().treasure, { opened: ['montana'], cosmetics: ['collar-dorado'] });
  save.update({ treasure: 'x' });
  same(save.get().treasure, { opened: [], cosmetics: [] });
});

test('the secret stickers stay hidden in the board until found, then show with their goal', () => {
  const k = treasureKit({ rescues: [] });
  SA.save = k.save;
  const ids = () => SA.badgesBoard.rows().map((r) => r.id);
  assert.ok(!ids().includes('buscador-de-tesoros') && !ids().includes('dos-cofres'));
  assert.equal(SA.badgesBoard.goal({ treasure: 1 }), 'Halla un cofre');
  assert.equal(SA.badgesBoard.goal({ treasure: 2 }), 'Halla 2 cofres');
  k.treasure.open('selva');
  assert.ok(ids().includes('buscador-de-tesoros') && !ids().includes('dos-cofres'), 'one found, the second still secret');
});

test('the scientist whispers the riddle after 10 rescues, until both chests are open (no other hint anywhere)', () => {
  let rescues = 9;
  const k = SA.treasure.create({ save: memStore(), rescues: () => rescues, badges: { check: () => [] }, track() {} });
  assert.equal(k.riddle(), null);
  rescues = 10;
  same(k.riddle(), { es: 'Detrás del agua que cae... hay algo brillante.', key: 'phrase:tesoroadivina' });
  k.open('montana');
  assert.ok(k.riddle(), 'one chest left');
  k.open('selva');
  assert.equal(k.riddle(), null);
  assert.ok(SA.data.get('vocab', 'phrase:tesoroadivina') || SA.vocab.get('phrase:tesoroadivina'), 'the line has a voice key');
  assert.ok(SA.vocab.get('phrase:untesoro'));
  // the talk card carries it as a plain line
  const prev = SA.treasure; SA.treasure = { riddle: () => ({ es: 'Detrás...', key: 'phrase:tesoroadivina' }) };
  try { assert.equal(SA.scientistTalk.reminder({ missions: {} }).lines.at(-1).role, 'riddle'); } finally { SA.treasure = prev; }
});

test('badge data: treasure rules validate', () => {
  assert.throws(() => SA.data.register('badges', [{ id: 'x-mal', es: 'Mal', icon: '💎', rule: { treasure: 0 } }]), /treasure/);
  assert.throws(() => SA.data.register('badges', [{ id: 'x-mal2', es: 'Mal', icon: '💎', rule: { treasure: 1, count: 1 } }]), /treasure/);
});

// AS-0573: the rock seals the cave visually. Rays from eye height all round to the chest are blocked unless they pass through the tunnel mouth (the curtain).
const SH = SA.grottoShell;
const lp = (s, x, z, dy) => { const l = GP.toLocal(s, x, z), w = GP.toWorld(s, l.lx, l.lz); return { x: l.lx, z: l.lz, y: SA.map.groundHeight(w.x, w.z) + dy }; };

test('sealed to the eye: from anywhere outside, a ray to the chest is blocked by rock unless it passes through the curtain', () => {
  let tested = 0, through = 0;
  for (const s of GP.sites()) {
    const chest = { x: s.chest.lx, z: s.chest.lz, y: SA.map.groundHeight(s.chest.x, s.chest.z) + 0.5 };
    const centre = { x: s.chamber.lx, z: s.chamber.lz };
    assert.equal(SH.blocked(s, chest, chest), false, 'the chest itself stands in the open');
    for (const R of [4, 6, 9, 14]) for (let i = 0; i < 72; i++) {
      const a = i / 72 * Math.PI * 2, p = { x: centre.x + Math.cos(a) * R, z: centre.z + Math.sin(a) * R };
      const w = GP.toWorld(s, p.x, p.z), z = GP.zone(w.x, w.z);
      if (!z || z.zone !== 'outside' || GP.near(w.x, w.z, 0.3)) continue;
      for (const dy of [0.5, 1.6, 3]) {
        const eye = lp(s, w.x, w.z, dy);
        if (SH.blocked(s, eye, eye)) continue;   // standing inside the cliff's rock: not a viewpoint
        const t = (0 - eye.x) / (chest.x - eye.x), zAt = eye.z + (chest.z - eye.z) * t, yAt = eye.y + (chest.y - eye.y) * t;
        const door = eye.x > 0 && Math.abs(zAt) < GP.HALF_W && yAt < s.tunnel.top;   // from the pond side, straight through the doorway
        tested++;
        if (door) { through++; continue; }
        assert.ok(SH.blocked(s, eye, chest), `${s.id}: an open view to the chest from R${R} a${i} eye+${dy}`);
      }
    }
    // from in front of the curtain, aimed at the doorway, nothing blocks the way in
    const front = { x: 3, z: 0, y: SA.map.groundHeight(GP.toWorld(s, 3, 0).x, GP.toWorld(s, 3, 0).z) + 1.2 };
    assert.equal(SH.blocked(s, front, { x: -1.2, z: 0, y: front.y }), false, 'the tunnel mouth is open');
  }
  assert.ok(tested > 400, 'many viewpoints tested: ' + tested);
  assert.ok(through > 0, 'some views do go in through the curtain');
});

test('sealed shell data: the tunnel columns follow the walls, the roof starts at the cliff and the dome slot is no wider than the tunnel', () => {
  for (const s of GP.sites()) {
    const S = SH.get(s);
    assert.equal(S.pillars.length, s.walls.length);
    assert.ok(S.pillars.every((p) => p.r > 0.7 && p.y1 >= S.roofTop && p.y0 < S.floor + 0.3));
    assert.ok(S.slabs.length >= 1 && S.slabs[0].y0 >= s.tunnel.top, 'the roof sits on the cliff lintel');
    assert.ok(S.roofTop >= S.floor + S.dome.ky * S.dome.r, 'the roof covers the dome slot to its top');
    assert.ok(Math.sin(S.gapHalf) * S.dome.r <= 0.96, 'the slot is about the tunnel width');
    assert.equal(S.cliff.length, 3);
    // the dome's far side is solid from outside, the tunnel's roof is solid from above
    const far = { x: s.chamber.lx - Math.cos(s.chamber.open) * 6, z: s.chamber.lz - Math.sin(s.chamber.open) * 6, y: S.floor + 1.5 };
    assert.equal(SH.blocked(s, far, { x: s.chamber.lx, z: s.chamber.lz, y: S.floor + 0.5 }), true);
    assert.equal(SH.blocked(s, { x: S.slabs[0].x, z: S.slabs[0].z, y: S.roofTop + 2 }, { x: S.slabs[0].x, z: S.slabs[0].z, y: S.roofTop - 0.2 }), true);
  }
});

// ---- the renderer, against the real three.js r128 ----

function stage(opts = {}) {
  const k = treasureKit(opts.save);
  const prev = SA.treasure; SA.treasure = k.treasure;
  const scene = new THREE.Scene(), cues = [], sounds = [], said = [];
  SA.audio = { sfx: (n) => sounds.push(n), say: (key) => said.push(key) };
  const falls = {
    montana: SA.render.createWaterfall(THREE, { scene, grotto: GP.get('montana') }),
    selva: SA.render.createJungleWaterfall(THREE, { scene, grotto: GP.get('selva') }),
  };
  const grotto = SA.render.createGrotto(THREE, { scene, falls, reachCue: { show: (c) => cues.push(c) } });
  return { k, scene, cues, sounds, said, falls, grotto, restore: () => { SA.treasure = prev; } };
}
const at = (s, lx, lz) => { const w = GP.toWorld(s, lx, lz); return { x: w.x, z: w.z, heading: 0 }; };

test('render: both grottos are built (cave, crystals, chest) and the cliff has a lintel over the tunnel', () => {
  const t = stage();
  try {
    assert.equal(t.grotto.stats().grottos, 2);
    for (const v of t.grotto.views) {
      assert.equal(v.crystals.length, 7);
      assert.ok(v.group.getObjectByName('grotto-inner') && v.group.getObjectByName('grotto-outer'));
      assert.equal(v.chest.pivot.rotation.z, 0, 'closed');
    }
    const lintel = t.falls.montana.group.getObjectByName('waterfall-cliff-1'), mid = GP.get('montana').tunnel;
    const box = new THREE.Box3().setFromObject(lintel);
    assert.ok(Math.abs(box.min.y - mid.top) < 0.3 || box.min.y >= mid.top - 0.31, 'the middle block starts above the tunnel');
    assert.equal(t.falls.montana.cliffMeshes.length >= 3, true);
  } finally { t.restore(); }
});

test('render: walking into the cave hides the cliff and shell; the curtain splashes', () => {
  const t = stage(), s = GP.get('montana'), v = t.grotto.views[0];
  try {
    t.grotto.update(0.1, at(s, 2, 0));
    t.grotto.update(0.1, at(s, -0.2, 0));
    assert.ok(t.sounds.includes('splash'), 'splash through the water');
    t.grotto.update(0.1, at(s, s.chamber.lx, s.chamber.lz));
    assert.equal(v.outer.visible, false);
    assert.ok(v.tunnel.length > 4 && v.tunnel.every((m) => !m.visible), 'the tunnel rock hides with the shell');
    assert.ok(t.falls.montana.cliffMeshes.every((m) => !m.visible), 'the camera can see in');
    t.grotto.update(0.1, at(s, 4, 0));
    assert.equal(v.outer.visible, true);
    assert.ok(v.tunnel.every((m) => m.visible), 'and shows again outside');
    assert.ok(t.falls.montana.cliffMeshes.every((m) => m.visible));
  } finally { t.restore(); }
});

test('render: walking up to the chest plays the treasure moment, then saves once', () => {
  const t = stage(), s = GP.get('selva'), v = t.grotto.views[1];
  try {
    const p = at(s, s.chest.lx + 0.9 * Math.cos(s.chamber.open), s.chest.lz + 0.9 * Math.sin(s.chamber.open));
    for (let i = 0; i < 28; i++) t.grotto.update(0.1, p);
    assert.ok(t.sounds.includes('creak') && t.sounds.includes('fanfare'));
    assert.equal(t.cues[0].es, '¡Un tesoro!');
    same(t.said, ['phrase:untesoro']);
    assert.ok(v.chest.pivot.rotation.z > 1.8, 'the lid is up');
    assert.ok(t.k.treasure.isOpen('selva') && t.k.treasure.has('collar-dorado'), 'saved');
    for (let i = 0; i < 40; i++) t.grotto.update(0.1, p);
    assert.equal(t.cues.at(-1).es, 'el collar dorado', 'then the reward is named');
    assert.equal(t.cues.filter((c) => c.es === '¡Un tesoro!').length, 1, 'only once');
    assert.equal(v.glow.visible, false, 'the light settles');
    assert.ok(t.k.told.includes('buscador-de-tesoros'));
  } finally { t.restore(); }
});

test('render: a chest opened before is drawn open and stays quiet after a reload', () => {
  const t = stage({ save: { treasure: { opened: ['montana'], cosmetics: ['sombrero-explorador'] } } }), s = GP.get('montana');
  try {
    assert.ok(t.grotto.views[0].chest.pivot.rotation.z > 1.8);
    assert.equal(t.grotto.views[1].chest.pivot.rotation.z, 0);
    const p = at(s, s.chest.lx + 0.9 * Math.cos(s.chamber.open), s.chest.lz + 0.9 * Math.sin(s.chamber.open));
    for (let i = 0; i < 10; i++) t.grotto.update(0.1, p);
    assert.equal(t.cues.length, 0);
    assert.ok(!t.sounds.includes('creak'));
  } finally { t.restore(); }
});

test('wiring: scripts are in the page and the manifest, and the stage builds the grotto and its walls', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), scene = fs.readFileSync(path.join(ROOT, 'game/render/scene.js'), 'utf8');
  for (const f of ['game/grotto-plan.js', 'game/treasure.js', 'game/render/grotto.js']) assert.ok(html.includes(`src="${f}"`), f);
  assert.ok(html.indexOf('game/mountain-plan.js') < html.indexOf('game/grotto-plan.js'));
  assert.ok(html.indexOf('game/render/waterfall.js') < html.indexOf('game/render/grotto.js'));
  assert.ok(/createGrotto/.test(scene) && /grottoPlan\.solids\(\)/.test(scene) && /grotto\.update\(dt, rig\.getPlayer\(\)\)/.test(scene));
});

// AS-0557: the curtain over the doorway is a real, visible sheet on BOTH falls (the selva's used its world z as a local z and floated far from the cliff).
test('render: the water sheet hangs in front of the cliff face, covers the tunnel, spans lip to pool and sits at the cliff (both falls)', () => {
  const t = stage();
  try {
    for (const id of ['montana', 'selva']) {
      const fall = t.falls[id], site = GP.get(id), W = (id === 'montana' ? SA.mountainPlan : SA.junglePlan).get().waterfall, b = fall.sheetBox;
      const cliff = fall.group.getObjectByName('waterfall-cliff-1'), sheet = fall.group.getObjectByName('waterfall-sheet');
      const face = cliff.position.x + cliff.geometry.parameters.width / 2;
      assert.ok(b.x > face && b.x - face < 0.5, `${id}: in front of the middle block's face, toward the pool`);
      assert.ok(b.w >= site.tunnel.halfW * 2, `${id}: as wide as the tunnel`);
      assert.ok(b.y1 >= cliff.position.y + cliff.geometry.parameters.height / 2 - 1e-6, `${id}: reaches the lip`);
      assert.ok(b.y0 <= W.poolY + 0.1 && b.y1 > site.tunnel.top + 0.2, `${id}: from the pool up past the doorway`);
      assert.ok(sheet.position.x === b.x && Math.abs(sheet.position.z) < 1e-9, `${id}: the mesh is where the data says, centred on the doorway`);
      fall.group.updateMatrixWorld(true);
      const wc = new THREE.Box3().setFromObject(cliff).getCenter(new THREE.Vector3()), ws = new THREE.Box3().setFromObject(sheet).getCenter(new THREE.Vector3());
      assert.ok(Math.hypot(wc.x - ws.x, wc.z - ws.z) < 1.5, `${id}: the sheet is at the cliff in the world, not far away`);
      for (const n of ['waterfall-lip', 'waterfall-foam', 'waterfall-spray']) assert.ok(fall.group.getObjectByName(n), `${id}: ${n}`);
      const foamY = fall.group.getObjectByName('waterfall-foam').position.y - W.poolY;   // AS-0571: clear of the pond's wave crest (2 x 0.045) and of the pool disc (+0.1) by a few cm, so no z-fighting
      assert.ok(foamY >= 0.09 + 0.03 && foamY >= 0.1 + 0.03 && foamY < 0.25, `${id}: foam lift ${foamY}`);
      const lip = fall.lipBox;
      assert.ok(lip.x0 < face && lip.x1 >= face && lip.y0 > lip.y1 && Math.abs(lip.y1 - b.y1) < 1e-9, `${id}: a short sloped lip over the notch, joined to the sheet`);
      assert.ok(!fall.cliffMeshes.includes(sheet), `${id}: the sheet stays visible inside the cave`);
    }
  } finally { t.restore(); }
});
