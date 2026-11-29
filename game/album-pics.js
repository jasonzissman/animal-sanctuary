/* SA.albumPics: the pictures behind the photo album (AS-0236, slice 1 of the photobook). Pure logic (no THREE, no DOM; unit-tested in node:vm).
 *
 * Every photo of an animal captures a small JPEG (game/render/photo-capture.js) that SA.photoStore keeps in IndexedDB under a picture id.
 * The save only ever holds ids and dates: save.album[animalId].pics = [{ id, date }], oldest first. Per species only the FIRST picture
 * ever and the NEWEST 3 are kept; older ones are reported for deletion. A photo always counts for the album and the badges even when no
 * picture could be captured or stored (no IndexedDB, quota, private mode): nothing here throws or waits for the photo flow.
 *
 *   SA.albumPics.keep(entries, entry)   { keep: [{id,date}], drop: [id] }: `entries` oldest first, `entry` the new one (appended).
 *   SA.albumPics.cropRect(box, cw, ch, aspect)  the source rectangle { sx, sy, sw, sh } (canvas pixels, `aspect` = width / height) that
 *                                       frames a screen box { x0, y0, x1, y1 } with some margin, clamped inside the canvas.
 *   SA.albumPics.setCapture(fn)         fn(animalId) -> 'data:image/jpeg;base64,...' | null, called synchronously when a photo is taken
 *   SA.albumPics.setStore(store)        a SA.photoStore-shaped { put, del } (default SA.photoStore)
 *   SA.albumPics.shot(animalId, now?)   Promise<pictureId | null>, never rejects. Captures now, stores in the background and only then
 *                                       adds the entry to the save and deletes the dropped pictures (a failed store leaves the save alone).
 *   SA.albumPics.list(animalId)         the saved [{ id, date }] of a species (oldest first)
 *   SA.albumPics.load(animalId, store?) Promise<[{ id, date, src }]>: those pictures read from the store (src = JPEG data URL); missing
 *                                       ones are skipped, [] when the store is unavailable. Never rejects (AS-0237, the album view).
 *   SA.albumPics.snap(animalId)         Promise<pictureId | null> (AS-0562): captures NOW (same capture as shot) and stores it under an id
 *                                       'proof-<animalId>-...' WITHOUT touching save.album. SA.proofs keeps that id as proof.picId.
 *                                       Never rejects; null when there is no capture, no store or the store fails.
 *   SA.albumPics.sweep(store?)          Promise<number>: startup clean-up (AS-0277), deletes stored pictures that neither save.album nor a
 *                                       proof (save.proofs[].picId, AS-0562) references.
 */
(function (root) {
  'use strict';
  var SA = root.SA = root.SA || {};
  var NEWEST = 3;
  var capture = null;
  var store = null;
  var seq = 0;

  function keep(entries, entry) {
    var all = (Array.isArray(entries) ? entries : []).filter(function (e) { return e && typeof e.id === 'string' && e.id !== (entry && entry.id); });
    if (entry && typeof entry.id === 'string') all.push({ id: entry.id, date: entry.date });
    var kept = all.filter(function (e, i) { return i === 0 || i >= all.length - NEWEST; });
    var ids = kept.map(function (e) { return e.id; });
    return { keep: kept, drop: all.filter(function (e) { return ids.indexOf(e.id) < 0; }).map(function (e) { return e.id; }) };
  }

  function cropRect(box, cw, ch, aspect) {
    var a = aspect > 0 ? aspect : 4 / 3;
    var cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2;
    var w = Math.max((box.x1 - box.x0) * 1.3, (box.y1 - box.y0) * 1.3 * a, 48);   // margin round the animal, never a tiny crop
    var h = w / a;
    if (w > cw) { w = cw; h = w / a; }
    if (h > ch) { h = ch; w = h * a; }
    var sx = Math.min(Math.max(cx - w / 2, 0), cw - w);
    var sy = Math.min(Math.max(cy - h / 2, 0), ch - h);
    return { sx: sx, sy: sy, sw: w, sh: h };
  }

  function row(animalId) {
    var a = SA.save && SA.save.get().album;
    return a && Object.prototype.hasOwnProperty.call(a, animalId) ? a[animalId] : null;
  }

  function list(animalId) { var r = row(animalId); return r && Array.isArray(r.pics) ? r.pics.slice() : []; }

  function today(now) { return (now && typeof now.toISOString === 'function' && isFinite(now) ? now : new Date()).toISOString().slice(0, 10); }

  function shot(animalId, now) {
    try {
      var st = store || SA.photoStore;
      if (!capture || !st || !row(animalId)) return Promise.resolve(null);
      var data = capture(animalId);
      if (typeof data !== 'string' || data.indexOf('data:image/') !== 0) return Promise.resolve(null);
      var id = animalId + '-' + Date.now().toString(36) + (seq++).toString(36);
      var entry = { id: id, date: today(now) };
      return Promise.resolve(st.put(id, data)).then(function (ok) {
        if (!ok || !row(animalId)) return null;
        var res = keep(list(animalId), entry);
        var patch = {};
        patch[animalId] = { pics: res.keep };
        SA.save.update({ album: patch });
        res.drop.forEach(function (d) { try { Promise.resolve(st.del(d)).catch(function () {}); } catch (e) { /* ignore */ } });
        return id;
      }).catch(function () { return null; });
    } catch (e) {
      return Promise.resolve(null);
    }
  }

  // AS-0562: a picture for a proof (the final photo of a rescue or mission). Captured synchronously, stored in the background.
  function snap(animalId) {
    try {
      var st = store || SA.photoStore;
      if (!capture || !st || typeof animalId !== 'string' || !animalId) return Promise.resolve(null);
      var data = capture(animalId);
      if (typeof data !== 'string' || data.indexOf('data:image/') !== 0) return Promise.resolve(null);
      var id = 'proof-' + animalId + '-' + Date.now().toString(36) + (seq++).toString(36);
      return Promise.resolve(st.put(id, data)).then(function (ok) { return ok ? id : null; }, function () { return null; });
    } catch (e) {
      return Promise.resolve(null);
    }
  }

  // The saved pictures of a species with their image data, oldest first. Entries whose picture is missing from the store (or a store
  // that is unavailable) are skipped, so the album view falls back to the icon card. Never rejects.
  function load(animalId, st) {
    try {
      st = st || store || SA.photoStore;
      var pics = list(animalId);
      if (!st || typeof st.get !== 'function' || !pics.length) return Promise.resolve([]);
      return Promise.all(pics.map(function (p) {
        try { return Promise.resolve(st.get(p.id)).then(function (d) { return typeof d === 'string' && d.indexOf('data:image/') === 0 ? { id: p.id, date: p.date, src: d } : null; }, function () { return null; }); }
        catch (e) { return Promise.resolve(null); }
      })).then(function (all) { return all.filter(Boolean); }, function () { return []; });
    } catch (e) {
      return Promise.resolve([]);
    }
  }

  // AS-0277: drops fire-and-forget, so a session closed between put and del can leave stray blobs. Run once at startup (never while a
  // photo is in flight): deletes every stored key that no save.album entry references. Resolves with how many were deleted; 0 when the
  // store is unavailable, the save cannot be read or the keys cannot be listed. Never rejects.
  function sweep(st) {
    try {
      st = st || store || SA.photoStore;
      if (!st || typeof st.keys !== 'function' || typeof st.del !== 'function' || !SA.save) return Promise.resolve(0);
      var album = SA.save.get().album || {};   // absent until the first photo: then every stored picture is stray
      if (typeof album !== 'object') return Promise.resolve(0);
      var used = {};
      Object.keys(album).forEach(function (k) {
        var pics = album[k] && album[k].pics;
        if (Array.isArray(pics)) pics.forEach(function (p) { if (p && typeof p.id === 'string') used[p.id] = true; });
      });
      var proofs = SA.save.get().proofs;    // AS-0562: pictures kept by proofs are in use too
      if (Array.isArray(proofs)) proofs.forEach(function (p) { if (p && typeof p.picId === 'string') used[p.picId] = true; });
      return Promise.resolve(st.keys()).then(function (keys) {
        if (!Array.isArray(keys)) return 0;
        var stray = keys.filter(function (k) { return typeof k === 'string' && !Object.prototype.hasOwnProperty.call(used, k); });
        return Promise.all(stray.map(function (k) {
          try { return Promise.resolve(st.del(k)).then(function (ok) { return ok ? 1 : 0; }, function () { return 0; }); } catch (e) { return Promise.resolve(0); }
        })).then(function (r) { return r.reduce(function (a, b) { return a + b; }, 0); });
      }).catch(function () { return 0; });
    } catch (e) {
      return Promise.resolve(0);
    }
  }

  SA.albumPics = {
    NEWEST: NEWEST, keep: keep, cropRect: cropRect, list: list, shot: shot, snap: snap, load: load, sweep: sweep,
    setCapture: function (fn) { capture = typeof fn === 'function' ? fn : null; },
    setStore: function (s) { store = s || null; }
  };
})(typeof window !== 'undefined' ? window : globalThis);
