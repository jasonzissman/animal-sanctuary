/* SA.friendCard: renaming your animal friend (AS-0175; the picker and the station's 'Mi amigo' row are gone, AS-0469). Thin glue over the name card;
 * the rules are SA.friend (pure) and SA.names (naming). Choosing who follows you lives on the "Mis amigos" board (ui/friends-board-view.js).
 *
 *   var fc = SA.friendCard.create(doc, { nameCard?, audio? })    (also sets SA.friendCard.rename / open / close)
 *   fc.rename()    opens the name card ('¿Cómo se llama?': name, then adjective) again for the current friend; false without a friend / name card
 *   fc.open()      always false (the old picture-card picker was replaced by the board); fc.close()  fc.isOpen() false  fc.element null
 * Never required, never a penalty. A no-op without a DOM.
 */
(function (root) {
  'use strict';
  var SA = root.SA;

  function create(doc, o) {
    var none = { open: function () { return false; }, rename: function () { return false; }, close: function () {}, isOpen: function () { return false; }, element: null };
    if (!doc || typeof doc.createElement !== 'function' || !doc.body || !SA.friend) return none;
    o = o || {};
    // AS-0648: the greeting is the keys of '¡Hola!' + the friend's name (SA.nameVoice); a typed name is the one item with no clip.
    function greet(id) { try { if (SA.nameVoice) SA.nameVoice.speak(SA.nameVoice.forId(id, true), o.audio || SA.audio); } catch (e) { /* sound never breaks play */ } }

    function rename() {
      var cur = SA.friend.current(), nc = o.nameCard;
      if (!cur || !nc || !nc.offer) return false;
      return nc.offer(cur.id, { exact: true, force: true, done: function (r) { if (r) greet(r.id); } });
    }

    var api = { open: function () { return false; }, rename: rename, close: function () {}, isOpen: function () { return false; }, element: null };
    SA.friendCard.open = api.open; SA.friendCard.close = api.close; SA.friendCard.rename = rename;
    return api;
  }

  SA.friendCard = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
