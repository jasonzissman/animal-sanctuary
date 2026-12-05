/* SA.photoMissions: the photo steps of the story missions under the shutter rule (AS-0417, slice 3 of AS-0374). Pure wiring (no THREE, no DOM;
 * unit-tested in node:vm). Load after the mission-* modules, before game/photo-shutter.js.
 *
 * A mission module with a 'photo' step (SA.missionHatch, Party, Doctor, Log, Nest, Pantry, Home, Race, Letter) says what the step is about:
 *   mod.photoSubjects() -> [{ id, x, z, y? }]   non-empty only while that photo step is current and not yet taken. `id` is an animal id, or
 *                                               'place:<place>' for a thing that is not an animal (the big tree, the mailbox on the lookout)
 *   mod.snap(player, shot?)                     the step's own finish (sound, album, rescue log, sticker, mission complete). `shot` = { recorded?, silent? }
 *                                               from the shutter: `silent` skips snap's own 'shutter' SFX (the shutter already clicked, AS-0421)
 * SA.photoMissions joins them for the camera's shutter:
 *   SA.photoMissions.subjects()     [{ id, size, position: { x, y, z } }]  what SA.photo.subjects frames (y defaults to the ground + a little, or + `high`);
 *                                   `size` = SA.photo.sizeOf(id), so a mission subject follows the same range / on-screen-size rule (AS-0707)
 *   SA.photoMissions.ids()          the subject ids of the current photo step, [] when there is none
 *   SA.photoMissions.merge(animals) the world's animals with these subjects replacing same-id ones (a wild rabbit never stands in for the family)
 *   SA.photoMissions.take(pick)     a shutter hit on one of the subjects finishes the step through its module (snap at the subject's own spot: the
 *                                   frame check already judged range and view) -> the snap result, or null when no module took it
 *   SA.photoMissions.create({ modules? })   a separate instance (tests).
 * The telescope's sky photo is not here: SA.missionSky.snap() is the camera button / shutter key inside the sky view (game/ui/sky-view-ui.js).
 */
(function (root) {
  'use strict';
  var SA = root.SA = root.SA || {};
  var NAMES = ['missionHatch', 'missionParty', 'missionDoctor', 'missionLog', 'missionNest', 'missionPantry', 'missionHome', 'missionRace', 'missionLetter'];

  function create(opts) {
    opts = opts || {};
    function modules() { return opts.modules || NAMES.map(function (n) { return SA[n]; }); }
    function entries() {
      var out = [];
      modules().forEach(function (m) {
        var list = [];
        try { list = m && typeof m.photoSubjects === 'function' ? m.photoSubjects() : []; } catch (e) { list = []; }
        (Array.isArray(list) ? list : []).forEach(function (s) {
          if (!s || typeof s.id !== 'string' || typeof s.x !== 'number' || typeof s.z !== 'number') return;
          var y = typeof s.y === 'number' && isFinite(s.y) ? s.y : (SA.map && SA.map.groundHeight ? SA.map.groundHeight(s.x, s.z) : 0);
          out.push({ id: s.id, x: s.x, y: y, z: s.z, high: typeof s.high === 'number' ? s.high : 0.8, mod: m });
        });
      });
      return out;
    }
    // AS-0707: each subject carries its size tier (SA.photo.sizeOf) so the same range / on-screen-size rule applies as for the wild animals.
    function sizeOf(id) { try { return SA.photo && SA.photo.sizeOf ? SA.photo.sizeOf(id) : undefined; } catch (e) { return undefined; } }
    function subjects() { return entries().map(function (e) { return { id: e.id, size: sizeOf(e.id), position: { x: e.x, y: e.y + e.high, z: e.z } }; }); }
    function ids() { return entries().map(function (e) { return e.id; }); }
    function merge(animals) {
      var mine = subjects(), taken = mine.map(function (s) { return s.id; });
      return (Array.isArray(animals) ? animals : []).filter(function (a) { return !a || taken.indexOf(a.id) < 0; }).concat(mine);
    }
    function take(pick) {
      if (!pick || typeof pick.animalId !== 'string') return null;
      var list = entries(), i, r;
      for (i = 0; i < list.length; i++) {
        var e = list[i];
        if (e.id !== pick.animalId) continue;
        // a shutter pick is already in the album (SA.photo.shoot recorded it), so the module must not record it again
        try { r = e.mod.snap({ x: e.x, y: e.y, z: e.z }, { recorded: pick.recorded === true, silent: true }); } catch (err) { r = null; }
        if (r && (r.status === 'complete' || r.status === 'step')) return r;
      }
      return null;
    }
    return { subjects: subjects, ids: ids, merge: merge, take: take, create: create };
  }

  SA.photoMissions = create();
})(typeof window !== 'undefined' ? window : globalThis);
