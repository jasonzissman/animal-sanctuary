/* SA.wardrobe (AS-0431, slice 2 of AS-0144): the pure state of the station wardrobe (no THREE, no DOM; node:vm tested).
 * Using the cabinet in the station's 'armario' corner opens it. While open there is a DRAFT avatar (a copy of the saved one) that the
 * player changes one choice at a time; the view shows it on a turntable. The big ✓ saves the draft to SA.save `avatar`; closing any
 * other way (✕, Escape) throws the draft away, so a half-made look never sticks.
 *   SA.wardrobe.CATEGORIES            the categories the wardrobe shows, in order: gender, skin, hairStyle, hairColor, topStyle, topColor,
 *                                     bottomStyle, bottomColor, shoes, accessory (AS-0432 added the styles, shoes and accessory)
 *   SA.wardrobe.rows()                [{ id, label, options: [{ id, key, es, hex?, icon?, picked }] }] for the current draft (icons/swatches, no text needed;
 *                                     `es` is the phrase said for it, a colour with its garment: "camisa azul"; styles carry an emoji `icon`)
 *   SA.wardrobe.open()                -> true when it newly opened (the draft = the saved look); SAT.track('wardrobe.open')
 *   SA.wardrobe.choose(cat, id)       -> { es, keys } | null: change the draft, fire onChange, track 'wardrobe.pick' { cat, id }; the keys are what to say
 *   SA.wardrobe.save()                -> the saved avatar | null (not open): writes SA.save avatar, fires onSave, tracks 'wardrobe.save', closes
 *   SA.wardrobe.cancel()              -> true when it closed without saving
 *   SA.wardrobe.draft() / saved() / isOpen()
 *   SA.wardrobe.onOpen / onClose / onChange / onSave (fn) -> unsubscribe; listeners never break play
 * Needs SA.avatar (game/avatar.js). SA.save is optional (without it save() just returns the draft).
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  var CATEGORIES = ['gender', 'skin', 'hairStyle', 'hairColor', 'topStyle', 'topColor', 'bottomStyle', 'bottomColor', 'shoes', 'accessory'];
  var opened = false, draft = null, lis = { open: [], close: [], change: [], save: [] };

  function track(name, data) { try { if (root.SAT && root.SAT.track) root.SAT.track(name, data); } catch (e) { /* telemetry never blocks */ } }
  function fire(kind, arg) { lis[kind].slice().forEach(function (fn) { try { fn(arg); } catch (e) { /* a listener never breaks play */ } }); }
  function listen(kind, fn) {
    if (typeof fn !== 'function') return function () {};
    lis[kind].push(fn);
    return function () { var i = lis[kind].indexOf(fn); if (i >= 0) lis[kind].splice(i, 1); };
  }
  function saved() { return SA.avatar.normalize(SA.save && SA.save.get ? SA.save.get().avatar : null); }

  function rows() {
    var cur = SA.avatar.normalize(draft || saved());
    return CATEGORIES.map(function (id) {
      return { id: id, label: SA.data.get('avatar', id).label, options: SA.avatar.options(id).map(function (o) {
        return { id: o.id, key: o.key, es: SA.avatar.phrase(SA.avatar.apply(cur, id, o.id), id).es, hex: o.hex, icon: o.icon, picked: cur[id] === o.id };   // es: "camisa azul" for a colour
      }) };
    });
  }

  function open() {
    if (opened) return false;
    opened = true; draft = saved();
    track('wardrobe.open', {});
    fire('open', draft);
    return true;
  }
  function close() { opened = false; draft = null; fire('close'); }

  function choose(cat, id) {
    if (!opened || CATEGORIES.indexOf(cat) < 0) return null;
    var next = SA.avatar.apply(draft, cat, id);
    if (next[cat] !== id) return null;   // an unknown option changes nothing
    draft = next;
    var ph = SA.avatar.phrase(draft, cat);   // colours are said with the garment they agree with: "camisa roja"
    track('wardrobe.pick', { cat: cat, id: id });
    fire('change', draft);
    return ph;
  }

  function save() {
    if (!opened) return null;
    var out = SA.avatar.normalize(draft);
    if (SA.save && SA.save.update) { try { SA.save.update({ avatar: out }); } catch (e) { /* the game still runs from memory */ } }
    track('wardrobe.save', { gender: out.gender, skin: out.skin, hairStyle: out.hairStyle, hairColor: out.hairColor, topStyle: out.topStyle, topColor: out.topColor,
      bottomStyle: out.bottomStyle, bottomColor: out.bottomColor, shoes: out.shoes, accessory: out.accessory });
    fire('save', out);
    close();
    return out;
  }
  function cancel() {
    if (!opened) return false;
    track('wardrobe.cancel', {});
    close();
    return true;
  }

  SA.wardrobe = {
    CATEGORIES: CATEGORIES, rows: rows, open: open, choose: choose, save: save, cancel: cancel,
    draft: function () { return draft ? SA.avatar.normalize(draft) : null; }, saved: saved, isOpen: function () { return opened; },
    onOpen: function (fn) { return listen('open', fn); }, onClose: function (fn) { return listen('close', fn); },
    onChange: function (fn) { return listen('change', fn); }, onSave: function (fn) { return listen('save', fn); }
  };
})(typeof window !== 'undefined' ? window : globalThis);
