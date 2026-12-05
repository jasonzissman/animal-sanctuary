/* SA.render.createAmbient({ animals, avoid? }): ambient life for the animal groups from buildAnimals. No THREE calls
 * (it only moves groups/meshes), so it is testable with plain objects.
 *   ambient.update(dt)         call every frame BEFORE round-fx/care-fx (they override pose while a reaction plays)
 *   ambient.hold(id, seconds?) stop one animal wandering (while inspected / cared for); no seconds = until release
 *   ambient.release(id)        let it wander again (ignored while the animal is pinned)
 *   ambient.pin(id)            the rescue mission found it: it stays put (holds until unpin; care/tap releases do not free it)
 *   ambient.unpin(id)          the mission is done or replaced: it wanders again
 *   ambient.setCue(id, cue)     the care task's visible cue: 'tangled' (a flyer hops with drooping wings), 'limp' (uneven walk), 'tremble' (scared: a small fast jitter until calmed), null
 *   ambient.setTangled(id, on)  alias of setCue(id, 'tangled' | null)
 *   ambient.flyLoop(id)         freed: one spinning circle in the air with wide wing beats, then normal again
 *   ambient.setAvoid(points)   replace the [[x, z, r?],...] points wanderers keep clear of (decor + placed props)
 * opts.getPlayer() -> { x, z } and opts.priority(key, group) (AS-0732, SA.simLod): animals far from the player update every 3rd / 6th frame
 * with their accumulated dt; pinned, cued, looping and priority animals (the friend, animals with a need) always every frame. No getPlayer = all every frame.
 * opts.trees = [{ x, z, y?, scale?, kind? }] are the canopies tree-dwellers (animal data perch: "tree") perch in.
 * Wandering comes from SA.wander (driven by traits.movement). Idle animation: breathing (group scale), ear and tail
 * wiggle, blinking (eye scale). Animals keep breathing and blinking while held, only their travel stops.
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  SA.render = SA.render || {};

  var WALK_STEP = 0.1;   // SA.wander's largest dt per call
  var PART_HOLD = 5;  // seconds an animal stays put after a tap
  var HOP_RATE = 7, HOP_HEIGHT = 0.18, DROOP = 0.6;            // tangled wing: hop speed (rad/s), height, wing droop (rad)
  var TREMBLE_RATE = 47, TREMBLE_AMP = 0.035, TREMBLE_ROLL = 0.04;   // cue 'tremble': jitter speed (rad/s), sideways shake (world units) and roll (rad)
  var LOOP_SECONDS = 1.9, LOOP_RADIUS = 1.1, LOOP_LIFT = 1.3;   // freed bird's happy loop (shorter than care-flow NEXT_MS)

  SA.render.createAmbient = function (opts) {
    var group = opts.animals, rigs = {}, hoppers = {}, t = 0;
    var data = {};
    SA.data.all('animals').forEach(function (a) { data[a.id] = a; });

    function base(m) {
      var pos = m.position || { y: 0, z: 0 };
      return { m: m, rx: m.rotation.x, ry: m.rotation.y, rz: m.rotation.z, sy: m.scale.y, py: pos.y, pz: pos.z };
    }

    // Extra pieces of a swinging part (knees, feet: `also` rows in the data) have no swing of their own: each one follows the
    // nearest main piece (its leg), turning about that leg's top, so a foot stays at the bottom of its leg.
    function attachExtras(limbs) {
      var leaders = limbs.filter(function (e) { return !e.m.userData.extra; });
      limbs.forEach(function (e) {
        e.leader = e;
        if (!e.m.userData.extra || !leaders.length) return;
        var best = Infinity, px = (e.m.position && e.m.position.x) || 0;
        leaders.forEach(function (l) {
          var d = Math.abs(((l.m.position && l.m.position.x) || 0) - px) + Math.abs(l.pz - e.pz);
          if (d < best) { best = d; e.leader = l; }
        });
      });
      return limbs;
    }

    // Live [x, z, bodyRadius] of every other GROUND animal (wander position, so a flyLoop's circle does not count), so a
    // wanderer keeps SA.spacing.GAP from them on every step. Treetop animals live in the canopy and are left out.
    // AS-0500: each wanderer owns one scratch array (and its [x, z, r] tuples), refilled in place on every step; SA.wander only reads it
    // within that step, so nothing is allocated per wander step once the pool has grown to the herd size.
    function othersOf(id) {
      var pts = [], used = 0;
      return function () {
        used = 0;
        if (rigList) {      // else called while the rigs are still being built
          for (var i = 0; i < rigList.length; i++) {
            var o = rigList[i];
            if (rigKeys[i] === id || o.perched) continue;
            var p = pts[used] || (pts[used] = [0, 0, 0]);
            p[0] = o.wx; p[1] = o.wz; p[2] = o.r;
            used++;
          }
        }
        pts.length = used;
        return pts;
      };
    }

    // Tree dwellers (animal data perch: "tree") sit on canopy branches and hop between the trees of their biome
    // (SA.perch) instead of wandering on the ground. Adapts the hopper to the SA.wander shape update() expects.
    function perchWalker(a, g, i, key) {
      var h = SA.perch.create({
        biome: a.biome, trees: opts.trees, seed: 100 + i, home: { x: g.position.x, z: g.position.z },
        bodyRadius: SA.spacing ? SA.spacing.bodyRadius(a) : 0,
        others: function () {   // the other perchers' claimed spots (sitting + flying to), so no two share or land too close
          var pts = [];
          Object.keys(hoppers).forEach(function (k) { if (k !== key) pts = pts.concat(hoppers[k].claims()); });
          return pts;
        },
      });
      hoppers[key] = h;
      return {
        update: function (dt) { var p = h.update(dt); return { x: p.x, z: p.z, y: p.y, heading: p.heading, moving: p.hopping, perched: true }; },
        hold: h.hold, release: h.release, setAvoid: function () {},
      };
    }

    // How tall the animal's visible parts stand (a hanging bat is lifted by this; the Zzz float above it).
    function topOf(g) {
      var h = 0;
      g.children.forEach(function (m) { if (!m.userData.pick && m.position && m.scale) h = Math.max(h, m.position.y + m.scale.y / 2); });
      return Math.max(0.5, h);
    }

    // Bedtime (AS-0171): a day animal dozes at dusk and through the night, a night animal by day (SA.sleep). Sleepers stop wandering
    // (hold until they wake), lie down, close their eyes and breathe slowly; SA.sleep.set tells picking, so using one only says "Shh".
    // A pinned animal (its mission is running) or one in a care cue never goes to bed.
    function bedtime(key, r, dt) {
      var want = !r.pinned && !r.cue && !r.loop && !!(SA.sleep && SA.sleep.isAsleep(r.animal));
      if (want !== r.sleeping) {
        r.sleeping = want;
        if (want) r.w.hold(); else if (!r.pinned) r.w.release();
        if (SA.sleep) SA.sleep.set(key, want);
      }
      if (SA.sleep) r.sleepAmt = SA.sleep.ease(r.sleepAmt, want, dt);
    }

    group.children.forEach(function (g, i) {
      var a = data[g.userData.animalId];
      if (!a) return;
      var key = g.name;   // rigs are per herd INSTANCE (AS-0255): every one wanders on its own from its own home and radius
      var parts = function (name) { return g.children.filter(function (m) { return !m.userData.pick && m.userData.part === name; }).map(base); };
      rigs[key] = {
        g: g, phase: i * 1.7, ears: parts('orejas'), tail: parts('cola'), eyes: parts('ojos'), cheeks: parts('mejillas'),
        gait: SA.gait.kind(a.traits.movement), amp: 0, wings: parts('alas'), legs: attachExtras(parts('patas')),
        sx: g.scale.x, sy: g.scale.y, sz: g.scale.z, animal: a, sleepAmt: 0, sleeping: false, top: topOf(g),
        wx: g.position.x, wz: g.position.z, r: SA.spacing ? SA.spacing.bodyRadius(a) : 0, perched: a.perch === 'tree' && !!SA.perch,
        w: a.perch === 'tree' && SA.perch ? perchWalker(a, g, i, key) : SA.wander.create({
          movement: a.traits.movement, biome: a.biome, home: { x: g.position.x, z: g.position.z },
          seed: 100 + i, radius: g.userData.wanderRadius, avoid: opts.avoid, others: othersOf(key), bodyRadius: SA.spacing ? SA.spacing.bodyRadius(a) : 0,
          footprint: SA.footprint && SA.animalPlan ? SA.footprint.of(a) : null,   // AS-0721: head, neck and tail stay out of trunks too
        }),
      };
      if (a.perch === 'tree' && SA.perch) g.userData.perched = true;   // up in a canopy: never blocks the walking player
    });
    // AS-0286: the rigs as arrays, built here once (rigs are only created from the group's children above, so they change only
    // when instances do), so per-frame loops (update, othersOf) allocate nothing: no Object.keys(...).forEach every frame.
    var rigKeys = Object.keys(rigs), rigList = rigKeys.map(function (k) { return rigs[k]; });

    // Flyers flap their alas (a gentle flutter while hovering, wide while travelling); walkers swing their patas from
    // the top while travelling and ease back to rest when stopped. Pick volumes are separate meshes and never move.
    function animateLimbs(r, moving, dt) {
      var G = SA.gait;
      r.amp = G.ease(r.amp, moving, Math.min(dt, 0.1));
      if (r.gait === 'flap' && r.cue === 'tangled' && !r.loop) {
        // a leaf is stuck: the wings droop and do not flap (the bird hops, see update)
        r.wings.forEach(function (e) { e.m.rotation.z = e.rz - (e.m.userData.side === 'right' ? -1 : 1) * DROOP; });
      } else if (r.gait === 'flap') {
        r.wings.forEach(function (e) { e.m.rotation.z = e.rz + G.flap(t, r.amp, e.m.userData.side, r.phase); });
      } else if (r.gait === 'swing') {
        // cue 'limp': the first paw (the one care-fx puts the thorn on) hardly swings, the others carry on
        var sore = r.cue === 'limp' && r.legs.length ? r.legs[0].leader : null;
        r.legs.forEach(function (e) {
          var l = e.leader, a = G.swing(t, r.amp, l.m.userData.side, l.m.userData.index, r.phase) * (l === sore ? G.LIMP_SORE : 1);
          e.m.rotation.x = e.rx + a;
          if (!e.m.position) return;
          if (l === e) { var s = G.pivot(e.sy, a); e.m.position.y = e.py + s.y; e.m.position.z = e.pz + s.z; }
          else { var q = G.rotateAbout(l.py + l.sy / 2, l.pz, e.py, e.pz, a); e.m.position.y = q.y; e.m.position.z = q.z; }
        });
      }
    }

    // AS-0732: advance a walker by an accumulated far-rate dt in steps SA.wander accepts (it clamps one call to 0.1 s).
    function walkFor(w, dt) {
      var p = w.update(Math.min(dt, WALK_STEP));
      for (dt -= WALK_STEP; dt > 0; dt -= WALK_STEP) p = w.update(Math.min(dt, WALK_STEP));
      return p;
    }

    // Whether a rig must update every frame whatever its distance: a pinned mission target, a care cue or loop, the following friend,
    // an animal with a need (opts.priority(key, g) says so for the last two). Everything else far from the player updates at a lower rate.
    function fullRate(r, key) { return !!(r.pinned || r.cue || r.loop || (opts.priority && opts.priority(key, r.g, frame))); }

    var frame = 0;
    function update(rawDt) {
      var LOD = SA.simLod, pl = LOD && opts.getPlayer ? opts.getPlayer() : null, nearR = pl ? LOD.near() : 0;
      frame++;
      t += Math.min(rawDt, 0.1);
      for (var ri = 0; ri < rigList.length; ri++) {
        var r = rigList[ri], id = rigKeys[ri], g = r.g, dt = rawDt, far = false;
        if (pl && rawDt > 0) {   // AS-0732: far animals run every Nth frame with the dt they collected (near ones and priority ones: every frame)
          var dist = Math.sqrt((r.wx - pl.x) * (r.wx - pl.x) + (r.wz - pl.z) * (r.wz - pl.z));
          far = dist > nearR && !fullRate(r, id);
          dt = LOD.step(r.lod || (r.lod = LOD.create(ri)), frame, dist, nearR, !far, rawDt);
          if (dt <= 0) continue;
        }
        bedtime(id, r, dt);
        var p = far ? walkFor(r.w, dt) : r.w.update(dt), idle = SA.wander.idle(t, r.phase), z = r.sleepAmt;
        var spin = 0, loopLift = 0, moving = p.moving;
        r.wx = p.x; r.wz = p.z;
        g.position.x = p.x;
        g.position.z = p.z;
        // Tangled wing: the bird hops on the ground instead of hovering. Freed: it circles once, spinning, up in the air.
        var lift = r.sleeping && r.cue !== 'tangled' ? 0 : r.cue === 'tangled' ? Math.abs(Math.sin(t * HOP_RATE + r.phase)) * HOP_HEIGHT : p.perched || r.cue === 'limp' ? 0 : p.lift;
        // Limp: the body sinks and leans on every other step; it walks on the ground (flyers too) and steps in place when held.
        var limp = r.cue === 'limp' ? SA.gait.limp(t, r.phase) : null;
        // Scared: a small fast shake (position + roll); it stops the moment the cue clears.
        var shake = r.cue === 'tremble' ? Math.sin(t * TREMBLE_RATE + r.phase) : 0;
        if (shake) { g.position.x += shake * TREMBLE_AMP; g.position.z += Math.cos(t * TREMBLE_RATE * 1.3 + r.phase) * TREMBLE_AMP * 0.6; }
        if (limp) { g.rotation.z = limp.roll; r.limped = true; }
        else if (shake) { g.rotation.z = shake * TREMBLE_ROLL; r.limped = true; }
        else if (r.limped) { g.rotation.z = 0; r.limped = false; }
        if (r.loop) {
          r.loop.t += Math.min(dt, 0.1);
          var u = Math.min(1, r.loop.t / LOOP_SECONDS), a = u * Math.PI * 2;
          g.position.x += LOOP_RADIUS * (Math.cos(a) - 1);
          g.position.z += LOOP_RADIUS * Math.sin(a);
          spin = a; loopLift = LOOP_LIFT * Math.sin(u * Math.PI); moving = true;
          if (u >= 1) r.loop = null;
        }
        g.position.y = (p.perched ? p.y : SA.player && SA.player.heightAt ? SA.player.heightAt(p.x, p.z) : SA.map.groundHeight(p.x, p.z)) + lift + loopLift - (limp ? limp.dip : 0);
        g.rotation.y = p.heading + spin;
        // Asleep (z 0..1): a slow deep breath, a lower rounder body (lying down / tucked in), still ears and tail, eyes shut. A bat
        // (sleepPose 'hang') turns upside down about its feet and is lifted by its height so it hangs where it perched.
        var breath = idle.breath, squash = 1;
        if (z > 0) {
          breath = idle.breath * (1 - z) + (1 + 0.05 * Math.sin(t * 1.3 + r.phase)) * z;
          squash = 1 - 0.3 * z;
          if (r.animal.sleepPose === 'hang') { g.rotation.z = Math.PI * z; g.position.y += r.top * z; r.hung = true; squash = 1; }
        } else if (r.hung) { g.rotation.z = 0; r.hung = false; }
        g.scale.set(r.sx / Math.sqrt(breath) * (1 + 0.12 * (1 - squash)), r.sy * breath * squash, r.sz / Math.sqrt(breath) * (1 + 0.12 * (1 - squash)));
        r.ears.forEach(function (e) { e.m.rotation.z = e.rz + idle.wiggle * (1 - z) * 0.25 * (e.m.userData.side === 'right' ? -1 : 1); });
        r.tail.forEach(function (e) { e.m.rotation.y = e.ry + idle.wiggle * (1 - z) * 0.5; });
        r.eyes.forEach(function (e) { e.m.scale.y = e.sy * (1 - 0.9 * Math.max(idle.blink, z)); });
        animateLimbs(r, !r.sleeping && (r.cue === 'limp' || (moving &&!(r.cue === 'tangled' && !r.loop))), dt);
        // Rosy cheeks sparkle: a quick shimmering pulse (phase-shifted per cheek).
        r.cheeks.forEach(function (e, k) { e.m.scale.y = e.sy * (1 + 0.3 * Math.abs(Math.sin(t * 5 + r.phase + k * 1.3))); });
      }
    }

    // Every control takes an instanceId ('conejo#2') or a species id (AS-0255: the tapped / nearest instance, SA.render.instances.get).
    // A species id is resolved once and remembered while the animal is pinned, so unpin() frees the SAME instance.
    var pinnedKey = {};
    function rigFor(id) {
      if (rigs[id]) return rigs[id];
      var g = SA.render.instances.get(group, id);
      return g ? rigs[g.name] : undefined;
    }
    function hold(id, seconds) { var r = rigFor(id); if (r) r.w.hold(seconds); }
    // A pinned animal (its rescue mission is running) never wanders: release() (care finishing, tap holds ending) is ignored
    // until unpin(), so it stays exactly where it was found, from the find until the photo.
    function release(id) { var r = rigFor(id); if (r && !r.pinned) r.w.release(); }
    function pin(id) { var r = rigFor(id); if (r) { r.pinned = true; r.w.hold(); pinnedKey[id] = r; } }
    function unpin(id) { var r = pinnedKey[id] || rigFor(id); delete pinnedKey[id]; if (r) { r.pinned = false; r.w.release(); } }
    // Visible cue of a care task (action.cue, picked by value, never by animal id): 'tangled' = hops with drooping wings instead
    // of flying; 'limp' = uneven walk (SA.gait.limp, the first paw hardly swings); null = normal again.
    function setCue(id, cue) { var r = rigFor(id); if (r) r.cue = cue || null; }
    // The old alias: setTangled(id, false) only clears a tangled cue, never someone else's limp.
    function setTangled(id, on) { var r = rigFor(id); if (on) setCue(id, 'tangled'); else if (r && r.cue === 'tangled') setCue(id, null); }
    // Freed: one happy spinning circle in the air with wide wing beats (LOOP_SECONDS), then back to normal.
    function flyLoop(id) { var r = rigFor(id); if (r) { r.cue = null; r.loop = { t: 0 }; } }

    // The pick hook runs after the renderer noted the tapped instance (instances.tapped), so the species id resolves to that one.
    if (SA.picking && SA.picking.onPick) SA.picking.onPick(function (pick) { if (pick && pick.animalId) hold(pick.animalId, PART_HOLD); });

    function setAvoid(points) { rigList.forEach(function (r) { r.w.setAvoid(points); }); }

    // AS-0628 debug (SA.debug.applyCanopy): puts the first instance of this species on the branches of one palm (SA.perch hops it between that
    // tree's spots), whatever its usual habits. False when the species has no instance in the scene.
    function debugPerch(animalId, tree) {
      var r = rigFor(animalId);
      if (!r || !SA.perch || !tree) return false;
      var h = SA.perch.create({ biome: SA.map.biomeAt(tree.x), trees: [tree], seed: 100, home: { x: tree.x, z: tree.z }, bodyRadius: r.r });
      r.w = {
        update: function (dt) { var p = h.update(dt); return { x: p.x, z: p.z, y: p.y, heading: p.heading, moving: p.hopping, perched: true }; },
        hold: h.hold, release: h.release, setAvoid: function () {},
      };
      r.perched = true; r.g.userData.perched = true; r.sleeping = false;
      return true;
    }

    return { debugPerch: debugPerch, update: update, hold: hold, release: release, pin: pin, unpin: unpin, setCue: setCue, setTangled: setTangled, flyLoop: flyLoop, setAvoid: setAvoid, rigs: rigs, rigKeys: rigKeys, rigList: rigList };   // AS-0500: the cached arrays, for per-frame loops (sleep-fx)
  };
})(typeof window !== 'undefined' ? window : globalThis);
