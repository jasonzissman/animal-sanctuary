/* SA.friendLabelTimer (AS-0570): when the following friend's name pill shows. Pure (no THREE, no DOM; node:vm tested), driven by an injectable clock.
 *
 *   var t = SA.friendLabelTimer.create({ now? })        now() -> seconds (default: performance.now()/1000)
 *   t.sync(id, text)              call each frame with the friend's individual id + display name. The first sighting (appear), a new friend
 *                                 or a changed name (rename) shows the label. A null id (no friend) resets, so the next friend 'appears'.
 *   t.trigger()                   show it now (the player pets / uses the friend)
 *   t.watch(player, friend)       call each frame with { x, z, heading } and the friend's { x, z }: standing still for STILL_AFTER s within
 *                                 NEAR units and facing it (within FACING rad of straight ahead) keeps the label shown; walking never does
 *   t.opacity()                   0..1: 1 for the first SHOW_FOR - FADE s of a show, a linear fade over the last FADE s, then 0 (hidden)
 *   t.visible()                   opacity() > 0
 * Heading convention as SA.player: forward = (sin heading, cos heading) on the (x, z) plane.
 */
(function (root) {
  'use strict';
  var SA = root.SA = root.SA || {};

  var SHOW_FOR = 3, FADE = 0.5, NEAR = 3, FACING = 0.9, STILL_AFTER = 0.4, MOVE_EPS = 0.02;

  function create(opts) {
    opts = opts || {};
    var clock = opts.now || function () { return (root.performance && root.performance.now ? root.performance.now() : Date.now()) / 1000; };
    var until = -Infinity, key = null, last = null, stillSince = null;

    function trigger() { until = clock() + SHOW_FOR; }
    function sync(id, text) {
      var k = typeof id === 'string' && id ? id + '|' + (text || '') : null;
      if (k !== key) { key = k; if (k) trigger(); else until = -Infinity; }
    }
    function watch(player, friend) {
      var now = clock();
      if (!player || !friend || typeof player.x !== 'number' || typeof friend.x !== 'number') { last = null; stillSince = null; return false; }
      var moved = !last || Math.hypot(player.x - last.x, player.z - last.z) > MOVE_EPS || player.heading !== last.heading;
      last = { x: player.x, z: player.z, heading: player.heading };
      if (moved) { stillSince = now; return false; }   // a moving (or turning) player: the still-clock restarts
      var dx = friend.x - player.x, dz = friend.z - player.z, d = Math.hypot(dx, dz);
      if (now - stillSince < STILL_AFTER || d > NEAR) return false;
      var h = typeof player.heading === 'number' ? player.heading : 0, a = Math.atan2(dx, dz) - h;
      if (d > 1e-6 && Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) > FACING) return false;
      trigger();
      return true;
    }
    function opacity() {
      var left = until - clock();
      return left <= 0 ? 0 : Math.min(1, left / FADE);
    }
    return { sync: sync, trigger: trigger, watch: watch, opacity: opacity, visible: function () { return opacity() > 0; } };
  }

  SA.friendLabelTimer = { create: create, SHOW_FOR: SHOW_FOR, FADE: FADE, NEAR: NEAR };
})(typeof window !== 'undefined' ? window : globalThis);
