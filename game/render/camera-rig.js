/* SA.render.createCameraRig(THREE, canvas, camera, hooks): input -> the avatar -> ONE fixed chase view (SA.chaseCam) -> THREE camera.
 * The camera never takes input: no mouse/touch orbit, no tilt, no zoom (wheel or pinch), no orbit keys or buttons. It sits at a
 * fixed distance behind and above the avatar, swings round behind it as it turns, and keeps the whole avatar in the lower part of the
 * screen. The only corrections are safety ones: never under the terrain or inside a peak, and never through the station's walls or
 * ceiling (a wall pull-in shrinks distance and height together, so the avatar stays at the same screen spot).
 * Jason (2026-11-30): "one constant camera view that always works and doesn't change really ever". See docs/DIRECTION.md "Camera".
 * Pointer events cover mouse AND touch: a shift- or right/middle-button drag, or two fingers, walk the avatar (pan); a plain drag does
 * nothing, and a press that never travels past the tap threshold is a tap (animals, parts).
 * Keys: arrows/WASD walk and turn, hold Shift to run, Space hops (SA.jump: a vertical `lift` only, never a climb), C climbs.
 * glideTo() turns the player toward a point (eased ~300 ms with SA.turn; any walking input cancels the turn); the camera follows.
 * hooks.canOrbit(event) -> false lets a press start something else (e.g. brushing a part).
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  SA.render = SA.render || {};

  var KEYS = {
    ArrowLeft: [-1, 0], a: [-1, 0], A: [-1, 0], ArrowRight: [1, 0], d: [1, 0], D: [1, 0],
    ArrowUp: [0, -1], w: [0, -1], W: [0, -1], ArrowDown: [0, 1], s: [0, 1], S: [0, 1],
  };
  SA.render.createCameraRig = function (THREE, canvas, camera, hooks) {
    var C = SA.camera, B = SA.map.BOUNDS, CC = SA.chaseCam;
    var threshold = (SA.picking && SA.picking.DRAG_THRESHOLD) || 10;
    // hooks.chase = { obstacles() -> [[x, z, r], ...] }: WASD/arrows walk the SA.player avatar (up/down = walk,
    // left/right = turn), the camera follows from behind (nothing else moves it), and pan gestures
    // (shift/right drag, two fingers) walk the player so touch screens can still move.
    // hooks.chase.pricklies() -> [[x, z, r], ...]: the cacti (SA.blocking.pricklies); touching one knocks the player back (SA.prick).
    // hooks.chase.trees() -> [{ x, z, y?, scale?, kind? }]: the climbable trees (SA.climb); the player state carries y and climb.
    var player = SA.climb.step(SA.player.spawn(), {}, 0), moving = false, camY = player.y || 0;   // camY: eased height of the avatar's feet
    var camYaw = CC.yawFor(player.heading);   // the camera's yaw: eased round behind the avatar
    var wallK = 1;                // eased 0..1 share of the full distance kept when a station wall is in the way (avatar INSIDE the room)
    var outK = 1;                 // AS-0688: the same share while the avatar is OUTSIDE the walls (never below MIN_PULL); see update() / updatePull
    var frontOpenNow = false, frontClosing = false;   // the station's front wall is open for the wanted camera spot / easing shut (AS-0672)
    var pointers = {};          // id -> { x, y, sx, sy, mode, moved }
    var held = {};                // key -> true
    var stickX = 0, stickY = 0;   // on-screen joystick (unit disc, +y down): walks the player like the arrow keys
    var pinchDist = 0, mid = null;
    var isRunning = false;        // moved forward at run speed this frame (the avatar plays a faster stride)
    var jumpHeld = false;       // Space held (SA.jump needs a release between hops)
    var steps = SA.footsteps ? SA.footsteps.create() : null;   // footstep timer (AS-0118)
    var moveSnd = SA.movesound ? SA.movesound.create() : null;   // splash on entering water, leaf rustle while climbing (AS-0120)
    var hop = SA.jump ? SA.jump.create() : null;   // { lift, vy, air, ... }: the avatar is drawn at y + lift; reach still uses y
    var prick = SA.prick ? SA.prick.create() : { lift: 0, hurt: 0 };   // cactus knockback (SA.prick): its lift/hurt ride on the avatar
    var jumpTap = false;       // the on-screen jump button was tapped: one frame of "Space pressed" (same one-hop-per-landing rule)
    var run = false;            // Shift held: the avatar runs (SA.player RUN_SPEED) while moving forward
    var autoTimer = null;      // SA.climb.autoStep push timer (AS-0157): pushing forward into a tree for AUTO_CLIMB_MS climbs it
    var turn = null;           // eased avatar turn from glideTo (SA.turn); any walking/turning input cancels it (AS-0089)
    var baseFov = typeof camera.fov === 'number' ? camera.fov : C.DEFAULTS.fovDeg;   // never changed: one constant view

    function viewH() { return canvas.clientHeight || 600; }
    function ids() { return Object.keys(pointers); }
    function spread() {
      var k = ids(), a = pointers[k[0]], b = pointers[k[1]];
      return Math.sqrt((a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y));
    }
    function midpoint() {
      var k = ids(), a = pointers[k[0]], b = pointers[k[1]];
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    }

    // The full chase view for this frame, after the station-wall pull-in (wallK) and the terrain / peak / ceiling safety lifts.
    // The safe eye height (world y) for a camera `pull` * the usual distance behind (pull < 1: AS-0682 pulled in over steep terrain).
    function safeY(pull) {
      var e = CC.pose(player, camYaw, camY, baseFov, null, wallK, undefined, pull).eye;
      var py = SA.map.cameraHeight(e.y, e.x, e.z, undefined, player.y);   // never under the terrain (player.y: a bridge deck is the floor, AS-0305)
      py = foliageLift(e, py);
      if (SA.station && SA.station.room && !player.climb) py = C.roomHeight(py, player, SA.station.room());   // below the station ceiling (AS-0519)
      if (SA.peaks && SA.peaks.cameraY) py = SA.peaks.cameraY(e.x, py, e.z, player.x, (player.y || 0) + 1, player.z, 0.4);   // never inside a peak (AS-0214)
      return py;
    }
    // AS-0682: outside the station walls the eye may never look down steeper than SA.chaseCam.MAX_ELEV. A terrain / peak / bush lift past
    // that pulls the camera IN toward the avatar (pullK) instead of tilting over it; the height is capped as the last resort.
    var pullK = 1;
    function view() {
      var py = safeY(pullK);
      if (wallK > 0.999 && !player.climb) py = Math.min(py, camY + CC.maxHeight(pullK));
      return CC.pose(player, camYaw, camY, baseFov, null, wallK, py - camY, pullK);   // re-aimed from the safe height: the avatar stays framed
    }
    function updatePull(dt) {
      if (wallK <= 0.999 || player.climb) { pullK = 1; return; }
      pullK = Math.min(CC.pullFor(pullK, function (p) { return safeY(p) - camY; }, dt), outK);   // AS-0688: a wall behind an avatar outside pulls in like a pull
    }
    function apply() {
      var v = view();
      camera.position.set(v.eye.x, v.eye.y, v.eye.z);
      camera.lookAt(v.look.x, v.look.y, v.look.z);
    }
    // AS-0662 / AS-0677: bushes and low foliage the eye would sit inside (a slope keeps the eye only ~0.6 m over the ground, bushes are ~1 m
    // tall). The eye is lifted just over them by at most FOLIAGE_LIFT m, at the SAME distance: pulling it in (as for a wall) raised it toward
    // a near top-down shot with no horizon. On open ground the eye is ~3 m up and nothing changes.
    var FOLIAGE_LIFT = 1.2;
    function foliageLift(eye, y) {
      if (!SA.groundCoverPlan || !SA.groundCoverPlan.foliageNear || !C.foliageLift) return y;
      return C.foliageLift({ x: eye.x, y: y, z: eye.z }, SA.groundCoverPlan.foliageNear(eye.x, eye.z, 3), camY + CC.DEFAULTS.height + FOLIAGE_LIFT);
    }
    // Share of the full distance the camera may keep: the station's walls (and its room, from inside) pull it in. Bushes only lift it a
    // little (foliageLift); trees, rocks, props and animals never move the camera (Jason 2026-11-30: one constant view).
    // forceOpen: the keep as if the wanted spot were out the open front (AS-0672: the ceiling for the eased front close). frontOpenNow
    // records whether the front is open for the real wanted spot.
    var insideNow = false;   // the avatar stands inside the station room (set by wallKeep)
    function wallKeep(forceOpen) {
      if (player.climb) { frontOpenNow = false; insideNow = false; return 1; }
      var full = CC.DEFAULTS.back, y = camYaw * Math.PI / 180, st = SA.station && SA.station.layout ? SA.station : null;
      var want = { x: player.x + Math.sin(y) * full, z: player.z + Math.cos(y) * full };
      var walls = st ? st.layout().walls : [], room = st && st.room ? st.room() : null, inside = !!room && C.inRoom(player, room);
      var open = inside && C.frontOpen(want, room);
      insideNow = inside;
      if (!forceOpen) frontOpenNow = open;
      if (inside && (open || forceOpen)) walls = C.withoutFront(walls, room);   // AS-0670: the front wall is see-through: the camera may sit out the door
      var k = C.clearPath(player, want, null, null, walls) / full;
      if (inside) k = Math.min(k, C.roomClear(player, want, room, null, forceOpen) / full);
      return isFinite(k) ? Math.max(0, Math.min(1, k)) : 1;
    }
    // The current view in SA.camera orbit-state form, measured from the avatar's (eased) feet height camY: SA.camera.position(s) is the eye
    // and (x, lookY, z) a point on the view axis. The look point is taken one camera distance ahead, so pitch stays well inside SA.camera's range.
    function stateNow() {
      var v = view(), y = camYaw * Math.PI / 180, ux = Math.sin(y), uz = Math.cos(y);
      var hd = CC.DEFAULTS.back, aim = CC.DEFAULTS.aimDist, dip = (v.eye.y - v.look.y) / aim;
      var up = v.eye.y - camY;
      return { x: v.eye.x - ux * hd, z: v.eye.z - uz * hd, dist: Math.hypot(hd, up), yaw: camYaw,
        pitch: Math.atan2(up, hd) * 180 / Math.PI, lookY: up - dip * hd };
    }
    function obstacles() { return hooks && hooks.chase && hooks.chase.obstacles ? hooks.chase.obstacles() : []; }
    /** True during the climb up/down animation (no hopping then); standing in the canopy is not "climbing". */
    function climbing() { return !!player.climb && !SA.climb.onTop(player); }
    function trees() { return hooks && hooks.chase && hooks.chase.trees ? hooks.chase.trees() : []; }
    function panWith(dx, dy) {
      if (player.climb) return;   // up a tree you walk with the keys / stick only
      turn = null;
      var s = stateNow();
      var m = C.panByPixels({ x: player.x, z: player.z, dist: s.dist, yaw: s.yaw, pitch: s.pitch }, dx, dy, viewH(), B);
      player = SA.climb.step({ x: m.x, z: m.z, heading: player.heading }, {}, 0, obstacles());
    }
    /** Climb up when next to a tree, down when up one (the climb button, Space and C). Returns the new prompt. */
    function toggleClimb() {
      player = SA.climb.toggle(player, trees());
      return SA.climb.prompt(player, trees());
    }

    function modeFor(e) {
      if (hooks && hooks.canOrbit && !hooks.canOrbit(e)) return 'none';
      return e.button === 1 || e.button === 2 || e.shiftKey ? 'pan' : 'orbit';
    }
    function onDown(e) {
      pointers[e.pointerId] = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, mode: modeFor(e), moved: false };
      if (canvas.setPointerCapture) { try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ } }
      if (ids().length === 2) { pinchDist = spread(); mid = midpoint(); }
    }
    function onMove(e) {
      var p = pointers[e.pointerId];
      if (!p) return;
      var n = ids().length;
      if (n === 1) {
        if (!p.moved) {
          if (Math.hypot(e.clientX - p.sx, e.clientY - p.sy) <= threshold) return;   // still a tap: do not turn the view
          p.moved = true;
          p.x = e.clientX; p.y = e.clientY;
          return;
        }
        var dx = e.clientX - p.x, dy = e.clientY - p.y;
        p.x = e.clientX; p.y = e.clientY;
        if (p.mode === 'pan') panWith(dx, dy);   // a plain drag ('orbit') does nothing: the camera takes no input
      } else if (n === 2) {
        p.x = e.clientX; p.y = e.clientY;
        var d = spread(), m = midpoint();   // two fingers walk the avatar; pinching does not zoom
        if (mid) panWith(m.x - mid.x, m.y - mid.y);
        pinchDist = d; mid = m;
      }
    }
    function onUp(e) {
      delete pointers[e.pointerId];
      var two = ids().length === 2;
      pinchDist = two ? spread() : 0;
      mid = two ? midpoint() : null;
    }
    function onWheel(e) { e.preventDefault(); }   // no zoom; the page must not scroll either
    function isKey(k) { return KEYS[k]; }
    // Shift (either side) = run. Holding it turns "w" into "W", so letters are stored lower-case: releasing Shift before
    // the letter must not leave the old key stuck. Shift itself does nothing else (the key event is left alone).
    function keyOf(k) { return k && k.length === 1 ? k.toLowerCase() : k; }
    // Space hops (Shift+Space too: a running jump). A focused button/input keeps its own Space; Ctrl/Meta/Alt combos are not ours.
    function isSpace(e) { return !!e && (e.key === ' ' || e.key === 'Spacebar' || e.code === 'Space'); }
    function isJumpKey(e) {
      if (!isSpace(e) || e.ctrlKey || e.metaKey || e.altKey) return false;
      var t = e.target && e.target.tagName;
      return !(t === 'BUTTON' || t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT' || t === 'A');
    }
    function onKeyDown(e) {
      run = !!e.shiftKey;
      if (isJumpKey(e)) { e.preventDefault(); jumpHeld = true; if (hop && !e.repeat) hop.armed = true; return; }   // a fresh press (not key auto-repeat) re-arms: takeoff on the ground, double jump in the air   // preventDefault: Space must not scroll the page
      // C climbs up when next to a tree and down when up one (E / Enter go through SA.spaceUse); otherwise it does nothing here.
      if ((e.key === 'c' || e.key === 'C') &&!e.ctrlKey && !e.metaKey && !e.altKey && SA.climb.prompt(player, trees())) {
        e.preventDefault();
        if (!e.repeat) toggleClimb();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey || !isKey(e.key)) return;
      held[keyOf(e.key)] = true; e.preventDefault();
    }
    function onKeyUp(e) {
      if (isSpace(e)) jumpHeld = false;
      run = !!e.shiftKey; delete held[keyOf(e.key)];
    }

    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    canvas.addEventListener('wheel', onWheel, { passive: false });
    root.addEventListener('keydown', onKeyDown);
    root.addEventListener('keyup', onKeyUp);
    root.addEventListener('blur', function () { held = {}; run = false; jumpHeld = false; pointers = {}; stickX = 0; stickY = 0; });

    return {
      /** Call once per frame (dt in seconds). */
      update: function (dt) {
        var ax = 0, az = 0;
        Object.keys(held).forEach(function (k) { if (KEYS[k]) { ax += KEYS[k][0]; az += KEYS[k][1]; } });
        var before = player, obs = obstacles();   // one list per frame: walking, the hop's landing surface and the camera share it
        var J = SA.joystick ? SA.joystick.toInput({ x: stickX, y: stickY }) : { forward: 0, back: 0, left: 0, right: 0, run: false };
        if (turn) {   // the eased glideTo turn: walking input (or a climb) hands control straight back, from the current heading
          if (ax || az || J.forward || J.back || J.left || J.right || player.climb) turn = null;
          else {
            var tr = SA.turn.step(turn, dt);
            player = { x: player.x, z: player.z, heading: tr.heading, y: player.y, climb: player.climb };
            turn = tr.done ? null : tr.turn;
          }
        }
        var running = (run && az < 0) || !!J.run;   // Shift only speeds up walking forward; the stick runs at its edge
        var walk = { forward: (az < 0 ? 1 : 0) + J.forward, back: (az > 0 ? 1 : 0) + J.back,
          left: (ax < 0 ? 1 : 0) + J.left, right: (ax > 0 ? 1 : 0) + J.right, run: running, lift: hop ? hop.lift : 0 };
        player = SA.climb.step(player, walk, dt, obs, trees());   // trees(): the landing assist hops between tops (AS-0166)
        if (SA.surfaces && SA.surfaces.confine) player = SA.surfaces.confine(before, player);   // never beside the rope bridge (AS-0159)
        var lan = SA.climb.landed(player);   // the one frame a walk-off fall touches down (AS-0192): tell telemetry (stays local)
        if (lan && root.SAT && root.SAT.track) root.SAT.track('climb.land', { kind: lan.kind, y: Math.round(lan.y * 10) / 10 });
        if (SA.movesound && SA.movesound.climbEvents && SA.audio && SA.audio.sfx) {   // takeoff whoosh of the assist hop, landing thump after a fall or hop (AS-0257)
          SA.movesound.climbEvents(before, player).forEach(function (ev) { SA.audio.sfx(ev.sfx, ev.volume, ev.rate); });
        }
        if (SA.climb.autoStep) {   // pushing forward into a trunk for 0.6 s starts the same climb as C / E
          autoTimer = SA.climb.autoStep(autoTimer, before, player, walk, trees(), dt * 1000);
          if (autoTimer.climb) { player = SA.climb.start(player, autoTimer.tree); autoTimer = null; }
        }
        if (SA.prick && !player.climb) {   // a cactus bounces the player back (AS-0156): walking is overridden for ~0.25 s
          var pricklies = hooks && hooks.chase && hooks.chase.pricklies ? hooks.chase.pricklies() : [];
          prick = SA.prick.step(prick, player, pricklies, obs, dt);
          if (prick.active) player = { x: prick.x, z: prick.z, heading: player.heading, y: player.y, climb: player.climb };
          if (prick.ouch) {
            if (SA.audio && SA.audio.sfx) SA.audio.sfx(SA.prick.OUCH_SFX);
            if (SA.audio && SA.audio.say) { try { SA.audio.say(SA.prick.OUCH_KEY); } catch (e) { /* speech is best effort */ } }
          }
        }
        if (hop) {   // the hop is a lift on top of the standing height (ground or canopy); none during the climb up/down animation
          hop = climbing() ? SA.jump.cancel(hop) : SA.jump.step(hop, { jump: jumpHeld || jumpTap }, dt, true,
            player.climb ? 0 : SA.player.floorAt(player.x, player.z, obs, hop.lift));   // lands / stands on a low rock
          jumpTap = false;
          if ((hop.event === 'takeoff' || hop.event === 'double') && SA.audio && SA.audio.sfx) SA.audio.sfx(hop.event === 'double' ? 'hop2' : 'hop');
          if (hop.event === 'land' && SA.audio && SA.audio.sfx && SA.footsteps) {   // one soft landing sound per hop (AS-0119)
            var ls = SA.footsteps.landSound(SA.footsteps.surfaceAt(player));   // river, pond or forest stream (AS-0303)
            SA.audio.sfx(ls.sfx, ls.volume);
          }
        }
        camY += (player.y - camY) * (1 - Math.exp(-5 * Math.min(dt, 0.1)));
        moving = Math.hypot(player.x - before.x, player.z - before.z) > 1e-4 || player.heading !== before.heading;
        isRunning = moving && running;
        if (steps && SA.audio && SA.audio.sfx) {   // soft steps on the ground, splashes in water, leafy brushes in a canopy (muted / locked: silent)
          var surface = SA.footsteps.surfaceAt(player);   // 'water' also in a forest stream (AS-0303)
          var fs = SA.footsteps.step(steps, { moving: Math.hypot(player.x - before.x, player.z - before.z) > 1e-4, running: running,
            air: !!(hop && (hop.air || hop.lift > 0)) || !!prick.active, climbing: climbing(), surface: surface }, dt);   // turning on the spot makes no step
          steps = fs.state;
          if (fs.event) SA.audio.sfx(fs.event.sfx, fs.event.volume, fs.event.rate);
          if (fs.event && surface === 'water' && hooks && hooks.wade) hooks.wade(player.x, player.y, player.z);   // a ripple + droplets at the feet (AS-0303)
        }
        if (moveSnd && SA.audio && SA.audio.sfx) {   // one splash walking into water, a steady rustle during the climb, a leaf pop in the canopy
          var ms = SA.movesound.step(moveSnd, { water: !player.climb && SA.footsteps.surfaceAt(player) === 'water', air: !!(hop && (hop.air || hop.lift > 0)) || !!prick.active,
            climbing: climbing(), canopy: !!player.climb && player.climb.mode === 'canopy' }, dt);
          moveSnd = ms.state;
          ms.events.forEach(function (ev) { SA.audio.sfx(ev.sfx, ev.volume, ev.rate); });
        }
        camYaw = CC.follow(camYaw, player.heading, dt);   // swing round behind the avatar as it turns
        // A station wall in the way pulls the camera in at once (never through the wall) and lets it back out slowly.
        // AS-0672: ...except when the front wall closes behind the camera (the wanted spot moves from out the door to inside the wall line):
        // that target drops ~1.5 m at once, so it eases in (capped by the open-front keep, so it never passes a side wall) instead of popping.
        var wasOpen = frontOpenNow, keep = wallKeep();
        // AS-0688: OUTSIDE the walls a wall behind the avatar must not raise the eye (heightFor rose to a near top-down shot when the avatar
        // hugged the wall). The camera pulls in along the SAME slope (outK -> pose's pull, capped by MAX_ELEV), never below MIN_PULL (~2.4 m);
        // a wall nearer than that fades (SA.wallFade) and the station's inside dressing hides (render/station.js), so the avatar stays visible.
        var outKeep = insideNow ? 1 : Math.max(CC.MIN_PULL, keep);
        if (!insideNow) keep = 1;
        outK = outKeep < outK ? outKeep : outK + (outKeep - outK) * (1 - Math.exp(-2 * Math.min(dt, 0.1)));
        if (wasOpen && !frontOpenNow) frontClosing = true;
        if (frontOpenNow || player.climb) frontClosing = false;
        if (frontClosing && keep < wallK) {
          wallK = Math.min(C.easeFrontClose(wallK, keep, dt), wallKeep(true));
          if (wallK <= keep) frontClosing = false;
        } else wallK = keep < wallK ? keep : wallK + (keep - wallK) * (1 - Math.exp(-2 * Math.min(dt, 0.1)));
        updatePull(dt);
        apply();
      },
      /** The avatar's { x, z, y, heading, climb } (climb: null | 'up' | 'canopy' | 'down'), whether it moved this frame, and the
       *  hop: `lift` (height above y; y itself, which SA.reach uses, never includes it) and `jump` ('takeoff' | 'land' | null). */
      getPlayer: function () {
        return { x: player.x, z: player.z, y: player.y || 0, heading: player.heading, moving: moving, running: isRunning,
          climb: player.climb ? player.climb.mode : null, lift: (hop ? hop.lift : 0) + prick.lift, hurt: prick.hurt, jump: hop ? hop.event : null };
      },
      /** 'up' | 'down' | null: which climb button to show right now (the icon-only UI polls this each frame). */
      climbPrompt: function () { return SA.climb.prompt(player, trees()); },
      toggleClimb: toggleClimb,
      /** AS-0590 debug: stand on the ground at (x, z) (pushed out of solids) and re-seat the chase camera behind. */
      teleport: function (x, z) {
        if (!isFinite(x) || !isFinite(z)) return;
        player = SA.climb.step({ x: x, z: z, heading: player.heading }, {}, 0, obstacles());
        camYaw = CC.yawFor(player.heading); camY = player.y || 0; wallK = 1; outK = 1; pullK = 1;
      },
      /** { tree, progress 0..1 } while the player pushes into a climbable trunk (the filling ring), else null. */
      autoClimb: function () { return autoTimer && autoTimer.tree && autoTimer.progress > 0 ? { tree: autoTimer.tree, progress: autoTimer.progress } : null; },
      /** The touch jump button: a fresh Space press (two taps = hop + double jump). None up a tree or once both hops are used. */
      jump: function () {
        if (!hop || climbing() || (hop.air && (hop.jumps || 0) >= SA.jump.MAX_JUMPS)) return false;
        hop = { lift: hop.lift, vy: hop.vy, air: hop.air, armed: true, jumps: hop.jumps, event: hop.event };
        jumpTap = true;
        return true;
      },
      /** Climb a specific tree (the one Space chose); no-op when out of range or already up a tree. */
      climbTree: function (tree) { player = SA.climb.start(player, tree); },
      /** Kept for old callers: the camera takes no orbit input, so this does nothing. */
      setOrbitAxes: function () {},
      /** The on-screen joystick (unit disc, +y down). update() feeds it to SA.player.step with the keys. */
      setStick: function (x, y) {
        var c = function (v) { return typeof v === 'number' && isFinite(v) ? Math.max(-1, Math.min(1, v)) : 0; };
        stickX = c(x); stickY = c(y);
      },
      /** Turn the player toward a ground point (hint arrow, easter-egg reveal); the chase camera swings round with
       *  them. The camera never leaves the player. */
      glideTo: function (x, z) {
        if (isFinite(x) && isFinite(z)) {
          var aim = Math.atan2(x - player.x, z - player.z);
          if (SA.turn && !player.climb) turn = SA.turn.start(player.heading, aim);   // ease over ~300 ms, the short way round
          else player = { x: player.x, z: player.z, heading: aim, y: player.y, climb: player.climb };
        }
      },
      /** The view as an SA.camera orbit state (SA.camera.position(state) = the eye; look at (x, lookY, z)), for the compass, hints and labels. */
      getState: stateNow,
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
