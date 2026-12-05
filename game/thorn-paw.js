/* SA.thornPaw: which paw of the animal has the thorn (AS-0701). Pure (no THREE, no DOM; unit-tested in node:vm). Load after game/animal-plan.js.
 * The thorn sits on ONE leg: the first `patas` piece of the animal's plan (game/render/care-fx.js puts the thorn bits on that mesh).
 * Its foot and any other pieces tagged `patas` that belong to that leg are the same paw, so a tap on the leg OR its foot counts.
 *
 *   SA.thornPaw.thorny(animalId) -> { index, side } | null     the thorny leg's part-mesh userData (null: the animal has no patas)
 *   SA.thornPaw.paw(animalId, hit) -> 'thorny' | 'other' | 'unknown'
 *        hit = { part, index, side } as the renderer sends it. 'unknown' = not a patas piece, or no index (a caller that cannot tell paws apart).
 *   SA.thornPaw.owns(animalId, hit) -> bool   true unless the tap is clearly on ANOTHER paw (so 'unknown' still counts: never punish)
 *   SA.thornPaw.nudge() -> { key, text, icon }   the gentle "this one" cue: a short Spanish phrase (vocab key, clipless until the next Piper render)
 *   SA.thornPaw.GROW        pick volumes of the thorny paw are enlarged by this factor while the task runs (care-fx.js)
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  var GROW = 1.5;
  var NUDGE = { key: 'phrase:estapata', icon: '👆' };

  // The paw each `patas` piece belongs to: a leg is its own paw; an extra piece (foot, knee) belongs to the nearest leg (same side first).
  function pieces(animalId) {
    var animal = SA.data.get('animals', animalId);
    if (!animal || !SA.animalPlan) return [];
    var specs = SA.animalPlan.plan(animal).filter(function (s) { return s.part === 'patas'; });
    var legs = specs.filter(function (s) { return !s.extra; });
    return specs.map(function (s) {
      var leg = s;
      if (s.extra) {
        var best = Infinity;
        legs.forEach(function (l) {
          var d = Math.hypot(l.position[0] - s.position[0], l.position[2] - s.position[2]) + (l.side === s.side ? 0 : 10);
          if (d < best) { best = d; leg = l; }
        });
      }
      return { index: s.index, side: s.side, leg: leg.index };
    });
  }

  function thorny(animalId) {
    var p = pieces(animalId)[0];
    return p ? { index: p.index, side: p.side } : null;
  }

  function paw(animalId, hit) {
    if (!hit || hit.part !== 'patas' || typeof hit.index !== 'number') return 'unknown';
    var all = pieces(animalId);
    if (!all.length) return 'unknown';
    var mine = all.filter(function (p) { return p.index === hit.index; })[0];
    if (!mine) return 'unknown';
    return mine.leg === all[0].leg ? 'thorny' : 'other';
  }

  function owns(animalId, hit) { return paw(animalId, hit) !== 'other'; }

  function nudge() {
    var v = SA.vocab && SA.vocab.get(NUDGE.key);
    return { key: NUDGE.key, text: v ? v.es : '¡Esta pata!', icon: NUDGE.icon };
  }

  SA.thornPaw = { GROW: GROW, thorny: thorny, paw: paw, owns: owns, nudge: nudge };
})(typeof window !== 'undefined' ? window : globalThis);
