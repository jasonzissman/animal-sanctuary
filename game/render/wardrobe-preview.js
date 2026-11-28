/* SA.render.createWardrobePreview(THREE, canvas) -> { setLook(avatar), start(), stop(), dispose() } | null: the wardrobe's live turntable (AS-0431).
 * Its own small WebGL renderer and scene (the world is not touched): the same SA.render.createAvatar the player walks as, standing on a round
 * disc and turning slowly (TURN_SPEED rad/s) while the wardrobe is open. setLook(avatar) repaints it at once (SA.avatar colours). The loop runs only
 * between start() and stop(); it resizes to the canvas's CSS size. Returns null when WebGL is unavailable (the buttons still work).
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  SA.render = SA.render || {};

  var TURN_SPEED = 0.7;

  SA.render.createWardrobePreview = function (THREE, canvas) {
    var renderer;
    try { renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true }); } catch (e) { return null; }
    var scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(32, 1, 0.1, 30);
    scene.add(new THREE.AmbientLight(0xffffff, 0.75));
    var sun = new THREE.DirectionalLight(0xffffff, 0.8);
    sun.position.set(2, 4, 3);
    scene.add(sun);
    var disc = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.75, 0.08, 20), new THREE.MeshLambertMaterial({ color: 0xffd24a }));
    disc.position.y = -0.04;
    scene.add(disc);
    var avatar = SA.render.createAvatar(THREE, SA.avatar ? SA.avatar.defaults() : null);
    scene.add(avatar.group);
    camera.position.set(0, 1.05, 4.2);
    camera.lookAt(0, 0.8, 0);
    var angle = 0, last = 0, raf = 0, running = false, w = 0, h = 0;

    function fit() {
      var cw = canvas.clientWidth || 0, ch = canvas.clientHeight || 0;
      if (!cw || !ch || (cw === w && ch === h)) return;
      w = cw; h = ch;
      renderer.setPixelRatio(Math.min(2, root.devicePixelRatio || 1));
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    function frame(now) {
      if (!running) return;
      var dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
      last = now;
      angle += TURN_SPEED * dt;
      avatar.update(dt, { x: 0, z: 0, y: 0, heading: angle, moving: false });
      fit();
      renderer.render(scene, camera);
      raf = root.requestAnimationFrame(frame);
    }
    return {
      setLook: function (look) { avatar.setLook(look); },
      start: function () { if (running) return; running = true; last = 0; raf = root.requestAnimationFrame(frame); },
      stop: function () { running = false; if (raf && root.cancelAnimationFrame) root.cancelAnimationFrame(raf); raf = 0; },
      dispose: function () { running = false; try { renderer.dispose(); } catch (e) { /* gone already */ } },
      avatar: avatar
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
