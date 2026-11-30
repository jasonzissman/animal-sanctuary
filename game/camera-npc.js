/* SA.camera.npcFade: pure "is the avatar covering an NPC from the chase camera?" test (AS-0658). No THREE, no DOM. Load after game/camera.js.
 * Walking straight at the scientist, the avatar's head sits right in front of hers from the chase camera. The fix is a soft fade of the
 * avatar (never a camera move, so AS-0531 / AS-0655 framing is untouched): while the avatar is on the camera -> NPC sight line and
 * close to her, the avatar turns see-through; it eases back to solid once you step aside or walk away.
 *
 *   SA.camera.npcFade(cam, player, npcs, o?) -> 0..1   target fade: 1 = the avatar hides an NPC right behind it, 0 = nothing covered
 *       cam { x, z }  the chase camera   player { x, z }  the avatar   npcs [{ x, z }]  (SA.npc.scientist())
 *       Horizontal test: the avatar must lie between the camera and the NPC, within o.near metres of her, and within o.lateral metres of
 *       the sight line (full fade inside o.lateralFull, smooth to 0 at o.lateral). Never throws; junk gives 0.
 *   SA.camera.easeNpcFade(cur, target, dt)   -> 0..1   frame-rate independent ease (~0.3 s), no snapping
 *   SA.camera.npcOpacity(fade)               -> avatar material opacity (1 solid .. NPC_FADE.minOpacity)
 * The avatar applies it (game/render/avatar.js setOpacity); game/render/scene.js feeds it the camera, player and NPC each frame.
 */
(function (root) {
  'use strict';
  var SA = root.SA, C = SA.camera;

  var N = { near: 6, lateralFull: 0.4, lateral: 0.9, minOpacity: 0.28, inRate: 7, outRate: 5 };

  function num(v) { return typeof v === 'number' && isFinite(v) ? v : null; }

  function npcFade(cam, player, npcs, o) {
    o = o || N;
    var cx = num(cam && cam.x), cz = num(cam && cam.z), px = num(player && player.x), pz = num(player && player.z);
    if (cx === null || cz === null || px === null || pz === null || !npcs) return 0;
    var best = 0;
    for (var i = 0; i < npcs.length; i++) {
      var n = npcs[i], nx = num(n && n.x), nz = num(n && n.z);
      if (nx === null || nz === null) continue;
      var dx = nx - cx, dz = nz - cz, len = Math.hypot(dx, dz), gap = Math.hypot(nx - px, nz - pz);
      if (len < 1e-6 || gap > o.near) continue;
      var t = ((px - cx) * dx + (pz - cz) * dz) / len;           // distance of the avatar along camera -> NPC
      if (t <= 0 || t >= len) continue;                           // behind the camera, or already past her
      var lat = Math.abs((px - cx) * dz - (pz - cz) * dx) / len;  // how far the avatar sits off the sight line
      var w = lat <= o.lateralFull ? 1 : lat >= o.lateral ? 0 : 1 - (lat - o.lateralFull) / (o.lateral - o.lateralFull);
      w = w * w * (3 - 2 * w);
      if (gap > o.near - 1) w *= o.near - gap;                    // fade the fade out over the last metre of range
      if (w > best) best = w;
    }
    return best;
  }

  function easeNpcFade(cur, target, dt, o) {
    o = o || N;
    var c = num(cur) === null ? 0 : cur, t = num(target) === null ? 0 : target;
    var k = 1 - Math.exp(-(t > c ? o.inRate : o.outRate) * Math.max(0, num(dt) || 0));
    return Math.max(0, Math.min(1, c + (t - c) * k));
  }

  function npcOpacity(fade, o) {
    o = o || N;
    var f = Math.max(0, Math.min(1, num(fade) || 0));
    return 1 - (1 - o.minOpacity) * f;
  }

  C.npcFade = npcFade;
  C.easeNpcFade = easeNpcFade;
  C.npcOpacity = npcOpacity;
  C.NPC_FADE = N;
})(typeof window !== 'undefined' ? window : globalThis);
