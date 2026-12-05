/* SA.simLod (AS-0732, slice 3/5 of AS-0698): pure per-entity update-rate policy. The world is twice as big, so per-frame logic (animal
 * wander and idle animation) only runs every frame NEAR the player; far entities update every Nth frame with the dt they collected, so
 * they still move at the right speed. No THREE, no DOM, no allocation per call (node:vm tested).
 *
 *   SA.simLod.near(params?)           near radius (m) = the day fog start (70 m) scaled by SA.qualityDetail.fogScale: inside it everything is full rate
 *   SA.simLod.period(dist, near)      frames between updates: 1 inside `near`, MID_PERIOD out to 2 x near, FAR_PERIOD beyond
 *   SA.simLod.create(index)           per-entity state { acc, phase }; `index` spreads the entities over different frames
 *   SA.simLod.step(state, frame, dist, near, full, dt) -> dt to simulate now (0 = skip this frame). `full` (follower, mission target,
 *                                     animal with a need or a care cue, anything the caller must not slow down) always returns dt
 *                                     plus anything collected while it was far. The returned dt never exceeds MAX_ACC.
 *   SA.simLod.isPriority(key, animalId, needs, friendId)   the friend or an animal with a need: full rate
 *   SA.simLod.stats                  { ran, skipped } counters (debug / tests); SA.simLod.resetStats()
 * It never sleeps an entity for good: far animals still wander and sleep on schedule, just in bigger, rarer steps.
 */
(function (root) {
  'use strict';
  var SA = root.SA;

  var BASE_NEAR = 70;       // m: where the day fog starts (daynight.js: 70 - 15 * night), at high quality
  var MID_PERIOD = 3;       // 20 updates a second at 60 fps
  var FAR_PERIOD = 6;       // 10 a second; 6 frames at 60 fps is 0.1 s, the largest step SA.wander takes in one go
  var MAX_ACC = 0.3;        // s: never hand back more than this (a long frame hitch must not teleport a far animal)
  var stats = { ran: 0, skipped: 0 };

  function near(params) {
    var qd = SA.qualityDetail, q = SA.quality;
    var p = params || (q && q.params ? q.params() : null);
    return BASE_NEAR * (qd && qd.fogScale ? qd.fogScale(p) : 1);
  }

  function period(dist, nearR) {
    if (!(dist > nearR)) return 1;
    return dist > nearR * 2 ? FAR_PERIOD : MID_PERIOD;
  }

  function create(index) { return { acc: 0, phase: index > 0 ? index | 0 : 0 }; }

  function step(state, frame, dist, nearR, full, dt) {
    state.acc += dt > 0 ? dt : 0;
    var p = full ? 1 : period(dist, nearR);
    if (p > 1 && (frame + state.phase) % p !== 0) { stats.skipped++; return 0; }
    var out = state.acc > MAX_ACC ? MAX_ACC : state.acc;
    state.acc = 0;
    stats.ran++;
    return out;
  }

  // True when the herd instance `key` (animal species `animalId`) must keep full rate: it is the following friend (`friendId`, an
  // instance or species id) or it has a need in `needs` ([{ animalId, instanceId? }], SA.encounterFlow.needs(): a species id means every instance).
  function isPriority(key, animalId, needs, friendId) {
    if (friendId && (friendId === key || friendId === animalId)) return true;
    if (!needs) return false;
    for (var i = 0; i < needs.length; i++) {
      var n = needs[i];
      if (n && (n.instanceId ? n.instanceId === key : n.animalId === animalId)) return true;
    }
    return false;
  }

  function resetStats() { stats.ran = 0; stats.skipped = 0; }

  SA.simLod = { BASE_NEAR: BASE_NEAR, MID_PERIOD: MID_PERIOD, FAR_PERIOD: FAR_PERIOD, MAX_ACC: MAX_ACC, near: near, period: period, create: create, step: step, isPriority: isPriority, stats: stats, resetStats: resetStats };
})(typeof window !== 'undefined' ? window : globalThis);
