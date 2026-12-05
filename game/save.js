/* SA.save: persistent progress under localStorage key `santuario_save_v1` (see CLAUDE.md "Persistence").
 *
 * Shape: { version, stars, unlockedAnimals, placedProps, rounds: {completed, streak},
 *          settings: {muted, english, scaffold, quality}, stats, inventory }.
 *          introSeen: retired (AS-0202 added it, AS-0213 replaced the first-run intro with a hello on every load). New saves do not
 *          have it; a save that already has it keeps it unchanged (a harmless boolean nothing reads).
 *          missions = { done: [id], active: null | { id, step, seed, replay, wait? }, celebrated?: [id], waiting?, completions? } (AS-0177, SA.missions;
 *          AS-0198 celebrated; absent until used). AS-0333: `wait` = { session, mark } stamps a mission sitting on a 'recover' step (it recovers on
 *          a new session or after `completions` passes `mark`); `waiting` is the same shape parked while another mission runs; optional, no version bump.
 *          missions.census = { key, entries: [{ trait, value, n }], ticked: [[animalId]] } (AS-0344, SA.missionCensus): the running Mission 7 list and its
 *          ticks, so a reload restores both; written while the census step runs, null-cleared after; optional, no version bump.
 *          missions.have = { key: 'missionId:seed', step, n } (AS-0506, SA.missionRuntime): the count of the current multi-count step (a `collect`), so a
 *          reload resumes at n; cleared when the step completes or the mission ends / restarts; optional (old saves lack it), no version bump.
 *          missions.sky = { key, found: [constellationId] } (AS-0377, SA.missionSky): the Mission 12 constellations found so far, so a reload mid-step
 *          restores them; null-cleared once the sky photo is taken; optional (old saves lack it), no version bump.
 *          carried = { mission, seed, x, z } (AS-0316, SA.missionCarry): the egg placed in its nest by a finished mission, so a reload draws it
 *          there again; optional, absent until placed, no version bump.
 *          rescues = [{ kind, mission, animal?, key?, animalId?, need?, biome?, night?, date? }] one row per finished rescue (AS-0235, AS-0167;
 *          SA.rescueLog), badges = [id] earned badge ids (SA.badges). Both optional: absent until the first rescue / badge.
 *          proofs = [{ id, kind: 'rescue'|'mission', animalId?, missionId?, date?, picId?, celebrated }] (v6, AS-0206, SA.proofs): proof photos sent to
 *          the station and whether the scientist already cheered each. Optional: absent until the first proof.
 *          names = { '<individualId>': { animalId, name | custom, adj? } } (AS-0169, SA.names; custom = a typed name, AS-0567): pet names of rescued animals, keyed by herd instance id
 *          ('conejo#2'); name / adj are data ids ('luna', 'rapido'). Optional: absent until the first naming; no version bump.
 *          daynight = { t } (AS-0170, SA.daynight): ms into the day/night cycle; optional, no version bump.
 *          treasure = { opened: [siteId], cosmetics: [id] } (AS-0174, SA.treasure): the waterfall chests already opened and the rewards found; optional.
 *          avatar = { v, gender, skin, hairStyle, hairColor, topStyle, topColor, bottomStyle, bottomColor, shoes, accessory } (AS-0430, SA.avatar):
 *          option ids of the player's look. It has its own format version `v`, so there is no save-version bump: normalize() gives an old save
 *          (or a bad value) the default look, never wipes the rest. Only present when SA.avatar is loaded (always, in the game).
 *          friend = { id, animalId } (AS-0175, SA.friend): the one rescued animal that follows you; id may be a herd instance ('conejo#2'); optional.
 *          friend = { none: true } (AS-0467): the player chose nobody ('Ninguno'); optional, no version bump.
 *          friendOffered = true (AS-0386, SA.friend.offerOnce): the scientist already pointed at the Mis amigos board after the 3rd rescue; optional,
 *          no version bump (an old save simply lacks it).
 *          album = { '<animalId>': { date: 'YYYY-MM-DD', pics: [{ id, date }] } } (v5, AS-0236): the first-photo date per photographed animal
 *          plus the kept picture entries (first ever + newest 3, SA.albumPics). Ids/dates only: the JPEGs live in IndexedDB (SA.photoStore).
 *          v4 saves had { '<animalId>':'YYYY-MM-DD' }; migrations[4] and normalize() turn that into { date, pics: [] } without loss.
 *          world = { minX, maxX, minZ, maxZ } (AS-0738): the SA.map.BOUNDS this save's positions were written against. migrate() rebases every saved
 *          x/z (placedProps, carried, player, pets / followers) from that box onto the current BOUNDS (proportional scale, then clamp); a save without
 *          it is taken to be the old 224 x 72 map. Optional field, no version bump; bad x/z values are left alone, never dropped.
 *          inventory = { items: [{ id, count }], equipped: id|null } (added in v3; an array so removals persist
 *          through update()'s deep merge). New and migrated saves get the starting kit (STARTING_KIT).
 *          stats.unlocks = { '<target>|<biome>|<item>': taps } is easter-egg tap progress (added in v2).
 * - A bad read NEVER wipes a save: unparseable / unknown-version data is copied to `santuario_save_v1_corrupt`
 *   and the game starts from defaults.
 * - Older versions are upgraded by SA.save.migrations[v](old) -> v+1 (see migrate()).
 * - If localStorage is missing or throws, state lives in memory only and the game keeps running.
 * - Writes are debounced (~500ms) and flushed on `pagehide`.
 * Pure logic (no THREE/DOM) so it loads in node:vm for tests.
 */
(function (root) {
  'use strict';
  var SA = root.SA = root.SA || {};

  var KEY = 'santuario_save_v1';
  var CORRUPT_KEY = 'santuario_save_v1_corrupt';
  var VERSION = 7;
  var QUALITIES = ['auto', 'low', 'medium', 'high'];   // settings.quality (AS-0414): 'auto' = fps-driven SA.quality, else pinned
  var STARTING_KIT = ['camara', 'cepillo', 'botella', 'pinzas'];
  var HOTBAR_SET = ['camara', 'pinzas', 'botella', 'cepillo', 'fresa'];   // AS-0486/0487: the only items a bag keeps without an active mission
  var DEBOUNCE_MS = 500;
  // AS-0455: la esponja became la botella de agua; AS-0459: la venda became las pinzas. Old inventories (and the equipped item) are carried over on every load.
  var RENAMED_ITEMS = { esponja: 'botella', venda: 'pinzas' };
  var RETIRED_TASKS = { curar: true };   // AS-0459: the scraped-part task is gone; a pending one in an old save is dropped on load
  // AS-0456: the "Héroe del barro" badge became "Héroe del agua" (5 drinks); a save that earned it keeps it under the new id, and the
  // finished rescues of the removed mud need count as drinks, so the new badge's progress is carried over on every load.
  var RENAMED_BADGES = { 'heroe-del-barro': 'heroe-del-agua' };
  var RENAMED_NEEDS = { mud: 'drink' };
  var RETIRED_PROPS = { roca: true };   // AS-0383: the placeable rock is gone; old placed rocks are dropped on load (scenery rocks are decor, not props)
  var RETIRED_ITEMS = { flor: true, platano: true, zanahoria: true, pez: true, espina: true, roca: true };   // removed items (AS-0154 flor, AS-0155 other foods, AS-0460 espina: a pulled thorn is not kept, AS-0383 roca: no collectible rocks): dropped from saved inventories (and unequipped). (AS-0351: 'hoja' is a real item again, Mission 9's leaves.)

  var OLD_WORLD = { minX: -112, maxX: 112, minZ: -36, maxZ: 36 };   // the 224 x 72 map saves were written against before AS-0738 stamped `world`
  var POS_LISTS = ['placedProps', 'pets', 'followers'];             // arrays of rows holding x/z
  var POS_ROWS = ['carried', 'player'];                              // single rows holding x/z

  var state = null;
  var rebased = false;   // AS-0741: the last load() moved positions onto a different map box; SA.habitat.revalidate() then re-checks the placed props
  var dirty = false;
  var timer = null;
  var persistent = true;
  var hooked = false;

  function defaults() {
    var d = baseDefaults();
    if (SA.avatar) d.avatar = SA.avatar.defaults();
    return d;
  }

  function baseDefaults() {
    return {
      version: VERSION,
      stars: 0,
      unlockedAnimals: [],
      placedProps: [],
      rounds: { completed: 0, streak: 0 },
      settings: { muted: false, english: false, scaffold: 1, quality: 'auto' },
      stats: { unlocks: {} },
      inventory: startingInventory()
    };
  }

  function startingInventory() {
    return { items: STARTING_KIT.map(function (id) { return { id: id, count: 1 }; }), equipped: null };
  }

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function isObj(o) { return !!o && typeof o === 'object' && !Array.isArray(o); }
  function count(n, d) { return typeof n === 'number' && isFinite(n) && n >= 0 ? Math.floor(n) : d; }

  // migrations[v] upgrades a version-v save to v+1. Version 0 = an unversioned legacy object.
  var migrations = {
    0: function (old) { old.version = 1; return old; },
    // v2 adds stats.unlocks ({ '<target>|<biome>|<item>': taps }). Everything already in the save is kept.
    1: function (old) {
      if (!isObj(old.stats)) old.stats = {};
      if (!isObj(old.stats.unlocks)) old.stats.unlocks = {};
      old.version = 2;
      return old;
    },
    // v3 adds the inventory with the starting kit (camera, brush, water bottle, tweezers; the bandage became the tweezers in AS-0459). Everything else is kept.
    2: function (old) {
      old.inventory = startingInventory();
      old.version = 3;
      return old;
    },
    // v4 once added introSeen for the retired first-run intro (AS-0213: nothing reads it any more). Keep the version; leave the data alone.
    3: function (old) {
      old.version = 4;
      return old;
    },
    // v5 (AS-0236): album rows become { date, pics } so a species can keep small pictures. Every found species and its date is kept.
    4: function (old) {
      if (old.album !== undefined) old.album = normalizeAlbum(old.album);
      old.version = 5;
      return old;
    },
    // v6 (AS-0206): proofs = [{ id, kind, ..., date, celebrated }] sent to the station (SA.proofs). Old saves have none: absent means empty; nothing is dropped.
    5: function (old) {
      if (old.proofs !== undefined) old.proofs = normalizeProofs(old.proofs);
      old.version = 6;
      return old;
    },
    // v7 (AS-0414): settings.quality = 'auto' | 'low' | 'medium' | 'high' (graphics quality). Old saves default to 'auto'; nothing is dropped.
    6: function (old) {
      if (!isObj(old.settings)) old.settings = {};
      if (QUALITIES.indexOf(old.settings.quality) < 0) old.settings.quality = 'auto';
      old.version = 7;
      return old;
    }
  };

  // ---- World bounds (AS-0738) ----
  function num(n) { return typeof n === 'number' && isFinite(n); }
  function validWorld(w) {
    return isObj(w) && num(w.minX) && num(w.maxX) && num(w.minZ) && num(w.maxZ) && w.maxX > w.minX && w.maxZ > w.minZ;
  }
  function pickWorld(w) { return { minX: w.minX, maxX: w.maxX, minZ: w.minZ, maxZ: w.maxZ }; }
  // The bounds the running game uses (SA.map loads after save.js, but migrate() runs later); the old map when SA.map is absent (tests, tools).
  function currentWorld() {
    var b = SA.map && SA.map.BOUNDS;
    return validWorld(b) ? pickWorld(b) : pickWorld(OLD_WORLD);
  }
  function rebase(v, lo, hi, nlo, nhi) {
    var t = hi - lo !== nhi - nlo ? nlo + (v - lo) / (hi - lo) * (nhi - nlo) : v;
    return Math.min(nhi, Math.max(nlo, t));
  }
  // Maps one row's x/z from `from` onto `to` in place. A row without two finite numbers is left alone.
  function rebaseRow(r, from, to) {
    if (!isObj(r) || !num(r.x) || !num(r.z)) return;
    r.x = rebase(r.x, from.minX, from.maxX, to.minX, to.maxX);
    r.z = rebase(r.z, from.minZ, from.maxZ, to.minZ, to.maxZ);
  }
  // Moves every saved world position onto the current map and stamps `world`. Edits the object it is given (migrate() passes a clone).
  function rebaseWorld(cur) {
    var to = currentWorld();
    var from = validWorld(cur.world) ? pickWorld(cur.world) : pickWorld(OLD_WORLD);
    POS_LISTS.forEach(function (k) { if (Array.isArray(cur[k])) cur[k].forEach(function (r) { rebaseRow(r, from, to); }); });
    POS_ROWS.forEach(function (k) { rebaseRow(cur[k], from, to); });
    if (from.minX !== to.minX || from.maxX !== to.maxX || from.minZ !== to.minZ || from.maxZ !== to.maxZ) rebased = true;
    cur.world = to;
    return cur;
  }

  // Brings any older save up to VERSION. Returns null if the data cannot be migrated (unknown/future version).
  function migrate(old) {
    if (!isObj(old)) return null;
    var cur = clone(old);
    var v = cur.version === undefined ? 0 : cur.version;
    if (typeof v !== 'number' || v !== Math.floor(v) || v < 0 || v > VERSION) return null;
    while (v < VERSION) {
      var step = migrations[v];
      if (typeof step !== 'function') return null;
      cur = step(cur);
      if (!isObj(cur)) return null;
      v += 1;
      cur.version = v;
    }
    return normalize(rebaseWorld(cur), true);
  }

  // Fills missing/invalid fields from defaults; keeps unknown extra fields so nothing is lost.
  // `loading` (AS-0487): true only when reading a stored save (migrate); update() never drops off-set items, SA.missions releases them when a mission ends.
  function normalize(s, loading) {
    var d = defaults();
    var out = clone(s);
    out.version = VERSION;
    out.world = validWorld(s.world) ? pickWorld(s.world) : currentWorld();   // AS-0738: the bounds the saved positions belong to
    out.stars = count(s.stars, d.stars);
    out.unlockedAnimals = Array.isArray(s.unlockedAnimals) ? s.unlockedAnimals.slice() : d.unlockedAnimals;
    out.placedProps = Array.isArray(s.placedProps) ? s.placedProps.filter(function (r) { return !(isObj(r) && RETIRED_PROPS[r.prop]); }) : d.placedProps;
    var r = isObj(s.rounds) ? s.rounds : {};
    out.rounds = Object.assign({}, r, { completed: count(r.completed, 0), streak: count(r.streak, 0) });
    var st = isObj(s.settings) ? s.settings : {};
    out.settings = Object.assign({}, st, {
      muted: typeof st.muted === 'boolean' ? st.muted : d.settings.muted,
      english: typeof st.english === 'boolean' ? st.english : d.settings.english,
      scaffold: count(st.scaffold, d.settings.scaffold),
      quality: QUALITIES.indexOf(st.quality) >= 0 ? st.quality : d.settings.quality
    });
    out.stats = isObj(s.stats) ? clone(s.stats) : {};
    var un = isObj(out.stats.unlocks) ? out.stats.unlocks : {};
    out.stats.unlocks = {};
    Object.keys(un).forEach(function (k) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') return;
      var n = count(un[k], 0);
      if (n > 0) out.stats.unlocks[k] = n;
    });
    // stats.unlockTimes is optional (absent until the first unlock); when present keep only finite-number values.
    if (out.stats.unlockTimes !== undefined) {
      var ut = isObj(out.stats.unlockTimes) ? out.stats.unlockTimes : {};
      out.stats.unlockTimes = {};
      Object.keys(ut).forEach(function (k) {
        if (k === '__proto__' || k === 'constructor' || k === 'prototype') return;
        if (typeof ut[k] === 'number' && isFinite(ut[k])) out.stats.unlockTimes[k] = ut[k];
      });
    }
    out.inventory = normalizeInventory(s.inventory, loading ? s.missions : undefined, loading);
    if (s.care !== undefined) out.care = normalizeCare(s.care);                   // AS-0459: optional pending care state; retired tasks are dropped
    if (s.introSeen !== undefined && typeof s.introSeen !== 'boolean') delete out.introSeen;   // retired flag: kept only when it is a boolean
    if (s.album !== undefined) out.album = normalizeAlbum(s.album);   // optional, like photos: absent until the first photo
    if (s.missions !== undefined) out.missions = normalizeMissions(s.missions);   // optional: absent until the first mission starts
    if (s.carried !== undefined) { var cd = normalizeCarried(s.carried); if (cd) out.carried = cd; else delete out.carried; }   // optional placed egg (AS-0316, SA.missionCarry)
    if (s.rescues !== undefined) out.rescues = normalizeRescues(s.rescues);       // optional rescue log (AS-0235): absent until the first rescue
    if (s.proofs !== undefined) out.proofs = normalizeProofs(s.proofs);           // optional proof photos sent to the station (AS-0206, SA.proofs)
    if (s.badges !== undefined) out.badges = normalizeBadges(s.badges);           // optional earned badge ids (AS-0167, SA.badges)
    if (s.names !== undefined) out.names = normalizeNames(s.names);               // optional pet names (AS-0169, SA.names)
    if (s.daynight !== undefined) out.daynight = normalizeDaynight(s.daynight);   // optional clock time (AS-0170, SA.daynight)
    if (s.treasure !== undefined) out.treasure = normalizeTreasure(s.treasure);   // optional waterfall treasure (AS-0174, SA.treasure)
    if (SA.avatar) out.avatar = SA.avatar.normalize(s.avatar);                    // the look (AS-0430, SA.avatar): old or bad data gets the default look
    var fr = normalizeFriend(s.friend);                                           // optional animal friend (AS-0175, SA.friend)
    if (fr) out.friend = fr; else delete out.friend;
    if (s.friendOffered === true) out.friendOffered = true; else delete out.friendOffered;   // AS-0386: one-time scientist pointer (boolean only)
    return out;
  }

  // Pending care state (AS-0459): { task?, tasks?, pending? } may name a task by `taskId` / `id`. A retired task ('curar', the scraped part)
  // is dropped (a single `task` becomes null, list entries are removed); every other field is kept untouched. A non-object is dropped.
  function retiredTask(t) { return isObj(t) && (RETIRED_TASKS[t.taskId] === true || RETIRED_TASKS[t.id] === true); }
  function normalizeCare(c) {
    if (!isObj(c)) return {};
    var out = clone(c);
    if (retiredTask(out.task)) out.task = null;
    ['tasks', 'pending'].forEach(function (k) {
      if (Array.isArray(out[k])) out[k] = out[k].filter(function (t) { return !retiredTask(t); });
    });
    return out;
  }

  // Waterfall treasure (AS-0174): { opened: ['montana', ...], cosmetics: ['sombrero-explorador', ...] }: lowercase ids, no duplicates, at most 20 each.
  function normalizeTreasure(t) {
    var out = { opened: [], cosmetics: [] }, word = /^[a-z][a-z0-9-]{0,40}$/;
    if (!isObj(t)) return out;
    ['opened', 'cosmetics'].forEach(function (k) {
      (Array.isArray(t[k]) ? t[k] : []).forEach(function (id) { if (typeof id === 'string' && word.test(id) && out[k].indexOf(id) < 0 && out[k].length < 20) out[k].push(id); });
    });
    return out;
  }

  // Animal friend (AS-0175): { id, animalId } with id an animal id plus an optional '#n' herd instance; anything else drops the friend.
  // An explicit "nobody follows" choice (AS-0467) is { none: true }; it has no id.
  function normalizeFriend(f) {
    if (isObj(f) && f.none === true) return { none: true };
    if (!isObj(f) || typeof f.id !== 'string' || !/^[a-z0-9_-]+(#\d+)?$/.test(f.id)) return null;
    return { id: f.id, animalId: typeof f.animalId === 'string' && /^[a-z0-9_-]+$/.test(f.animalId) ? f.animalId : f.id.split('#')[0] };
  }

  // Day/night clock (AS-0170): { t } = ms into the cycle; anything else is dropped (the game then starts in the morning).
  function normalizeDaynight(d) {
    return isObj(d) && typeof d.t === 'number' && isFinite(d.t) && d.t >= 0 ? { t: Math.floor(d.t) } : {};
  }

  // Pet names (AS-0169): { '<individualId>': { animalId, name, adj? } }. The key is an animal id with an optional '#n' herd instance
  // ('conejo#2'); name / adj are data ids (lowercase words). Bad rows are dropped; at most 200 are kept.
  // A name a child typed (AS-0567): letters (with á é í ó ú ü ñ), single spaces and hyphens, starting with a letter, 1 to 12 characters,
  // trimmed, first letter capitalised. Returns '' for anything else. SA.names.sanitizeCustom is this same function.
  var CUSTOM_OK = /^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ][A-Za-zÁÉÍÓÚÜÑáéíóúüñ -]*$/;
  function sanitizeName(s) {
    if (typeof s !== 'string') return '';
    var t = s.replace(/\s+/g, ' ').replace(/^ | $/g, '');
    if (!t || t.length > 12 || !CUSTOM_OK.test(t)) return '';
    return t.charAt(0).toUpperCase() + t.slice(1);
  }

  // A typed name is { animalId, custom } with no name id (AS-0567); a valid custom wins over a leftover name id.
  function normalizeNames(n) {
    var out = {}, word = /^[a-z][a-z0-9]*$/, key = /^[a-z0-9_-]+(#\d+)?$/, animal = /^[a-z0-9_-]+$/;
    if (!isObj(n)) return out;
    Object.keys(n).slice(0, 200).forEach(function (id) {
      var v = n[id];
      if (!key.test(id) || !isObj(v)) return;
      var custom = sanitizeName(v.custom);
      if (!custom && (typeof v.name !== 'string' || !word.test(v.name))) return;
      var row = { animalId: typeof v.animalId === 'string' && animal.test(v.animalId) ? v.animalId : id.split('#')[0] };
      if (custom) row.custom = custom; else row.name = v.name;
      if (typeof v.adj === 'string' && word.test(v.adj)) row.adj = v.adj;
      out[id] = row;
    });
    return out;
  }

  // Album: lowercase animal ids mapped to { date: 'YYYY-MM-DD', pics: [{ id, date }] }. A bare 'YYYY-MM-DD' (the v4 shape) becomes
  // { date, pics: [] }; anything else is dropped. Picture ids are short [a-z0-9_-] words; at most 4 are kept per species.
  function normalizeAlbum(a) {
    var out = {};
    if (!isObj(a)) return out;
    var day = /^\d{4}-\d{2}-\d{2}$/, word = /^[a-z0-9_-]{1,40}$/;
    Object.keys(a).forEach(function (id) {
      if (!/^[a-z0-9_-]+$/.test(id)) return;
      var v = a[id];
      if (typeof v === 'string') { if (day.test(v)) out[id] = { date: v, pics: [] }; return; }
      if (!isObj(v) || typeof v.date !== 'string' || !day.test(v.date)) return;
      var pics = [];
      (Array.isArray(v.pics) ? v.pics : []).forEach(function (p) {
        if (isObj(p) && typeof p.id === 'string' && word.test(p.id) && typeof p.date === 'string' && day.test(p.date) &&
          !pics.some(function (q) { return q.id === p.id; })) pics.push({ id: p.id, date: p.date });
      });
      out[id] = { date: v.date, pics: pics.slice(-4) };
    });
    return out;
  }

  // Rescue log (AS-0235, AS-0167): [{ kind, mission, animal?, key?, animalId?, need?, biome?, night?, date? }], newest last, capped at 200.
  // kind is a lowercase word ('reunion', or '' for a care rescue); an entry needs a kind or an animalId. Old rows (kind/mission only) stay valid.
  function normalizeRescues(r) {
    var ok = /^[a-z][a-z0-9-]*$/, out = [];
    function word(v) { return typeof v === 'string' && ok.test(v); }
    (Array.isArray(r) ? r : []).forEach(function (e) {
      if (!isObj(e) || !(word(e.kind) || word(e.animalId))) return;
      var row = { kind: word(e.kind) ? e.kind : '', mission: word(e.mission) ? e.mission : '' };
      if (word(e.animal)) row.animal = e.animal;
      if (word(e.animalId)) row.animalId = e.animalId;
      if (word(e.need)) row.need = RENAMED_NEEDS[e.need] || e.need;
      if (word(e.biome)) row.biome = e.biome;
      if (typeof e.night === 'boolean') row.night = e.night;
      if (typeof e.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(e.date)) row.date = e.date;
      if (typeof e.key === 'string' && e.key.length <= 40) row.key = e.key;
      out.push(row);
    });
    return out.slice(-200);
  }

  // Proof photos sent to the station (AS-0206): [{ id, kind: 'rescue'|'mission', animalId?, missionId?, date?, celebrated }], newest last, capped at 100.
  // id is a short unique key; celebrated is a boolean (the scientist cheers once per proof, then it is true).
  function normalizeProofs(p) {
    var ok = /^[a-z][a-z0-9-]*$/, out = [], seen = {};
    (Array.isArray(p) ? p : []).forEach(function (e) {
      if (!isObj(e) || typeof e.id !== 'string' || !/^[a-z0-9:_-]{1,60}$/.test(e.id) || seen[e.id]) return;
      if (e.kind !== 'rescue' && e.kind !== 'mission') return;
      seen[e.id] = true;
      var row = { id: e.id, kind: e.kind, celebrated: e.celebrated === true };
      if (typeof e.animalId === 'string' && ok.test(e.animalId)) row.animalId = e.animalId;
      if (typeof e.missionId === 'string' && ok.test(e.missionId)) row.missionId = e.missionId;
      if (typeof e.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(e.date)) row.date = e.date;
      if (typeof e.picId === 'string' && /^[a-z0-9_-]{1,80}$/.test(e.picId)) row.picId = e.picId;   // AS-0562: final photo id in SA.photoStore
      out.push(row);
    });
    return out.slice(-100);
  }

  // Earned badge ids (AS-0167): unique lowercase ids, so a badge is announced once even if the rescue log is capped.
  function normalizeBadges(b) {
    var out = [];
    (Array.isArray(b) ? b : []).forEach(function (id) {
      id = RENAMED_BADGES[id] || id;
      if (typeof id === 'string' && /^[a-z][a-z0-9-]*$/.test(id) && out.indexOf(id) < 0) out.push(id);
    });
    return out;
  }

  // Missions (AS-0177): done = unique mission ids, active = null or { id, step, seed, replay } (one at a time).
  // Placed carried thing (AS-0316): { mission, seed, x, z } = the finished mission, its seed and where the nest stands. Bad data is dropped.
  function normalizeCarried(c) {
    if (!isObj(c) || typeof c.mission !== 'string' || !/^[a-z][a-z0-9-]*$/.test(c.mission)) return null;
    if (typeof c.x !== 'number' || typeof c.z !== 'number' || !isFinite(c.x) || !isFinite(c.z)) return null;
    return { mission: c.mission, seed: count(c.seed, 0), x: c.x, z: c.z };
  }

  // Mission 7 census run (AS-0344): { key: '<mission>:<seed>', entries: [{ trait, value, n }], ticked: [[animalId]] } (SA.missionCensus). Shape only;
  // SA.census.fromEntries / restoreState check the values against the data. Anything malformed is dropped (a fresh list is drawn).
  function normalizeCensus(c) {
    if (!isObj(c) || typeof c.key !== 'string' || !c.key || c.key.length > 60 || !Array.isArray(c.entries) || !c.entries.length || c.entries.length > 4) return null;
    var entries = [];
    for (var i = 0; i < c.entries.length; i++) {
      var e = c.entries[i];
      if (!isObj(e) || typeof e.trait !== 'string' || typeof e.value !== 'string') return null;
      entries.push({ trait: e.trait, value: e.value, n: count(e.n, 1) });
    }
    var ticked = entries.map(function (e, i) {
      var ids = Array.isArray(c.ticked) && Array.isArray(c.ticked[i]) ? c.ticked[i] : [];
      return ids.filter(function (id, j) { return typeof id === 'string' && id.length <= 40 && ids.indexOf(id) === j; }).slice(0, 10);
    });
    return { key: c.key, entries: entries, ticked: ticked };
  }

  function normalizeMissions(m) {
    var out = { done: [], active: null };
    if (!isObj(m)) return out;
    var ok = /^[a-z][a-z0-9-]*$/;
    (Array.isArray(m.done) ? m.done : []).forEach(function (id) {
      if (typeof id === 'string' && ok.test(id) && out.done.indexOf(id) < 0) out.done.push(id);
    });
    var cel = [];
    (Array.isArray(m.celebrated) ? m.celebrated : []).forEach(function (id) {
      if (typeof id === 'string' && ok.test(id) && cel.indexOf(id) < 0) cel.push(id);
    });
    if (cel.length) out.celebrated = cel;   // AS-0198: finished missions the scientist already celebrated (once each)
    function mission(a) {
      var o = { id: a.id, step: count(a.step, 0), seed: count(a.seed, 0), replay: a.replay === true };
      var w = a.wait;     // AS-0333: a mission waiting on a 'recover' step remembers which session and how many finished missions it saw
      if (isObj(w) && typeof w.session === 'string' && w.session) o.wait = { session: w.session, mark: count(w.mark, 0) };
      return o;
    }
    var a = m.active;
    if (isObj(a) && typeof a.id === 'string' && ok.test(a.id)) out.active = mission(a);
    var w = m.waiting;   // AS-0333: a waiting mission parked while another one runs
    if (isObj(w) && typeof w.id === 'string' && ok.test(w.id)) out.waiting = mission(w);
    if (count(m.completions, 0) > 0) out.completions = count(m.completions, 0);   // finished missions this save has seen (replays count)
    var c = normalizeCensus(m.census);
    if (c) out.census = c;
    if (isObj(m.have) && typeof m.have.key === 'string' && m.have.key && m.have.key.length <= 60 && count(m.have.n, 0) > 0) {   // AS-0506: collect step count
      out.have = { key: m.have.key, step: count(m.have.step, 0), n: count(m.have.n, 0) };
    }
    if (isObj(m.sky) && typeof m.sky.key === 'string' && m.sky.key && m.sky.key.length <= 60 && Array.isArray(m.sky.found)) {   // AS-0377: Mission 12 finds
      var f = m.sky.found.filter(function (id, j) { return typeof id === 'string' && /^[a-z][a-z0-9-]*$/.test(id) && id.length <= 40 && m.sky.found.indexOf(id) === j; }).slice(0, 12);
      if (f.length) out.sky = { key: m.sky.key, found: f };
    }
    return out;
  }

  // Valid items only (lowercase id, whole count >= 1, no duplicates); equipped must be an owned item or null.
  // A missing/non-object inventory gets the starting kit; an empty items array is kept (the player gave it all away).
  // AS-0487: the bag holds only Jason's set (cámara, pinzas, botella, cepillo, fresa) plus the items the ACTIVE mission still needs (its current
  // step's `item` and every later step's, plus the row's `keeps`). Anything else (a leftover pluma, a removed or unknown item) is dropped on load.
  // Returns null when the active mission's data is not registered yet (then nothing is dropped for being off-set: never lose a mission's item).
  function missionItemIds(m) {
    var a = isObj(m) && isObj(m.active) && typeof m.active.id === 'string' ? m.active : null;
    if (!a) return {};
    var row = null;
    try { row = SA.data && SA.data.get('missions', a.id); } catch (e) { row = null; }
    if (!row || !Array.isArray(row.steps)) return null;
    var out = {};
    for (var i = count(a.step, 0); i < row.steps.length; i++) if (row.steps[i] && typeof row.steps[i].item === 'string') out[row.steps[i].item] = true;
    (Array.isArray(row.keeps) ? row.keeps : []).forEach(function (k) { if (typeof k === 'string') out[k] = true; });
    return out;
  }

  function normalizeInventory(inv, missions, loading) {
    if (!isObj(inv) || !Array.isArray(inv.items)) return startingInventory();
    var seen = {};
    var items = [];
    var need = loading ? missionItemIds(missions) : null;
    inv.items.forEach(function (it) {
      if (!isObj(it) || typeof it.id !== 'string') return;
      var id = RENAMED_ITEMS[it.id] || it.id;
      if (!/^[a-z]+$/.test(id) || seen[id] || RETIRED_ITEMS[id]) return;
      if (need && HOTBAR_SET.indexOf(id) < 0 && !need[id]) return;
      var n = count(it.count, 0);
      if (n < 1) return;
      seen[id] = true;
      items.push({ id: id, count: n });
    });
    var eqId = typeof inv.equipped === 'string' ? (RENAMED_ITEMS[inv.equipped] || inv.equipped) : null;
    var eq = eqId && seen[eqId] ? eqId : null;
    return { items: items, equipped: eq };
  }

  function storage() {
    if (!persistent) return null;
    try {
      var st = root.localStorage;
      if (st) return st;
    } catch (e) { /* access can throw (privacy modes) */ }
    persistent = false;
    return null;
  }

  function backupCorrupt(st, raw) {
    try { st.setItem(CORRUPT_KEY, raw); } catch (e) { /* best effort */ }
  }

  function hookPageHide() {
    if (hooked) return;
    hooked = true;
    try {
      if (typeof root.addEventListener === 'function') root.addEventListener('pagehide', flush);
    } catch (e) { /* no window events */ }
  }

  // Reads the save (or defaults). Safe to call repeatedly; it re-reads storage each time.
  function load() {
    hookPageHide();
    if (timer !== null) { clearTimer(); }
    dirty = false;
    rebased = false;
    var st = storage();
    var raw = null;
    if (st) {
      try { raw = st.getItem(KEY); } catch (e) { persistent = false; st = null; }
    }
    if (raw === null || raw === undefined) {
      state = defaults();
      return clone(state);
    }
    var parsed = null;
    try { parsed = JSON.parse(raw); } catch (e) { parsed = null; }
    var migrated = parsed === null ? null : migrate(parsed);
    if (!migrated) {
      if (st) backupCorrupt(st, String(raw));
      state = defaults();
      dirty = true; // a fresh save will replace the unreadable one; the backup is kept
      schedule();
    } else {
      state = migrated;
    }
    return clone(state);
  }

  function ensure() { if (!state) load(); }

  function get() { ensure(); return clone(state); }

  function merge(target, patch) {
    Object.keys(patch).forEach(function (k) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') return;
      var v = patch[k];
      if (isObj(v) && isObj(target[k])) merge(target[k], v);
      else target[k] = (v !== null && typeof v === 'object') ? clone(v) : v;
    });
  }

  // Deep-merges plain objects (arrays and scalars replace), validates, and schedules a debounced write.
  function update(patch) {
    ensure();
    if (isObj(patch)) {
      var next = clone(state);
      merge(next, patch);
      state = normalize(next);
      dirty = true;
      schedule();
    }
    return clone(state);
  }

  function clearTimer() {
    if (timer !== null && typeof root.clearTimeout === 'function') root.clearTimeout(timer);
    timer = null;
  }

  function schedule() {
    if (timer !== null) return;
    if (typeof root.setTimeout !== 'function') return; // flush() still works on pagehide/manual
    timer = root.setTimeout(function () { timer = null; flush(); }, DEBOUNCE_MS);
  }

  // Writes now if there are unsaved changes. Returns true when state is safely stored (or nothing to store).
  function flush() {
    clearTimer();
    if (!dirty || !state) return true;
    var st = storage();
    if (!st) { dirty = false; return false; }
    if (!validWorld(state.world)) state.world = currentWorld();   // AS-0738: a brand-new save records the map it was written on
    try {
      st.setItem(KEY, JSON.stringify(state));
      dirty = false;
      return true;
    } catch (e) {
      dirty = false; // quota/security error: keep playing from memory
      return false;
    }
  }

  // Back to defaults (written immediately). The corrupt backup, if any, is left alone.
  function reset() {
    state = defaults();
    dirty = true;
    hookPageHide();
    flush();
    return clone(state);
  }

  SA.save = {
    KEY: KEY,
    CORRUPT_KEY: CORRUPT_KEY,
    VERSION: VERSION,
    STARTING_KIT: STARTING_KIT.slice(),
    DEBOUNCE_MS: DEBOUNCE_MS,
    defaults: defaults,
    migrations: migrations,
    migrate: migrate,
    load: load,
    get: get,
    update: update,
    flush: flush,
    reset: reset,
    sanitizeName: sanitizeName,
    rebaseWorld: rebaseWorld,
    // AS-0741: true when the last load() rebased positions onto a different map box (read once at start-up by SA.sandbox.restore()).
    wasRebased: function () { ensure(); return rebased; },
    ackRebased: function () { rebased = false; },
    isPersistent: function () { storage(); return persistent; }
  };
})(typeof window !== 'undefined' ? window : globalThis);
