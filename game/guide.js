/* SA.guide (AS-0661): the gentle "what do I do next?" guide for a new session (pure, no THREE, no DOM; unit-tested in node:vm).
 * For the first minute of a session, and for a short while after each finished task, it picks the NEAREST animal that needs help as a
 * target for the HUD compass arrow (role 'help', a 🐾 badge on the arrow) and says one short Spanish phrase with its voice clip, once.
 * With no open need in range it offers nothing, so the arrow falls back to the Misiones board cue (SA.boardCue) as before. No timers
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
 * AS-0675: with no open need in range but `input.board` true (SA.boardCue.active(): no mission running and one left to start), the guide
 * still speaks, once per window, BOARD_KEY "Elige una misión en la estación" (5 words, has a clip) and returns { active, board: true, target: null }:
 * the compass arrow already points at the Misiones board (SA.boardCue), so the next round is offered at once after a round, with no menu.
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
  var BOARD_KEY = 'phrase:eligemision', BOARD_ES = 'Elige una misión en la estación';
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

  function create(o) {
    o = o || {};
    var clock = 0, until = FIRST_S, lastDone = null, kind = 'first', spokenAt = -Infinity, pointedId = null, boardSaid = false;
    function track(type, fields) {
      try { if (o.track) o.track(type, fields); else if (root.SAT && root.SAT.track) root.SAT.track(type, fields); } catch (e) { /* telemetry never breaks play */ }
    }
    return {
      update: function (dt, input) {
        clock += Math.max(0, finite(dt) ? dt : 0);
        var out = { active: false, target: null, speak: false, key: KEY, es: phrase() };
        var done = input && finite(input.done) ? input.done : 0;
        if (lastDone === null) lastDone = done;
        if (done !== lastDone) {                        // a round was just finished: point at the next task right away
          if (done > lastDone) { until = clock + CHAIN_S; kind = 'next'; pointedId = null; spokenAt = -Infinity; boardSaid = false; }
          lastDone = done;
        }
        var p = input && input.player;
        if (clock > until || !p || !finite(p.x) || !finite(p.z) || (input && input.busy)) return out;
        var hit = nearest(p, input.needs, pointedId);
        if (!hit) {
          if (!(input && input.board)) { if (boardSaid) boardSaid = false; return out; }
          out.active = true; out.board = true; out.key = BOARD_KEY; out.es = boardPhrase();
          if (!boardSaid) {                                // once per window: the first minute, and again after each finished round
            boardSaid = true; pointedId = null;
            if (clock - spokenAt >= SPEAK_GAP_S) { spokenAt = clock; out.speak = true; track('guide.point', { kind: kind, animalId: 'board', dist: 0 }); }
          }
          return out;
        }
        boardSaid = false;
        var id = hit.n.instanceId || hit.n.animalId;
        out.active = true;
        out.target = { x: hit.n.x, z: hit.n.z, role: 'help', id: 'need:' + id, animalId: hit.n.animalId };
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

  SA.guide = { create: create, KEY: KEY, BOARD_KEY: BOARD_KEY, ICON: ICON, FIRST_S: FIRST_S, CHAIN_S: CHAIN_S, RANGE: RANGE, SPEAK_GAP_S: SPEAK_GAP_S };
})(typeof window !== 'undefined' ? window : globalThis);
