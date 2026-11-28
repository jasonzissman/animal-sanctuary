/* SA.seenAnimals: the logic behind the station's "Animales vistos 🐾" poster and its list (AS-0440, slice 3 of AS-0379). Pure (no THREE, no DOM;
 * node:vm tested). It adds NO tracking: an animal counts as seen when the save already says the kid photographed or met it:
 *   save.album (photographed; SA.album), save.photos (older photographs), save.proofs[].animalId (proof photos sent to the station, SA.proofs)
 *   and save.rescues[] animalId / animal (rescues and the census mission's photographed animals, SA.rescueLog).
 * Only registered, non-story animals count (story animals have no album page; an unknown id in the save is ignored). Easter-egg creatures
 * are listed once seen but never counted in the total (they stay a surprise, like the album).
 *
 *   SA.seenAnimals.TITLE / ICON         { es: 'Animales vistos', en: 'Seen animals' } / '🐾'
 *   SA.seenAnimals.ids(save?)           -> { '<animalId>': true } the seen set (save defaults to SA.save.get())
 *   SA.seenAnimals.model(opts?)         -> { icon, title, say, entries, seen, total, count: '7 / 20', empty }
 *       entries: seen animals first, then the unseen ones, each group in data order:
 *         seen   { id, seen: true,  icon: '🐰', es: 'el conejo', key: 'animal:conejo' }   (name with its article, from the vocab data)
 *         unseen { id, seen: false, icon: '🐰', es: '?', key: null, silhouette: true }   (the view draws the icon as a dark silhouette: no name)
 *       opts.save / opts.animals override the sources (tests); opts.max keeps only the first max entries (the poster's preview)
 *   SA.seenAnimals.inside / watcher     the same station-presence helpers as SA.photoPoster (the preview refreshes on coming back)
 */
(function (root) {
  'use strict';
  var SA = root.SA = root.SA || {};
  var TITLE = { es: 'Animales vistos', en: 'Seen animals' };
  var ICON = '🐾';
  var has = Object.prototype.hasOwnProperty;

  function animalsList(over) {
    try { return over || (SA.data && SA.data.all ? SA.data.all('animals') : []); } catch (e) { return []; }   // animals not registered: nothing to show
  }
  function saveData(over) { try { return over || (SA.save && SA.save.get ? SA.save.get() : {}) || {}; } catch (e) { return {}; } }

  function nameEs(a) {
    var v = SA.vocab && SA.vocab.get ? SA.vocab.get('animal:' + a.id) : null;
    return v && v.es ? v.es : a.name.es;
  }

  function ids(save) {
    var s = saveData(save), out = {};
    function add(id) { if (typeof id === 'string' && id) out[id] = true; }
    if (s.album && typeof s.album === 'object') Object.keys(s.album).forEach(add);
    if (s.photos && typeof s.photos === 'object') Object.keys(s.photos).forEach(function (k) { if (s.photos[k] > 0) add(k); });
    [s.proofs, s.rescues].forEach(function (rows) {
      if (Array.isArray(rows)) rows.forEach(function (r) { if (r && typeof r === 'object') { add(r.animalId); add(r.animal); } });
    });
    return out;
  }

  function model(opts) {
    opts = opts || {};
    var seenIds = ids(opts.save), real = [], seen = [], unseen = [], realSeen = 0;
    animalsList(opts.animals).forEach(function (a) {
      if (!a || a.story || typeof a.id !== 'string') return;
      var got = has.call(seenIds, a.id);
      if (!a.easterEgg) { real.push(a); if (got) realSeen++; }
      if (got) seen.push({ id: a.id, seen: true, icon: a.icon, es: nameEs(a), key: 'animal:' + a.id });
      else if (!a.easterEgg) unseen.push({ id: a.id, seen: false, icon: a.icon, es: '?', key: null, silhouette: true });
    });
    var entries = seen.concat(unseen);
    if (opts.max > 0) entries = entries.slice(0, Math.floor(opts.max));
    return { icon: ICON, title: { es: TITLE.es, en: TITLE.en }, say: TITLE.es, entries: entries, seen: realSeen, total: real.length,
      count: realSeen + ' / ' + real.length, empty: realSeen === 0 && seen.length === 0 };
  }

  SA.seenAnimals = { TITLE: TITLE, ICON: ICON, ids: ids, model: model,
    inside: function (p, L) { return SA.photoPoster ? SA.photoPoster.inside(p, L) : false; },
    watcher: function () { return SA.photoPoster ? SA.photoPoster.watcher() : { update: function () { return false; } }; } };
})(typeof window !== 'undefined' ? window : globalThis);
