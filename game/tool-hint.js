/* SA.toolHint: the gentle "Usa las pinzas" nudge (AS-0460, slice 2 of AS-0395). Pure (no THREE, no DOM; unit-tested in node:vm).
 * Load after game/inventory.js and game/hotbar.js.
 *
 *   SA.toolHint.phrase(itemId) -> 'Usa las pinzas' | null     short Spanish phrase from the item's name (never throws)
 *   SA.toolHint.show(itemId, opts?) -> { text, icon, item } | null
 *        remembers that a task needs this tool for SHOW_MS (opts.now injects the clock); null for an unknown item
 *   SA.toolHint.current(o?) -> { item, highlightSlot } | { item: null, highlightSlot: null }
 *        o = { now?, equipped?, slots? } (defaults read live). highlightSlot is the hotbar slot (1-9) of the tool while the hint is
 *        fresh and the tool is NOT equipped yet (picking it up ends the hint); null when it is not on the bar.
 *   SA.toolHint.clear()
 * The hotbar view reads current().highlightSlot next to SA.photoHint; nothing is ever penalised.
 */
(function (root) {
  'use strict';
  var SA = root.SA = root.SA || {};
  var SHOW_MS = 6000;
  var hint = null;

  function def(id) { try { return id ? SA.data.get('items', id) : null; } catch (e) { return null; } }
  function clock(o) { return o && typeof o.now === 'function' ? o.now() : Date.now(); }

  function phrase(id) {
    var it = def(id);
    return it ? 'Usa ' + it.name.es : null;
  }

  function show(id, opts) {
    var it = def(id);
    if (!it) return null;
    hint = { item: id, until: clock(opts) + SHOW_MS };
    return { text: 'Usa ' + it.name.es, icon: it.icon, item: id };
  }

  function current(o) {
    o = o || {};
    var none = { item: null, highlightSlot: null };
    if (!hint || clock(o) >= hint.until) return none;
    var equipped = o.equipped !== undefined ? o.equipped : null, slots = Array.isArray(o.slots) ? o.slots : [];
    try {
      if (o.equipped === undefined && SA.inventory) equipped = SA.inventory.equipped();
      if (!Array.isArray(o.slots) && SA.hotbar) slots = SA.hotbar.slots();
    } catch (e) { return none; }
    if (equipped === hint.item) { hint = null; return none; }
    for (var i = 0; i < slots.length; i++) if (slots[i] && slots[i].id === hint.item) return { item: hint.item, highlightSlot: slots[i].slot };
    return { item: hint.item, highlightSlot: null };
  }

  SA.toolHint = { SHOW_MS: SHOW_MS, phrase: phrase, show: show, current: current, clear: function () { hint = null; } };
})(typeof window !== 'undefined' ? window : globalThis);
