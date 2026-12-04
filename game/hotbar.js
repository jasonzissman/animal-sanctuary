/* SA.hotbar: pure slot/key mapping over SA.inventory (no THREE, no DOM). Load after game/inventory.js.
 *
 * AS-0549: slot 0 is ALWAYS ✋ la mano (id 'mano', first on the bar, key 0, not counted in MAX_SLOTS) and exactly one slot is equipped: the hand
 * is equipped whenever nothing else is held (inventory.equipped() === null, so care/petting/missions treat it as empty hands, unchanged).
 * Tapping the held tool's slot, pressing 0 or tapping ✋ returns to the hand; tapping ✋ while it is selected keeps it (result 'none').
 *
 * Slots (up to MAX_SLOTS = 10) are Jason's fixed set (AS-0486) plus held finds, in items.js order; keys 1-9 equip the first nine, a tap
 * reaches the 10th; anything past it is not on the bar (the 10th is the one mission 'find' slot).
 * - slots() -> [{ slot, id, count, icon, equipped, kind, cost }] (only filled slots; empty slots do not exist). Order = items.js order:
 *   📷 cámara, pinzas, botella (drawn icon:botella), 🪮 cepillo, 🍓 fresa (flagged `always` in items.js: on the bar at count 0, dimmed with "0"; equip is
 *   refused at 0, so a tap or key there does nothing), then the 4 habitat items (AS-0448: 🌳 🌼 💧 🌉, each with its star `cost` from
 *   props.js; null for other items), then ONE held mission 'find' item (AS-0487): only while the active mission still needs it
 *   (SA.missionItems.needed(): the current step's item first), so a leftover pluma never shows.
 *   `affordable` (AS-0451) is false for a habitat slot whose star cost exceeds the save's stars (the bar dims it); true for all others.
 * - affordable(cost, stars) -> bool: pure; no cost (null) is always true. The signature includes it, so earning/spending stars re-renders.
 * - lockedCue(id, stars?) -> { cost, need, text: '⭐ 2' } | null (AS-0686): what to show when a habitat slot is tapped without enough stars.
 * - armedProp() -> prop id | null: the habitat item in hand (SA.sandbox places it on a ground tap, removes a tapped placed prop of the same id).
 * - slotItem(n) -> item id or null (empty or out-of-range slot)
 * - pressKey(key) -> result: '1'-'9' equips that slot (pressing the equipped slot's key keeps it in hand), '0' empties hands.
 * - tapSlot(n) -> result: equips that slot, or unequips when it is already in hand.
 * - nameChip(id) -> { id, key, text, icon } | null: the item's Spanish name with article ('el cepillo'), the vocab key to
 *   speak ('item:<id>') and its icon; null for no/unknown item. Data-driven (items.js / vocab), never special-cased.
 * - chipVisible({ sinceEquip, messageShown }) -> bool (CHIP_MS = 1500): the name chip shows ~1.5 s after an equip, never over a message.
 * - signature() -> string that changes whenever the slots, counts or equipped item change (cheap per-frame change check).
 * result = { action: 'equip' | 'unequip' | 'none', id: string|null }. 'none' = nothing changed (empty slot, bad key).
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  var HAND = 'mano';   // AS-0549: the hand slot's item id (items.js kind 'hand'); "in hand" = SA.inventory.equipped() === null
  var MAX_SLOTS = 10;   // AS-0486: the fixed set (cámara, pinzas, botella, cepillo, fresa + 4 habitat items = 9) + 1 mission 'find' slot

  // AS-0448: a habitat item (arbol, flores, charca, puente) is a prop id; its star cost comes from game/data/props.js. null for other items.
  function propOf(id) { try { return SA.data.get('props', id) || null; } catch (e) { return null; } }   // props.js may not be loaded (tests)
  function costOf(def) {
    var p = def.kind === 'habitat' && propOf(def.id);
    return p ? p.cost : null;
  }

  // AS-0451: pure affordability check. A slot with no cost (null) is always fine; a cost needs at least that many stars.
  function affordable(cost, stars) {
    if (typeof cost !== 'number') return true;
    return typeof stars === 'number' && stars === stars && stars >= cost;
  }
  function starCount() { try { return SA.save.get().stars; } catch (e) { return 0; } }   // save.js may not be loaded (tests)

  // AS-0686: the feedback for tapping a habitat slot the child cannot afford yet. Pure: { cost, need, text: '⭐ 2' } (icon + number, no words)
  // or null when the slot is free or affordable (nothing to show). `stars` defaults to the save's stars. The view wobbles the slot, pulses the
  // star counter and shows `text` in a bubble; never punishing, and the slot still arms.
  function lockedCue(id, stars) {
    var def = null;
    try { def = SA.data.get('items', id); } catch (e) { def = null; }
    var cost = def ? costOf(def) : null;
    var have = typeof stars === 'number' ? stars : starCount();
    if (typeof cost !== 'number' || affordable(cost, have)) return null;
    return { cost: cost, need: cost - (have === have ? have : 0), text: '⭐ ' + cost };
  }

  function slots() {
    var eq = SA.inventory.equipped();
    // Habitat items are always on the bar (never in the save); everything else is what the inventory holds. items.js order.
    var held = {};
    SA.inventory.list().forEach(function (it) { held[it.id] = it.count; });
    // AS-0486: an item flagged `always` (la fresa) stays on the bar at count 0.
    // AS-0487: a 'find' item shows only in the ONE mission slot, and only while the active mission still needs it (SA.missionItems; the one
    // the current step names comes first). Without SA.missionItems (unit tests of other modules) a held find shows as before.
    var finds = SA.data.all('items').filter(function (def) { return def.kind === 'find' && held[def.id] > 0; });
    if (finds.length && SA.missionItems) {
      var need = SA.missionItems.needed();
      finds = finds.filter(function (def) { return need.indexOf(def.id) >= 0; })
        .sort(function (a, b) { return need.indexOf(a.id) - need.indexOf(b.id); }).slice(0, 1);
    }
    var defs = SA.data.all('items').filter(function (def) { return def.kind !== 'find' && (def.kind === 'habitat' || def.always || held[def.id] > 0); }).concat(finds);
    var stars = starCount();
    // AS-0488: the mission slot also carries `progress` (a digit for the badge, even at 1) while the current step gathers n >= 2 of that item.
    var prog = SA.missionItems && SA.missionItems.progress ? SA.missionItems.progress() : null;
    var out = defs.slice(0, MAX_SLOTS).map(function (def, i) {
      var cost = costOf(def);
      var s = { slot: i + 1, id: def.id, count: held[def.id] || (def.kind === 'habitat' ? 1 : 0), icon: def.icon, equipped: def.id === eq, kind: def.kind, cost: cost,
        affordable: affordable(cost, stars) };
      if (def.kind === 'find' && prog && prog.item === def.id) s.progress = prog.have;
      return s;
    });
    // AS-0549: ✋ la mano is always the FIRST slot (slot 0, key 0, not counted in MAX_SLOTS) and is equipped whenever nothing else is held.
    var hand = SA.data.get('items', HAND);
    if (hand) out.unshift({ slot: 0, id: HAND, count: 1, icon: hand.icon, equipped: !eq, kind: hand.kind, cost: null, affordable: true });
    return out;
  }

  // The prop to place while a habitat item is armed (the item id is the prop id), or null (nothing armed / another kind of item).
  function armedProp() {
    var id = SA.inventory.equipped(), def = id ? SA.data.get('items', id) : null;
    return def && def.kind === 'habitat' && propOf(id) ? id : null;
  }

  function slotItem(n) {
    if (typeof n !== 'number' || n !== Math.floor(n) || n < 0 || n > MAX_SLOTS) return null;
    var s = slots().filter(function (x) { return x.slot === n; })[0];
    return s ? s.id : null;
  }

  function none() { return { action: 'none', id: null }; }

  // AS-0549: back to the hand. Already in the hand: nothing changes, it stays selected.
  function handsFree() {
    var had = SA.inventory.equipped();
    if (!had) return none();
    SA.inventory.unequip();
    return { action: 'unequip', id: had };
  }

  function equipSlot(n, toggle) {
    var id = slotItem(n);
    if (!id) return none();
    if (id === HAND) return handsFree();
    if (toggle && SA.inventory.equipped() === id) { SA.inventory.unequip(); return { action: 'unequip', id: id }; }
    return SA.inventory.equip(id) ? { action: 'equip', id: id } : none();
  }

  function pressKey(key) {
    if (key === '0') return handsFree();
    if (typeof key !== 'string' || !/^[1-9]$/.test(key)) return none();
    return equipSlot(Number(key), false);
  }

  function tapSlot(n) { return equipSlot(n, true); }

  // The Spanish name with its article (from item data / vocab), the vocab key to speak and the icon; null for no/unknown item.
  function nameChip(id) {
    var it = typeof id === 'string' ? SA.data.get('items', id) : null;
    if (!it) return null;
    var key = 'item:' + it.id;
    var v = SA.vocab && SA.vocab.get ? SA.vocab.get(key) : null;
    return { id: it.id, key: key, text: v ? v.es : it.name.es, icon: it.icon };
  }

  // AS-0121: the name chip is a short confirmation, not a permanent label. It shows for CHIP_MS after the player equips an item
  // (sinceEquip = ms since then; null/undefined = never equipped this session, e.g. the item restored from the save) and never
  // while another message (toast, animal name, part label, feed tray...) is on screen: messages always win.
  var CHIP_MS = 1500;
  function chipVisible(st) {
    st = st || {};
    var t = st.sinceEquip;
    if (typeof t !== 'number' || t !== t || t < 0 || t >= CHIP_MS) return false;
    return !st.messageShown;
  }

  function signature() {
    return slots().map(function (s) { return s.id + ':' + s.count + (typeof s.progress === 'number' ? '/' + s.progress : '') + (s.equipped ? '*' : '') + (s.affordable ? '' : '$'); }).join('|');
  }

  SA.hotbar = { MAX_SLOTS: MAX_SLOTS, slots: slots, affordable: affordable, lockedCue: lockedCue, armedProp: armedProp, slotItem: slotItem, pressKey: pressKey, tapSlot: tapSlot, nameChip: nameChip, signature: signature,
    CHIP_MS: CHIP_MS, chipVisible: chipVisible };
})(typeof window !== 'undefined' ? window : globalThis);
