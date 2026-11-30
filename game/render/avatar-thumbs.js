/* SA.render.createAvatarThumbs(THREE, doc, size?) -> { get(spec) -> dataURL | null, cache, dispose() } | null: the wardrobe's picture buttons (AS-0598).
 * One shared offscreen WebGLRenderer, scene, camera and avatar (the same SA.render.createAvatar the player walks as). get(spec) takes a spec from
 * SA.avatarThumbs.spec(): it returns the cached image for spec.key, or sets the avatar to spec.look, points the camera at spec.frame
 * (head / torso / legs / feet), renders once on a transparent background and caches the PNG data URL. Asking again is free (no render).
 * Returns null without THREE, a canvas or WebGL, and get() returns null if a render fails: the wardrobe then keeps its emoji (never throws).
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  SA.render = SA.render || {};

  var FOV = 30, HEADING = 0.45;   // a slight turn so a ponytail, braids and the hat brim read as shapes, not as a flat front view
  var DIST_PER_H = 1 / (2 * Math.tan(FOV * Math.PI / 360));   // camera distance that sees height 1

  SA.render.createAvatarThumbs = function (THREE, doc, size) {
    if (!THREE || !SA.render.createAvatar || !SA.avatarThumbs || !doc || typeof doc.createElement !== 'function') return null;
    var px = size || 128, renderer, scene, camera, avatar, canvas;
    try {
      canvas = doc.createElement('canvas');
      canvas.width = px; canvas.height = px;
      renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
      renderer.setPixelRatio(1);
      renderer.setSize(px, px, false);
      if (renderer.setClearColor) renderer.setClearColor(0xffffff, 0);
      scene = new THREE.Scene();
      camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 20);
      scene.add(new THREE.AmbientLight(0xffffff, 0.8));
      var sun = new THREE.DirectionalLight(0xffffff, 0.8);
      sun.position.set(2, 4, 3);
      scene.add(sun);
      avatar = SA.render.createAvatar(THREE, SA.avatar ? SA.avatar.defaults() : null);
      scene.add(avatar.group);
    } catch (e) { return null; }
    var cache = SA.avatarThumbs.createCache();

    function get(spec) {
      if (!spec || !spec.key) return null;
      var hit = cache.get(spec.key);
      if (hit) return hit;
      try {
        var f = SA.avatarThumbs.FRAMES[spec.frame] || SA.avatarThumbs.FRAMES.head;
        avatar.setLook(spec.look);
        avatar.update(0, { x: 0, z: 0, y: 0, heading: HEADING, moving: false });
        camera.position.set(0, f.y, f.h * DIST_PER_H);
        camera.lookAt(0, f.y, 0);
        renderer.render(scene, camera);
        var url = canvas.toDataURL('image/png');
        if (!url) return null;
        cache.set(spec.key, url);
        return url;
      } catch (e) { return null; }
    }
    return { get: get, cache: cache, dispose: function () { try { renderer.dispose(); } catch (e) { /* gone already */ } } };
  };
})(typeof window !== 'undefined' ? window : globalThis);
