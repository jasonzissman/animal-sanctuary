/* SA.render.friendTwin (AS-0507): while your animal friend follows you, the herd instance it was copied from ('conejo#2') is not drawn,
 * so there is never a double animal. No THREE, no DOM (node:vm tested). Data-driven: it matches ids, never an animal species.
 *
 *   SA.render.friendTwin.select(current, drawn, ids) -> id | null    pure: the herd instance to hide. `current` = SA.friend.current()
 *       ({ id }), `drawn` = the friend is on screen right now, `ids` = the instance ids that exist. Only an exact instance id matches
 *       (a friend saved under a bare species id has no known twin, so nothing is hidden).
 *   SA.render.friendTwin.create({ animals, friend, thing? }) -> { update(), hidden() }
 *       update() once per frame (after friend.update): hides the twin while friend.visible, restores it when the friend is dismissed
 *       ('Mis amigos: none'), swapped or not drawn. A group that was not visible before (a locked easter egg) is never made visible.
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  SA.render = SA.render || {};

  function select(current, drawn, ids) {
    if (!current || !drawn || typeof current.id !== 'string' || !ids) return null;
    return ids.indexOf(current.id) >= 0 ? current.id : null;
  }

  function create(opts) {
    var thing = opts.thing || SA.friend, hiddenId = null, hiddenGroup = null;

    function restore() {
      if (hiddenGroup) hiddenGroup.visible = true;
      hiddenId = null; hiddenGroup = null;
    }

    function update() {
      var cur = null;
      try { cur = thing && thing.current ? thing.current() : null; } catch (e) { cur = null; }
      var kids = (opts.animals && opts.animals.children) || [];
      var ids = kids.map(function (g) { return g.name; });
      var want = select(cur, !!(opts.friend && opts.friend.visible !== false && cur), ids);
      if (want === hiddenId) {
        if (hiddenGroup && hiddenGroup.visible !== false) hiddenGroup.visible = false;   // keep it parked if something else flipped it
        return;
      }
      restore();
      if (!want) return;
      var g = SA.render.instances.byId(opts.animals, want);
      if (!g || g.visible === false) return;   // already hidden (a locked egg): leave it alone
      g.visible = false;
      hiddenId = want; hiddenGroup = g;
    }

    return { update: update, hidden: function () { return hiddenId; } };
  }

  SA.render.friendTwin = { select: select, create: create };
})(typeof window !== 'undefined' ? window : globalThis);
