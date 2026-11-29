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
 *   nh.shown() the last result; nh.reset().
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
    return why && how ? { icon: n.icon, why: why, how: how } : null;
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

  SA.needHelp = { REACH: REACH, HIDE_SLACK: HIDE_SLACK, FACE_HALF_ANGLE: FACE_HALF_ANGLE, CLOSE: CLOSE, lines: lines, line: line, create: create };
})(typeof window !== 'undefined' ? window : globalThis);
