/* SA.missionSolids: ONE setter for the walk list that Mission 9's build spot and its gathered materials keep clear (AS-0484, follow-up of AS-0358).
 * The ring-aware build-spot check in SA.missionHome assumes it sees the same solids as SA.missionGather's placement, so scene.js sets both
 * through this single call and they cannot diverge. Pure (no THREE, no DOM; unit-tested in node:vm). Knows no mission id or animal id.
 *
 *   SA.missionSolids.set(listOrFn, targets?)   listOrFn: [[x, z, r, h?], ...] or a function returning that (the live walk list);
 *                                              targets defaults to [SA.missionHome, SA.missionGather] (tests pass their own instances)
 *   SA.missionSolids.targets()                 -> the modules that share the list right now
 */
(function (root) {
  'use strict';
  var SA = root.SA;

  function targets() { return [SA.missionHome, SA.missionGather]; }

  function set(listOrFn, list) {
    (list || targets()).forEach(function (t) { if (t && t.setSolids) t.setSolids(listOrFn); });
    return listOrFn;
  }

  SA.missionSolids = { set: set, targets: targets };
})(typeof window !== 'undefined' ? window : globalThis);
