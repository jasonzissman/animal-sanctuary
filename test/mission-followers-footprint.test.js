// AS-0747 (follow-up of AS-0725): the mission baby and the party friends get f.fp = SA.footprint.of(row), so SA.follow keeps
// their whole body (head, neck, tail) out of SA.solids. Pure logic in node:vm.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';
import { seededRng } from './helpers/rng.js';

const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js', 'game/data/vocab.js',
  'game/data/foods.js', 'game/data/items.js', 'game/save.js', 'game/map.js', 'game/peaks.js', 'game/station.js', 'game/npc.js', 'game/player.js',
  'game/inventory.js', 'game/photo.js', 'game/data/step-kinds.js', 'game/mission-run.js', 'game/data/missions.js', 'game/missions.js', 'game/focus.js',
  'game/mission-pill.js', 'game/mission-spawn.js', 'game/carry.js', 'game/animal-plan.js', 'game/solids.js', 'game/footprint.js',
  'game/follow-unstick.js', 'game/follow.js', 'game/heel.js', 'game/mission-bananas.js', 'game/mission-friends.js', 'game/mission-runtime.js',
  'game/mission-baby.js'];
const DT = 1 / 30;
const at = (p) => ({ x: p.x, z: p.z, heading: 0, lift: 0 });
const animalRow = (SA, id) => SA.data.get('animals', id);

function sameFootprint(SA, fp, id) {
  assert.ok(fp && fp.offs && fp.r > 0, `${id} follower has a footprint`);
  assert.deepEqual(JSON.parse(JSON.stringify(fp)), JSON.parse(JSON.stringify(SA.footprint.of(animalRow(SA, id)))), `${id} footprint is SA.footprint.of(row)`);
}

// A tree trunk in the follower's way: the circle in SA.solids and the legacy [x, z, r] walk entry.
function trunkAt(SA, x, z, r = 0.6) {
  SA.solids.build({ entries: [{ kind: 'tree', shape: 'circle', x, z, r }] });
  return [[x, z, r]];
}

test('baby follower: f.fp is SA.footprint.of(baby row); SA.follow uses it and keeps the body out of SA.solids', () => {
  const SA = loadGame(FILES);
  SA.save.reset();
  const missions = SA.missions.create({ rng: () => 0.37, track: () => {} });
  const spawn = SA.missionSpawn.create({ missions });
  missions.start('mama');
  const cur = spawn.sync({ solids: [] });
  missions.advance();                                   // the find step is done: the baby follows now
  const made = [], real = SA.follow;
  const spy = { ...real, create: (o) => { const f = real.create(o); made.push(f); return f; }, stepAll: (...a) => real.stepAll(...a) };
  const placed = { ...cur, baby: { ...cur.baby, x: 0, z: 0, rotY: 0 } };
  const baby = SA.missionBaby.create({ missions, spawn: { current: () => placed, waiting: () => false, sync: spawn.sync }, runtime: {}, follow: spy, track: () => {} });
  const walk = trunkAt(SA, 1.0, 3, 0.6);
  const player = { x: 0, z: -3, heading: 0, lift: 0 };
  let used = 0, worst = 0;
  const stepAll = real.stepAll;
  spy.stepAll = (fs, lead, solids, dt) => { used += fs.filter((f) => f.fp).length; return stepAll(fs, lead, solids, dt); };
  for (let t = 0; t < 9; t += DT) {
    player.z += 2 * DT;
    baby.update(DT, player, walk);
    const f = made[0];
    if (f && !f.hop && !f.ghost) worst = Math.max(worst, SA.footprint.depth(f.fp, f.x, f.z, f.heading));
  }
  assert.equal(made.length, 1);
  sameFootprint(SA, made[0].fp, cur.baby.id);
  assert.ok(used > 0, 'SA.follow stepped a follower that carries its footprint');
  assert.equal(worst, 0, `the baby's body overlapped SA.solids by ${worst}`);
});

test('baby follower without SA.footprint loaded keeps the old round-body behaviour (fp null, no error)', () => {
  const SA = loadGame(FILES.filter((f) => f !== 'game/footprint.js'));
  SA.save.reset();
  const missions = SA.missions.create({ rng: () => 0.37, track: () => {} });
  const spawn = SA.missionSpawn.create({ missions });
  missions.start('mama');
  const cur = spawn.sync({ solids: [] });
  missions.advance();
  const baby = SA.missionBaby.create({ missions, spawn: { current: () => cur, waiting: () => false }, runtime: {}, track: () => {} });
  baby.update(DT, { x: cur.baby.x + 1, z: cur.baby.z, heading: 0, lift: 0 }, []);
  assert.equal(baby.view().following, true);
});

test('party friends: every invited follower gets f.fp = SA.footprint.of(row) and SA.follow keeps their bodies out of SA.solids', () => {
  const SA = loadGame(FILES);
  SA.save.reset();
  const tracked = [];
  const missions = SA.missions.create({ rng: seededRng(37), track: (t, f) => tracked.push([t, f]) });
  let rt = null;
  const friends = SA.missionFriends.create({ missions, audio: { say: () => {} }, track: () => {}, report: (e) => rt.report(e), later: (fn) => fn() });
  rt = SA.missionRuntime.create({ missions, thing: friends, spawn: null, celebrate: () => {}, track: () => {} });
  for (const id of ['mama', 'huevo', 'rio']) { assert.equal(missions.start(id).ok, true); missions.complete(); }
  assert.equal(missions.start('fiesta').ok, true);
  for (let i = 0; i < 3; i++) rt.report({ type: 'collected', item: 'platano' });
  assert.equal(rt.report({ type: 'talked', who: 'scientist' }).status, 'step');
  friends.sync();
  SA.map.isWater = () => false;
  const [a, b] = friends.current().friends;
  friends.update(at(a)); friends.update(at(b));
  const p = { x: a.x, z: a.z, heading: Math.PI / 2, lift: 0 };
  const walk = trunkAt(SA, p.x + 6, p.z + 0.4, 0.6);
  let worst = 0;
  for (let i = 0; i < 300; i++) {
    p.x += 3 * DT;
    friends.step(DT, p, walk);
    for (const fr of friends.current().friends) if (fr.f && !fr.f.hop && !fr.f.ghost) worst = Math.max(worst, SA.footprint.depth(fr.f.fp, fr.f.x, fr.f.z, fr.f.heading));
  }
  const fol = friends.current().friends;
  assert.equal(fol.length, 2);
  for (const fr of fol) { assert.ok(fr.f, `${fr.id} follows`); sameFootprint(SA, fr.f.fp, fr.id); }
  assert.equal(worst, 0, `a friend's body overlapped SA.solids by ${worst}`);
});
