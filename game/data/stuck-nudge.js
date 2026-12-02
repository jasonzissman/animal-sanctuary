/* Stuck-nudge timing (AS-0513): registers kind "stuckNudge" (SA.data). One entry, id "default".
 * game/stuck-nudge.js reads it: a clue round or care task with no correct answer after `level1Seconds` gets a gentle level 1 nudge
 * (the prompt audio replays once and the target's glow pulses); after `level2Seconds` a level 2 nudge (wider glow, one wrong
 * candidate dims). Neither level ever ends a round or costs anything.
 *   id, level1Seconds, level2Seconds   seconds since the round/task began; 0 < level1Seconds < level2Seconds
 *   replayMaxWaitSeconds   (AS-0514) optional, default 4: the level 1 prompt replay waits for a voice that is already playing (an animal's
 *                          own call) to finish instead of cutting it off; after this many seconds it is skipped (the glow still shows)
 *   reachMeters            (AS-0676) optional, default 16: the target is reachable within this distance of the player. The clocks (these nudges and
 *                          round.complete seconds) start then, so a long walk in from another biome is not counted as being stuck.
 *   AS-0676: level 1 = 8 s (replay + glow pulse), level 2 = 15 s (wider glow, ring, one wrong candidate dims).
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  var fail = SA.data.fail;

  SA.data.defineKind('stuckNudge', function (n) {
    if (typeof n.level1Seconds !== 'number' || !isFinite(n.level1Seconds) || n.level1Seconds <= 0) fail('level1Seconds', 'must be a number > 0');
    if (typeof n.level2Seconds !== 'number' || !isFinite(n.level2Seconds) || n.level2Seconds <= n.level1Seconds) fail('level2Seconds', 'must be a number > level1Seconds');
    if (n.reachMeters !== undefined && (typeof n.reachMeters !== 'number' || !isFinite(n.reachMeters) || n.reachMeters <= 0)) fail('reachMeters', 'must be a number > 0');
    if (n.replayMaxWaitSeconds !== undefined && (typeof n.replayMaxWaitSeconds !== 'number' || !isFinite(n.replayMaxWaitSeconds) || n.replayMaxWaitSeconds < 0)) fail('replayMaxWaitSeconds', 'must be a number >= 0');
  });

  SA.data.register('stuckNudge', [{ id: 'default', level1Seconds: 8, level2Seconds: 15, replayMaxWaitSeconds: 4, reachMeters: 16 }]);
})(typeof window !== 'undefined' ? window : globalThis);
