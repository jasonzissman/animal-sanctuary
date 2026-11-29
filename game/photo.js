/* SA.photo: pure photo-mission logic (no THREE, no DOM; unit-tested in node:vm).
 *
 * A photo mission is the current Scout & Spot round (SA.round): the mission card shows the clue while the player roams, and the
 * find is completed by taking a picture of the matching animal with la cámara (E / Enter / click / tap on an animal with the camera
 * equipped; SA.picking.emit carries item: 'camara').
 *
 *   SA.photo.CAMERA            item id of the camera ('camara')
 *   SA.photo.isShot(pick)      true when the pick was made with the camera in hand
 *   SA.photo.judge(round, id)  'match' (right animal) | 'other' (a different animal) | 'none' (no open mission)
 *   SA.photo.record(id)        counts the photo under save.photos[id] (kept for every animal, right or not; the album reads it)
 *                              and returns how many photos of that animal there are now
 *                              and, when SA.albumPics has a capture function, a small picture goes to IndexedDB (AS-0236)
 *                              A new album page runs SA.badges.check (AS-0276): new badges are saved and shown by SA.stickers.notify.
 *                              SA.photo.take then also returns earned: [badge rows that photo earned] (only when it earned some).
 *   SA.photo.take(game, pick) { photo: true, verdict, saved, status, ...result } records the photo, then lets the round judge it:
 *                              a match completes the mission (stars, round.complete); a different animal is only a friendly
 *                              miss (status 'wrong'); with no open mission the photo is simply kept (status 'saved').
 *   SA.photo.shoot(ctx, subjects) the SHUTTER decision (AS-0416; pure). `subjects` = SA.photo.subjects(...) output (photo-frame.js).
 *                              ctx { targets?: [animal id] (the current 'photo' step's subjects), emit(pick), record?(id), far?() }.
 *                              The nearest subject always goes into the album. Then, with a photo step's targets:
 *                                one in view and in range -> emit { animalId, item: 'camara', shutter, recorded }: listeners (the mission
 *                                  runtime) hear a normal camera pick, the step completes          -> { status: 'hit', animalId }
 *                                one in view but too far  -> far() (the "¡Acércate!" cue), the step stays   -> { status: 'far' }
 *                                none in view             -> only the album                          -> { status: 'saved' }
 *                              With no targets an in-range subject is emitted like a camera pick (round / census / hatch listeners)
 *                              -> { status: 'shot' }. With ctx.many (the census step, AS-0417) EVERY in-range subject in the frame is emitted,
 *                              nearest the centre first (only the album's one is flagged `recorded`) -> { status: 'shot', animalId, animalIds }. Nothing in view is a plain photo { status: 'saved' }: never a scolding.
 *                              SA.photo.take skips the album save for a pick flagged `recorded`.
 */
(function (root) {
  'use strict';
  var SA = root.SA = root.SA || {};
  var CAMERA = 'camara';
  var KEY_RE = /^[a-z0-9_-]+$/;

  function isShot(pick) { return !!pick && pick.item === CAMERA; }

  function judge(round, animalId) {
    if (!round || round.done || typeof animalId !== 'string') return 'none';
    return (round.answerIds || [round.answerId]).indexOf(animalId) >= 0 ? 'match' : 'other';
  }

  // AS-0276: a new album page may earn 'Álbum completo'. SA.badges.check saves the new ids; their rows go to the sticker celebration.
  var lastEarned = [];
  function checkBadges() {
    try {
      if (!SA.badges) return [];
      var ids = SA.badges.check(), rows = SA.data ? SA.data.all('badges') : [];
      var got = rows.filter(function (b) { return ids.indexOf(b.id) >= 0; });
      if (got.length && SA.stickers) SA.stickers.notify(got);
      return got;
    } catch (e) { return []; }   // badges never break a photo
  }

  function record(animalId) {
    lastEarned = [];
    if (typeof animalId !== 'string' || !KEY_RE.test(animalId) || !SA.save) return 0;
    var photos = SA.save.get().photos;
    photos = photos && typeof photos === 'object' && !Array.isArray(photos) ? photos : {};
    var n = (typeof photos[animalId] === 'number' && photos[animalId] >= 0 ? Math.floor(photos[animalId]) : 0) + 1;
    var patch = {};
    patch[animalId] = n;
    SA.save.update({ photos: patch });
    if (SA.album && SA.album.add(animalId)) lastEarned = checkBadges();   // the first photo of a species dates its album page; it may finish the album (AS-0276)
    // AS-0236: also keep a small picture (captured now, stored in the background; never throws or delays the photo)
    try { if (SA.albumPics) SA.albumPics.shot(animalId); } catch (e) { /* the photo still counts */ }
    return n;
  }

  function take(game, pick) {
    if (!pick || typeof pick.animalId !== 'string') return { photo: false, status: 'ignored' };
    var verdict = judge(game && game.current && game.current(), pick.animalId);
    lastEarned = [];
    var saved = pick.recorded ? 0 : record(pick.animalId);   // a shutter shot (AS-0416) already went into the album
    var earned = lastEarned;
    // a rescue mission (SA.mission) is answered by game.photo(animalId); a plain round (SA.round) by game.pick(pick)
    var res = verdict === 'none' ? { status: 'saved' } : typeof game.photo === 'function' ? game.photo(pick.animalId) : game.pick(pick);
    return Object.assign({ photo: true, verdict: verdict, saved: saved }, earned.length ? { earned: earned } : {}, res);
  }

  function shoot(ctx, subjects) {
    ctx = ctx || {};
    var list = Array.isArray(subjects) ? subjects : [], rec = typeof ctx.record === 'function' ? ctx.record : record;
    var ids = Array.isArray(ctx.targets) && ctx.targets.length ? ctx.targets : null;
    var first = list.length ? list[0] : null, i, s, hit = null, near = null;
    function deliver(id, recorded) {
      try { if (typeof ctx.emit === 'function') ctx.emit({ animalId: id, item: CAMERA, shutter: true, recorded: recorded !== false }); } catch (e) { /* listeners never break the shot */ }
    }
    if (ids) for (i = 0; i < list.length; i++) { s = list[i]; if (ids.indexOf(s.id) >= 0 && s.inRange) { hit = s; break; } }
    var shown = hit || first;   // the album gets the mission subject when it is in the shot, else the animal nearest the frame centre
    if (shown) { try { rec(shown.id); } catch (e) { /* the photo still counts */ } }
    if (ids) {
      if (hit) { deliver(hit.id); return { status: 'hit', animalId: hit.id }; }
      if (list.some(function (x) { return ids.indexOf(x.id) >= 0; })) {
        try { if (typeof ctx.far === 'function') ctx.far(); } catch (e) { /* a cue never breaks the shot */ }
        return { status: 'far', animalId: first ? first.id : null };
      }
      return { status: 'saved', animalId: first ? first.id : null };
    }
    for (i = 0; i < list.length; i++) if (list[i].inRange) { near = list[i]; break; }
    if (near && ctx.many) {   // the census (AS-0417): every listed animal in range in the frame is delivered once, nearest the centre first
      var seen = [];
      list.forEach(function (x) { if (x.inRange && seen.indexOf(x.id) < 0) { seen.push(x.id); deliver(x.id, !!shown && x.id === shown.id); } });
      return { status: 'shot', animalId: near.id, animalIds: seen };
    }
    if (near) { deliver(near.id); return { status: 'shot', animalId: near.id }; }
    return { status: 'saved', animalId: first ? first.id : null };
  }

  SA.photo = { CAMERA: CAMERA, isShot: isShot, judge: judge, record: record, take: take, shoot: shoot };
})(typeof window !== 'undefined' ? window : globalThis);
