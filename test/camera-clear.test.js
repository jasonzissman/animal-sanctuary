import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const FILES = ['game/sa.js', 'game/data-registry.js', 'game/map.js', 'game/station.js', 'game/camera.js', 'game/camera-clear.js',
  'game/home-cue.js', 'game/compass.js'];
const load = () => loadGame(FILES);
const P = { x: 0, z: 0 };

test('viewCover: open ground covers nothing; a trunk beside the camera covers a lot', () => {
  const C = load().camera;
  assert.equal(C.viewCover({ x: 0, z: 6 }, P, P, [], []), 0);
  assert.equal(C.viewCover({ x: 0, z: 6 }, P, P, [[0, 30, 1]], []), 0, 'beyond the avatar: not between');
  const big = C.viewCover({ x: 0, z: 6 }, P, P, [[1.2, 3.5, 1.4]], []);
  assert.ok(big > 0.3, 'a fat trunk 2.5 m ahead of the camera, a little to the side: ' + big);
  assert.ok(C.viewCover({ x: 0, z: 6 }, P, P, [[1, 0.5, 0.6]], []) === 0, 'a tree the avatar hugs is skipped');
  assert.ok(C.viewCover({ x: 0, z: 6 }, P, P, [[0, 3, 0.4]], []) < big, 'a thin trunk covers less');
});

test('viewCover: overlapping solids are not double counted; bad input never throws', () => {
  const C = load().camera, one = C.viewCover({ x: 0, z: 6 }, P, P, [[2, 4.5, 1.6]], []);
  assert.ok(Math.abs(C.viewCover({ x: 0, z: 6 }, P, P, [[2, 4.5, 1.6], [2, 4.5, 1.6]], []) - one) < 1e-9);
  assert.equal(C.viewCover(null, null, null, [null, [NaN, 1, 1]], [null, { x0: NaN }]), 0);
  assert.equal(C.coverClear(null, null), 0);
});

test('viewCover: a station wall between camera and avatar covers the view; inside / hugging it does not', () => {
  const C = load().camera, wall = { x0: -10, x1: 10, z0: 3, z1: 3.5 };
  assert.ok(C.viewCover({ x: 0, z: 6 }, P, P, [], [wall]) > 0.9, 'a long wall right across the view');
  assert.equal(C.viewCover({ x: 0, z: 6 }, { x: 0, z: 3.8 }, { x: 0, z: 3.8 }, [], [wall]), 0, 'the avatar hugs the wall');
  assert.equal(C.viewCover({ x: 0, z: 2 }, P, P, [], [wall]), 0, 'a wall behind the camera');
});

test('coverClear: pulls the camera in until the trunk covers only a small part, never past minKeep', () => {
  const C = load().camera, want = { x: 0, z: 6 }, trunk = [[1.2, 3.5, 1.4]];
  assert.equal(C.coverClear(P, want, [], []), 6, 'clear: the full distance');
  const kept = C.coverClear(P, want, trunk, []);
  assert.ok(kept < 6 && kept >= 6 * C.COVER.minKeep, 'pulled in: ' + kept);
  const cam = { x: 0, z: kept };
  assert.ok(C.viewCover(cam, P, P, trunk, []) <= C.COVER.max || kept === 6 * C.COVER.minKeep);
  const wall = C.coverClear(P, { x: 0, z: 8 }, [], [{ x0: -10, x1: 10, z0: 4, z1: 4.5 }]);
  assert.ok(wall < 8 * 0.6, 'a wall behind the camera line is left behind: the camera stays on the avatar side: ' + wall);
});

test('coverClear: foliage never pulls the camera closer than the minimum distance (AS-0655)', () => {
  const C = load().camera, min = C.COVER.minDist;
  assert.ok(min > C.DEFAULTS.minClear, 'above the old circle floor');
  // a thicket right in front of the avatar covers the view from every distance: the camera stops at the minimum, not at minKeep
  const thicket = [[0, 1.8, 0.9], [-1, 1.8, 0.9], [1, 1.8, 0.9]];
  assert.equal(C.coverClear(P, { x: 0, z: 6 }, thicket, []), min);
  assert.ok(6 * C.COVER.minKeep < min, 'the old floor (25% of the reach) was closer than the minimum');
  assert.equal(C.coverClear(P, { x: 0, z: 6 }, thicket, [], { minDist: 3 }), 3, 'custom minimum');
  assert.equal(C.coverClear(P, { x: 0, z: 2 }, thicket, []), 2, 'never beyond the full reach');
  assert.equal(C.coverClear(P, { x: 0, z: 6 }, [], []), 6, 'open ground is untouched');
});

test('the minimum distance still frames the head: tightView fits head and torso above the hotbar at COVER.minDist', () => {
  const T = loadGame(['game/sa.js', 'game/data-registry.js', 'game/map.js', 'game/station.js', 'game/camera.js', 'game/camera-clear.js', 'game/camera-tight.js']).camera;
  const v = T.tightView(T.COVER.minDist, { hudTop: 0.8 });
  assert.ok(v.fits, 'head and hips fit at the minimum distance');
});

test('homeCue: shows only far from the station door, with hysteresis; nothing without a station', () => {
  const SA = load(), H = SA.homeCue, d = SA.station.layout().door;
  const at = (dz) => ({ x: d.x, z: d.z + dz });
  H.reset();
  assert.equal(H.target(at(5)), null, 'near the station');
  assert.equal(H.target(at(H.FAR - 1)), null);
  const t = H.target(at(H.FAR + 5));
  assert.deepEqual([t.x, t.z, t.role, t.id], [d.x, d.z, 'home', 'station-home']);
  assert.ok(H.target(at(H.FAR - 2)), 'inside FAR but outside BACK: stays on');
  assert.equal(H.target(at(H.BACK - 1)), null, 'close enough again: off');
  assert.equal(H.target(at(H.FAR - 2)), null, 'and stays off until FAR');
  assert.equal(H.target(null), null);
  assert.equal(H.target(at(100), { station: {} }), null, 'no station layout: no cue, no throw');
  assert.equal(H.ICON, '🏠');
});

test('homeCue target drives the compass arrow toward the station door', () => {
  const SA = load(), d = SA.station.layout().door, p = { x: d.x, z: d.z + 60 };
  SA.homeCue.reset();
  const t = SA.homeCue.target(p), r = SA.compass.evaluate({ target: t, player: p, cam: { yaw: 0 }, aspect: 1.3 });
  assert.equal(r.show, true);
  assert.ok(Math.abs(r.angle - Math.PI / 2) < 1e-6, 'camera at yaw 0 looks toward -z: the door (at lower z) is straight ahead');
});
