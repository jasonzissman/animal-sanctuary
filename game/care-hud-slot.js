/* SA.careHudSlot: ONE care-message slot for the HUD during a care task (AS-0710, slice 1 of AS-0696). Pure (no THREE, no DOM; loadable in node:vm).
 *
 * Several HUD pieces used to show at once over the animal being helped: the task card ("Tiene una espina" + the need-help bubble with its
 * progress dots), the "🐾 las patas" part pill, the tool hint ("Usa las pinzas" + icon) and toasts. They now post here, and ONLY the top
 * message is visible. The priority rule lives in this file and nowhere else:
 *     instruction (3)  the current thing to do: a tool hint, the part word, a nudge ("¡Esta pata!"), a how-to-help line
 *     title       (2)  the task title / card ("Tiene una espina", its progress), stays until the task ends
 *     toast       (1)  anything else (a greeting, a pickup...): waits under a higher message and is dropped when its ttl passes
 * A newer message of the same priority REPLACES the older one (no stacking); a lower one waits (a title under an instruction comes back when
 * the instruction ends) or is dropped as stale (ttl, counted from when it was posted).
 *
 *   var slot = SA.careHudSlot.create({ now?, setTimeout?, clearTimeout? })      SA.careHudSlot.shared is the one the game uses
 *   slot.begin() / slot.end()       a care task starts / ends (end clears every message). Outside a task the slot is OFF: shows() is true for
 *                                   every channel and post() does nothing, so nothing changes outside a care task.
 *   slot.active()                   a care task is on
 *   slot.post({ kind, channel, text?, ttl? }) -> message | null    channel = which HUD piece renders it: 'card' | 'chip' | 'toast' | 'pickups'
 *                                   | 'reach' | 'hotbar'. ttl in ms (default: title none, instruction/toast 1400); null when the slot is off
 *   slot.offer(channel, text?, ttl?) -> bool    AS-0712: may this extra HUD piece (pickups toast, reach cue, hotbar chip) show NOW? true when the slot
 *                                   is off; during a task only when nothing else is up (then it is posted as a toast), so it never shows beside the card
 *   slot.release(kind, channel?)    drop the messages of that kind (and channel) now (the task title when the task is done)
 *   slot.top() -> message | null    the ONE visible message         slot.shows(channel) -> bool   may this HUD piece be on screen now?
 *   slot.onChange(fn)               fn() after the visible message changed (a renderer shows / hides its element)
 */
(function (root) {
  'use strict';
  var SA = root.SA = root.SA || {};

  var PRIORITY = { instruction: 3, title: 2, toast: 1 };
  var CHANNELS = ['card', 'chip', 'toast', 'pickups', 'reach', 'hotbar'];
  var DEFAULT_TTL = { instruction: 1400, title: 0, toast: 1400 };   // 0 = until released / the task ends

  function create(o) {
    o = o || {};
    var now = o.now || function () { return Date.now(); };
    var setT = o.setTimeout || (typeof root.setTimeout === 'function' ? function (fn, ms) { return root.setTimeout(fn, ms); } : null);
    var clearT = o.clearTimeout || (typeof root.clearTimeout === 'function' ? function (t) { root.clearTimeout(t); } : function () {});
    var on = false, list = [], seq = 0, timer = null, shownId = 'off:', listeners = [];

    function prune() {
      var t = now();
      list = list.filter(function (m) { return !m.expires || t < m.expires; });
    }
    function best() {
      prune();
      var b = null;
      list.forEach(function (m) { if (!b || PRIORITY[m.kind] > PRIORITY[b.kind] || (PRIORITY[m.kind] === PRIORITY[b.kind] && m.id > b.id)) b = m; });
      return b;
    }
    function notify() {
      var b = best(), id = (on ? 'on' : 'off') + ':' + (b ? b.id : '');   // going on / off changes what every renderer may show too
      if (timer !== null) { clearT(timer); timer = null; }
      var soon = Infinity, t = now();
      list.forEach(function (m) { if (m.expires) soon = Math.min(soon, m.expires - t); });
      if (setT && soon < Infinity) timer = setT(function () { timer = null; notify(); }, Math.max(1, soon));
      if (id === shownId) return;
      shownId = id;
      listeners.slice().forEach(function (fn) { try { fn(); } catch (e) { /* a renderer never breaks play */ } });
    }

    function post(m) {
      if (!on || !m || PRIORITY[m.kind] === undefined || CHANNELS.indexOf(m.channel) < 0) return null;
      var ttl = typeof m.ttl === 'number' ? m.ttl : DEFAULT_TTL[m.kind];
      // The newer message of the same priority replaces the older one (no stacking).
      list = list.filter(function (x) { return PRIORITY[x.kind] !== PRIORITY[m.kind]; });
      var msg = { id: ++seq, kind: m.kind, channel: m.channel, text: m.text || '', expires: ttl > 0 ? now() + ttl : 0 };
      list.push(msg);
      notify();
      return msg;
    }

    function release(kind, channel) {
      var n = list.length;
      list = list.filter(function (m) { return !(m.kind === kind && (!channel || m.channel === channel)); });
      if (list.length !== n) notify();
    }

    // AS-0712: a HUD piece that is NOT part of the care card (the pickups toast, the "¡Acércate!" cue, the hotbar item chip) asks before it shows:
    // true outside a care task (nothing changes), and during one only when the slot is free (no title / instruction / toast up), in which case the
    // text is posted as a toast so a newer message replaces it. During a task the title is always up, so these never show beside the card.
    function offer(channel, text, ttl) {
      if (!on) return true;
      if (best()) return false;
      var m = post({ kind: 'toast', channel: channel, text: text, ttl: ttl });
      return !!m && best() === m;
    }

    function begin() { on = true; list = []; notify(); }
    function end() { on = false; list = []; notify(); }
    function top() { return on ? best() : null; }
    function shows(channel) { if (!on) return true; var b = best(); return !!b && b.channel === channel; }

    return {
      begin: begin, end: end, active: function () { return on; }, post: post, offer: offer, release: release, top: top, shows: shows,
      isTop: function (m) { return !!m && on && best() === m; },
      tick: notify,                                  // re-evaluate after the clock moved (the timer does this itself in the game)
      onChange: function (fn) { if (typeof fn === 'function') listeners.push(fn); },
    };
  }

  SA.careHudSlot = { PRIORITY: PRIORITY, CHANNELS: CHANNELS, DEFAULT_TTL: DEFAULT_TTL, create: create, shared: create() };
})(typeof window !== 'undefined' ? window : globalThis);
