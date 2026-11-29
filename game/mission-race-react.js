/* SA.raceReact: how the rabbit reacts when Mission 10's race ends (AS-0362, polish of AS-0355). Pure (no THREE, no DOM; unit-tested in node:vm).
 * Whoever wins, nothing is lost and nobody is punished: the rabbit that wins CELEBRATES (long happy hops and a twirl), the rabbit that loses is FUNNY-SAD
 * (a quick wobble that settles into a droopy, squashed slump; the kind of "aww" a 7-year-old giggles at). The renderer only applies the numbers; which reaction
 * plays, the sound and the animation curves all live here. No animal id is special-cased: the same reactions suit any racer.
 *
 *   SA.raceReact.choose(outcome)   -> 'celebrate' | 'sad' | null     outcome: 'rabbit' (the rabbit got to the tree first) | 'player' (you did)
 *   SA.raceReact.forState(state)   -> the same, from a SA.racePace machine state: 'lost' (the rabbit won) -> 'celebrate', 'won' (you won) -> 'sad', else null
 *   SA.raceReact.sfx(kind)         -> the SA.audio sfx name that goes with it ('chime' | 'boing') | null
 *   SA.raceReact.pose(kind, t)     -> { dy, spin, rotX, rotZ, sy }   t seconds since the reaction began: lift (m), extra turn (rad), tilt forward / sideways (rad), height scale
 *   SA.raceReact.RETRY_SAY         the vocab key of the retry bubble's line (spoken): 'phrase:otravez' ("¡Otra vez!")
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  var SAD_SETTLE = 3.5;        // seconds the wobble takes to die down; the droop stays

  function choose(outcome) { return outcome === 'rabbit' ? 'celebrate' : outcome === 'player' ? 'sad' : null; }

  function forState(state) { return state === 'lost' ? 'celebrate' : state === 'won' ? 'sad' : null; }

  function sfx(kind) { return kind === 'celebrate' ? 'chime' : kind === 'sad' ? 'boing' : null; }

  function pose(kind, t) {
    t = typeof t === 'number' && isFinite(t) && t > 0 ? t : 0;
    if (kind === 'celebrate') {
      return { dy: Math.abs(Math.sin(t * 7)) * 0.9, spin: t * 5, rotX: 0, rotZ: Math.sin(t * 7) * 0.15, sy: 1 + Math.abs(Math.sin(t * 7)) * 0.08 };
    }
    if (kind === 'sad') {
      var drop = Math.min(1, t / 0.6), calm = Math.max(0, 1 - t / SAD_SETTLE);
      return { dy: 0, spin: 0, rotX: 0.4 * drop, rotZ: Math.sin(t * 9) * 0.25 * calm, sy: 1 - 0.18 * drop };
    }
    return { dy: 0, spin: 0, rotX: 0, rotZ: 0, sy: 1 };
  }

  SA.raceReact = { choose: choose, forState: forState, sfx: sfx, pose: pose, RETRY_SAY: 'phrase:otravez', SAD_SETTLE: SAD_SETTLE };
})(typeof window !== 'undefined' ? window : globalThis);
