/* SA.render.createMissionRace(THREE, { scene, thing?, canvas?, camera?, getPlayer? }): draws Mission 10's race course (AS-0354): a start line with the rabbit
 * beside it, a path of small flags and the big tree with a pulsing glow ring at the end. It follows SA.missionRace (pure: where everything is). All art is
 * procedural low-poly (poles, pennant cones, a trunk and stacked cones). A flag you ran past pops a little and turns gold. The big tree is scenery: you can
 * walk round it or past it (shortcuts are allowed), only the goal circle matters.
 * On the 'talk' step a tap on the rabbit calls thing.talk(player); on the 'photo' step a tap on the big tree calls thing.snap(player) (la cámara is put in hand
 * on a first tap, like the other photo missions).
 * AS-0356: once the race is won (view().medal) a low-poly gold medal on a ribbon pops in above the player and turns until the mission ends (the finish photo shows it).
 * AS-0355: during the race (view().race) the rabbit runs the flag path with long hops, puts its head down at its carrot (an orange cone that shrinks while it
 * is eaten) and waits at the line before "ya"; flags go back to white when the race restarts. Only the course's own meshes are raycast, never the whole scene. Nothing is drawn unless the mission runs.
 * AS-0362: when the race ends the rabbit reacts (view().reaction; SA.raceReact): it hops and twirls if it won, wobbles and droops if you did. When it won, a small
 * '¡Otra vez!' bubble (an arrow loop icon + the two words) hangs at the big tree; a tap on it calls thing.retry() (the countdown then waits at the start line).
 *   update(dt)   once per frame; returns the group it manages
 *   tapAt(x, y)  client coordinates -> true when the rabbit / tree was hit and the tap counted
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  SA.render = SA.render || {};

  var POLE = 0xf4efe6, FLAGS = [0xff5d5d, 0x4da3ff], PASSED = 0xffd23f, TRUNK = 0x7a5230, LEAF = [0x2f8f4e, 0x3aa35c, 0x49b868], GLOW = 0xffe08a, LINE = 0xffffff, MEDAL = 0xffc928, MEDAL_IN = 0xfff0a0;

  function lam(THREE, c) { return new THREE.MeshLambertMaterial({ color: c }); }

  // One small flag (group-local, origin on the ground): a pole and a pennant cone that waves. Returns { group, pennant }.
  function buildFlag(THREE, color) {
    var g = new THREE.Group();
    var pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.5, 5), lam(THREE, POLE));
    pole.position.y = 0.75;
    var pennant = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.7, 3), lam(THREE, color));
    pennant.rotation.z = -Math.PI / 2;
    pennant.position.set(0.35, 1.2, 0);
    g.add(pole); g.add(pennant);
    return { group: g, pennant: pennant };
  }

  // The start line: a white strip across the way and two taller flag poles either side.
  function buildStart(THREE, r) {
    var g = new THREE.Group();
    var strip = new THREE.Mesh(new THREE.BoxGeometry(r * 2, 0.06, 0.5), lam(THREE, LINE));
    strip.position.y = 0.05;
    g.add(strip);
    [-1, 1].forEach(function (s) {
      var f = buildFlag(THREE, FLAGS[s > 0 ? 0 : 1]);
      f.group.position.x = s * r;
      f.group.scale.set(1.3, 1.3, 1.3);
      g.add(f.group);
    });
    return g;
  }

  // The big tree (about 9 m tall): a thick trunk, three stacked leaf cones, and the glow ring round its foot (returned for pulsing).
  function buildBigTree(THREE, r) {
    var g = new THREE.Group(), tree = new THREE.Group();
    var trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.85, 3.4, 7), lam(THREE, TRUNK));
    trunk.position.y = 1.7;
    tree.add(trunk);
    [[3.4, 3.8, 4.4], [2.7, 3.2, 6.4], [1.9, 2.6, 8.2]].forEach(function (c, i) {
      var cone = new THREE.Mesh(new THREE.ConeGeometry(c[0], c[1], 8), lam(THREE, LEAF[i]));
      cone.position.y = c[2];
      tree.add(cone);
    });
    g.add(tree);
    var ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.1, 4, 24), new THREE.MeshBasicMaterial({ color: GLOW, transparent: true, opacity: 0.8, depthWrite: false }));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.16;
    g.add(ring);
    return { group: g, tree: tree, ring: ring };
  }

  // The rabbit's carrot (AS-0355): an orange cone stuck point-down in the ground with a tuft of leaves; it shrinks while the rabbit eats it.
  function buildCarrot(THREE) {
    var g = new THREE.Group();
    var root = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.8, 6), lam(THREE, 0xff8a1f));
    root.rotation.x = Math.PI;
    root.position.y = 0.45;
    var top = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.4, 5), lam(THREE, 0x3aa35c));
    top.position.y = 1.05;
    g.add(root); g.add(top);
    g.scale.set(1.4, 1.4, 1.4);
    return g;
  }

  // The winner's medal (AS-0356): a gold disc with a lighter inner disc and a five-sided star, on a red and blue ribbon V. Group-local, centred on its own origin.
  function buildMedal(THREE) {
    var g = new THREE.Group();
    [[0.42, 0.1, MEDAL, 14], [0.27, 0.14, MEDAL_IN, 14], [0.16, 0.18, MEDAL, 5]].forEach(function (d) {
      var m = new THREE.Mesh(new THREE.CylinderGeometry(d[0], d[0], d[1], d[3]), lam(THREE, d[2]));
      m.rotation.x = Math.PI / 2;
      g.add(m);
    });
    [[-1, 0xff5d5d], [1, 0x4da3ff]].forEach(function (r) {
      var rib = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.62, 0.05), lam(THREE, r[1]));
      rib.position.set(r[0] * 0.17, 0.6, 0);
      rib.rotation.z = -r[0] * 0.38;
      g.add(rib);
    });
    return g;
  }

  // The '¡Otra vez!' bubble (AS-0362): a soft white ball with a little looping arrow (a torus with an arrowhead cone) so the icon reads without any text, plus the short
  // words "¡Otra vez!" on a canvas label when a canvas exists. Group-local, centred on its own origin; a tap anywhere on the ball counts (generous: the ball is big).
  function buildRetryBubble(THREE, doc) {
    var g = new THREE.Group();
    var ball = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 10), new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, emissive: 0x666666 }));
    g.add(ball);
    var loop = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.11, 6, 14, Math.PI * 1.5), lam(THREE, 0x2f8f4e));
    loop.position.z = 0.9;
    var head = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.5, 4), lam(THREE, 0x2f8f4e));
    head.position.set(0.5, 0.0, 0.9);
    head.rotation.z = Math.PI;
    g.add(loop); g.add(head);
    var label = null;
    try {
      var cv = doc && doc.createElement && doc.createElement('canvas'), cx = cv && cv.getContext && cv.getContext('2d');
      if (cx) {
        cv.width = 256; cv.height = 96;
        cx.fillStyle = 'rgba(255,255,255,0.92)'; cx.fillRect(0, 0, 256, 96);
        cx.font = '900 54px sans-serif'; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillStyle = '#24543a';
        cx.fillText('¡Otra vez!', 128, 50);
        label = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, fog: false }));
        label.raycast = function () {};
        label.scale.set(2.6, 0.98, 1);
        label.position.y = 1.7;
        g.add(label);
      }
    } catch (e) { label = null; }
    return { group: g, ball: ball };
  }

  SA.render.createMissionRace = function (THREE, opts) {
    var thing = opts.thing || SA.missionRace;
    var build = SA.render.animalBuilder(THREE);
    var group = new THREE.Group();
    group.name = 'missionRace';
    opts.scene.add(group);
    var key = null, flags = [], ring = null, bigTree = null, rabbit = null, carrot = null, medal = null, medalAt = 0, t = 0, shown = {}, popAt = {};
    var bubble = null, reactKind = null, reactAt = 0;      // AS-0362: the retry bubble and the rabbit's reaction clock

    function rebuild(cur) {
      while (group.children.length) group.remove(group.children[0]);
      flags = []; ring = null; bigTree = null; rabbit = null; carrot = null; medal = null; shown = {}; popAt = {}; bubble = null; reactKind = null;
      if (!cur) return;
      var st = buildStart(THREE, cur.start.r);
      st.position.set(cur.start.x, cur.start.y, cur.start.z);
      st.rotation.y = cur.start.face;
      group.add(st);
      cur.flags.forEach(function (f, i) {
        var fl = buildFlag(THREE, FLAGS[i % 2]);
        fl.group.position.set(f.x, f.y, f.z);
        fl.group.rotation.y = f.rotY - Math.PI / 2;       // the pennant streams toward the tree
        group.add(fl.group);
        flags.push({ g: fl.group, pennant: fl.pennant, color: FLAGS[i % 2], phase: i * 1.3 });
      });
      var bt = buildBigTree(THREE, cur.goal.r);
      bt.group.position.set(cur.goal.x, cur.goal.y, cur.goal.z);
      group.add(bt.group);
      bigTree = bt.tree; ring = bt.ring;
      var spec = SA.data.get('animals', cur.rabbit.animal);
      if (spec) {
        rabbit = build(spec, { id: spec.id, x: cur.rabbit.x, z: cur.rabbit.z, y: cur.rabbit.y, rotY: cur.rabbit.rotY });
        rabbit.scale.set(cur.rabbit.scale, cur.rabbit.scale, cur.rabbit.scale);
        rabbit.userData.baseY = cur.rabbit.y;
        group.add(rabbit);
      }
      if (cur.carrot) {
        carrot = buildCarrot(THREE);
        carrot.position.set(cur.carrot.x, SA.map && SA.map.groundHeight ? SA.map.groundHeight(cur.carrot.x, cur.carrot.z) : cur.goal.y, cur.carrot.z);
        group.add(carrot);
      }
    }

    var ease = function (u) { var c = 1.70158; return 1 + (c + 1) * Math.pow(u - 1, 3) + c * Math.pow(u - 1, 2); };

    function update(dt) {
      var cur = thing.current();
      var k = cur ? cur.key : null;
      if (k !== key) { key = k; rebuild(cur); }
      t += dt || 0;
      var v = cur && thing.view ? thing.view() : null;
      if (ring) {
        var s = 1 + Math.sin(t * 2.4) * (v && v.photo ? 0.12 : 0.06);
        ring.scale.set(s, s, 1);
        ring.material.opacity = 0.6 + Math.sin(t * 2.4) * 0.25;
      }
      var passed = (v && v.passed) || [];
      flags.forEach(function (f, i) {
        var on = passed.indexOf(i) >= 0;
        if (on && !shown[i]) { shown[i] = true; popAt[i] = t; f.pennant.material.color.setHex(PASSED); }
        if (!on && shown[i]) { shown[i] = false; f.pennant.material.color.setHex(f.color); }       // the race restarted: the flags are fresh again
        f.pennant.rotation.x = Math.sin(t * 5 + f.phase) * 0.25;       // waving in the breeze
        var u = on ? Math.min(1, (t - popAt[i]) / 0.5) : 1, sc = on ? 1 + 0.35 * Math.sin(Math.PI * ease(u)) : 1;
        f.g.scale.set(sc, sc, sc);
      });
      var rc = v && v.race;
      if (rabbit && rc) {              // the race: it runs the flag path with long hops, stops to nibble its carrot, and waits at the line before "ya"
        rabbit.position.set(rc.x, rc.y + (rc.mode === 'run' ? Math.abs(Math.sin(t * 13)) * 0.45 : rc.mode === 'eat' ? Math.abs(Math.sin(t * 9)) * 0.05 : 0), rc.z);
        rabbit.rotation.y = rc.rotY;
        rabbit.rotation.x = rc.mode === 'eat' ? 0.35 : 0;       // head down at the carrot
      } else if (rabbit) {
        rabbit.position.y = rabbit.userData.baseY + (v && v.talk ? Math.abs(Math.sin(t * 5)) * 0.18 : 0);     // it hops while it waits to be talked to
      }
      // AS-0362: the race is over: the winning rabbit celebrates, the one you beat droops funnily (the pose numbers come from the pure SA.raceReact).
      var re = v && v.reaction;
      if (rabbit && re && SA.raceReact) {
        if (re.kind !== reactKind) { reactKind = re.kind; reactAt = t; }
        var rp = SA.raceReact.pose(re.kind, t - reactAt);
        rabbit.position.set(re.x, re.y + rp.dy, re.z);
        rabbit.rotation.set(rp.rotX, re.rotY + rp.spin, rp.rotZ);
        rabbit.scale.y = rabbit.scale.x * rp.sy;
      } else if (rabbit) {
        if (reactKind) { rabbit.rotation.x = 0; rabbit.rotation.z = 0; rabbit.rotation.y = cur ? cur.rabbit.rotY : 0; reactKind = null; }       // the retry: stand up straight again
        rabbit.scale.y = rabbit.scale.x;
      }
      // The '¡Otra vez!' bubble hangs by the big tree, on the side facing the start, for as long as the rabbit's win waits for a retry.
      var showBubble = !!(v && v.retry && cur);
      if (showBubble && !bubble) { bubble = buildRetryBubble(THREE, root.document); group.add(bubble.group); }
      if (bubble) {
        bubble.group.visible = showBubble;
        if (showBubble) {
          var dx = cur.start.x - cur.goal.x, dz = cur.start.z - cur.goal.z, dl = Math.hypot(dx, dz) || 1;
          bubble.group.position.set(cur.goal.x + dx / dl * 3.2, cur.goal.y + 2.6 + Math.sin(t * 3) * 0.2, cur.goal.z + dz / dl * 3.2);
          var bs = 0.8 * (1 + Math.sin(t * 5) * 0.06);
          bubble.group.scale.set(bs, bs, bs);
          bubble.group.rotation.y = Math.atan2(dx, dz);
        }
      }
      if (carrot) {
        carrot.visible = !(rc && rc.ate);
        var cs = 1.4 * (rc && rc.eat ? Math.max(0.25, 1 - rc.eat * 0.75) : 1);
        carrot.scale.set(cs, cs, cs);
      }
      // The medal moment (AS-0356): once the race is won a medal pops in over the player's head and turns gently until the mission ends (so the finish photo shows it).
      var pl = v && v.medal && opts.getPlayer ? opts.getPlayer() : null;
      if (pl && !medal) { medal = buildMedal(THREE); medalAt = t; group.add(medal); }
      if (medal) {
        medal.visible = !!pl;
        if (pl) {
          var M = SA.raceMedal || { LIFT: 2.6, SCALE: 1.5, BOB: 0.12 };   // AS-0363: the data constants (game/mission-race-medal.js)
          var ms = M.SCALE * Math.max(0.01, ease(Math.min(1, (t - medalAt) / 0.6)));
          medal.position.set(pl.x, (pl.y || 0) + M.LIFT + Math.sin(t * 3) * M.BOB, pl.z);
          medal.rotation.y = t * 1.6;
          medal.scale.set(ms, ms, ms);
        }
      }
      return group;
    }

    function rayAt(x, y) {
      var r = opts.canvas.getBoundingClientRect();
      if (!r.width || !r.height) return null;
      var rc = new THREE.Raycaster();
      rc.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -(((y - r.top) / r.height) * 2 - 1)), opts.camera);
      return rc;
    }

    function tapAt(x, y) {
      if (!opts.canvas || !opts.camera || (SA.picking && SA.picking.isPaused && SA.picking.isPaused())) return false;
      var v = thing.view ? thing.view() : null;
      if (v && v.retry && bubble && bubble.group.visible && thing.retry) {         // AS-0362: the '¡Otra vez!' bubble: a tap starts the next try
        var rr = rayAt(x, y);
        group.updateMatrixWorld(true);
        if (rr && rr.intersectObject(bubble.ball, false).length) { var rt = thing.retry(); return !!rt && rt.status === 'retry'; }
      }
      if (!v || !(v.talk || v.photo)) return false;
      var node = v.talk ? rabbit : bigTree;
      if (!node) return false;
      var rc = rayAt(x, y);
      if (!rc) return false;
      group.updateMatrixWorld(true);
      if (!rc.intersectObject(node, true).length) return false;
      var player = opts.getPlayer && opts.getPlayer();
      if (v.talk) { var tr = thing.talk(player); return !!tr && (tr.status === 'step' || tr.status === 'complete'); }
      var res = thing.snap(player);
      if (res.status === 'nocamera' && SA.inventory && SA.inventory.equip(SA.photo ? SA.photo.CAMERA : 'camara')) {
        try { SA.audio.say('item:camara'); } catch (e) { /* sound is best effort */ }       // la cámara is now in hand: tap again
      }
      return res.status === 'complete' || res.status === 'step';
    }
    if (opts.canvas && opts.canvas.addEventListener && SA.picking && SA.picking.createTapTracker) {
      var tracker = SA.picking.createTapTracker();
      opts.canvas.addEventListener('pointerdown', function (e) { tracker.down(e.pointerId, e.clientX, e.clientY); });
      opts.canvas.addEventListener('pointermove', function (e) { tracker.move(e.pointerId, e.clientX, e.clientY); });
      opts.canvas.addEventListener('pointercancel', function () { tracker.cancel(); });
      opts.canvas.addEventListener('pointerup', function (e) {
        var tp = tracker.up(e.pointerId, e.clientX, e.clientY);
        if (tp) { try { tapAt(tp.x, tp.y); } catch (err) { /* a tap never breaks the loop */ } }
      });
    }

    // AS-0363: the medal while it hangs over the player, so the album photo's crop can include it.
    function medalNode() { return medal && medal.visible ? medal : null; }

    return { group: group, update: update, tapAt: tapAt, medalNode: medalNode };
  };
})(typeof window !== 'undefined' ? window : globalThis);
