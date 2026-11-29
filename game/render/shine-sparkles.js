/* SA.render.createShineSparkles(THREE, { scene, animals, doc? }): the ✨ side of a shiny animal (AS-0464, slice 2 of AS-0396).
 *   - a short SPARKLE BURST around the animal when a brushing finishes (SA.shine event 'start': SA.shine.BURST stars that fly out, rise, fade),
 *     and a small one (SA.shine.SMALL stars) when an already-shiny animal is brushed again (event 'sparkle');
 *   - a few lingering GLINTS (SA.shine.glintCount, 3) that circle the shiny animal and twinkle softly; they follow SA.shine.intensity, so they
 *     fade with the sheen and are gone the moment the shine ends.
 * Light on purpose: ONE shared four-point-star texture (drawn once on a canvas) and ONE small pool of sprites (POOL), each with its own
 * material only so it can fade on its own. Nothing is allocated per animal or per frame; a pool that is empty just skips a star. Sprites have
 * no raycast, so they never block a pick. Glints sit in a holder in the scene (not under `animals`, whose children are all animals).
 *   fx.update(dt)     every frame (play time)
 *   fx.counts()       { live, glints, free } for tests and the perf check
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  SA.render = SA.render || {};

  var POOL = 64;
  var RESERVE = 24;      // sprites bursts may never take: enough for 8 shiny animals' glints
  var SIZE = 64;
  var TINTS = [0xffffff, 0xfff2a8, 0xbfe6ff];
  var LIFE = 0.95;

  SA.render.createShineSparkles = function (THREE, opts) {
    var animals = opts.animals, doc = opts.doc || root.document;
    var tex = null, holder = null, pool = [], live = [], glints = {}, t = 0, seed = 7;
    function rand() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }

    // A soft four-point star: drawn once, shared by every sprite.
    function texture() {
      if (tex) return tex;
      try {
        var c = doc.createElement('canvas'), ctx = c.getContext('2d');
        c.width = SIZE; c.height = SIZE;
        var h = SIZE / 2, g = ctx.createRadialGradient(h, h, 0, h, h, h);
        g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,0.35)'); g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g; ctx.fillRect(0, 0, SIZE, SIZE);
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.moveTo(h, 1); ctx.quadraticCurveTo(h + 3, h - 3, SIZE - 1, h); ctx.quadraticCurveTo(h + 3, h + 3, h, SIZE - 1);
        ctx.quadraticCurveTo(h - 3, h + 3, 1, h); ctx.quadraticCurveTo(h - 3, h - 3, h, 1);
        ctx.fill();
        tex = new THREE.CanvasTexture(c);
      } catch (e) { tex = null; }
      return tex;
    }

    function ensure() {
      if (holder) return true;
      if (!texture()) return false;
      holder = new THREE.Group();
      holder.name = 'shineSparkles';
      opts.scene.add(holder);
      for (var i = 0; i < POOL; i++) {
        var s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false }));
        s.raycast = function () {};
        s.visible = false;
        holder.add(s);
        pool.push(s);
      }
      return true;
    }

    function take() { return pool.pop() || null; }
    function give(s) { s.visible = false; pool.push(s); }

    function bounds(g) {
      var b = new THREE.Box3().setFromObject(g);
      var r = Math.max(0.3, Math.max(b.max.x - b.min.x, b.max.z - b.min.z) / 2 + 0.1);
      return { r: r, y0: b.min.y - g.position.y, y1: b.max.y - g.position.y, size: Math.min(0.9, Math.max(0.28, r * 0.5)) };
    }

    function groupFor(key) {
      var g = SA.render.instances.get(animals, key);
      return g && g.parent && g.visible !== false ? g : null;
    }

    function burst(key, n) {
      var g = groupFor(key);
      if (!g || !ensure()) return;
      var b = bounds(g);
      for (var i = 0; i < n; i++) {
        if (pool.length <= RESERVE) return;      // the last stars are kept for the lingering glints
        var s = take();
        var a = rand() * Math.PI * 2, sp = (0.5 + rand() * 0.9) * (0.6 + b.r);
        s.material.color.setHex(TINTS[i % TINTS.length]);
        s.position.set(g.position.x + animals.position.x, g.position.y + animals.position.y + b.y0 + (b.y1 - b.y0) * (0.2 + rand() * 0.7), g.position.z + animals.position.z);
        s.visible = true;
        live.push({ s: s, vx: Math.cos(a) * sp, vy: 0.6 + rand() * 1.1, vz: Math.sin(a) * sp, t: -rand() * 0.15, size: b.size * (0.6 + rand() * 0.7) });
      }
    }

    function dropGlints(key) { glints[key].sprites.forEach(give); delete glints[key]; }

    function syncGlints() {
      Object.keys(glints).forEach(function (k) {
        if (!SA.shine.glintCount(k) || !glints[k].g.parent) dropGlints(k);
      });
      SA.shine.keys().forEach(function (k) {
        var n = SA.shine.glintCount(k);
        if (!n || glints[k]) return;
        var g = groupFor(k);
        if (!g || !ensure()) return;
        var sprites = [];
        for (var i = 0; i < n; i++) { var s = take(); if (s) { s.material.color.setHex(TINTS[i % TINTS.length]); sprites.push(s); } }
        glints[k] = { g: g, sprites: sprites, b: bounds(g), phase: rand() * 6.28 };
      });
    }

    function placeGlints() {
      Object.keys(glints).forEach(function (k) {
        var e = glints[k], alpha = SA.shine.glintAlpha(k), g = e.g, b = e.b, n = e.sprites.length;
        e.sprites.forEach(function (s, i) {
          var ang = e.phase + t * 0.5 + (i * 6.283) / n;
          var tw = Math.sin(t * 2.2 + i * 2.1 + e.phase);       // twinkle: bright, then gone, in turn
          var bright = tw > 0 ? tw * tw : 0;
          var f = 0.25 + 0.6 * ((i + 0.5) / n);
          s.position.set(g.position.x + animals.position.x + Math.cos(ang) * b.r * 0.95,
            g.position.y + animals.position.y + b.y0 + (b.y1 - b.y0) * f + Math.sin(t * 1.3 + i) * 0.05,
            g.position.z + animals.position.z + Math.sin(ang) * b.r * 0.95);
          s.material.opacity = bright * alpha;
          s.scale.setScalar(b.size * (0.45 + 0.55 * bright) * 0.9);
          s.visible = s.material.opacity > 0.02;
        });
      });
    }

    function update(dt) {
      dt = dt > 0 ? dt : 0;
      t += dt;
      live = live.filter(function (p) {
        p.t += dt;
        if (p.t >= LIFE) { give(p.s); return false; }
        if (p.t < 0) { p.s.material.opacity = 0; return true; }
        var k = p.t / LIFE;
        p.vy -= 1.2 * dt;
        p.s.position.x += p.vx * dt; p.s.position.y += p.vy * dt; p.s.position.z += p.vz * dt;
        p.s.material.opacity = 1 - k * k;
        p.s.scale.setScalar(p.size * (0.5 + Math.sin(Math.min(1, k * 1.6) * Math.PI * 0.5)));
        return true;
      });
      syncGlints();
      placeGlints();
    }

    if (SA.shine && SA.shine.on) {
      SA.shine.on(function (ev) {
        try { burst(ev.key, ev.type === 'start' ? SA.shine.BURST : SA.shine.SMALL); } catch (e) { if (root.SAT && root.SAT.error) root.SAT.error('shineSparkles.burst', e); }
      });
    }

    return { update: update, counts: function () { return { live: live.length, glints: Object.keys(glints).length, free: pool.length }; } };
  };
})(typeof window !== 'undefined' ? window : globalThis);
