/* SA.needHelp: which "what is wrong / how to help" bubble to show near an animal with a need (AS-0540, slice 1 of AS-0529).
 * Pure (no THREE, no DOM; unit-tested in node:vm). Loaded after game/data/needs.js. Nothing here knows an animal id or a need id:
 * the lines are the need's data (`help: { icon, why, key }`, game/data/needs.js).
 *
 *   SA.needHelp.lines(need)  -> { icon: need.icon, why: row, how: row } | null     row = { icon, key, es, en }
 *                               `why` shows the need's own icon and says what is wrong; `how` shows help.icon and says what to do.
 *   SA.needHelp.line(need)   -> { icon, key, text } | null     just the how-to-help line (the toast after a wrong item: never "wrong")
 *   var nh = SA.needHelp.create()
 *   nh.update({ player: { x, z, heading }, needs: [{ animalId, instanceId?, x, z, need: <need data> | needId }] })
 *       -> { animalId, instanceId, needId, dist, lines } | null          call once per frame
 *   `needs` lists only OPEN needs (a met need is simply absent, so its bubble goes). Shows for the ONE needy animal the player faces:
 *   within REACH (HIDE_SLACK more once it is already shown, so it does not flicker) and inside FACE_HALF_ANGLE of where the player
 *   looks (an animal closer than CLOSE counts as faced); of several, the one nearest the line of sight. Heading: forward = (sin h, cos h).
 *   SA.needHelp.isHands(need) -> bool    the need's care action wants EMPTY hands (lines().hands too; AS-0541)
 *   SA.needHelp.handsHint(need, { equipped?, slots? }) -> { hands, holding, pulseIcon, highlightSlot }
 *        a tool in hand on a hands task: pulse the bubble's ✋ and light the held tool's hotbar slot (tap it = empty hands)
 *   SA.needHelp.setFocus(need|null) (bubble, per frame) / pulseHands(need) (after a tool is tried, ~2 s) / handsSlot() -> slot|null (hotbar view)
 *   nh.shown() the last result; nh.reset().
 *
 * Progress for MULTI-TAP care tasks (AS-0542, slice 3 of AS-0529): desenredar / quitarespina tugs, acariciar and cepillar rubs; any
 * task with `rubs` > 1; the care card (SA.careCard / SA.careCardView, AS-0694) draws it as a horizontal bar (rule from the task data, never an animal id; a feed task counts its own food).
 *   SA.needHelp.progress.start(task) -> state | null   { animalId, total, filled, cheer: null | { key, es, en, last } }
 *   SA.needHelp.progress.tap(res)    -> state | null   a care.tap() result: 'scrub' advances the bar one step and sets the cheer ("¡Bien! ¡Otra vez!",
 *        "¡Casi!" before the last one); 'done' fills it (the usual celebration takes over, no cheer); a miss ('wrong') or anything
 *        else changes nothing (the bar never moves) and gives no message (returns null)
 *   SA.needHelp.progress.state() / .end()             the live state (the bubble reads it) / the task is over or put away
 *   SA.needHelp.progress.dots(state) -> [bool]        one entry per tap needed, true = filled (no numbers are ever shown)
 */
(function (root) {
  'use strict';
  var SA = root.SA = root.SA || {};
  var REACH = 5;                              // metres: the bubble shows only this close to the animal
  var HIDE_SLACK = 1;                         // extra metres before it hides again
  var FACE_HALF_ANGLE = 40 * Math.PI / 180;   // the animal must be this near the direction the player faces
  var CLOSE = 1.5;                            // inside this distance the animal counts as faced whatever the heading

  function row(icon, key) {
    var v = SA.vocab && SA.vocab.get(key);
    return v ? { icon: icon, key: key, es: v.es, en: v.en || '' } : null;
  }

  function needOf(n) { return n && typeof n === 'object' ? n : SA.data.get('needs', n); }

  function lines(need) {
    var n = needOf(need), h = n && n.help;
    if (!h) return null;
    var why = row(n.icon, h.why), how = row(h.icon, h.key);
    return why && how ? { icon: n.icon, why: why, how: how, hands: isHands(n) } : null;
  }

  // AS-0541: a "hands task" is one whose care action needs EMPTY hands (item 'hands': the scared animal's belly rub). Decided by the
  // need's care data (need.care -> care task -> action.item), never by an animal or need id.
  function isHands(need) {
    var n = needOf(need), care = null, a = null;
    try {
      care = n && n.care ? SA.data.get('careTasks', n.care) : null;
      a = care && care.action ? SA.data.get('actions', care.action) : null;
    } catch (e) { a = null; }
    return !!(a && a.item === 'hands');
  }

  // For a hands task: is something held that must be put away? -> { hands, holding, pulseIcon, highlightSlot }
  //   pulseIcon     the bubble's ✋ pulses (a tool is in hand)
  //   highlightSlot the ✋ mano slot (0; AS-0549: tap it to switch to the hand) while a tool is held, or null when the hands are free
  // o = { equipped?, slots? } (defaults read live). Never a message: only the short help line is shown.
  var PULSE_MS = 2000, focus = null, forced = null, forcedUntil = 0;
  function clock(o) { return o && typeof o.now === 'function' ? o.now() : Date.now(); }
  function handsHint(need, o) {
    o = o || {};
    var out = { hands: false, holding: false, pulseIcon: false, highlightSlot: null };
    if (!isHands(need)) return out;
    var equipped = o.equipped !== undefined ? o.equipped : null, slots = Array.isArray(o.slots) ? o.slots : [];
    try {
      if (o.equipped === undefined && SA.inventory) equipped = SA.inventory.equipped();
      if (!Array.isArray(o.slots) && SA.hotbar) slots = SA.hotbar.slots();
    } catch (e) { /* keep defaults */ }
    out.hands = true;
    out.holding = !!equipped;
    out.pulseIcon = out.holding;
    if (out.holding) {   // AS-0549: light the ✋ slot (slot 0), not the held tool's: tap it to go back to the hand
      out.highlightSlot = 0;
      for (var i = 0; i < slots.length; i++) if (slots[i] && slots[i].id === 'mano') { out.highlightSlot = slots[i].slot; break; }
    }
    return out;
  }

  // The bubble sets the faced animal's need each frame (setFocus), so the hotbar can light the held tool's slot; pulseHands() does
  // the same for ~2 s after the kid TRIES a tool on that animal. handsSlot(o?) -> hotbar slot | null is what the hotbar view reads.
  function setFocus(need) { focus = need && isHands(need) ? needOf(need) : null; }
  function pulseHands(need, o) { if (!isHands(need)) return false; forced = needOf(need); forcedUntil = clock(o) + PULSE_MS; return true; }
  function handsSlot(o) {
    var n = focus || (forced && clock(o) < forcedUntil ? forced : null);
    return n ? handsHint(n, o).highlightSlot : null;
  }

  function line(need) {
    var l = lines(need);
    return l ? { icon: l.how.icon, key: l.how.key, text: l.how.es } : null;
  }

  // Angle between the player's heading and the animal (radians), or 0 when it is on top of the player.
  function angleTo(player, dx, dz, dist) {
    if (dist < 1e-6) return 0;
    var h = typeof player.heading === 'number' ? player.heading : 0;
    return Math.acos(Math.max(-1, Math.min(1, (Math.sin(h) * dx + Math.cos(h) * dz) / dist)));
  }

  function create() {
    var current = null;

    function update(input) {
      input = input || {};
      var p = input.player, best = null;
      if (p && typeof p.x === 'number' && typeof p.z === 'number') {
        (input.needs || []).forEach(function (n) {
          if (!n || typeof n.x !== 'number' || typeof n.z !== 'number') return;
          var ls = lines(n.need !== undefined ? n.need : n.needId);
          if (!ls) return;
          var key = n.instanceId || n.animalId;
          var dx = n.x - p.x, dz = n.z - p.z, dist = Math.hypot(dx, dz);
          var reach = REACH + (current && current.key === key ? HIDE_SLACK : 0);
          if (dist > reach) return;
          var ang = angleTo(p, dx, dz, dist);
          if (dist > CLOSE && ang > FACE_HALF_ANGLE) return;
          var score = dist <= CLOSE ? ang * 0.5 : ang;
          if (!best || score < best.score) best = { score: score, key: key, animalId: n.animalId, instanceId: n.instanceId || n.animalId,
            needId: needOf(n.need !== undefined ? n.need : n.needId).id, dist: dist, lines: ls };
        });
      }
      current = best;
      return best ? { animalId: best.animalId, instanceId: best.instanceId, needId: best.needId, dist: best.dist, lines: best.lines } : null;
    }

    return { update: update, shown: function () { return current; }, reset: function () { current = null; } };
  }

  var CHEER = { more: 'phrase:bienotra', almost: 'phrase:casi' };
  var prog = null;
  function cheerRow(key, last) {
    var v = SA.vocab && SA.vocab.get(key);
    return v ? { key: key, es: v.es, en: v.en || '', last: !!last } : null;
  }
  var progress = {
    start: function (task) {
      prog = task && task.kind !== 'alimentar' && task.rubs > 1 && typeof task.animalId === 'string'
        ? { animalId: task.animalId, total: task.rubs, filled: 0, cheer: null } : null;
      return prog;
    },
    tap: function (res) {
      if (!prog || !res) return null;
      if (res.status === 'done') { prog.filled = prog.total; prog.cheer = null; return prog; }
      if (res.status !== 'scrub' || typeof res.remaining !== 'number') return null;      // a miss: no dot, no message
      prog.filled = Math.max(prog.filled, Math.min(prog.total, prog.total - res.remaining));
      var almost = res.remaining === 1;
      prog.cheer = cheerRow(almost ? CHEER.almost : CHEER.more, almost);
      return prog;
    },
    state: function () { return prog; },
    end: function () { prog = null; },
    dots: function (st) {
      var out = [];
      if (st) for (var i = 0; i < st.total; i++) out.push(i < st.filled);
      return out;
    }
  };

  SA.needHelp = { progress: progress, REACH: REACH, HIDE_SLACK: HIDE_SLACK, FACE_HALF_ANGLE: FACE_HALF_ANGLE, CLOSE: CLOSE, lines: lines, line: line, create: create,
    isHands: isHands, handsHint: handsHint, setFocus: setFocus, pulseHands: pulseHands, handsSlot: handsSlot };
})(typeof window !== 'undefined' ? window : globalThis);
