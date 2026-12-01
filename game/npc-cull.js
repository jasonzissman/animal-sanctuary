/* SA.npcCull (AS-0666): when the station scientist is not drawn, and when her yellow Use outline is dropped. Pure (no THREE, no DOM; node:vm tested).
 * The chase camera is one constant view (SA.chaseCam), so she cannot be framed around. Two narrow rules instead:
 *   hidden:        she is right at the camera (under 3.5 m): her head would fill a corner of the screen, over the hotbar.
 *   outlineHidden: she stands just behind the avatar on the camera -> avatar line (the normal head-on approach, avatar 1.45-3 m from her):
 *                  the yellow rim would read as a second head with a ring over the avatar's head. She stays drawn and talkable; only the rim goes.
 * Walking straight up to her she is NEVER hidden (the camera is ~6 m behind the avatar, so she is 6+ m from it).
 *
 *   SA.npcCull.hidden(cam, player, npc)        -> boolean   cam / player / npc are { x, z } (the camera position, the avatar, her post)
 *   SA.npcCull.outlineHidden(cam, player, npc) -> boolean
 */
(function (root) {
  'use strict';
  var SA = root.SA;

  var NEAR_CAM = 3.5;      // m (ground distance): closer to the camera than this she is hidden
  var LATERAL = 0.9;       // m: how far off the camera -> avatar line she still shows over the avatar's head
  var BEHIND_MIN = -0.3;   // m beyond the avatar along that line
  var BEHIND_MAX = 3.2;    // m beyond the avatar: further than this her head is clear of the avatar's on screen

  function hidden(cam, player, npc) {
    if (!cam || !npc) return false;
    var dx = npc.x - cam.x, dz = npc.z - cam.z;
    return Math.sqrt(dx * dx + dz * dz) < NEAR_CAM;
  }

  function outlineHidden(cam, player, npc) {
    if (!cam || !player || !npc) return false;
    var dx = npc.x - cam.x, dz = npc.z - cam.z;
    var lx = player.x - cam.x, lz = player.z - cam.z, len = Math.sqrt(lx * lx + lz * lz);
    if (len < 0.01) return false;
    var ux = lx / len, uz = lz / len;
    var along = dx * ux + dz * uz - len;   // metres beyond the avatar
    var side = Math.abs(dx * -uz + dz * ux);
    return side < LATERAL && along > BEHIND_MIN && along < BEHIND_MAX;
  }

  SA.npcCull = { hidden: hidden, outlineHidden: outlineHidden, NEAR_CAM: NEAR_CAM, LATERAL: LATERAL, BEHIND_MAX: BEHIND_MAX };
})(typeof window !== 'undefined' ? window : globalThis);
