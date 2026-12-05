/* SA.render.createCareFx(THREE, { animals }): the 3D side of a care task (procedural spots + sparkles).
 * The camera is never moved: care happens from the chase camera behind the player.
 *   fx.show(task)        spots (red scrape, brush tangles, leaf, thorn by the task) on every instance of task.part
 *   fx.scrub(spotsLeft)  keeps only the first `spotsLeft` spots; each removed spot bursts into sparkles
 *                        -> number removed; the spots that stay loosen (leaf tilts, thorn slides out) (AS-0542)
 *   fx.point()           AS-0701: the thorn bits bob for ~1 s ("this one", after a tap on a paw without the thorn). A thorn task also
 *                        enlarges the thorny paw's pick volumes (SA.thornPaw.GROW) until hide()/the next show()
 *   fx.sparkle()         a sparkle burst on the task's part (a pet takes no bit off)
 *   fx.hide()            removes any leftover spots
 *   fx.free(animalId, cue)  a cue task finished: clears the animal's cue (ambient.setCue null); cue 'tangled' also starts the
 *                        happy flyLoop. fx.fly(animalId) is free(animalId, 'tangled').
 *                        task.cue picks the look: 'tangled' = flat green leaf bits on ONE wing and the bird hops, not flies;
 *                        'limp' = a small thorn on ONE paw and the animal limps (never chosen by animal id)
 *                        'tremble' = no bits: the animal shakes (ambient) until free() clears the cue
 *   AS-0702: show() also marks the task's part ON the animal (game/render/part-target-fx.js: a bobbing yellow arrow above it and a pulsing
 *                        glow on it; SA.partTarget picks the one thorny paw / tangled wing) and turns the player toward the animal when
 *                        the part is not comfortably in view (opts.rig + opts.camera; the thorn is a big bright cone sticking out of the paw)
 *   opts.picking         optional: lets the glow hand a mesh back to picking's hover glow (restGlow)
 *   opts.ambient         optional SA.render.createAmbient: the animal being cared for stands still until hide()
 *   fx.update(dt)        call every frame (animates the sparkle particles)
 * Spots are small flattened spheres added to the animal group (part meshes are non-uniformly scaled, so they are
 * not children of the part), placed on the part's surface from its position and scale.
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  SA.render = SA.render || {};

  var SPARK = [0xffffff, 0xfff2a8, 0x9fdcff];
  var LIFE = 0.8;
  var POINT_S = 1;      // AS-0701: seconds the thorny paw's thorn bobs after a tap on another paw

  SA.render.createCareFx = function (THREE, opts) {
    var animals = opts.animals, ambient = opts.ambient || null, held = null;
    var geo = new THREE.SphereGeometry(1, 7, 5);
    var tangleMats = [new THREE.MeshLambertMaterial({ color: 0xb08a4a }), new THREE.MeshLambertMaterial({ color: 0x8a6a34 })];
    var leafMats = [new THREE.MeshLambertMaterial({ color: 0x4caf50 }), new THREE.MeshLambertMaterial({ color: 0x7a5a2e })];   // leaf, twig
    var thornGeo = new THREE.ConeGeometry(0.4, 1.4, 6);
    // AS-0702: a BRIGHT thorn (hot orange-red, glowing a little on its own) that a child can spot from the chase camera; not brown / green like the fur.
    var thornMats = [new THREE.MeshLambertMaterial({ color: 0xff4a1c, emissive: 0xff3b00, emissiveIntensity: 0.55 }),
      new THREE.MeshLambertMaterial({ color: 0xff9d2e, emissive: 0xff7a00, emissiveIntensity: 0.55 })];
    var targetFx = SA.render.createPartTargetFx ? SA.render.createPartTargetFx(THREE, { picking: opts.picking }) : null;   // AS-0702: arrow + glow on the target part
    var group = null, spots = [], bits = [], lastSpot = null, partPos = null;
    var seed = 1;
    function rand() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }

    // AS-0701: while a thorn task runs, the thorny paw's invisible pick volumes (leg + foot) are enlarged so a tap on or near it counts.
    // The base size picking re-fits from (userData.basePick) is grown too, and put back by clear().
    var grown = [], pointT = 0;
    function growPaw(g, animalId) {
      var vols = (g.userData && g.userData.pickVolumes) || [], grow = SA.thornPaw ? SA.thornPaw.GROW : 1;
      vols.forEach(function (v) {
        var u = v.userData;
        if (!SA.thornPaw || u.part !== 'patas' || SA.thornPaw.paw(animalId, u) !== 'thorny') return;
        var base = u.basePick || [v.scale.x, v.scale.y, v.scale.z];
        grown.push({ v: v, base: base.slice(), had: !!u.basePick });
        u.basePick = base.map(function (n) { return n * grow; });
        v.scale.set(u.basePick[0], u.basePick[1], u.basePick[2]);
      });
    }
    function ungrowPaws() {
      grown.forEach(function (e) {
        if (e.had) e.v.userData.basePick = e.base; else delete e.v.userData.basePick;
        e.v.scale.set(e.base[0], e.base[1], e.base[2]);
      });
      grown = [];
    }

    function clear() {
      if (targetFx) targetFx.hide();
      ungrowPaws();
      pointT = 0;
      spots.forEach(function (s) { if (s.parent) s.parent.remove(s); });
      spots = [];
      lastSpot = null;
    }

    function partMeshes(g, part) {
      return g.children.filter(function (m) { return !m.userData.pick && m.userData.part === part; });
    }

    // AS-0702: "the camera frames that paw". The chase camera itself never moves (one constant view); when the target part is not comfortably on
    // screen, the player turns toward the animal (rig.glideTo) and the camera swings round behind them. Once per task; optional (opts.rig + opts.camera).
    function frameTarget(targets) {
      var rig = opts.rig;
      if (!rig || !SA.partTarget || !targets.length || typeof rig.getState !== 'function' || typeof rig.glideTo !== 'function') return;
      var m = targets[0], p = new THREE.Vector3(m.position.x, m.position.y, m.position.z);
      group.localToWorld(p);
      var st = rig.getState();
      if (!st || typeof st !== 'object') return;
      var aspect = opts.camera && opts.camera.aspect;
      if (SA.partTarget.needsFrame({ x: p.x, y: p.y, z: p.z }, st, aspect)) rig.glideTo(group.position.x, group.position.z);
    }

    function show(task) {
      clear();
      group = SA.render.instances.forTask(animals, task.animalId);   // AS-0255 / AS-0479: the pinned instance, else the tapped / nearest one; ambient is keyed by group.name
      if (!group) return false;
      var meshes = partMeshes(group, task.part);
      if (task.part && !meshes.length) return false;      // a feed task has no part: only the zoom below
      // AS-0702: the part mesh(es) the task is ABOUT (one paw / wing for a cue task): the spots sit on the first, the arrow + glow mark them all.
      var picked = SA.partTarget ? SA.partTarget.pick(task, meshes.map(function (m) { return m.userData; })) : (meshes.length ? [0] : []);
      var targets = picked.map(function (i) { return meshes[i]; });
      if (!targets.length) targets = meshes.slice(0, 1);
      partPos = targets.length ? targets[0].position.clone() : null;
      if (targetFx && targets.length) targetFx.show(group, targets);
      frameTarget(targets);
      // The look follows task.cue ('tangled' leaf bits, 'limp' thorn bits), never the animal: both sit on ONE part mesh.
      var cue = task.cue || (task.tangled ? 'tangled' : null);
      var palette = task.kind === 'cepillar' ? tangleMats
        : cue === 'tangled' ? leafMats : thornMats;   // tangled / leaf / thorn (no scrape or dirty spots since AS-0455 / AS-0459)
      var count = task.kind === 'acariciar' || task.kind === 'beber' ? 0 : task.spots;      // petting la barriga / a drink has nothing to clear
      if (cue && ambient && ambient.setCue) ambient.setCue(group.name, cue);   // the bird hops / the animal limps
      else if (cue === 'tangled' && ambient && ambient.setTangled) ambient.setTangled(group.name, true);
      for (var i = 0; task.part && i < count; i++) {
        var m = cue ? targets[0] : meshes[i % meshes.length];      // a stuck leaf / thorn is on ONE wing / paw
        var spot = new THREE.Mesh(cue === 'limp' ? thornGeo : geo, palette[i % 2]);
        // a point on the ellipsoid around the part, biased upward so the spot shows from the tilted camera
        var a = rand() * Math.PI * 2, el = rand() * 1.1 - 0.1, h = Math.sqrt(Math.max(0, 1 - el * el));
        spot.position.set(m.position.x + Math.cos(a) * h * m.scale.x * 0.5,
          m.position.y + el * m.scale.y * 0.5, m.position.z + Math.sin(a) * h * m.scale.z * 0.5);
        var r = Math.min(0.14, Math.max(0.05, Math.min(m.scale.x, m.scale.y, m.scale.z) * 0.4)) * (0.8 + rand() * 0.4);
        if (cue === 'tangled') { r *= 1.3; spot.scale.set(r * 1.8, r * 0.3, r * 1.1); spot.rotation.set(0, a, 0.4 * (i - 1)); }   // flat leaf bits
        else if (cue === 'limp') {                  // AS-0702: a BIG bright thorn rooted in the paw's surface and sticking out and up, clear of the fur
          a = Math.atan2(m.position.z, m.position.x) + (rand() - 0.5) * 1.0;     // away from the body (never between the legs), a little spread per thorn
          var len = Math.max(0.5, Math.min(0.9, m.scale.y * 1.4)), up = 0.8, flat = Math.cos(up);
          var dir = new THREE.Vector3(Math.cos(a) * flat, Math.sin(up), Math.sin(a) * flat);
          var base = new THREE.Vector3(m.position.x + Math.cos(a) * m.scale.x * 0.5, m.position.y - m.scale.y * 0.2 + i * 0.05, m.position.z + Math.sin(a) * m.scale.z * 0.5);
          spot.scale.setScalar(len / 1.4);
          spot.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
          spot.position.copy(base).addScaledVector(dir, len * 0.4);   // the cone's base is just inside the paw, the rest sticks out
        } else spot.scale.set(r, r * 0.6, r);
        spot.userData = { spot: true, index: i, cue: cue, dx: Math.cos(a), dz: Math.sin(a) };
        group.add(spot);
        spots.push(spot);
      }
      if (cue === 'limp') growPaw(group, task.animalId);
      if (ambient) { if (held) ambient.release(held); held = group.name; ambient.hold(held); }
      return true;
    }

    function burst(at) {
      for (var i = 0; i < 6; i++) {
        var b = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: SPARK[i % SPARK.length], transparent: true }));
        b.scale.setScalar(0.07);
        b.position.copy(at);
        group.localToWorld(b.position);
        b.userData = { vx: (rand() - 0.5) * 3, vy: 2 + rand() * 2, vz: (rand() - 0.5) * 3, t: 0 };
        group.parent.add(b);
        bits.push(b);
      }
    }

    // Returns how many spots came off (0 for a pet: the flow then calls sparkle()). AS-0542: the spots that stay LOOSEN a little each
    // tug: a leaf bit tilts more and lifts, a thorn slides out along its own direction.
    function scrub(spotsLeft) {
      var removed = 0;
      if (spotsLeft <= 0 && targetFx) targetFx.hide();     // the task is done: the arrow and glow go away with the last bit
      while (spots.length > Math.max(0, spotsLeft)) {
        var s = spots.pop();
        lastSpot = s.position.clone();
        if (group && group.parent) burst(s.position);
        if (s.parent) s.parent.remove(s);
        removed += 1;
      }
      spots.forEach(function (sp) {
        var d = sp.userData;
        if (d.cue === 'tangled') { sp.rotation.z += 0.35; sp.position.y += 0.012; }
        else if (d.cue === 'limp') { sp.position.x += d.dx * 0.03; sp.position.z += d.dz * 0.03; }
      });
      return removed;
    }

    // A small sparkle burst on the part being helped (a pet or a brush stroke that takes no bit off).
    function sparkle() {
      if (group && group.parent && partPos) burst(partPos);
    }

    function uncue(animalId) {
      if (ambient.setCue) ambient.setCue(animalId, null);
      else if (ambient.setTangled) ambient.setTangled(animalId, false);
    }

    // The task's cue is solved ('limp': the animal walks normally at once; 'tangled': it also flies a happy loop).
    function free(animalId, cue) {
      if (!ambient) return;
      var key = held || animalId;   // the instance the task is on (group.name), not just its species
      uncue(key);
      if (cue === 'tangled' && ambient.flyLoop) ambient.flyLoop(key);
    }

    // Tangled wing done: the bird flaps, spins and flies a happy loop (ambient.flyLoop); it is free to fly again.
    function fly(animalId) { free(animalId, 'tangled'); }

    function hide() {
      clear();
      if (ambient && held) { uncue(held); ambient.release(held); held = null; }
    }

    // AS-0701: "this one": the thorn bits on the thorny paw bob up and down for ~1 s (thin: update() does the animating).
    function point() { if (spots.length) pointT = POINT_S; }

    function update(dt) {
      if (targetFx) targetFx.update(dt);
      if (pointT > 0) {
        pointT = Math.max(0, pointT - dt);
        var lift = pointT > 0 ? Math.abs(Math.sin((POINT_S - pointT) * Math.PI * 4)) * 0.12 : 0;
        spots.forEach(function (s) { if (s.userData.baseY === undefined) s.userData.baseY = s.position.y; s.position.y = s.userData.baseY + lift; });
        if (!pointT) spots.forEach(function (s) { delete s.userData.baseY; });
      }
      bits = bits.filter(function (b) {
        var d = b.userData;
        d.t += dt;
        if (d.t >= LIFE) { if (b.parent) b.parent.remove(b); b.material.dispose(); return false; }
        d.vy -= 6 * dt;
        b.position.x += d.vx * dt; b.position.y += d.vy * dt; b.position.z += d.vz * dt;
        b.material.opacity = 1 - d.t / LIFE;
        return true;
      });
    }

    return { show: show, scrub: scrub, sparkle: sparkle, point: point, fly: fly, free: free, hide: hide, update: update, spotCount: function () { return spots.length; } };
  };
})(typeof window !== 'undefined' ? window : globalThis);
