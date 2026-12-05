/* SA.guide (AS-0661): the gentle "what do I do next?" guide for a new session (pure, no THREE, no DOM; unit-tested in node:vm).
 * For the first minute of a session, and for a short while after each finished task, it picks the NEAREST animal that needs help as a
 * target for the HUD compass arrow (role 'help', a 🐾 badge on the arrow) and says one short Spanish phrase with its voice clip, once.
 * With no open need in range it offers nothing, so the arrow falls back to the scientist cue (SA.missionCue) as before. No timers
 * that fail anything, no punishment, no text beyond the one phrase (the view toasts it and speaks it).
 *
 *   var g = SA.guide.create({ track? })
 *   g.update(dt, { player: {x,z}, needs: [{ x, z, animalId, instanceId? }], busy?, done })
 *       -> { active, target, speak, key, es }
 *       done   a number that grows with every finished round (care task, rescue, story mission); a change opens the CHAIN_S window
 *              that points at the next task at once.
 *       busy   a mission runs, or a card / the camera view is open: the guide waits (target null) and its window keeps running.
 *       target { x, z, role: 'help', id: 'need:<instance>', animalId } | null; it keeps the same animal until another is clearly nearer.
 *       speak  true on the frame the guide points at a new animal (at most once per SPEAK_GAP_S): say `key` and show `es`.
 *   SA.guide.KEY 'phrase:ayudaanimales' ("¡Ayuda a los animales!", 4 words, has a voice clip); SA.guide.ICON '🐾'
 * AS-0675: with no open need in range but `input.board` true (SA.missionCue.active(): no mission running and one left to start), the guide
 * still speaks, once per window, BOARD_KEY "Habla con la científica" (4 words, no clip yet: speechSynthesis fallback) and returns { active, board: true, target: null }:
 * the compass arrow already points at the scientist (SA.missionCue), so the next round is offered at once after a round, with no menu.
 * AS-0684 (first-play goal): input.fresh (nothing finished yet, no mission started) keeps the board guide on past FIRST_S until a mission
 * starts (busy / board false), prefers the board over far animals once the window is over, and sets out.fresh + out.path ({ x, z, role }:
 * the animal or input.boardTarget = the scientist, SA.missionCue.target()) so the view draws pulsing ground arrows (SA.guide.path) and a bigger compass arrow. input.said = the
 * vocab key the start card just spoke: the first board phrase is then not spoken twice.
 * SA.guide.path(player, target, t) -> [{ x, z, yaw, alpha, scale }]: ground arrow markers every STEP m from the player toward the target,
 * a light wave running along them; none within NEAR_STOP m of it (the board's own glow takes over there).
 * Telemetry: guide.point { kind: 'first' | 'next', animalId, dist } once per spoken re-point ('board' as animalId for the board phrase).
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  var FIRST_S = 90;          // the guide is on for this long at the start of a session
  var CHAIN_S = 40;          // and for this long after each finished round
  var RANGE = 80;            // an animal further than this is not "near": the board cue takes over
  var KEEP_SLACK = 6;        // keep the animal pointed at unless another is this much nearer
  var SPEAK_GAP_S = 12;      // the phrase is spoken at most this often
  var BOARD_KEY = 'phrase:hablacientifica', BOARD_ES = 'Habla con la científica';   // AS-0719: the scientist is the mission board
  var STEP = 3.2, MAX_MARKERS = 7, NEAR_STOP = 5;   // AS-0684 path markers
  var KEY = 'phrase:ayudaanimales', ICON = '🐾', FALLBACK_ES = '¡Ayuda a los animales!';

  function finite(v) { return typeof v === 'number' && isFinite(v); }

  function phrase() {
    try { var v = SA.vocab && SA.vocab.get(KEY); if (v && v.es) return v.es; } catch (e) { /* fallback below */ }
    return FALLBACK_ES;
  }

  function boardPhrase() {
    try { var v = SA.vocab && SA.vocab.get(BOARD_KEY); if (v && v.es) return v.es; } catch (e) { /* fallback below */ }
    return BOARD_ES;
  }

  function nearest(player, needs, keepId) {
    var best = null, bestD = Infinity, keep = null, keepD = Infinity;
    (needs || []).forEach(function (n) {
      if (!n || !finite(n.x) || !finite(n.z)) return;
      var d = Math.hypot(n.x - player.x, n.z - player.z), id = n.instanceId || n.animalId;
      if (d > RANGE) return;
      if (d < bestD) { best = n; bestD = d; }
      if (id === keepId) { keep = n; keepD = d; }
    });
    if (keep && keepD <= bestD + KEEP_SLACK) return { n: keep, d: keepD };
    return best ? { n: best, d: bestD } : null;
  }

  function path(player, target, t) {
    var out = [];
    if (!player || !target || !finite(player.x) || !finite(player.z) || !finite(target.x) || !finite(target.z)) return out;
    var dx = target.x - player.x, dz = target.z - player.z, d = Math.hypot(dx, dz);
    if (d < NEAR_STOP) return out;
    var yaw = Math.atan2(-dx, -dz), clk = finite(t) ? t : 0;
    for (var k = 1; k <= MAX_MARKERS && k * STEP <= d - 2; k++) {
      var wave = Math.max(0, Math.sin(clk * 5 - k * 0.8));
      out.push({ x: player.x + dx / d * k * STEP, z: player.z + dz / d * k * STEP, yaw: yaw, alpha: 0.3 + 0.7 * wave, scale: 0.85 + 0.3 * wave });
    }
    return out;
  }

  function create(o) {
    o = o || {};
    var clock = 0, until = FIRST_S, lastDone = null, kind = 'first', spokenAt = -Infinity, pointedId = null, boardSaid = false;
    function track(type, fields) {
      try { if (o.track) o.track(type, fields); else if (root.SAT && root.SAT.track) root.SAT.track(type, fields); } catch (e) { /* telemetry never breaks play */ }
    }
    return {
      update: function (dt, input) {
        clock += Math.max(0, finite(dt) ? dt : 0);
        var out = { active: false, target: null, speak: false, key: KEY, es: phrase(), fresh: false, path: null };
        var done = input && finite(input.done) ? input.done : 0;
        if (lastDone === null) lastDone = done;
        if (done !== lastDone) {                        // a round was just finished: point at the next task right away
          if (done > lastDone) { until = clock + CHAIN_S; kind = 'next'; pointedId = null; spokenAt = -Infinity; boardSaid = false; }
          lastDone = done;
        }
        var p = input && input.player;
        var fresh = !!(input && input.fresh), over = clock > until;
        if ((over && !(fresh && input && input.board)) || !p || !finite(p.x) || !finite(p.z) || (input && input.busy)) return out;
        var hit = over ? null : nearest(p, input.needs, pointedId);
        if (!hit) {
          if (!(input && input.board)) { if (boardSaid) boardSaid = false; return out; }
          out.active = true; out.board = true; out.key = BOARD_KEY; out.es = boardPhrase();
          var bt = input.boardTarget;
          if (fresh) { out.fresh = true; out.path = bt && finite(bt.x) && finite(bt.z) ? { x: bt.x, z: bt.z, role: 'scientist' } : null; }
          if (!boardSaid) {                                // once per window: the first minute, and again after each finished round
            boardSaid = true; pointedId = null;
            if (kind === 'first' && input.said === BOARD_KEY) spokenAt = clock;   // the start card just said it: not twice
            else if (clock - spokenAt >= SPEAK_GAP_S) { spokenAt = clock; out.speak = true; track('guide.point', { kind: kind, animalId: 'board', dist: 0 }); }
          }
          return out;
        }
        boardSaid = false;
        var id = hit.n.instanceId || hit.n.animalId;
        out.active = true;
        out.target = { x: hit.n.x, z: hit.n.z, role: 'help', id: 'need:' + id, animalId: hit.n.animalId };
        if (fresh) { out.fresh = true; out.path = { x: hit.n.x, z: hit.n.z, role: 'help' }; }
        if (id !== pointedId) {
          pointedId = id;
          if (clock - spokenAt >= SPEAK_GAP_S) {
            spokenAt = clock; out.speak = true;
            track('guide.point', { kind: kind, animalId: hit.n.animalId, dist: Math.round(hit.d) });
          }
        }
        return out;
      },
      reset: function () { clock = 0; until = FIRST_S; lastDone = null; kind = 'first'; spokenAt = -Infinity; pointedId = null; boardSaid = false; },
    };
  }

  SA.guide = { create: create, path: path, STEP: STEP, NEAR_STOP: NEAR_STOP, MAX_MARKERS: MAX_MARKERS, KEY: KEY, BOARD_KEY: BOARD_KEY, ICON: ICON, FIRST_S: FIRST_S, CHAIN_S: CHAIN_S, RANGE: RANGE, SPEAK_GAP_S: SPEAK_GAP_S };
})(typeof window !== 'undefined' ? window : globalThis);
