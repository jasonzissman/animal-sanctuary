/* Stuck-nudge timing (AS-0513): registers kind "stuckNudge" (SA.data). One entry, id "default".
 * game/stuck-nudge.js reads it: a clue round or care task with no correct answer after `level1Seconds` gets a gentle level 1 nudge
 * (the prompt audio replays once and the target's glow pulses); after `level2Seconds` a level 2 nudge (wider glow, one wrong
 * candidate dims). Neither level ever ends a round or costs anything.
 *   id, level1Seconds, level2Seconds   seconds since the round/task began; 0 < level1Seconds < level2Seconds
 *   replayMaxWaitSeconds   (AS-0514) optional, default 4: the level 1 prompt replay waits for a voice that is already playing (an animal's
 *                          own call) to finish instead of cutting it off; after this many seconds it is skipped (the glow still shows)
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  var fail = SA.data.fail;

  SA.data.defineKind('stuckNudge', function (n) {
    if (typeof n.level1Seconds !== 'number' || !isFinite(n.level1Seconds) || n.level1Seconds <= 0) fail('level1Seconds', 'must be a number > 0');
    if (typeof n.level2Seconds !== 'number' || !isFinite(n.level2Seconds) || n.level2Seconds <= n.level1Seconds) fail('level2Seconds', 'must be a number > level1Seconds');
    if (n.replayMaxWaitSeconds !== undefined && (typeof n.replayMaxWaitSeconds !== 'number' || !isFinite(n.replayMaxWaitSeconds) || n.replayMaxWaitSeconds < 0)) fail('replayMaxWaitSeconds', 'must be a number >= 0');
  });

  SA.data.register('stuckNudge', [{ id: 'default', level1Seconds: 12, level2Seconds: 20, replayMaxWaitSeconds: 4 }]);
})(typeof window !== 'undefined' ? window : globalThis);
