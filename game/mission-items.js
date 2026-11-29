/* SA.missionItems: which mission 'find' items belong on the hotbar right now (AS-0487, slice 2 of AS-0397). Pure logic (no THREE, no DOM;
 * unit-tested in node:vm). Load after game/inventory.js and game/missions.js; SA.hotbar and SA.missions call it when present.
 *
 * A 'find' item (pluma, bellota, palo, hoja, hierba, sombrilla, carta ... items.js kind 'find') is not regular inventory. It rides in the
 * ONE extra mission slot of the bar only while the active mission still needs it, and is dropped from the bag when the mission ends.
 * "Needs" is data-driven, never per mission id: every `item` named by the current step and the steps after it, plus the mission row's
 * optional `keeps: [itemId]` (things the mission hands over, e.g. the acorn gift, that are no step's `item`).
 *
 *   SA.missionItems.forSteps(steps, from, keeps?) -> [item id]   ordered: the current step's item first, no duplicates
 *   SA.missionItems.needed(missions?)            -> [item id]   for the active mission (default SA.missions); [] with none running
 *   SA.missionItems.isFind(id)                   true for a known item of kind 'find'
 *   SA.missionItems.progress(missions?, inv?)    -> { item, have, n } | null   AS-0488: the current step's find item when it needs n >= 2, and how many
 *       are held (capped at n): the hotbar mission slot shows `have` as a digit badge. null when the step names no find item or needs just one.
 *   SA.missionItems.release(keep?, inventory?)   remove every held 'find' item not in `keep` (default: needed()) -> [removed ids]
 *       SA.missions calls it when a mission completes, is abandoned or (re)starts; the carry/deliver/give modules already remove an item
 *       when it is delivered, so this is the safety net that keeps a leftover pluma from sitting in the bag.
 */
(function (root) {
  'use strict';
  var SA = root.SA;

  function isFind(id) {
    try { var d = typeof id === 'string' ? SA.data.get('items', id) : null; return !!d && d.kind === 'find'; } catch (e) { return false; }
  }

  function forSteps(steps, from, keeps) {
    var out = [];
    function add(id) { if (typeof id === 'string' && out.indexOf(id) < 0) out.push(id); }
    if (Array.isArray(steps)) {
      for (var i = Math.max(0, Math.floor(Number(from) || 0)); i < steps.length; i++) if (steps[i]) add(steps[i].item);
    }
    if (Array.isArray(keeps)) keeps.forEach(add);
    return out.filter(isFind);
  }

  function needed(missions) {
    var a = null;
    try { a = (missions || SA.missions).active(); } catch (e) { a = null; }
    return a ? forSteps(a.mission.steps, a.step, a.mission.keeps) : [];
  }

  function progress(missions, inventory) {
    var a = null, inv = inventory || SA.inventory;
    try { a = (missions || SA.missions).active(); } catch (e) { a = null; }
    var st = a && a.mission && a.mission.steps ? a.mission.steps[a.step] : null;
    if (!st || !isFind(st.item) || !(st.n >= 2) || !inv) return null;
    var have = 0;
    try { have = Number(inv.count(st.item)) || 0; } catch (e) { have = 0; }
    return { item: st.item, have: Math.max(0, Math.min(have, st.n)), n: st.n };
  }

  function release(keep, inventory) {
    var inv = inventory || SA.inventory, gone = [];
    if (!inv) return gone;
    var k = Array.isArray(keep) ? keep : needed();
    try {
      inv.list().forEach(function (it) {
        if (isFind(it.id) && k.indexOf(it.id) < 0 && inv.remove(it.id, it.count)) gone.push(it.id);
      });
    } catch (e) { /* the bag never breaks play */ }
    return gone;
  }

  SA.missionItems = { forSteps: forSteps, needed: needed, progress: progress, isFind: isFind, release: release };
})(typeof window !== 'undefined' ? window : globalThis);
