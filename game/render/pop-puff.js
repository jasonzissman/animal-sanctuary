/* SA.render.createPopPuff(THREE, { parent }): a short procedural sparkle puff (AS-0272), used to hide a follower's pop-behind teleport.
 * A few small gold/white/blue four-point stars (octahedrons) burst outward from a point, drift up and shrink while they fade, ~0.5 s.
 * Visual only (no text). Primitives only; each puff owns its materials, and removes + disposes everything when it ends (no leaked meshes).
 *   puff.spawn(x, y, z)   start one puff at a world point
 *   puff.update(dt)       every frame
 *   puff.count()          live puffs (tests, perf check)
 *   puff.clear()          remove everything now
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  SA.render = SA.render || {};

  var SECONDS = 0.5, BITS = 7, TINTS = [0xffffff, 0xfff2a8, 0xbfe6ff], SPREAD = 0.9, RISE = 0.8, SIZE = 0.16;

  SA.render.createPopPuff = function (THREE, opts) {
    var parent = opts.parent, geo = null, live = [], seed = 11;
    function rand() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }

    function remove(p) {
      p.bits.forEach(function (b) { p.node.remove(b.mesh); if (b.mesh.material && b.mesh.material.dispose) b.mesh.material.dispose(); });
      parent.remove(p.node);
    }

    function spawn(x, y, z) {
      if (!geo) geo = new THREE.OctahedronGeometry(1, 0);
      var node = new THREE.Group(), bits = [];
      node.name = 'popPuff';
      node.position.set(x, y, z);
      for (var i = 0; i < BITS; i++) {
        var m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: TINTS[i % TINTS.length], transparent: true, opacity: 1, depthWrite: false }));
        m.raycast = function () {};   // never blocks a pick
        var ang = (i / BITS) * Math.PI * 2 + rand() * 0.5, sp = SPREAD * (0.5 + rand() * 0.5);
        bits.push({ mesh: m, vx: Math.cos(ang) * sp, vz: Math.sin(ang) * sp, vy: RISE * (0.4 + rand() * 0.6) });
        m.scale.set(SIZE, SIZE, SIZE);
        node.add(m);
      }
      parent.add(node);
      live.push({ node: node, bits: bits, age: 0 });
    }

    function update(dt) {
      for (var i = live.length - 1; i >= 0; i--) {
        var p = live[i];
        p.age += dt || 0;
        var k = Math.min(1, p.age / SECONDS);
        if (k >= 1) { remove(p); live.splice(i, 1); continue; }
        p.bits.forEach(function (b) {
          b.mesh.position.set(b.vx * k * SECONDS, b.vy * k * SECONDS, b.vz * k * SECONDS);
          var s = SIZE * (1 - 0.6 * k);
          b.mesh.scale.set(s, s, s);
          b.mesh.rotation.y = k * 4;
          b.mesh.material.opacity = 1 - k;
        });
      }
    }

    function clear() { live.forEach(remove); live = []; }

    return { spawn: spawn, update: update, count: function () { return live.length; }, clear: clear, SECONDS: SECONDS };
  };
})(typeof window !== 'undefined' ? window : globalThis);
