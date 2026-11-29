/* SA.render.createWadeRipple(THREE, { parent }): a small procedural splash at the player's feet while wading (AS-0303).
 * One thin pale-blue ring grows and fades on the water, and a few round droplets hop up and fall back, ~0.6 s. Visual only (no text).
 * Primitives only; each ripple owns its materials and removes + disposes everything when it ends (no leaked meshes). A cap on
 * live ripples keeps a long wade cheap. The camera rig calls hooks.wade(x, y, z) on every wet footstep.
 *   ripple.spawn(x, y, z)  start one at a world point (y = the feet)
 *   ripple.update(dt)      every frame
 *   ripple.count()         live ripples (tests, perf check)
 *   ripple.clear()         remove everything now
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  SA.render = SA.render || {};

  var SECONDS = 0.6, DROPS = 5, MAX_LIVE = 6, RING_R0 = 0.15, RING_R1 = 0.75, DROP_SIZE = 0.06, HOP = 0.45, SPREAD = 0.35;

  SA.render.createWadeRipple = function (THREE, opts) {
    var parent = opts.parent, ringGeo = null, dropGeo = null, live = [], seed = 5;
    function rand() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }

    function remove(r) {
      r.node.children.slice().forEach(function (m) { r.node.remove(m); if (m.material && m.material.dispose) m.material.dispose(); });
      parent.remove(r.node);
    }

    function spawn(x, y, z) {
      if (!ringGeo) { ringGeo = new THREE.RingGeometry(0.85, 1, 20); dropGeo = new THREE.SphereGeometry(1, 6, 4); }
      while (live.length >= MAX_LIVE) remove(live.shift());
      var node = new THREE.Group(), drops = [];
      node.name = 'wadeRipple';
      node.position.set(x, y + 0.06, z);
      var ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xdff4ff, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide }));
      ring.rotation.x = -Math.PI / 2;
      ring.raycast = function () {};   // never blocks a pick
      node.add(ring);
      for (var i = 0; i < DROPS; i++) {
        var m = new THREE.Mesh(dropGeo, new THREE.MeshBasicMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.9, depthWrite: false }));
        m.raycast = function () {};
        var ang = (i / DROPS) * Math.PI * 2 + rand() * 0.8;
        drops.push({ mesh: m, dx: Math.cos(ang) * SPREAD * (0.5 + rand() * 0.5), dz: Math.sin(ang) * SPREAD * (0.5 + rand() * 0.5), hop: HOP * (0.6 + rand() * 0.4) });
        m.scale.set(DROP_SIZE, DROP_SIZE, DROP_SIZE);
        node.add(m);
      }
      parent.add(node);
      live.push({ node: node, ring: ring, drops: drops, age: 0 });
    }

    function update(dt) {
      for (var i = live.length - 1; i >= 0; i--) {
        var r = live[i];
        r.age += dt || 0;
        var k = Math.min(1, r.age / SECONDS);
        if (k >= 1) { remove(r); live.splice(i, 1); continue; }
        var rad = RING_R0 + (RING_R1 - RING_R0) * k;
        r.ring.scale.set(rad, rad, rad);
        r.ring.material.opacity = 0.8 * (1 - k);
        r.drops.forEach(function (d) {
          d.mesh.position.set(d.dx * k, d.hop * 4 * k * (1 - k), d.dz * k);   // a little arc up and back down
          d.mesh.material.opacity = 0.9 * (1 - k * k);
        });
      }
    }

    function clear() { live.forEach(remove); live = []; }

    return { spawn: spawn, update: update, count: function () { return live.length; }, clear: clear, SECONDS: SECONDS, MAX_LIVE: MAX_LIVE };
  };
})(typeof window !== 'undefined' ? window : globalThis);
