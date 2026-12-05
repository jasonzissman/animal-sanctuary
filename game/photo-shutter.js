/* SA.photoShutter: the camera's shutter (AS-0416, slice 2 of AS-0374). Thin wiring over the pure SA.photo.subjects / SA.photo.shoot
 * (no THREE, no DOM; loads in node:vm). While la cámara is the equipped item, Enter and E take a photo at once (Space is NOT a shutter key: it still jumps, AS-0526) (no aiming at a
 * mesh), and so do a tap / click in the 3D view and the big 📷 button (game/ui/shutter-button.js). E / Enter never open the use chooser then.
 *
 *   SA.photoShutter.isKey(e)            true for Enter / E without ctrl, meta or alt
 *   SA.photoShutter.keyAction(e, { equipped, paused })  pure: 'shoot' | 'swallow' | 'pass' (camera in hand: E / Enter shoot; Space is always 'pass' so it still jumps)
 *   SA.photoShutter.equipped()         true while the camera is in hand
 *   SA.photoShutter.targets(missions?, spawn?)  animal ids the current 'photo' step is about, or null: a step with an animal `target`
 *                                       -> [target]; a step `at: 'mama'|'baby'` (Mission 1) -> the spawned mamá AND baby (either counts)
 *                                       AS-0417: a story mission's photo step (hatch, party, camel, puppy, eagles, hollow tree, build spot, big tree, lookout)
 *                                       is answered by SA.photoMissions.ids() first; its hit is finished by SA.photoMissions.take (route) so the
 *                                       mission's own sticker / log / say run. On the census step `many` is on: every listed animal in range ticks.
 *   SA.photoShutter.obstacles(solids)   [[x, z, r(, h)]] walk list -> SA.photo.subjects obstacles (boxes when tall, else a ball)
 *   SA.photoShutter.create({ camera(), animals(), obstacles?(), occluders?(), ground?(x, z), flash?(subject), sfx?(name), cue?(), emit?, targets? }) -> { shoot(), onKey(e) }
 *       AS-0708: occluders() = the real 3D volumes (SA.photoOccluders.build: trunks + canopies, rocks, buildings), ground(x, z) = the terrain
 *       height (a hill between the eye and the animal hides it). Both rays (camera -> animal, player -> animal) must be clear. Photo missions
 *       go through the same shoot(), so they use the same occluders; a hidden subject is simply not in view: no photo announcement, no cue.
 *       camera() { position, forward, fov, aspect, player? }   animals() [{ id, size?, position: { x, y, z } }]   obstacles() the walk list
 *       AS-0707: `player` { x, y, z } is the avatar: a photo counts only when the animal is within its size tier's range of the PLAYER
 *       (3D) and big enough on screen (SA.photo.SIZE_TIERS / MIN_SCREEN_HEIGHT); otherwise "¡Acércate!" and no photo is announced.
 *       shoot(): shutter sound + flash, SA.photo.subjects of the view, then SA.photo.shoot; "¡Acércate!" (cue) when the subject is too far.
 *       onKey(e): while the camera is equipped and picking is not paused, takes the photo and returns true (caller stops the event).
 */
(function (root) {
  'use strict';
  var SA = root.SA;

  function isKey(e) {
    if (!e || e.ctrlKey || e.metaKey || e.altKey) return false;
    return e.key === 'Enter' || e.key === 'e' || e.key === 'E' || e.code === 'KeyE' || e.code === 'Enter' || e.code === 'NumpadEnter';
  }

  /** The pure key decision (AS-0419, AS-0526). ctx { equipped, paused } -> 'shoot' (take the photo; the caller stops the event so E / Enter
   *  never open the use chooser; Space is not ours and always passes to the jump), 'swallow' (a held key: stopped, no second photo) or 'pass' (not ours). */
  function keyAction(e, ctx) {
    if (!isKey(e) || !ctx || !ctx.equipped || ctx.paused) return 'pass';
    var tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') return 'pass';
    return e.repeat ? 'swallow' : 'shoot';
  }

  function equipped() { return !!SA.inventory && SA.inventory.equipped() === SA.photo.CAMERA; }

  // The census step (Mission 7): one photo ticks every listed animal in the frame (AS-0417).
  function census(missions) {
    try { var a = (missions || SA.missions).active(); return !!(a && a.stepData && a.stepData.kind === 'census'); } catch (e) { return false; }
  }

  function targets(missions, spawn, photoMissions) {
    var a;
    try { a = (missions || SA.missions).active(); } catch (e) { return null; }
    var s = a && a.stepData;
    if (!s || s.kind !== 'photo') return null;
    var own = [];
    try { own = (photoMissions || SA.photoMissions).ids(); } catch (e) { own = []; }
    if (own.length) return own;                         // a story mission's photo step names its own subjects (SA.photoMissions)
    if (typeof s.target === 'string') return SA.data && SA.data.get('animals', s.target) ? [s.target] : null;
    if (s.at !== 'mama' && s.at !== 'baby') return null;
    var cur = null;
    try { cur = (spawn || SA.missionSpawn).current(); } catch (e) { return null; }
    var ids = [];
    if (cur && cur.mama && cur.mama.id) ids.push(cur.mama.id);
    if (cur && cur.baby && cur.baby.id) ids.push(cur.baby.id);
    return ids.length ? ids : null;
  }

  function obstacles(solids) {
    var out = [];
    (Array.isArray(solids) ? solids : []).forEach(function (s) {
      if (!s || typeof s[0] !== 'number' || typeof s[1] !== 'number' || !(s[2] > 0)) return;
      var h = typeof s[3] === 'number' && s[3] > 0 ? s[3] : 0;
      out.push(h ? { centre: { x: s[0], y: h / 2, z: s[1] }, half: { x: s[2], y: h / 2, z: s[2] } }
        : { centre: { x: s[0], y: s[2], z: s[1] }, radius: s[2] });
    });
    return out;
  }

  // A hit on a story mission's photo subject finishes the step through its own module (sticker, log, say); anything else is a plain camera pick.
  function route(pick) {
    var r = null;
    try { r = SA.photoMissions ? SA.photoMissions.take(pick) : null; } catch (e) { r = null; }
    if (!r) SA.picking.emit(pick);
  }

  function create(o) {
    o = o || {};
    function shoot() {
      var cam = null, animals = [];
      try { cam = o.camera(); animals = o.animals ? o.animals() : []; } catch (e) { cam = null; }
      var subs = [];
      try {
        // AS-0708: real 3D volumes (o.occluders: trunks + canopies, rocks, buildings) plus the walk-list footprints and the terrain (o.ground).
        var vols = (o.occluders ? o.occluders() : []).concat(o.obstacles ? obstacles(o.obstacles()) : []);
        subs = cam ? SA.photo.subjects(cam, animals, vols, { ground: o.ground }) : [];
      } catch (e) { subs = []; }
      try { if (o.sfx) o.sfx('shutter'); } catch (e) { /* sound is best effort */ }
      try { if (o.flash) o.flash(subs[0] || null); } catch (e) { /* the flash is decoration */ }
      var tg = null;
      try { tg = o.targets ? o.targets() : targets(); } catch (e) { tg = null; }
      var many = false;
      try { many = o.many ? !!o.many() : census(); } catch (e) { many = false; }
      return SA.photo.shoot({ targets: tg, emit: o.emit || route, far: o.cue, many: many }, subs);
    }
    function onKey(e) {
      var paused = false;
      try { paused = !!(SA.picking && SA.picking.isPaused && SA.picking.isPaused()); } catch (err) { paused = false; }
      var act = keyAction(e, { equipped: equipped(), paused: paused });
      if (act === 'shoot') shoot();
      return act !== 'pass';
    }
    return { shoot: shoot, onKey: onKey };
  }

  SA.photoShutter = { isKey: isKey, keyAction: keyAction, equipped: equipped, targets: targets, census: census, obstacles: obstacles, route: route, create: create };
})(typeof window !== 'undefined' ? window : globalThis);
