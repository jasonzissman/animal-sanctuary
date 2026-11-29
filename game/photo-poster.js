/* SA.photoPoster: the logic behind the station's "Mis fotos 📷" poster (AS-0439, slice 2 of AS-0379). Pure (no THREE, no DOM; node:vm tested).
 * The poster shows the newest few album pictures as thumbnails; using it opens the photo album (SA.albumView). The pictures live in
 * IndexedDB (SA.photoStore); the save only holds ids and dates (SA.albumPics): save.album[animalId].pics = [{ id, date }].
 *
 *   SA.photoPoster.COUNT                 how many thumbnails the poster shows (3)
 *   SA.photoPoster.latest(album, n?)     the newest n pictures across every species, newest first: [{ id, animalId, date }]
 *                                        (date, then the timestamp inside the picture id); bad rows are skipped
 *   SA.photoPoster.model(thumbs?)        { icon: '📷', title: { es: 'Mis fotos', en: 'My photos' }, say: 'Mis fotos', thumbs, empty }.
 *                                        `thumbs` are the pictures to show (default: latest(SA.save album)); empty = no picture to show
 *   SA.photoPoster.titleFor(english)     the title to show: 'My photos' when english is truthy, else 'Mis fotos' (AS-0443; English is off by default)
 *   SA.photoPoster.english()             true when SA.save settings.english is on (false when there is no save; never throws)
 *   SA.photoPoster.load(n?, store?)      Promise<model>: the latest pictures read back from the store (src = JPEG data URL); pictures
 *                                        the store no longer has are skipped, so an unavailable store is the empty model. Never rejects
 *   SA.photoPoster.inside(player, L)     true when the player stands inside the station's room (L = SA.station.layout())
 *   SA.photoPoster.watcher()             { update(inside) -> true when the preview should refresh }: true the first time and on every
 *                                        coming back into the station (outside -> inside), never while staying in or out
 */
(function (root) {
  'use strict';
  var SA = root.SA = root.SA || {};
  var COUNT = 3;
  var TITLE = { es: 'Mis fotos', en: 'My photos' };

  // The picture id is '<animalId>-<Date.now() in base 36><seq>' (SA.albumPics.shot): its first 8 characters after the last dash order pictures of one day.
  function stamp(id) {
    var s = String(id).slice(String(id).lastIndexOf('-') + 1, String(id).lastIndexOf('-') + 9), n = parseInt(s, 36);
    return isFinite(n) ? n : 0;
  }

  function latest(album, n) {
    var all = [];
    if (album && typeof album === 'object') Object.keys(album).forEach(function (animalId) {
      var row = album[animalId], pics = row && Array.isArray(row.pics) ? row.pics : [];
      pics.forEach(function (p, i) {
        if (p && typeof p.id === 'string' && p.id) all.push({ id: p.id, animalId: animalId, date: typeof p.date === 'string' ? p.date : '', _at: stamp(p.id), _i: i });
      });
    });
    all.sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : b._at - a._at || b._i - a._i; });
    return all.slice(0, n > 0 ? Math.floor(n) : COUNT).map(function (p) { return { id: p.id, animalId: p.animalId, date: p.date }; });
  }

  function model(thumbs) {
    var list = Array.isArray(thumbs) ? thumbs.slice(0, COUNT) : latest(SA.save && SA.save.get ? SA.save.get().album : null, COUNT);
    return { icon: '📷', title: { es: TITLE.es, en: TITLE.en }, say: TITLE.es, thumbs: list, empty: list.length === 0 };
  }

  function titleFor(english) { return english ? TITLE.en : TITLE.es; }

  function english() {
    try { return !!(SA.save && SA.save.get().settings.english); } catch (e) { return false; }
  }

  function load(n, store) {
    try {
      var st = store || SA.photoStore, want = n > 0 ? n : COUNT;
      var picks = latest(SA.save && SA.save.get ? SA.save.get().album : null, want + 4);   // a few spares for pictures the store lost
      if (!st || typeof st.get !== 'function' || !picks.length) return Promise.resolve(model([]));
      return Promise.all(picks.map(function (p) {
        try {
          return Promise.resolve(st.get(p.id)).then(function (d) {
            return typeof d === 'string' && d.indexOf('data:image/') === 0 ? { id: p.id, animalId: p.animalId, date: p.date, src: d } : null;
          }, function () { return null; });
        } catch (e) { return Promise.resolve(null); }
      })).then(function (all) { return model(all.filter(Boolean).slice(0, want)); }, function () { return model([]); });
    } catch (e) {
      return Promise.resolve(model([]));
    }
  }

  function inside(p, L) {
    if (!p || !L || typeof p.x !== 'number' || typeof p.z !== 'number') return false;
    return Math.abs(p.x - L.cx) < L.halfW && Math.abs(p.z - L.cz) < L.halfD;
  }

  function watcher() {
    var was = false, first = true;
    return {
      update: function (now) {
        now = !!now;
        var go = first || (now && !was);
        first = false; was = now;
        return go;
      }
    };
  }

  SA.photoPoster = { COUNT: COUNT, latest: latest, model: model, titleFor: titleFor, english: english, load: load, inside: inside, watcher: watcher };
})(typeof window !== 'undefined' ? window : globalThis);
