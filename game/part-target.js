/* SA.partTarget (AS-0702): which part mesh(es) of the animal a care task is ABOUT, so the 3D side can point at them. Pure (no THREE, no DOM;
 * unit-tested in node:vm). Data-driven: it reads only task.part / task.cue / task.animalId, never an animal id. Load after game/thorn-paw.js.
 *
 *   SA.partTarget.pick(task, metas) -> [index, ...]   metas = the userData ({ part, index?, side?, extra? }) of the animal's part meshes, in mesh order.
 *        The indices of the meshes to highlight: none for a task without a part (feed); a cue task ('limp' thorn, 'tangled' wing) marks ONE
 *        paw / wing (the thorny paw = its leg and foot, SA.thornPaw; the first piece otherwise); every other task marks every mesh of the part.
 *        The first index is the anchor (care-fx puts the thorn / leaf bits on it, the arrow hovers over it; a leg is preferred to its foot).
 *   SA.partTarget.needsFrame(point, camState, aspect) -> bool   true when the world point { x, y, z } is NOT comfortably on screen (off
 *        screen, or under the hotbar / behind a HUD edge), so the player should turn toward the animal (rig.glideTo: the chase camera swings
 *        round behind them; the camera itself never moves).
 */
(function (root) {
  'use strict';
  var SA = root.SA = root.SA || {};
  var SAFE = { x: 0.8, top: 0.75, bottom: -0.45 };   // NDC box where the target counts as framed (clear of the hotbar and the prompt)

  function pick(task, metas) {
    if (!task || typeof task.part !== 'string' || !task.part || !metas) return [];
    var cand = [];
    metas.forEach(function (m, i) { if (m && m.part === task.part) cand.push(i); });
    if (!cand.length) return [];
    var cue = task.cue || (task.tangled ? 'tangled' : null);
    if (!cue) return cand;
    var chosen = cand;
    if (cue === 'limp' && SA.thornPaw && task.animalId) {
      var mine = cand.filter(function (i) { return SA.thornPaw.paw(task.animalId, metas[i]) === 'thorny'; });
      if (mine.length) chosen = mine;
    }
    // the anchor: a leg / wing itself, not an extra piece (foot, knee); the rest of the paw follows in mesh order
    var main = chosen.filter(function (i) { return !metas[i].extra; });
    var rest = chosen.filter(function (i) { return metas[i].extra; });
    var order = main.concat(rest);
    return cue === 'limp' ? order : order.slice(0, 1);
  }

  function needsFrame(point, cam, aspect) {
    if (!point || !cam || !SA.hintPointer || !SA.camera) return false;
    try {
      var l = SA.hintPointer.locate(point, cam, aspect);
      return !(l.visible && Math.abs(l.ex) <= SAFE.x && l.ey <= SAFE.top && l.ey >= SAFE.bottom);
    } catch (e) { return false; }
  }

  SA.partTarget = { SAFE: SAFE, pick: pick, needsFrame: needsFrame };
})(typeof window !== 'undefined' ? window : globalThis);
