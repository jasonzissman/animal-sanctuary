/* SA.encounters: routine small needs on animals around the map (pure; no THREE, no DOM; unit-tested in node:vm).
 * Part of AS-0179. Loaded after game/data/needs.js, game/nearby-task.js and game/focus.js. Needs are data (game/data/needs.js):
 * each reuses a care task/action and carries a floating icon and a spoken hint. Nothing here knows an animal id.
 *
 *   var enc = SA.encounters.create({ rng?, now?, focus? });   rng() in [0,1) (default Math.random); now() in ms (default Date.now)
 *   enc.sync({ animals, excludeIds, near? })  call each frame (cheap) or when the animals in play change. `animals` are animal data
 *                                        objects, ids, or { id, instanceId, x?, z? } (AS-0287: one entry per herd instance; `id` is the
 *                                        species, `instanceId` e.g. 'conejo#2'). A need belongs to ONE instance (its key = instanceId ||
 *                                        id), so the other animals of the species are unaffected. Drops needs on instances that left
 *                                        play or are now excluded (excludeIds: instance keys or species ids, the active mission's
 *                                        animals), then tops up toward ~1 in 4 animals but at least MIN (3) when that many are eligible
 *                                        (never above MAX), one animal at a time. Below MIN the refill waits SHORT_COOLDOWN_MS (5 s)
 *                                        after the last fix, above it COOLDOWN_MS (15 s). After a fix the replacement goes to the farthest
 *                                        third of the free animals from `near`, in another biome when possible (AS-0697). Does nothing while paused.
 *                                        `near` { x, z } (the player) lets keyFor pick the nearest needy instance of a species.
 *   enc.tasks()                          -> [{ kind: 'encounter', id, animalId (species), instanceId (key), need }] for SA.nearbyTask.update
 *   enc.need(key)                        -> the need { id, care, icon, hint } or null      (key: an instance key or a species id)
 *   enc.hint(key)                        -> { icon, keys: ['animal:pato', 'phrase:tienehambre'], text: '¡El pato tiene hambre!' } or null
 *   enc.shouldCall(key, nowMs?)          -> true at most once per CALL_GAP_MS per needy animal (the near call plus spoken hint);
 *                                           false when it has no need or focus disallows small tasks
 *   enc.resolve(key)                     -> true when a need was removed (starts the cooldown); a new need goes to another animal
 *   enc.keyFor(key)                      -> the instance key that holds the need: `key` itself, or for a species id the needy instance
 *                                           nearest `near` (else the first); null when none
 *   enc.reset()                          forget everything (a new session)
 * Paused (SA.focus.allowsSmall() false: a story mission runs): no new needs and no calls. Existing needs wait and come back.
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  var MAX = 8;                  // never more needy animals than this at once (2x map, AS-0283: room for a few in every biome)
  var PER_ANIMALS = 4;          // about one needy animal in four
  var CALL_GAP_MS = 20000;      // an animal calls out at most once per this long
  var COOLDOWN_MS = 15000;      // after a need is fixed, wait this long before a new one appears (a bigger map needs refilling faster)
  var MIN = 3;                  // AS-0697: a floor: always at least this many open needs while small tasks are allowed (if enough animals are eligible)
  var SHORT_COOLDOWN_MS = 5000; // AS-0697: below the floor the refill is quick; COOLDOWN_MS applies only above it

  /** AS-0736: MAX and MIN are tuned on the baseline 224 x 72 map; on a bigger map the cap and the floor grow with its area (unchanged today). */
  function limit(n) { return SA.map && SA.map.scaleCount ? SA.map.scaleCount(n) : n; }

  function create(opts) {
    opts = opts || {};
    var rng = typeof opts.rng === 'function' ? opts.rng : Math.random;
    var clock = typeof opts.now === 'function' ? opts.now : Date.now;
    var needs = {};             // instance key -> { id, animalId, need, biome }
    var order = [];             // instance keys in the order they got a need
    var lastCall = {};          // instance key -> ms of the last shouldCall true
    var places = {};            // instance key -> { x, z } from the last sync
    var nearPlayer = null;      // { x, z } from the last sync
    var fixedAt = -Infinity, lastFixed = null, lastBiome = null, serial = 0;

    function allows() {
      try {
        var f = opts.focus || SA.focus;
        return !f || !f.allowsSmall || f.allowsSmall();
      } catch (e) { return true; }
    }

    function eatsAnything(animal) {
      try {
        var diet = animal.traits && animal.traits.diet;
        return SA.data.all('foods').some(function (f) { return f.diets.indexOf(diet) >= 0; });
      } catch (e) { return false; }
    }

    function fits(need, animal) {
      if (need.biomes && need.biomes.indexOf(animal.biome) < 0) return false;
      if (need.part && !(animal.parts || []).some(function (p) { return p.part === need.part; })) return false;
      return !need.eats || eatsAnything(animal);
    }

    function pick(list) { return list[Math.min(list.length - 1, Math.floor(rng() * list.length))]; }

    // AS-0384: candidates ({ animal }) weighted by SA.sleep.weight, so the awake night animals come up more in the dark. By day every
    // weight is 1 and this is exactly pick(), so the rng stream and the choice are unchanged.
    function pickCandidate(list) {
      var ws = SA.sleep && SA.sleep.weight ? list.map(function (c) { return SA.sleep.weight(c.animal); }) : null;
      if (!ws || !ws.some(function (w) { return w !== 1; })) return pick(list);
      return list[SA.sleep.pickAt(ws, rng()).at];
    }

    // AS-0697: after a fix, the replacement goes to the farthest third (from the player) of the free animals, in another biome when
    // possible, so fixing one animal sends the player across the map. Without positions or a fix to follow, the pool is unchanged.
    function farPool(free) {
      if (lastFixed === null || !nearPlayer || free.length < 2) return free;
      var d = {};
      for (var i = 0; i < free.length; i++) {
        var p = places[free[i].key];
        if (!p) return free;
        d[free[i].key] = Math.hypot(p.x - nearPlayer.x, p.z - nearPlayer.z);
      }
      var far = free.slice().sort(function (a, b) { return d[b.key] - d[a.key]; }).slice(0, Math.ceil(free.length / 3));
      var other = far.filter(function (c) { return c.animal.biome !== lastBiome; });
      return other.length ? other : far;
    }

    function drop(id) { delete needs[id]; delete lastCall[id]; order = order.filter(function (x) { return x !== id; }); }

    // candidates: [{ key, animal }]
    function addOne(candidates) {
      var pool = candidates.filter(function (c) { return c.key !== lastFixed; });
      if (!pool.length) pool = candidates;                 // only the last-fixed animal is left: better than no need
      while (pool.length) {
        var c = pickCandidate(pool), animal = c.animal;
        var options = SA.data.all('needs').filter(function (n) { return fits(n, animal); });
        if (options.length) {
          var need = pick(options);
          needs[c.key] = { id: 'enc' + (++serial), animalId: animal.id, need: need, biome: animal.biome };
          order.push(c.key);
          return true;
        }
        pool = pool.filter(function (x) { return x !== c; });
      }
      return false;
    }

    // Of the free animals, only those living in the biome(s) that currently hold the fewest needs.
    function leastServed(free) {
      var count = {}, best = Infinity;
      Object.keys(needs).forEach(function (id) { var b = needs[id].biome; count[b] = (count[b] || 0) + 1; });
      free.forEach(function (c) { best = Math.min(best, count[c.animal.biome] || 0); });
      return free.filter(function (c) { return (count[c.animal.biome] || 0) === best; });
    }

    function sync(input) {
      input = input || {};
      var seen = {}, list = [];
      places = {};
      nearPlayer = input.near && typeof input.near.x === 'number' ? { x: input.near.x, z: input.near.z } : null;
      (input.animals || []).forEach(function (a) {
        if (!a) return;
        var animal = typeof a === 'string' ? SA.data.get('animals', a) : (a.parts ? a : SA.data.get('animals', a.id) || a);
        if (!animal || typeof animal.id !== 'string') return;
        var key = typeof a.instanceId === 'string' ? a.instanceId : animal.id;      // AS-0287: a herd instance is its own animal
        if (typeof a.x === 'number' && typeof a.z === 'number') places[key] = { x: a.x, z: a.z };
        if (seen[key]) return;
        seen[key] = true;
        list.push({ key: key, animal: animal });
      });
      // AS-0171: a sleeping animal has no needs (a need on it is dropped below, like one that left play)
      // AS-0480: also per instance, a herd member the renderer put to bed (SA.sleep.asleep('conejo#2')) gets no need while its awake herd-mates do.
      if (SA.sleep) list = list.filter(function (c) {
        return SA.sleep.awake([c.animal]).length > 0 && !(SA.sleep.asleep && SA.sleep.asleep(c.key));
      });
      var skip = {};
      (input.excludeIds || []).forEach(function (id) { skip[id] = true; });
      var skipped = function (c) { return !!(skip[c.key] || skip[c.animal.id]); };
      var inPlay = {};
      list.forEach(function (c) { inPlay[c.key] = c; });
      Object.keys(needs).forEach(function (key) { if (!inPlay[key] || skipped(inPlay[key])) drop(key); });
      if (!allows()) return;
      var eligible = list.filter(function (c) { return !skipped(c); }).length;
      var floor = limit(MIN), target = Math.min(limit(MAX), Math.max(Math.round(list.length / PER_ANIMALS), Math.min(floor, eligible)));
      while (order.length < target) {
        // below the floor the refill delay is short; only needs above the floor wait the long cooldown
        if (clock() < fixedAt + (order.length < floor ? SHORT_COOLDOWN_MS : COOLDOWN_MS)) break;
        var free = list.filter(function (c) { return !skipped(c) && !needs[c.key]; });
        // Spread over the whole map (AS-0283): prefer the biomes with the fewest needs so every biome gets one before any gets two.
        var far = farPool(free);
        if (!addOne(leastServed(far)) && !addOne(far) && !addOne(free)) break;
      }
    }

    function tasks() {
      return order.map(function (k) { var r = needs[k]; return { kind: 'encounter', id: r.id, animalId: r.animalId, instanceId: k, need: r.need }; });
    }

    function keyFor(key) {
      if (needs[key]) return key;
      var best = null, bd = Infinity;
      order.forEach(function (k) {
        if (needs[k].animalId !== key) return;
        var p = places[k], d = p && nearPlayer ? Math.hypot(p.x - nearPlayer.x, p.z - nearPlayer.z) : 0;
        if (best === null || d < bd) { best = k; bd = d; }
      });
      return best;
    }

    function need(key) { var k = keyFor(key); return k ? needs[k].need : null; }

    function hint(key) {
      var k = keyFor(key), n = k && needs[k].need, animalId = k && needs[k].animalId, animal = n && SA.data.get('animals', animalId);
      if (!n || !animal) return null;
      var key = n.hint[animal.name.gender === 'f' ? 'f' : 'm'];
      var who = SA.vocab.get('animal:' + animalId), what = SA.vocab.get(key);
      if (!who || !what) return null;
      var text = who.es.charAt(0).toUpperCase() + who.es.slice(1) + ' ' + what.es;
      return { icon: n.icon, keys: [who.key, key], text: '¡' + text + '!' };
    }

    function shouldCall(key, nowMs) {
      var k = keyFor(key);
      if (!k || !allows()) return false;
      var t = typeof nowMs === 'number' ? nowMs : clock();
      if (lastCall[k] !== undefined && t - lastCall[k] < CALL_GAP_MS) return false;
      lastCall[k] = t;
      return true;
    }

    function resolve(key) {
      var k = keyFor(key);
      if (!k) return false;
      lastBiome = needs[k].biome;
      drop(k);
      lastFixed = k;
      fixedAt = clock();
      return true;
    }

    function reset() { needs = {}; order = []; lastCall = {}; places = {}; nearPlayer = null; fixedAt = -Infinity; lastFixed = null; lastBiome = null; }

    return { sync: sync, tasks: tasks, keyFor: keyFor, need: need, hint: hint, shouldCall: shouldCall, resolve: resolve, reset: reset };
  }

  SA.encounters = { MAX: MAX, PER_ANIMALS: PER_ANIMALS, CALL_GAP_MS: CALL_GAP_MS, COOLDOWN_MS: COOLDOWN_MS, MIN: MIN, SHORT_COOLDOWN_MS: SHORT_COOLDOWN_MS, create: create };
})(typeof window !== 'undefined' ? window : globalThis);
