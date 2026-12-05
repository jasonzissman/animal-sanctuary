import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

// AS-0709: placed habitat props (trees, rocks) are real photo-occluder volumes at the height their data declares, not ground circles.
const SA = loadGame(['game/sa.js', 'game/data-registry.js', 'game/data/biomes.js', 'game/data/vocab.js', 'game/data/props.js', 'game/photo.js', 'game/photo-frame.js', 'game/photo-occluders.js']);

const base = { icon: '🪨', name: { es: 'la piedra', en: 'stone' }, cost: 1, builder: 'rock', biomes: ['bosque'], where: 'land', radius: 1, solid: true };
const reg = (id, extra) => SA.data.register('props', [{ ...base, id, ...extra }]);

test('the shipped solid props declare an occluder and the soft ones do not', () => {
  SA.data.all('props').forEach((p) => {
    if (p.solid) assert.ok(p.occluder && ['tree', 'rock', 'canopy', 'none'].includes(p.occluder.kind), p.id);
    else assert.equal(p.occluder, undefined, p.id);
  });
  assert.equal(SA.data.get('props', 'arbol').occluder.kind, 'tree');
  assert.equal(SA.data.get('props', 'charca').occluder.kind, 'none');
});

test('validation rejects a missing or bad occluder', () => {
  assert.throws(() => reg('sinoccluder', {}), /occluder/);
  assert.throws(() => reg('malakind', { occluder: { kind: 'wall', height: 1 } }), /occluder\.kind/);
  assert.throws(() => reg('sinaltura', { occluder: { kind: 'rock' } }), /occluder\.height/);
  assert.throws(() => reg('muyalta', { occluder: { kind: 'tree', height: 40 } }), /occluder\.height/);
  assert.throws(() => reg('negativa', { occluder: { kind: 'rock', height: -1 } }), /occluder\.height/);
  assert.throws(() => reg('planaalta', { occluder: { kind: 'none', height: 1 } }), /occluder\.height/);
  assert.throws(() => reg('blandaoc', { solid: false, occluder: { kind: 'rock', height: 1 } }), /occluder/);
  assert.doesNotThrow(() => reg('piedrabaja', { occluder: { kind: 'rock', height: 0.4 } }));
  assert.doesNotThrow(() => reg('piedraalta', { occluder: { kind: 'rock', height: 2.5 } }));
  assert.doesNotThrow(() => reg('blandasin', { solid: false }));
});

const look = (from, to) => {
  const d = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z }, l = Math.hypot(d.x, d.y, d.z);
  return { position: from, forward: { x: d.x / l, y: d.y / l, z: d.z / l }, fov: 60, aspect: 16 / 9, player: from };
};
const counted = (cam, an, vols) => SA.photo.subjects(cam, an, vols).filter((s) => s.inRange).length === 1;

test('a placed tree hides an animal behind it at standing height; a low rock does not', () => {
  const an = [{ id: 'zorro', size: 'mediano', position: { x: 0, y: 1.2, z: 5 } }];
  const cam = look({ x: 0, y: 1.2, z: 0 }, an[0].position);   // eye level, animal at eye level
  const at = (prop, z) => SA.photoOccluders.build({ props: [{ prop, x: 0, z }] });
  assert.equal(counted(cam, an, []), true, 'clear line counts');
  assert.equal(counted(cam, an, at('arbol', 2.5)), false, 'the tree trunk is in the way');
  assert.equal(counted(cam, an, at('arbol', 9)), true, 'a tree elsewhere does not block');
  assert.equal(counted(cam, an, at('piedrabaja', 2.5)), true, 'a 0.4 m rock is below the animal\'s centre: not blocking');
  assert.equal(counted(cam, an, at('piedraalta', 2.5)), false, 'a tall rock blocks');
  assert.equal(counted(cam, an, at('charca', 2.5)), true, 'a flat pond hides nothing');
  assert.equal(counted(cam, an, at('flores', 2.5)), true, 'a soft prop hides nothing');
});

test('a placed tree is a real volume: its crown blocks a high line the ground circle would not, and a canopy slab leaves the pole open', () => {
  const v = SA.photoOccluders.build({ props: [{ prop: 'arbol', x: 0, z: 0, y: 1 }] });
  assert.equal(v.length, 2);
  const crown = v.find((o) => o.radius);
  assert.ok(Math.abs(crown.centre.y + crown.radius - (1 + 4.5)) < 1e-9, 'the crown tops out at ground + data height');
  const umb = SA.photoOccluders.build({ props: [{ prop: 'sombrilla', x: 0, z: 0 }] });
  assert.equal(umb.length, 1);
  assert.ok(Math.abs(umb[0].centre.y + umb[0].half.y - 2.65) < 1e-9 && umb[0].half.y < 0.31, 'a thin slab at the top');
});

test('junk records are skipped and the ground height lifts a prop', () => {
  assert.equal(SA.photoOccluders.build({ props: [null, { prop: 'nope', x: 0, z: 0 }, { prop: 'arbol', x: 'a', z: 0 }, { x: 1, z: 1 }, 5] }).length, 0);
  assert.equal(SA.photoOccluders.build({ props: 'x' }).length, 0);
  const v = SA.photoOccluders.build({ props: [{ prop: 'piedraalta', x: 0, z: 0 }], ground: () => 3 });
  assert.ok(Math.abs(v[0].centre.y - v[0].half.y - 3) < 1e-9);
});
