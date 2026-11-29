// AS-0330: the mission-end grace period: the Mission 4 party scene lingers about 4 s after the photo completes the mission, then clears. Pure logic in node:vm.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';
import { seededRng } from './helpers/rng.js';

const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js', 'game/data/vocab.js',
  'game/data/foods.js', 'game/data/items.js', 'game/data/badges.js', 'game/save.js', 'game/map.js', 'game/station.js', 'game/npc.js', 'game/inventory.js',
  'game/photo.js', 'game/album.js', 'game/badges.js', 'game/badges-board.js', 'game/rescue-log.js', 'game/data/step-kinds.js', 'game/mission-run.js',
  'game/data/missions.js', 'game/missions.js', 'game/focus.js', 'game/mission-pill.js', 'game/carry.js', 'game/follow-unstick.js', 'game/follow.js', 'game/mission-bananas.js',
  'game/mission-grace.js', 'game/mission-friends.js', 'game/party-melody.js', 'game/mission-party.js', 'game/mission-runtime.js'];
const DT = 1 / 30;

test('grace helper: active during the window, cleared after it, reset by a new mission', () => {
  const SA = loadGame(FILES);
  assert.equal(SA.missionGrace.SECONDS, 4);
  const g = SA.missionGrace.create();
  assert.equal(g.active(), false, 'nothing before it starts');
  assert.equal(g.tick(1), false);
  g.start();
  assert.equal(g.active(), true);
  assert.equal(g.tick(3.9), true, 'still lingering just before 4 s');
  assert.equal(g.tick(0.2), false, 'cleared after 4 s');
  assert.equal(g.active(), false);
  g.start();
  g.tick(1);
  g.reset();
  assert.equal(g.active(), false, 'a new mission begins: closed at once');
  g.start();
  g.tick(-5); g.tick(NaN);
  assert.equal(g.left(), 4, 'a bad dt never changes the window');
  const short = SA.missionGrace.create(1.5);
  short.start();
  assert.equal(short.tick(1.4), true);
  assert.equal(short.tick(0.2), false);
  assert.equal(SA.missionGrace.create(-1).left(), 0);
});

function setup() {
  const SA = loadGame(FILES);
  SA.save.reset();
  const photos = [];
  const missions = SA.missions.create({ rng: seededRng(37), track: () => {} });
  let rt = null;
  const friends = SA.missionFriends.create({ missions, audio: { say: () => {} }, track: () => {}, report: (e) => rt.report(e), later: (fn) => fn() });
  rt = SA.missionRuntime.create({ missions, thing: friends, spawn: null, celebrate: () => {}, track: () => {} });
  const party = SA.missionParty.create({ missions, friends, runtime: rt, audio: { say: () => {}, sfx: () => {}, melody: () => {} }, later: (fn) => fn(),
    photo: { record: (id) => photos.push(id) }, rescueLog: SA.rescueLog.create({ track: () => {} }), track: () => {} });
  SA.map.isWater = () => false;
  return { SA, missions, friends, rt, party };
}

// Mission 4 played up to its photo step (the friends invited, the party step reported done).
function atPhoto(ctx) {
  for (const id of ['mama', 'huevo', 'rio']) { assert.equal(ctx.missions.start(id).ok, true); ctx.missions.complete(); }
  assert.equal(ctx.missions.start('fiesta').ok, true);
  for (let i = 0; i < 3; i++) ctx.rt.report({ type: 'collected', item: 'platano' });
  ctx.rt.report({ type: 'talked', who: 'scientist' });
  ctx.friends.sync();
  ctx.SA.map.isWater = () => false;
  const { friends, tree } = ctx.friends.current();
  friends.forEach((f) => ctx.rt.report({ type: 'invited', animal: f.id }));
  ctx.rt.report({ type: 'arrived', place: tree.id });
  ctx.rt.report({ type: 'partied', place: tree.id });
  assert.equal(ctx.missions.active().stepData.kind, 'photo');
  assert.ok(ctx.SA.inventory.equip('camara'));
  return tree;
}

function frames(ctx, seconds, player = { x: 0, z: 0, heading: 0, lift: 0 }) {
  let views = null;
  for (let t = 0; t < seconds; t += DT) { ctx.party.tick(DT); views = ctx.friends.step(DT, player, []); }
  return views;
}

test('mission 4 finale: the party pieces stay about 4 s after the photo completes the mission, then are removed', () => {
  const ctx = setup(), tree = atPhoto(ctx);
  frames(ctx, 1);
  const key = ctx.friends.current().key;
  assert.equal(ctx.friends.lingering(), false, 'no grace while the mission runs');
  assert.equal(ctx.party.snap({ x: tree.x - 2, z: tree.z }).status, 'complete');
  assert.equal(ctx.missions.active(), null, 'the mission is over');
  assert.equal(ctx.friends.lingering(), true);
  const far = { x: tree.x - 40, z: tree.z, heading: 0, lift: 0 };      // the player walks away: nothing blocks them
  let views = frames(ctx, 3, far);
  assert.equal(ctx.friends.current().key, key, 'the tree and friends are still there');
  assert.ok(views && views.length === 2 && views.every((v) => v.dancing), 'still dancing');
  assert.ok(ctx.party.view() && ctx.party.view().phase === 'photo', 'confetti and balloons are still drawn');
  assert.equal(ctx.party.snap(far).status, 'none', 'no second photo during the grace');
  frames(ctx, 1.5, far);
  assert.equal(ctx.friends.current(), null, 'cleared after the grace period');
  assert.equal(ctx.party.view(), null);
  assert.equal(ctx.friends.lingering(), false);
});

test('a new mission beginning cuts the lingering party short; other missions clean up at once', () => {
  const ctx = setup(), tree = atPhoto(ctx);
  frames(ctx, 1);
  assert.equal(ctx.party.snap({ x: tree.x - 2, z: tree.z }).status, 'complete');
  frames(ctx, 1);
  assert.ok(ctx.friends.current());
  assert.equal(ctx.missions.start('doctor').ok, true);
  frames(ctx, DT);
  assert.equal(ctx.friends.current(), null, 'the party pieces are gone as soon as another mission begins');
  assert.equal(ctx.friends.lingering(), false);
  assert.equal(ctx.party.view(), null);
  // another mission ending (no finale) never lingers
  ctx.missions.complete();
  frames(ctx, DT);
  assert.equal(ctx.friends.current(), null);
  assert.equal(ctx.friends.linger(), undefined, 'nothing to linger without a party scene');
  assert.equal(ctx.friends.lingering(), false);
});
