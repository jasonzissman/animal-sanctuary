/* SA.wander: pure, seeded ambient movement for one animal (no THREE, no DOM; unit-tested in node:vm).
 * Needs SA.map (bounds, biomeAt, water, rng).
 *
 *   var w = SA.wander.create({ id?, movement, biome, home: {x, z}, seed, radius?, avoid?: [[x,z,r?],...] })
 *   w.update(dt) -> { x, z, heading, lift, moving, hop }   advances the walk/pause state machine
 *       heading is the rotation.y that points the animal (+z forward) along its path; lift is extra height above the
 *       ground (hops for 'salta', a gentle float for 'vuela'); moving is false while paused, turning or held.
 *   w.hold(seconds?)  stop moving (seconds omitted = until release()); renewed taps keep the longest hold
 *   w.release()       let the animal wander again
 *   w.setAvoid(list)  replace the avoid points at any time (e.g. when a prop is placed or removed)
 *   w.state()         current { x, z, heading, lift, moving, mode, held }
 *
 * The animal stays inside its biome (SA.map.biomeAt, a margin from the border and the map edge), within `radius` of
 * home, off the water (river, pond and the forest streams of SA.forestStreams), off the fallen logs (SA.fallenLogs), its centre plus bodyRadius clear of every solid
 * scenery footprint (SA.solids, AS-0720: trunks, rocks, walls, towers, bridge posts) and clear of `avoid` points (each keeps clear by its optional radius r, default 1.3; an animal that
 * already stands inside one may still walk out of it). With opts.footprint (SA.footprint.of(animal), AS-0721) the whole body capsule along the
 * heading (tail tip to head / neck tip) stays clear of SA.solids on every step, every turn (a turn that would swing the head into a trunk is
 * held, then the animal picks a new target), every slide and push, and the random start heading is moved to a clear one. Movement trait only changes the style/speed (never an animal id).
 * `others` (optional function -> [[x,z,r?],...], the other animals' current positions and body radii) and `minSeparation`
 * (default 2) make target selection softly avoid other animals; if every candidate is too close it takes the one with most
 * clearance. An entry with a body radius r (and opts.bodyRadius for this animal, see SA.spacing) is a hard rule: EVERY step
 * keeps the body gap (centre distance - both radii) at SA.spacing.GAP or more. A blocked step slides along the gap, else the
 * animal pauses briefly and picks a new target. Animals that start too close are pushed apart (PUSH_SPEED, about 1 s), never
 * teleported. A held animal never moves (not even pushed); the others steer around it.
 * Speed is capped at MAX_SPEED world units/second so a 7-year-old can always tap it.
 *
 *   SA.wander.idle(t, phase) -> { breath, wiggle, blink }   idle animation factors for the renderer:
 *       breath ~1 (scale), wiggle in [-1, 1] (ears/tail, in short bursts), blink 0..1 (eyes closing).
 */
(function (root) {
  'use strict';
  var SA = root.SA;

  var MAX_SPEED = 1.8;          // hard cap, world units per second (the map is 224 x 72, see SA.map.BOUNDS; animals are ~1 unit big)
  var MAX_DT = 0.1;
  var MIN_SEPARATION = 2;       // wander targets stay at least this far from other animals (soft: see pickTarget)
  var PUSH_SPEED = 3.5;         // gentle push-apart speed for animals that start (or end up) inside the gap
  var MARGIN = 0.3;             // extra room wander targets keep beyond the hard gap
  var SLIDES = [0.7, -0.7, 1.4, -1.4];   // radians a blocked step turns to try to slide along the gap
  var AVOID_RADIUS = 1.3;      // default keep-clear distance of an avoid point without its own radius
  var LOG_PAD = 0.6;          // animals keep this far from a fallen log's surface (AS-0302)
  var STREAM_PAD = 0.4;       // wander targets keep this far from a forest stream's water edge (AS-0301)
  var PEAK_PAD = 0.3;        // wander targets and steps keep this far outside a peak mound's base (AS-0499)
  var EDGE = 1.5;            // keep this far from the biome border and the map edge
  var STYLES = {                // speed = average walking speed; hop = hop height (0: none); float = hover height
    salta: { speed: 0.9, turn: 3.5, pause: [1.2, 3.2], hop: 0.55, hopRate: 1.6, float: 0 },
    nada: { speed: 0.8, turn: 2.5, pause: [1.5, 4], hop: 0, hopRate: 0, float: 0 },
    vuela: { speed: 1.1, turn: 2.5, pause: [1, 2.5], hop: 0, hopRate: 0, float: 1.2 },
    trepa: { speed: 0.7, turn: 3, pause: [1.5, 3.5], hop: 0, hopRate: 0, float: 0 },
    'camina lento': { speed: 0.3, turn: 1.6, pause: [3, 6], hop: 0, hopRate: 0, float: 0 },
    corre: { speed: 1.4, turn: 4, pause: [1.5, 3.5], hop: 0, hopRate: 0, float: 0 },
    repta: { speed: 0.6, turn: 2, pause: [2, 4.5], hop: 0, hopRate: 0, float: 0 },
  };
  var DEFAULT_STYLE = STYLES.nada;

  function angleDiff(a, b) {
    var d = (b - a) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return d;
  }

  function create(opts) {
    var M = SA.map;
    var style = STYLES[opts.movement] || DEFAULT_STYLE;
    var rand = M.rng(opts.seed === undefined ? 1 : opts.seed);
    var home = { x: opts.home.x, z: opts.home.z };
    var radius = opts.radius === undefined ? 3 : opts.radius;
    var avoid = opts.avoid || [];
    var others = typeof opts.others === 'function' ? opts.others : null;   // -> [[x, z, r?], ...]
    var minSep = opts.minSeparation === undefined ? MIN_SEPARATION : opts.minSeparation;
    var myR = opts.bodyRadius || 0, fp = opts.footprint || null, GAP = SA.spacing ? SA.spacing.GAP : 1.5;
    var B = M.BOUNDS, biome = opts.biome;
    var s = { x: home.x, z: home.z, heading: rand() * Math.PI * 2 - Math.PI, mode: 'pause', timer: 0.5 + rand() * 2 };
    var target = null, held = 0, phase = 0, t = 0, lift = 0, stall = 0, near = [], settled = false;

    function clearOfAvoid(x, z) {
      for (var i = 0; i < avoid.length; i++) if (Math.hypot(avoid[i][0] - x, avoid[i][1] - z) < (avoid[i][2] || AVOID_RADIUS)) return false;
      return true;
    }

    function inBounds(x, z) {
      if (x < B.minX + EDGE || x > B.maxX - EDGE || z < B.minZ + EDGE || z > B.maxZ - EDGE) return false;
      if (M.biomeAt(x - EDGE) !== biome || M.biomeAt(x + EDGE) !== biome) return false;
      if (SA.forestStreams && SA.forestStreams.inWater(x, z, STREAM_PAD)) return false;   // forest streams (AS-0301): look, don't wade
      if (SA.fallenLogs && SA.fallenLogs.near(x, z, LOG_PAD)) return false;   // fallen logs (AS-0302) are obstacles
      if (SA.desertPlan && SA.desertPlan.near(x, z, 0.5)) return false;   // so are the desierto's arch and oasis (AS-0308)
      if (SA.mountainPlan && SA.mountainPlan.inField(x, z, 0.3)) return false;   // and the montaña's boulder field (AS-0309)
      if (SA.animalPlan && SA.animalPlan.onPeak(x, z, PEAK_PAD)) return false;   // and the climbable peak mounds (AS-0499)
      if (SA.surfaces && SA.surfaces.walkable(x, z, 0.9)) return true;   // animals may cross a bridge along its middle (AS-0158)
      return M.groundHeight(x, z) >= M.WATER_LEVEL + 0.45;
    }

    // Solid scenery (SA.solids, AS-0720): the body circle (centre + bodyRadius) stays out of every trunk, rock, log, wall, tower and bridge post.
    // Bridge posts are ignored while the centre is on a deck (animals cross along the middle). An animal already inside one may walk out.
    var skipX = 0, skipZ = 0;
    function bridgeSkip(e) { return e.kind === 'bridge' && SA.surfaces && SA.surfaces.walkable(skipX, skipZ, 0.9); }
    // AS-0721: with opts.footprint (SA.footprint.of(animal): a capsule from the tail tip to the head or neck tip) the WHOLE body facing
    // heading h stays clear too, not just the round bodyRadius at the centre.
    function solidDepth(x, z, h) {
      if (!SA.solids) return 0;
      skipX = x; skipZ = z;
      var d = SA.solids.depth(x, z, myR, bridgeSkip);
      return fp && SA.footprint ? Math.max(d, SA.footprint.depth(fp, x, z, h === undefined ? s.heading : h, bridgeSkip)) : d;
    }

    function allowed(x, z, h) { return inBounds(x, z) && clearOfAvoid(x, z) && solidDepth(x, z, h) === 0; }

    // A turn (or an idle pose) is fine when the footprint at heading h is clear, or no deeper than where the animal stands now.
    function poseOk(h) { var d = solidDepth(s.x, s.z, h); return d === 0 || d < solidDepth(s.x, s.z, s.heading) - 1e-9; }

    // The random start heading may point the head into a trunk: take the nearest clear heading (stay put when none is).
    function settleHeading() {
      if (!fp || poseOk(s.heading)) return;
      for (var k = 1; k <= 12; k++) {
        for (var sgn = -1; sgn <= 1; sgn += 2) {
          var h = s.heading + sgn * k * Math.PI / 12;
          if (solidDepth(s.x, s.z, h) === 0) { s.heading = h; return; }
        }
      }
    }

    function pause(short) {
      s.mode = 'pause';
      s.timer = short === true ? 0.3 + rand() * 0.7 : style.pause[0] + rand() * (style.pause[1] - style.pause[0]);
      target = null; stall = 0;
    }

    // Gap from (x, z) to another animal entry [x, z, r] (Infinity for a legacy entry without a body radius).
    function gapTo(x, z, o) { return o[2] === undefined ? Infinity : Math.hypot(o[0] - x, o[1] - z) - o[2] - myR; }

    // A move to (nx, nz) is fine when it keeps the gap to every animal, or at least does not shrink one that is already short.
    function gapOk(nx, nz) {
      for (var i = 0; i < near.length; i++) {
        var g = gapTo(nx, nz, near[i]);
        if (g < GAP && g < gapTo(s.x, s.z, near[i]) - 1e-9) return false;
      }
      return true;
    }

    // How far (x, z) is beyond what another animal needs: dist - required (>= 0 is clear). Legacy entries need minSep.
    function slack(x, z, pts) {
      var m = Infinity;
      for (var i = 0; i < pts.length; i++) {
        var o = pts[i], req = o[2] === undefined ? minSep : myR + o[2] + GAP + MARGIN;
        m = Math.min(m, Math.hypot(o[0] - x, o[1] - z) - req);
      }
      return m;
    }

    // Soft avoidance: a candidate must be allowed() and at least minSep from every other animal. If no candidate keeps
    // that separation, fall back to the allowed one with the most clearance (so the animal is never stuck), and only
    // pause when nothing is allowed at all.
    function pickTarget() {
      var best = null, bestClear = -Infinity;
      for (var i = 0; i < 12; i++) {
        var a = rand() * Math.PI * 2, d = 1 + rand() * (radius - 1);
        var x = home.x + Math.cos(a) * d, z = home.z + Math.sin(a) * d;
        if (!allowed(x, z, Math.atan2(x - s.x, z - s.z))) continue;   // it arrives facing along its path
        var clear = slack(x, z, near);
        if (clear >= 0) { best = { x: x, z: z }; break; }
        if (clear > bestClear) { bestClear = clear; best = { x: x, z: z }; }
      }
      if (!best) return pause();
      target = best; s.mode = 'turn'; stall = 0;
    }

    function walk(dt) {
      var dx = target.x - s.x, dz = target.z - s.z, dist = Math.hypot(dx, dz);
      if (dist < 0.15) return pause();
      var v = style.speed;
      if (style.hop) v *= 1.5 * Math.sin(Math.PI * (phase % 1));
      var step = Math.min(v * dt, MAX_SPEED * dt, dist);
      var nx = s.x + (dx / dist) * step, nz = s.z + (dz / dist) * step;
      // An animal a new prop landed on may walk out of it (only the avoid zone is waived, never water or edges).
      var hd = s.heading;   // the heading this step is checked at (a slide turns it)
      var envOk = function (x, z) {
        if (allowed(x, z, hd)) return true;
        if (!inBounds(x, z)) return false;
        var d = solidDepth(x, z, hd);   // walking out of a prop or a solid is fine
        return (clearOfAvoid(x, z) || !clearOfAvoid(s.x, s.z)) && (d === 0 || d < solidDepth(s.x, s.z, s.heading) - 1e-9);
      };
      var okAt = function (x, z) { return envOk(x, z) && gapOk(x, z); };
      if (!okAt(nx, nz)) {
        if (!envOk(nx, nz)) return pause();   // water, edge or prop (not another animal)
        // Another animal is in the way: slide along its gap, else pause briefly and choose a new target.
        var base = Math.atan2(dx, dz), found = false, cap = style.turn * dt, slideH = s.heading;
        stall += dt;
        for (var i = 0; i < SLIDES.length && !found; i++) {
          var cx = s.x + Math.sin(base + SLIDES[i]) * step, cz = s.z + Math.cos(base + SLIDES[i]) * step;
          hd = s.heading + Math.max(-cap, Math.min(cap, angleDiff(s.heading, Math.atan2(cx - s.x, cz - s.z))));   // checked at the heading it will have
          if (okAt(cx, cz)) { nx = cx; nz = cz; slideH = hd; found = true; }
        }
        if (!found || stall > 1.2) return pause(true);
        s.heading = slideH;
      }
      s.x = nx; s.z = nz;
    }

    // Animals inside the gap (spawned overlapping, or crowded by a new prop) move straight away from the ones too close,
    // PUSH_SPEED at most, so it takes about a second and never jumps. Returns true when it moved.
    function pushApart(dt) {
      var vx = 0, vz = 0, worst = 0;
      for (var i = 0; i < near.length; i++) {
        var g = gapTo(s.x, s.z, near[i]);
        if (g >= GAP) continue;
        var ox = s.x - near[i][0], oz = s.z - near[i][1], d = Math.hypot(ox, oz), need = GAP - g;
        if (d < 1e-6) { var a = rand() * Math.PI * 2; ox = Math.cos(a); oz = Math.sin(a); d = 1; }
        vx += ox / d * need; vz += oz / d * need; worst = Math.max(worst, need);
      }
      if (!worst || Math.hypot(vx, vz) < 1e-9) return false;
      // Straight away is best; to either side when a border or a crowd blocks it. Any direction that lowers the total
      // overlap with the others is fine (so a heap of animals untangles instead of deadlocking).
      var step = Math.min(PUSH_SPEED * dt, worst + 0.02), ang = Math.atan2(vx, vz), turns = [0, 0.8, -0.8, 1.6, -1.6, 2.4, -2.4, Math.PI];
      var cur = overlap(s.x, s.z), bestMove = null, bestOverlap = cur - 1e-9;
      for (var k = 0; k < turns.length; k++) {
        var nx = s.x + Math.sin(ang + turns[k]) * step, nz = s.z + Math.cos(ang + turns[k]) * step, o = overlap(nx, nz);
        if (inBounds(nx, nz) && o < bestOverlap && solidDepth(nx, nz, s.heading) <= solidDepth(s.x, s.z, s.heading) + 1e-9) { bestOverlap = o; bestMove = { x: nx, z: nz }; }
      }
      if (!bestMove) return false;
      s.x = bestMove.x; s.z = bestMove.z;
      return true;
    }

    // Total amount by which (x, z) is inside the gap of the other animals (0 when it keeps the gap to all of them).
    function overlap(x, z) {
      var sum = 0;
      for (var i = 0; i < near.length; i++) sum += Math.max(0, GAP - gapTo(x, z, near[i]));
      return sum;
    }

    function update(dt) {
      dt = Math.max(0, Math.min(dt, MAX_DT));
      t += dt;
      if (!settled) { settled = true; settleHeading(); }
      var moving = false, isHeld = held === Infinity || held > 0, pushed = false;
      if (!isHeld) { near = others ? others() : []; pushed = pushApart(dt); }
      if (isHeld) {
        if (held !== Infinity) held = Math.max(0, held - dt);
      } else if (s.mode === 'pause') {
        s.timer -= dt;
        if (s.timer <= 0) pickTarget();
      } else if (s.mode === 'turn') {
        var want = Math.atan2(target.x - s.x, target.z - s.z), diff = angleDiff(s.heading, want);
        var maxTurn = style.turn * dt, nh = s.heading + (Math.abs(diff) <= maxTurn ? diff : (diff > 0 ? maxTurn : -maxTurn));
        if (fp && !poseOk(nh)) {   // AS-0721: turning would swing the head, neck or tail into a trunk: hold the pose, then pick another target
          stall += dt;
          if (stall > 0.6) pause(true);
        } else {
          s.heading = nh;
          if (Math.abs(diff) <= maxTurn) s.mode = 'walk';
        }
      } else {
        walk(dt);
        moving = s.mode === 'walk';
      }
      moving = moving || pushed;             // being nudged apart: the feet shuffle too
      if (style.hop) {                       // hop while walking; finish the current hop so it lands (also when held)
        if (moving || phase % 1 > 0) {
          var next = phase + dt * style.hopRate;
          phase = (!moving && Math.floor(next) > Math.floor(phase)) ? Math.floor(next) : next;
        }
        lift = style.hop * Math.abs(Math.sin(Math.PI * (phase % 1)));
      } else if (style.float) {
        lift = style.float + 0.15 * Math.sin(t * 2 + home.x);
      }
      return { x: s.x, z: s.z, heading: s.heading, lift: lift, moving: moving, hop: !!style.hop };
    }

    return {
      update: update,
      hold: function (seconds) {
        if (seconds === undefined) held = Infinity;
        else if (held !== Infinity) held = Math.max(held, seconds);
      },
      release: function () { held = 0; },
      setAvoid: function (list) { avoid = list || []; },
      state: function () { return { x: s.x, z: s.z, heading: s.heading, lift: lift, moving: s.mode === 'walk' && !held, mode: s.mode, held: held > 0 }; },
    };
  }

  function idle(t, phase) {
    phase = phase || 0;
    var env = Math.max(0, Math.sin(t * 0.7 + phase * 3));
    var u = (t + phase) % 3.7;
    return {
      breath: 1 + 0.025 * Math.sin(t * 2.2 + phase),
      wiggle: Math.sin(t * 9 + phase) * env * env,
      blink: u < 0.16 ? Math.sin(Math.PI * u / 0.16) : 0,
    };
  }

  SA.wander = { MAX_SPEED: MAX_SPEED, MIN_SEPARATION: MIN_SEPARATION, STYLES: STYLES, create: create, idle: idle };
})(typeof window !== 'undefined' ? window : globalThis);
