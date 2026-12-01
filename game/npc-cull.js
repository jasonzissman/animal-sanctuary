/* SA.npcCull (AS-0666): when the station scientist must not be drawn. Pure (no THREE, no DOM; node:vm tested).
 * The chase camera is one constant view (SA.chaseCam), so she cannot be framed around: instead she is not drawn while she would
 *   (a) be right at the camera (her head fills a corner of the screen, over the hotbar), or
 *   (b) stand on the sight line just behind the avatar (her head, and her yellow Use outline, would poke out over the avatar's head).
 * She is back as soon as the kid steps aside or the camera swings away.
 *
 *   SA.npcCull.hidden(cam, player, npc) -> boolean   cam / player / npc are { x, z } (the camera position, the avatar, her post)
 */
(function (root) {
  'use strict';
  var SA = root.SA;

  var NEAR_CAM = 3.5;      // m (ground distance): closer to the camera than this she is hidden
  var LATERAL = 1.1;       // m: how far off the camera -> avatar line she still shows over the avatar's head
  var BEHIND_MIN = -0.3;   // m beyond the avatar along that line (a little in front of the avatar's middle counts too)
  var BEHIND_MAX = 6;      // m beyond the avatar: further than this the avatar's head is far below hers on screen

  function hidden(cam, player, npc) {
    if (!cam || !player || !npc) return false;
    var dx = npc.x - cam.x, dz = npc.z - cam.z;
    if (Math.sqrt(dx * dx + dz * dz) < NEAR_CAM) return true;
    var lx = player.x - cam.x, lz = player.z - cam.z, len = Math.sqrt(lx * lx + lz * lz);
    if (len < 0.01) return false;
    var ux = lx / len, uz = lz / len;
    var along = dx * ux + dz * uz - len;   // metres beyond the avatar
    var side = Math.abs(dx * -uz + dz * ux);
    return side < LATERAL && along > BEHIND_MIN && along < BEHIND_MAX;
  }

  SA.npcCull = { hidden: hidden, NEAR_CAM: NEAR_CAM, LATERAL: LATERAL };
})(typeof window !== 'undefined' ? window : globalThis);
