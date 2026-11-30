/* SA.render.ghostSquash (AS-0559): the "slipping past" look of a follower that ghosts through scenery (`ghost` on its view, AS-0552). No THREE.
 *   var g = SA.render.ghostSquash.create()     one per follower
 *   g.update(ghost, dt) -> amount 0..1         eases toward 1 while `ghost` is true (about 0.15 s), back to exactly 0 when it ends
 *   g.scale(amount, base?) -> { x, y, z }      the body scale: base (default 1,1,1) flattened to SQUASH_Y tall and widened a touch
 *                                              (amount 0 returns base exactly, so the original scale is restored bit for bit)
 * The squash is a scale, not an opacity change: the animal materials are shared by every animal, so fading them would fade them all.
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  SA.render = SA.render || {};

  var SQUASH_Y = 0.55, WIDEN = 1.12, RATE = 7;   // RATE: how fast the amount eases (per second)

  function create() {
    var a = 0;
    return {
      update: function (ghost, dt) {
        var step = Math.min(Math.max(dt || 0, 0), 0.1) * RATE;
        if (ghost) a = Math.min(1, a + step);
        else a = a - step <= 0.001 ? 0 : a - step;
        return a;
      },
      amount: function () { return a; }
    };
  }

  function scale(amount, base) {
    var b = base || { x: 1, y: 1, z: 1 };
    if (!(amount > 0)) return { x: b.x, y: b.y, z: b.z };
    var k = Math.min(1, amount);
    return { x: b.x * (1 + (WIDEN - 1) * k), y: b.y * (1 + (SQUASH_Y - 1) * k), z: b.z * (1 + (WIDEN - 1) * k) };
  }

  SA.render.ghostSquash = { create: create, scale: scale, SQUASH_Y: SQUASH_Y };
})(typeof window !== 'undefined' ? window : globalThis);
