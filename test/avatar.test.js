import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadGame } from './helpers/vm.js';

// Minimal stub THREE: just enough scene-graph to build and animate the kid avatar (no WebGL).
function node() {
  return { children: [], position: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } }, rotation: { x: 0, y: 0, z: 0 },
    scale: { x: 1, y: 1, z: 1, set(x, y, z) { this.x = x; this.y = y; this.z = z; } },
    add(c) { this.children.push(c); } };
}
const made = { box: 0, cylinder: 0, torus: 0 };   // geometries created, to check the kid is round (AS-0593)
const THREE = {
  Group: function () { return node(); },
  Mesh: function (g, m) { return Object.assign(node(), { geometry: g, material: m }); },
  BoxGeometry: function (w, h, d) { made.box++; return { w, h, d }; },
  SphereGeometry: function (r) { return { r }; },
  CylinderGeometry: function (rt, rb, h) { made.cylinder++; return { rt, rb, h }; },
  TorusGeometry: function (r, tube, rs, ts, arc) { made.torus++; return { r, tube, arc }; },
  MeshLambertMaterial: function (o) { return o; },
};
const SA = loadGame(['game/sa.js', 'game/render/avatar-styles.js', 'game/render/avatar.js']);

test('the avatar is built from primitives with feet on the ground and a head above', () => {
  const a = SA.render.createAvatar(THREE);
  assert.equal(a.group.name, 'avatar');
  assert.equal(a.parts.head.geometry.r > 0, true);
  assert.ok(a.parts.head.position.y > 1, 'head above the shoulders');
  assert.equal(a.group.position.y, 0);
});

test('update places the avatar and faces it along the player heading', () => {
  const a = SA.render.createAvatar(THREE);
  a.update(0.016, { x: 3, z: -4, heading: 1.5, moving: false });
  assert.deepEqual([a.group.position.x, a.group.position.y, a.group.position.z, a.group.rotation.y], [3, 0, -4, 1.5]);
  a.update(0.016, null);   // no player (e.g. classic mode): nothing happens
  assert.equal(a.group.position.x, 3);
});

test('running plays a faster stride than walking', () => {
  const cycles = (running) => {
    const a = SA.render.createAvatar(THREE);
    let flips = 0, prev = 0;
    for (let i = 0; i < 120; i++) {
      a.update(0.025, { x: 0, z: 0, heading: 0, moving: true, running });
      const s = Math.sign(a.parts.armL.rotation.x);
      if (i > 5 && s !== prev && prev !== 0) flips++;
      prev = s;
    }
    return flips;
  };
  assert.ok(cycles(true) > cycles(false) * 1.3, 'more arm swings per second while running');
});

test('arms and legs swing in opposition while moving, and settle when stopped', () => {
  const a = SA.render.createAvatar(THREE);
  const p = a.parts;
  let max = 0, bob = 0;
  for (let i = 0; i < 60; i++) {
    a.update(0.05, { x: 0, z: 0, heading: 0, moving: true });
    max = Math.max(max, Math.abs(p.armL.rotation.x));
    bob = Math.max(bob, a.group.children[0].position.y);
    assert.ok(Math.abs(p.armL.rotation.x + p.armR.rotation.x) < 1e-9, 'arms opposite');
    assert.ok(Math.abs(p.armL.rotation.x + p.legL.rotation.x) < 1e-9, 'arm opposes same-side leg');
  }
  assert.ok(max > 0.3, 'arms swing: ' + max);
  assert.ok(bob > 0.01, 'body bobs: ' + bob);
  for (let i = 0; i < 100; i++) a.update(0.05, { x: 0, z: 0, heading: 0, moving: false });
  assert.ok(Math.abs(p.armL.rotation.x) < 1e-3 && a.group.children[0].position.y < 1e-3);
  a.update(1e9, { x: 0, z: 0, heading: 0, moving: true });   // a stalled tab must not blow up
  assert.ok(Number.isFinite(p.armL.rotation.x));
});

test('the kid has a face, hair, hands, shoes and a backpack (AS-0138)', () => {
  const a = SA.render.createAvatar(THREE);
  const body = a.group.children[0];
  const colours = new Set(body.children.filter((c) => c.material).map((c) => c.material.color));
  for (const c of [0x222222 /* eyes */, 0x5a3a22 /* hair + brows */, 0x6a3028 /* smile */, 0x3fa56b /* backpack */]) assert.ok(colours.has(c), c.toString(16));
  assert.ok(a.parts.eyes[0].position.z > 0.2 && a.parts.eyes[0].position.x < 0 && a.parts.eyes[1].position.x > 0, 'eyes on the front of the head');
  assert.ok(a.parts.hands.every((h) => h.position.y < -0.35 && h.position.y > -0.5), 'hands at the end of the arm');
  assert.ok(a.parts.armR.children.includes(a.parts.hands[1]), 'hand rides on the swinging arm');
  assert.ok(a.parts.hands.every((h) => h.scale.x < 0.07), 'small hands');
  assert.ok(a.parts.shoes.every((s) => s.scale.z > s.scale.y), 'shoes are longer than tall');
  assert.ok(body.children.some((c) => c.position.z < -0.15 && c.scale.x > 0.12 && c.geometry.r > 0), 'a rounded backpack behind the shoulders');
});

// AS-0593: the kid is a friendly living thing: no clown cheeks, no red nose or lips, no ruff or shoulder balls, no boxes.
test('the default kid has no cheeks, red nose or lips, ruff, shoulder balls or diamond, and no boxes (AS-0593)', () => {
  made.box = made.cylinder = made.torus = 0;
  const a = SA.render.createAvatar(THREE);
  assert.equal(made.box, 0, 'no BoxGeometry for the default kid');
  assert.ok(made.cylinder > 0 && made.torus === 1, 'round limbs and a one-arc smile');
  const body = a.group.children[0], all = [];
  (function walk(n) { if (n.visible !== false) { all.push(n); n.children.forEach(walk); } })(body);
  const colours = all.filter((n) => n.material).map((n) => n.material.color);
  for (const bad of [0xf29a9a /* cheeks */, 0xe8a98a /* pink nose */, 0xb4423a /* red lips */, 0xffd447 /* diamond */]) assert.ok(!colours.includes(bad), bad.toString(16) + ' is gone');
  assert.ok(!all.some((n) => n.geometry && n.geometry.r === 1 && n.material.color === 0xffffff && n.position.y > 1.05 && n.position.y < 1.15), 'no white ruff at the neck');
  const nose = all.find((n) => n.geometry && n.position.z > 0.24 && Math.abs(n.position.x) < 1e-9 && n.position.y > 1.28 && n.position.y < 1.33);
  assert.equal(nose.material.color, 0xf2c9a0, 'the nose is the skin colour');
  assert.ok(a.parts.armL.children.filter((c) => c.material).every((c) => c.material.color === 0xf2c9a0), 'the bare arm has no shoulder ball of shirt colour');
  assert.ok(!/BoxGeometry/.test(fs.readFileSync(new URL('../game/render/avatar.js', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')), 'avatar.js never builds a box');
});

test('the avatar keeps its old height and its soles touch the ground', () => {
  const a = SA.render.createAvatar(THREE);
  let top = 0, bottom = 1;
  const walk = (n, y0) => {
    for (const c of n.children) {
      const y = y0 + c.position.y;
      if (c.geometry) {
        const h = c.geometry.h !== undefined ? c.geometry.h * c.scale.y / 2 : (c.geometry.r || 1) * c.scale.y;
        top = Math.max(top, y + h); bottom = Math.min(bottom, y - h);
      }
      walk(c, y);
    }
  };
  walk(a.group.children[0], 0);
  assert.ok(top > 1.55 && top < 1.7, 'head top ' + top);
  assert.ok(bottom > -0.03 && bottom < 0.05, 'soles near y=0: ' + bottom);
});

test('climbing and hopping poses still read: arms reach up, body leans, squash on takeoff', () => {
  const a = SA.render.createAvatar(THREE);
  for (let i = 0; i < 60; i++) a.update(0.05, { x: 0, z: 0, heading: 0, moving: false, climb: 'up' });
  assert.ok(a.parts.armL.rotation.x < -1.4 && a.parts.armR.rotation.x < -1.4, 'both arms reach up (they alternate)');
  assert.ok(a.parts.body.rotation.x > 0.2, 'leans into the trunk');
  const b = SA.render.createAvatar(THREE);
  b.update(0.016, { x: 0, z: 0, heading: 0, moving: false, lift: 0 });
  b.update(0.016, { x: 0, z: 0, heading: 0, moving: false, lift: 0.1 });
  assert.ok(b.parts.body.scale.y !== 1 && b.group.position.y === 0.1, 'airborne: lifted and squashed');
});

test('running leans the body forward; walking does not', () => {
  const lean = (running) => {
    const a = SA.render.createAvatar(THREE);
    for (let i = 0; i < 40; i++) a.update(0.05, { x: 0, z: 0, heading: 0, moving: true, running });
    return a.parts.body.rotation.x;
  };
  assert.ok(lean(true) > 0.08 && lean(false) === 0);
});

// AS-0430: the kid's skin, hair, shirt, shorts and shoes come from the saved avatar object, and setLook repaints it.
const LOOKS = ['game/sa.js', 'game/data-registry.js', 'game/data/vocab.js', 'game/data/avatar-options.js', 'game/avatar.js', 'game/render/avatar.js'];
const colorsOf = (a) => {
  const seen = new Set();
  (function walk(n) { if (n.material) seen.add(n.material.color); n.children.forEach(walk); })(a.group);
  return seen;
};

test('createAvatar paints skin, hair, shirt, shorts and shoes from the avatar object', () => {
  const S = loadGame(LOOKS);
  const look = S.avatar.apply(S.avatar.apply(S.avatar.apply(S.avatar.defaults(), 'skin', 'piel6'), 'hairColor', 'hairrubio'), 'topColor', 'topverde');
  const used = colorsOf(S.render.createAvatar(THREE, look));
  for (const hex of [0x5a3422, 0xe0b84a, 0x3fa56b, 0x3a5fa8, 0xf5f0e6]) assert.ok(used.has(hex), hex.toString(16));
  assert.equal(used.has(0xf2c9a0), false, 'the default skin is not used');
  assert.equal(used.has(0xe8553d), false, 'the default shirt is not used');
});

test('with no avatar given the kid keeps its classic colours (with or without the avatar module)', () => {
  for (const files of [LOOKS, ['game/sa.js', 'game/render/avatar.js']]) {
    const used = colorsOf(loadGame(files).render.createAvatar(THREE));
    for (const hex of [0xf2c9a0, 0x5a3a22, 0x3a5fa8, 0xf5f0e6]) assert.ok(used.has(hex), hex.toString(16));   // (the shirt itself comes from avatar-styles.js)
  }
});

test('setLook recolours the same model without rebuilding it', () => {
  const S = loadGame(LOOKS);
  const a = S.render.createAvatar(THREE);
  const kids = a.group.children.length;
  a.setLook(S.avatar.apply(S.avatar.defaults(), 'skin', 'piel1'));
  const used = colorsOf(a);
  assert.ok(used.has(0xfbe0c8) && !used.has(0xf2c9a0));
  assert.equal(a.group.children.length, kids);
});

test('setLook with a real THREE colour calls color.set on the painted materials', () => {
  const S = loadGame(LOOKS);
  const sets = [];
  const T = { ...THREE, MeshLambertMaterial: function (o) { return { color: { v: o.color, set(h) { sets.push(h); this.v = h; } } }; } };
  const a = S.render.createAvatar(T);
  a.setLook(S.avatar.apply(S.avatar.defaults(), 'hairColor', 'hairazul'));
  assert.ok(sets.includes(0x3a6fd8));
});

// AS-0432: hair, top, bottom, shoe and accessory styles and the boy/girl build, all from the data.
const STYLED = LOOKS.slice(0, -1).concat(['game/render/avatar-styles.js', 'game/render/avatar.js']);
const sig = (a) => {   // what is drawn: every visible mesh's shape, place and colour (hidden groups and their children skipped)
  const out = [];
  (function walk(n, x, y, z, sx, sy, sz) {
    if (n.visible === false) return;
    if (n.geometry) out.push([JSON.stringify(n.geometry), +(x + n.position.x * sx).toFixed(3), +(y + n.position.y * sy).toFixed(3), +(z + n.position.z * sz).toFixed(3), n.material.color].join(','));
    n.children.forEach((c) => walk(c, x + n.position.x * sx, y + n.position.y * sy, z + n.position.z * sz, sx * n.scale.x, sy * n.scale.y, sz * n.scale.z));
  })(a.group, 0, 0, 0, 1, 1, 1);
  return out.sort().join('|');
};
const topOf = (a) => {
  let top = 0;
  (function walk(n, y0) { for (const c of n.children) { const y = y0 + c.position.y; if (c.geometry && c.visible !== false) top = Math.max(top, y + (c.geometry.h !== undefined ? c.geometry.h * c.scale.y / 2 : (c.geometry.r || 1) * c.scale.y)); walk(c, y); } })(a.group, 0);
  return top;
};

test('every hair, top, bottom, shoe and accessory option in the data has a model part and visibly changes the avatar', () => {
  const S = loadGame(STYLED);
  const known = S.render.createAvatarStyles.OPTIONS;
  for (const [cat, slot] of [['hairStyle', 'hair'], ['topStyle', 'top'], ['bottomStyle', 'bottom'], ['accessory', 'accessory']]) {
    const sigs = new Set();
    for (const o of S.avatar.options(cat)) {
      const look = S.avatar.apply(S.avatar.defaults(), cat, o.id);
      assert.ok(known[slot].includes(S.avatar.style(look)[slot]), `${o.id} has a builder`);
      const a = S.render.createAvatar(THREE, look);
      sigs.add(sig(a));
      a.setLook(S.avatar.apply(S.avatar.defaults(), cat, S.avatar.options(cat).find((x) => x.id !== o.id).id)); a.setLook(look);   // away and back
      assert.equal(sig(a), sig(S.render.createAvatar(THREE, look)), `${o.id} swaps cleanly`);
    }
    assert.equal(sigs.size, S.avatar.options(cat).length, `${cat}: every option looks different`);
  }
  const shoes = new Set(S.avatar.options('shoes').map((o) => sig(S.render.createAvatar(THREE, S.avatar.apply(S.avatar.defaults(), 'shoes', o.id)))));
  assert.equal(shoes.size, S.avatar.options('shoes').length, 'shoe colour and shape both show');
  assert.ok(S.avatar.options('shoes').every((o) => known.shoes.includes(o.shape)));
  assert.ok(S.avatar.options('gender').every((o) => known.gender.includes(o.id)));
});

test('the default look keeps the classic height; a hat is taller; a girl is built slimmer than a boy', () => {
  const S = loadGame(STYLED);
  const base = S.render.createAvatar(THREE), hat = S.render.createAvatar(THREE, S.avatar.apply(S.avatar.defaults(), 'accessory', 'sombrero'));
  assert.ok(topOf(base) > 1.55 && topOf(base) < 1.7, 'head top ' + topOf(base));
  assert.ok(topOf(hat) > topOf(base) + 0.05);
  const girl = S.render.createAvatar(THREE, S.avatar.apply(S.avatar.defaults(), 'gender', 'girl'));
  assert.ok(girl.parts.armR.position.x < base.parts.armR.position.x, 'narrower shoulders');
  assert.ok(girl.group.children[0].children.find((c) => c.scale.x < 1 && c.scale.x > 0.5), 'a slimmer torso');
  assert.notEqual(sig(girl), sig(base));
  girl.setLook(S.avatar.defaults());
  assert.equal(sig(girl), sig(base), 'back to a boy: identical to the original');
});

test('a skirt hides the shorts and shows thighs; boots add a shaft; a hoodie adds long sleeves', () => {
  const S = loadGame(STYLED);
  const make = (cat, id) => S.render.createAvatar(THREE, S.avatar.apply(S.avatar.defaults(), cat, id));
  const skirt = make('bottomStyle', 'skirt'), shorts = make('bottomStyle', 'shorts');
  const shaft = (leg) => leg.children.some((g) => g.children.some((m) => m.geometry && m.geometry.h === 0.2 && m.geometry.rt === 0.075) && g.visible !== false);
  assert.equal(skirt.parts.legL.children[0].visible, false);
  assert.notEqual(shorts.parts.legL.children[0].visible, false);
  assert.ok(skirt.parts.legL.children.some((g) => g.children.some((m) => m.geometry && m.geometry.h === 0.2 && m.geometry.rt === 0.065) && g.visible !== false), 'bare thigh');
  assert.ok(shaft(make('shoes', 'botasnegras').parts.legL), 'boot shaft');
  assert.ok(!shaft(make('shoes', 'zaprojas').parts.legL), 'a sneaker has no shaft');
  const sleeve = (a) => a.parts.armL.children.some((g) => g.children.some((m) => m.geometry && m.geometry.h === 0.26) && g.visible !== false);
  assert.ok(sleeve(make('topStyle', 'sudadera')), 'long sleeve');
  assert.ok(!sleeve(shorts));
});

test('a new hair colour paints the new hair style', () => {
  const S = loadGame(STYLED);
  const a = S.render.createAvatar(THREE);
  a.setLook(S.avatar.apply(S.avatar.apply(S.avatar.defaults(), 'hairStyle', 'curly'), 'hairColor', 'hairazul'));
  assert.ok(sig(a).includes(',' + 0x3a6fd8), 'blue curls');
  assert.ok(!sig(a).includes(',' + 0x5a3a22), 'no leftover brown');
});

// AS-0594: every hair style and the girl's lashes are rounded: no BoxGeometry, nothing floating, nothing through the face.
test('no hair style, and not the girl build, creates a BoxGeometry (AS-0594)', () => {
  const S = loadGame(STYLED);
  for (const gender of ['boy', 'girl']) {
    for (const o of S.avatar.options('hairStyle')) {
      made.box = 0;
      const look = S.avatar.apply(S.avatar.apply(S.avatar.defaults(), 'gender', gender), 'hairStyle', o.id);
      const a = S.render.createAvatar(THREE, look);
      assert.equal(made.box, 0, `${gender} ${o.id}: no BoxGeometry`);
      a.setLook(S.avatar.apply(look, 'accessory', 'sombrero'));
      assert.equal(made.box, 0, `${gender} ${o.id} + sombrero: no BoxGeometry`);
    }
  }
});

test('hair meshes sit on the head: a sculpted cap round it, and nothing in the eyes, brows or ears (AS-0594)', () => {
  const S = loadGame(STYLED);
  for (const o of S.avatar.options('hairStyle')) {
    const a = S.render.createAvatar(THREE, S.avatar.apply(S.avatar.defaults(), 'hairStyle', o.id));
    const group = a.group.children[0].children.find((g) => g.children.length >= 2 && g.children.every((m) => m.material && m.material.color === 0x5a3a22 || m.material && m.material.color === 0xf08bb0));
    assert.ok(group, `${o.id}: a hair group in the hair colour`);
    const cap = group.children.filter((m) => m.geometry.r === 1 && m.scale.x === m.scale.y && m.scale.x > 0.26 && m.position.y === 1.35);
    assert.ok(cap.length === 2 && cap.every((m) => m.scale.x < 0.3), `${o.id}: a cap just larger than the head`);
    assert.ok(!group.children.some((m) => Math.abs(m.position.x) < 0.15 && m.position.y > 1.36 && m.position.y < 1.47 && m.position.z > 0.2), `${o.id}: clear of the eyes and brows`);
    assert.ok(!group.children.some((m) => Math.abs(m.position.x) > 0.2 && Math.abs(m.position.x) < 0.32 && Math.abs(m.position.z) < 0.04 && m.position.y > 1.28 && m.position.y < 1.42), `${o.id}: clear of the ears`);
    assert.ok(group.children.every((m) => m.position.y > 0.85 && m.position.y < 1.65), `${o.id}: all on the head, none floating`);
  }
});

test('short, buzz and long hair end in a scalloped nape, not one level line (AS-0596)', () => {
  const S = loadGame(STYLED);
  for (const id of ['short', 'buzz', 'long']) {
    const a = S.render.createAvatar(THREE, S.avatar.apply(S.avatar.defaults(), 'hairStyle', id));
    const group = a.group.children[0].children.find((g) => g.children.length >= 2 && g.children.every((m) => m.material && (m.material.color === 0x5a3a22 || m.material.color === 0xf08bb0)));
    const back = group.children.filter((m) => m.geometry.r === 1 && m.position.z < -0.15 && m.position.y < 1.3);   // the rounded pieces at the back of the head, below the cap's rim
    const bottoms = new Set(back.map((m) => Math.round((m.position.y - m.scale.y) * 100)));
    assert.ok(back.length >= 3 && bottoms.size >= 2, `${id}: several rounded pieces ending at different heights at the nape`);
    assert.ok(group.children.filter((m) => m.geometry.r === 1).every((m) => m.position.y - m.scale.y > 0.85), `${id}: still above the waist`);
    const edge = { short: 1.2715, buzz: 1.276 }[id];   // the cap's back edge: 1.35 + R cos(nape)
    if (edge) assert.ok(back.every((m) => m.position.y + m.scale.y >= edge), `${id}: every nape tuft reaches up to the cap's edge (no bare band)`);
  }
});

test('the side nape tufts are turned to lie along the head\'s curve, the centre one is not (AS-0614)', () => {
  const S = loadGame(STYLED);
  for (const id of ['short', 'buzz']) {
    const a = S.render.createAvatar(THREE, S.avatar.apply(S.avatar.defaults(), 'hairStyle', id));
    const group = a.group.children[0].children.find((g) => g.children.length >= 2 && g.children.every((m) => m.material && (m.material.color === 0x5a3a22 || m.material.color === 0xf08bb0)));
    const tufts = group.children.filter((m) => m.geometry.r === 1 && m.position.z < -0.15 && m.position.y < 1.3);
    assert.ok(tufts.length >= 3, `${id}: three nape tufts`);
    for (const t of tufts) {
      const turn = t.rotation.y || 0;
      if (Math.abs(t.position.x) < 0.01) assert.equal(turn, 0, `${id}: the centre tuft faces straight back`);
      else assert.ok(turn * t.position.x < 0 && Math.abs(turn) < 0.6, `${id}: a side tuft turns toward the back (not away from it)`);
    }
  }
});

test('the girl\'s lashes are thin round tubes at the outer eye corners (AS-0594)', () => {
  const S = loadGame(STYLED);
  const girl = S.render.createAvatar(THREE, S.avatar.apply(S.avatar.defaults(), 'gender', 'girl'));
  const lashes = girl.group.children[0].children.flatMap((g) => g.children).filter((m) => m.material && m.material.color === 0x222222 && m.geometry.rt === 0.003);
  assert.equal(lashes.length, 4);
  assert.ok(lashes.every((m) => m.geometry.rb < 0.01 && Math.abs(m.position.x) > 0.13 && m.position.z > 0.2), 'tapered, at the outer corners, on the face');
});
