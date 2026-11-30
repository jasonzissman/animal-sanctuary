/* SA.avatarThumbs (AS-0598, slice 1/2 of AS-0524): the pure side of the wardrobe's picture buttons. No THREE, no DOM; node:vm tested.
 * Each hair-style, top, bottom, shoe and accessory button shows a small rendering of that option on the avatar (render/avatar-thumbs.js)
 * instead of an emoji. This module says WHAT to render and how to cache it:
 *   SA.avatarThumbs.ROWS                        the wardrobe rows that get thumbnails: hairStyle, topStyle, bottomStyle, shoes, accessory
 *   SA.avatarThumbs.spec(rowId, optionId, draft) -> { rowId, optionId, look, frame, key } | null (not a thumbnail row / unknown option)
 *       look  = the draft with that one option applied (a valid avatar, in the draft's current colours)
 *       frame = 'head' (hair, accessories: head and shoulders) | 'torso' | 'legs' | 'feet'; SA.avatarThumbs.FRAMES[frame] = { y, h }:
 *               the camera looks at height y (avatar units, feet at 0) and sees about h of height
 *       key   = the cache key: row, option and the choices that change how it looks (the colours that matter for that row, plus gender/skin)
 *   SA.avatarThumbs.affectedRows(cat)           the thumbnail rows whose pictures change when category `cat` changes
 *   SA.avatarThumbs.createCache()               { get(key), set(key, image), has(key), size(), clear() }: a tiny key -> image store
 * Needs SA.avatar (game/avatar.js).
 */
(function (root) {
  'use strict';
  var SA = root.SA;

  var ROWS = ['hairStyle', 'topStyle', 'bottomStyle', 'shoes', 'accessory'];
  var FRAME_OF = { hairStyle: 'head', accessory: 'head', topStyle: 'torso', bottomStyle: 'legs', shoes: 'feet' };
  var FRAMES = { head: { y: 1.25, h: 0.85 }, torso: { y: 0.9, h: 0.8 }, legs: { y: 0.3, h: 0.62 }, feet: { y: 0.15, h: 0.46 } };
  // The other choices that show in each row's picture (the row's own pick is part of the key already).
  var DEPS = {
    hairStyle: ['gender', 'skin', 'hairColor', 'topStyle', 'topColor'],
    accessory: ['gender', 'skin', 'hairStyle', 'hairColor', 'topStyle', 'topColor'],
    topStyle: ['gender', 'skin', 'topColor'],
    bottomStyle: ['gender', 'skin', 'bottomColor'],
    shoes: ['gender', 'skin', 'bottomStyle', 'bottomColor']
  };

  function spec(rowId, optionId, draft) {
    if (!FRAME_OF[rowId] || !SA.avatar) return null;
    var base = SA.avatar.normalize(draft), look = SA.avatar.apply(base, rowId, optionId);
    if (look[rowId] !== optionId) return null;
    var key = rowId + ':' + optionId + '|' + DEPS[rowId].map(function (c) { return look[c]; }).join(',');
    return { rowId: rowId, optionId: optionId, look: look, frame: FRAME_OF[rowId], key: key };
  }

  function affectedRows(cat) {
    return ROWS.filter(function (r) { return r === cat || DEPS[r].indexOf(cat) >= 0; });
  }

  function createCache() {
    var map = {}, n = 0;
    return {
      get: function (k) { return Object.prototype.hasOwnProperty.call(map, k) ? map[k] : null; },
      set: function (k, v) { if (!Object.prototype.hasOwnProperty.call(map, k)) n++; map[k] = v; },
      has: function (k) { return Object.prototype.hasOwnProperty.call(map, k); },
      size: function () { return n; },
      clear: function () { map = {}; n = 0; }
    };
  }

  SA.avatarThumbs = { ROWS: ROWS, FRAMES: FRAMES, spec: spec, affectedRows: affectedRows, createCache: createCache };
})(typeof window !== 'undefined' ? window : globalThis);
