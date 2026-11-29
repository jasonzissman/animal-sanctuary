/* SA.render.instances: finds the animal GROUP of a species or of one herd instance (AS-0255). No THREE, no DOM.
 * Every group from buildAnimals is named by its instanceId ('conejo#2') and has userData { animalId, instanceId }; a story
 * animal placed by a mission keeps its animal id as name and instanceId.
 *
 *   inst.byId(animals, instanceId)     the group named instanceId, or null
 *   inst.of(animals, animalId)         every group of that species (array, may be empty)
 *   inst.get(animals, key)             the group for `key`: an instanceId, else the species' one instance. A species id resolves to
 *                                      the instance tapped last (inst.tapped, for TAPPED_MS), else the one nearest inst.near, else the first.
 *   inst.forTask(animals, key)         AS-0479: the SA.picking.pinnedInstance() group when it belongs to `key`, else inst.get (task ring, care-fx)
 *   inst.tapped(animalId, instanceId)  remember the instance the player just tapped, so species-keyed reactions play on it
 *   inst.pin(animalId, instanceId)     AS-0287: while an encounter helps one herd instance, a species id resolves to it (beats tap and
 *                                      distance); inst.unpin(animalId) releases it
 *   inst.setNear(x, z)                the player's position (set each frame by the nearby-task gate); null clears it
 *   inst.keyOf(g)                      the instance key of a group (its name)
 *   inst.nearest(animals, ids)         the visible group nearest the player among every instance of the species in `ids` (id or array;
 *                                      any matching species counts, AS-0122); without a player position, inst.get of the first id
 *   inst.reset()                      forget taps and the player position (tests)
 * `inst.now` (default Date.now) is the clock for TAPPED_MS.
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  SA.render = SA.render || {};

  var TAPPED_MS = 8000;
  var last = {};            // animalId -> { id, at }
  var near = null;          // { x, z }
  var pinned = {};          // animalId -> instanceId an encounter is helping (AS-0287); beats taps and distance

  function kids(animals) { return (animals && animals.children) || []; }

  function byId(animals, id) {
    var c = kids(animals);
    for (var i = 0; i < c.length; i++) if (c[i].name === id) return c[i];
    return null;
  }

  function of(animals, animalId) {
    return kids(animals).filter(function (g) { return g.userData && g.userData.animalId === animalId; });
  }

  function get(animals, key) {
    if (!key) return null;
    var exact = byId(animals, key);
    if (exact) return exact;
    var list = of(animals, key);
    if (!list.length) return animals && animals.getObjectByName ? animals.getObjectByName(key) || null : null;   // e.g. a story animal elsewhere in the group, or a stub
    if (pinned[key]) { var pg = byId(animals, pinned[key]); if (pg) return pg; }   // AS-0287: the instance being helped
    var t = last[key];
    if (t && inst.now() - t.at < TAPPED_MS) { var g = byId(animals, t.id); if (g) return g; }
    if (near) {
      var best = list[0], bd = Infinity;
      list.forEach(function (c) {
        var d = Math.hypot(c.position.x - near.x, c.position.z - near.z);
        if (c.visible !== false && d < bd) { bd = d; best = c; }
      });
      return best;
    }
    return list[0];
  }

  // AS-0256: any animal that fits a clue is right, so a hint points at the nearest instance of ANY of the species in `ids`.
  function nearest(animals, ids) {
    ids = typeof ids === 'string' ? [ids] : (ids || []);
    if (!near) return ids.length ? get(animals, ids[0]) : null;
    var best = null, bd = Infinity;
    ids.forEach(function (id) {
      of(animals, id).forEach(function (c) {
        var d = Math.hypot(c.position.x - near.x, c.position.z - near.z);
        if (c.visible !== false && d < bd) { bd = d; best = c; }
      });
    });
    return best || (ids.length ? get(animals, ids[0]) : null);
  }

  // AS-0479: the group a care/help effect belongs to. While SA.picking.pinnedInstance() names an instance of species `key` (or `key`
  // itself), that group wins, so a herd mate becoming nearer mid-task never moves the ring or the care effects; else inst.get.
  function forTask(animals, key) {
    var pin = SA.picking && SA.picking.pinnedInstance ? SA.picking.pinnedInstance() : null;
    if (pin && key) {
      var g = byId(animals, pin);
      if (g && (pin === key || (g.userData && g.userData.animalId === key))) return g;
    }
    return get(animals, key);
  }

  var inst = SA.render.instances = {
    TAPPED_MS: TAPPED_MS, now: function () { return Date.now(); },
    byId: byId, of: of, get: get, nearest: nearest, forTask: forTask,
    tapped: function (animalId, instanceId) { if (animalId && instanceId) last[animalId] = { id: instanceId, at: inst.now() }; },
    setNear: function (x, z) { if (x === null || x === undefined) near = null; else { near = near || { x: 0, z: 0 }; near.x = x; near.z = z; } },
    pin: function (animalId, instanceId) { if (animalId && instanceId) pinned[animalId] = instanceId; },
    unpin: function (animalId) { delete pinned[animalId]; },
    keyOf: function (g) { return g ? g.name : null; },
    reset: function () { last = {}; near = null; pinned = {}; },
  };
})(typeof window !== 'undefined' ? window : globalThis);
