/* SA.render.createNameLabels(THREE, { scene, animals, doc? }) -> { update(dt, player), count(), group }
 * The pet name ('Luna la rápida') that floats above a named animal while the player is near it (AS-0169). Only game/render/* touches THREE.
 *
 *   labels.update(dt, player)   once per frame; player = { x, z } (rig.getPlayer()). Every individual in SA.names.friends() whose group
 *                               (SA.render.instances.byId: the herd instance 'conejo#2') is visible and within SHOW_RANGE of the player gets
 *                               its label, bobbing over its head; the label fades out towards FADE_FROM. No player or no names hides all.
 *
 * AS-0569: with opts.camera + opts.canvas every label is sized each frame by SA.nameLabelFit (a small, fixed screen size however close the
 * camera is; hidden when the anchor is within ~2.5 units of the camera) and hidden when its pill would overlap the player avatar's screen box.
 *
 * AS-0386: opts.friend (the animal friend's render group, SA.render.createFriend().group; userData.top = its height) also gets its name
 * ('Luna la rápida', SA.friend.current().text) floating over it while it is drawn near the player. The text is read every frame, so a
 * rename shows at once; the friend's herd twin does not get a second label.
 *
 * AS-0570: the friend's pill is timed by SA.friendLabelTimer (opts.friendTimer overrides it): shown ~3 s (fading over the last 0.5 s) when the
 * friend appears, is renamed or is petted/used (SA.picking.onPick), and while you stand still within ~3 units facing it; hidden while it heels.
 * Herd animals' proximity labels are unchanged.
 *
 * Each distinct text is drawn once on a small canvas (white pill, dark text; no image files) and reused; sprites are pooled per individual and
 * never raycast, so they cannot block picking. Without a canvas it quietly does nothing.
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  SA.render = SA.render || {};

  var SHOW_RANGE = 9, FADE_FROM = 6.5, LIFT = 0.45, BOB = 0.06, BOB_SPEED = 2;
  var W = 320, H = 64, WORLD_H = 0.5;

  function heightOf(group) {
    var h = 0;
    (group.children || []).forEach(function (m) {
      if (!m || !m.position || !m.scale || (m.userData && m.userData.pick)) return;
      h = Math.max(h, m.position.y + m.scale.y / 2);
    });
    return Math.max(0.6, Math.min(h, 5));
  }

  SA.render.createNameLabels = function (THREE, opts) {
    var doc = opts.doc || (typeof root.document !== 'undefined' ? root.document : null);
    var group = new THREE.Group();
    group.name = 'nameLabels';
    opts.scene.add(group);
    var textures = {}, sprites = {}, t = 0, shown = 0;
    var ftimer = opts.friendTimer || (SA.friendLabelTimer ? SA.friendLabelTimer.create() : null);   // AS-0570: when the friend's pill shows
    if (ftimer && SA.picking && SA.picking.onPick) {
      // a pet / use of the friend (its herd twin or species, with ✋ mano or any tool) shows the pill again
      SA.picking.onPick(function (p) {
        try { var c = SA.friend && SA.friend.current(); if (c && p && (p.animalId === c.id || p.animalId === c.animalId)) ftimer.trigger(); } catch (e) { /* a label never breaks a pick */ }
      });
    }
    var fitView = null;   // this frame's camera maths (AS-0569); null without a camera/canvas: labels then keep their natural size

    // AS-0569: per frame, the camera pose + viewport + the player avatar's screen box, used to cap every pill's size and hide it up close.
    function beginFit(player) {
      fitView = null;
      var cam = opts.camera, cv = opts.canvas, F = SA.nameLabelFit, CF = SA.cameraFit;
      if (!cam || !cam.position || !F || !CF || !cv || !cv.clientHeight) return;
      if (cam.updateMatrixWorld) cam.updateMatrixWorld();
      var dir = cam.getWorldDirection(new THREE.Vector3()), ep = cam.position;
      var size = { width: cv.clientWidth || cv.clientHeight * 1.6, height: cv.clientHeight };
      var pose = { eye: { x: ep.x, y: ep.y, z: ep.z }, look: { x: ep.x + dir.x, y: ep.y + dir.y, z: ep.z + dir.z }, fovDeg: cam.fov };
      var box = null;
      if (player) {
        var py = typeof player.y === 'number' ? player.y : (SA.map && SA.map.groundHeight ? SA.map.groundHeight(player.x, player.z) : 0);
        var top = CF.project(pose, size, { x: player.x, y: py + 1.7, z: player.z }), foot = CF.project(pose, size, { x: player.x, y: py, z: player.z });
        if (top.depth > 0.5 && foot.depth > 0.5) {
          var hh = Math.abs(foot.y - top.y), hw = hh * 0.35, cx = (top.x + foot.x) / 2;
          box = { x0: cx - hw, x1: cx + hw, y0: Math.min(top.y, foot.y), y1: Math.max(top.y, foot.y) };
        }
      }
      fitView = { pose: pose, size: size, box: box, cam: cam };
    }

    // Sizes the sprite at its (already set) position; false = hide it (too close to the camera, or it would sit over the avatar).
    function fitSprite(sprite) {
      if (!fitView) return true;
      var F = SA.nameLabelFit, p = sprite.position, c = fitView.cam.position;
      var d = Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z), r = F(d, fitView.cam.fov, fitView.size.height, fitView.size.width);
      if (!r.visible) return false;
      sprite.scale.set(r.scale * F.ASPECT, r.scale, 1);
      if (!fitView.box) return true;
      var s = SA.cameraFit.project(fitView.pose, fitView.size, p);
      return !(s.depth > 0 && F.overlaps(F.rect(s.x, s.y, r.scale, d, fitView.cam.fov, fitView.size.height), fitView.box));
    }

    function textureFor(text) {
      if (textures[text] !== undefined) return textures[text];
      var tex = null;
      try {
        var canvas = doc && doc.createElement('canvas');
        var ctx = canvas && canvas.getContext && canvas.getContext('2d');
        if (ctx) {
          canvas.width = W; canvas.height = H;
          ctx.clearRect(0, 0, W, H);
          ctx.fillStyle = 'rgba(255,255,255,0.88)';
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(2, 2, W - 4, H - 4, 24); else ctx.rect(2, 2, W - 4, H - 4);
          ctx.fill();
          ctx.font = '700 34px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillStyle = '#24543a'; ctx.fillText(text, W / 2, H / 2 + 2, W - 24);
          tex = new THREE.CanvasTexture(canvas);
        }
      } catch (e) { tex = null; }
      textures[text] = tex;
      return tex;
    }

    function spriteFor(id, text, g, h) {
      var rec = sprites[id];
      if (rec && rec.text === text) return rec;
      var tex = textureFor(text);
      if (!tex) return null;
      if (!rec) {
        var sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false }));
        sprite.raycast = function () {};
        sprite.scale.set(WORLD_H * W / H, WORLD_H, 1);
        sprite.name = 'nameLabel';
        group.add(sprite);
        rec = sprites[id] = { sprite: sprite, text: text, h: h || heightOf(g) };
      } else { rec.sprite.material.map = tex; rec.sprite.material.needsUpdate = true; rec.text = text; }
      return rec;
    }

    function update(dt, player) {
      t += dt > 0 ? dt : 0;
      var live = {};
      shown = 0;
      beginFit(player);
      var fr = null, fv = null;   // the animal friend (AS-0386): its label follows the friend's own model
      try {
        fr = SA.friend && SA.friend.current();
        fv = fr && fr.text && opts.friend && opts.friend.visible !== false && SA.friend.view ? SA.friend.view() : null;
      } catch (e) { fr = null; fv = null; }
      if (player && fv && fv.id === fr.id) {
        var fd = Math.hypot(fv.x - player.x, fv.z - player.z);
        var ud = opts.friend.userData || {}, fh = typeof ud.top === 'number' && isFinite(ud.top) ? ud.top : 1;
        // AS-0570: the pill shows only briefly (on appear / rename / pet, or while you stand still facing the friend), never while it heels
        if (ftimer) { ftimer.sync(fr.id, fr.text); ftimer.watch(player, fv); }
        var fop = ftimer ? ftimer.opacity() : 1;
        var frec = fd <= SHOW_RANGE && fop > 0 ? spriteFor('friend', fr.text, null, fh) : null;
        if (frec) {
          frec.h = fh;
          frec.sprite.visible = true;
          frec.sprite.material.opacity = fop * (fd <= FADE_FROM ? 1 : Math.max(0, (SHOW_RANGE - fd) / (SHOW_RANGE - FADE_FROM)));
          var gy = SA.map && SA.map.groundHeight ? SA.map.groundHeight(fv.x, fv.z) : 0;
          frec.sprite.position.set(fv.x, gy + (fv.lift || 0) + fh + LIFT + Math.sin(t * BOB_SPEED) * BOB, fv.z);
          if (fitSprite(frec.sprite)) { live.friend = true; shown++; }
        }
      } else { fv = null; if (ftimer) ftimer.sync(null); }
      if (player && SA.names && opts.animals) {
        SA.names.friends().forEach(function (f) {
          if (fv && f.id === fr.id) return;   // the friend's name floats over the friend itself
          var g = SA.render.instances.byId(opts.animals, f.id);
          if (!g || g.visible === false) return;
          var d = Math.hypot(g.position.x - player.x, g.position.z - player.z);
          if (d > SHOW_RANGE) return;
          var rec = spriteFor(f.id, f.text, g);
          if (!rec) return;
          rec.sprite.visible = true;
          rec.sprite.material.opacity = d <= FADE_FROM ? 1 : Math.max(0, (SHOW_RANGE - d) / (SHOW_RANGE - FADE_FROM));
          rec.sprite.position.set(g.position.x, g.position.y + rec.h + LIFT + Math.sin(t * BOB_SPEED) * BOB, g.position.z);
          if (fitSprite(rec.sprite)) { live[f.id] = true; shown++; }
        });
      }
      Object.keys(sprites).forEach(function (id) { if (!live[id]) sprites[id].sprite.visible = false; });
    }

    return { update: update, count: function () { return shown; }, group: group };
  };
})(typeof window !== 'undefined' ? window : globalThis);
