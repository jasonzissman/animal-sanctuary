/* SA.sandbox: habitat-building controller (pure wiring over SA.habitat; no THREE, no DOM; unit-tested with stubs).
 * AS-0448: there is no sandbox mode or tray any more. Building is driven by the hotbar item in hand: arm 🌳 / 🌼 / 💧 / 🌉
 * (SA.hotbar.armedProp()) and tap the ground to place it; picking stays active the whole time.
 *
 *   var box = SA.sandbox.create({ view, scene, audio?, armed? })
 *     view   { toast(msg), setStars?(n) }                                      the toast line / star counter
 *     scene  { add(record), remove(placedId), hideGhost?(), refreshGhost?() }  the 3D props (game/render/props.js)
 *     armed  () -> prop id | null   the habitat item in hand (default SA.hotbar.armedProp)
 *   box.restore()        adds every saved prop to the scene (call once at boot)
 *   box.onGround({x,z})  tap on the ground with a habitat item armed: places it when affordable and allowed (speaks its Spanish
 *                        name); otherwise a gentle "boing" and a short phrase (⭐ Necesitas más, 🙈 Aquí no). Never punishes.
 *                        The item stays armed so the child can keep building. null when nothing is armed.
 *   box.onPropTap(id)    tap on a placed prop whose kind is the armed item: removes it and refunds its stars. null otherwise.
 *   box.ahead(player)    AS-0449: the ghost spot in front of the avatar (SA.habitatFront.ahead) for the armed item, or null
 *   box.useAhead(player) E / Enter (SA.spaceUse): places the armed item at that spot through onGround (same rules and toasts), or
 *                        removes + refunds the same kind already standing there (onPropTap). null when nothing is armed.
 *   box.sync()           call every frame: when the armed item changes the placement ghost is cleared / shown (cheap otherwise)
 *   box.active() / box.selected()   whether / which habitat item is armed (the render layer's tap and ghost logic read these)
 */
(function (root) {
  'use strict';
  var SA = root.SA;

  var MESSAGES = {
    stars: '⭐ Necesitas más',
    biome: '🙈 Aquí no',
    terrain: '🙈 Aquí no',
    bounds: '🙈 Aquí no',
    building: '🏠↔️ Muy cerca de la estación',   // AS-0538 (vocab key 'phrase:muycercaestacion')
    occupied: '🙈 Ya hay algo',
    full: '🙈 Ya hay muchos',
    unknown: '🙈 Aquí no'
  };

  function create(o) {
    var view = o.view || {}, scene = o.scene, audio = o.audio || SA.audio;
    var last = null;

    function armed() {
      try {
        var id = o.armed ? o.armed() : (SA.hotbar && SA.hotbar.armedProp ? SA.hotbar.armedProp() : null);
        return id && SA.data.get('props', id) ? id : null;
      } catch (e) { return null; }
    }
    function say(key) { try { if (audio && audio.say) audio.say(key); } catch (e) { /* silent */ } }
    function sfx(name) { try { if (audio && audio.sfx) audio.sfx(name); } catch (e) { /* silent */ } }
    function toast(msg) { if (view.toast) view.toast(msg); }
    function stars(n) { if (view.setStars) view.setStars(n); }

    // AS-0539: saved props that now sit against a building are returned (stars refunded) before the rest are put back in the scene.
    function restore() {
      try {   // AS-0741: a save that was just rebased onto a bigger map: nudge props that now sit in water / another biome / against the station
        if (SA.save.wasRebased && SA.save.wasRebased()) {
          var v = SA.habitat.revalidate();
          SA.save.ackRebased();
          if (v.returned.length) stars(v.stars);
        }
      } catch (e) { /* never block the load */ }
      try {
        var c = SA.habitat.cleanup();
        if (c.removed.length) stars(c.stars);
      } catch (e) { /* never block the load */ }
      if (SA.habitat.syncSolids) SA.habitat.syncSolids();   // AS-0726: restored solid props join SA.solids (wanderers' footprints keep clear)
      SA.habitat.list().forEach(function (r) { scene.add(r); });
    }

    // The armed item changed (or was put away): clear the old green/red ghost; a newly armed item shows it at the last mouse position.
    function sync() {
      var id = armed();
      if (id === last) return;
      last = id;
      if (scene.hideGhost) scene.hideGhost();
      if (id && scene.refreshGhost) scene.refreshGhost();
    }

    function onGround(pt) {
      var id = armed();
      if (!id || !pt) return null;
      var def = SA.data.get('props', id);
      var res = SA.habitat.place(id, pt.x, pt.z);
      if (res.status === 'placed') {
        scene.add(res.prop);
        sfx('pop');
        say('prop:' + def.id);
        toast(def.icon + ' ' + def.name.es);
        stars(res.stars);
        if (scene.hideGhost) scene.hideGhost();
        if (root.SAT && root.SAT.track) root.SAT.track('sandbox.place', { prop: def.id });
      } else {
        sfx('boing');
        toast(MESSAGES[res.reason] || MESSAGES.unknown);
      }
      return res;
    }

    function onPropTap(placedId) {
      var id = armed();
      if (!id) return null;
      var rec = SA.habitat.list().filter(function (r) { return r.id === placedId; })[0];
      if (rec && rec.prop !== id) return null;   // only the armed kind comes out: a different prop is left alone
      var res = SA.habitat.remove(placedId);
      if (res.status !== 'removed') return res;
      scene.remove(placedId);
      sfx('pop');
      toast('+' + res.refund + ' ⭐');
      stars(res.stars);
      if (root.SAT && root.SAT.track) root.SAT.track('sandbox.remove', { prop: res.prop.prop });
      return res;
    }

    function ahead(player) { var id = armed(); return id && SA.habitatFront ? SA.habitatFront.ahead(id, player) : null; }

    function useAhead(player) {
      var a = ahead(player);
      if (!a) return null;
      return a.placedId ? onPropTap(a.placedId) : onGround({ x: a.x, z: a.z });
    }

    return {
      restore: restore, onGround: onGround, onPropTap: onPropTap, sync: sync, ahead: ahead, useAhead: useAhead,
      active: function () { return !!armed(); }, selected: armed
    };
  }

  SA.sandbox = { MESSAGES: MESSAGES, create: create };
})(typeof window !== 'undefined' ? window : globalThis);
