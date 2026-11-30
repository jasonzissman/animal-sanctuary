/* SA.friendsBoard: the cards of the "Mis amigos" board inside the station (AS-0467, slice 1 of AS-0398). Pure (no THREE, no DOM; node:vm tested).
 * Reads SA.friend (AS-0175) and only decides what a view should draw and what a tap does; a later ui/ view draws it.
 *
 *   SA.friendsBoard.TITLE / TITLE_EN     'Mis amigos' / 'My friends'
 *   SA.friendsBoard.NONE_ID              'none' (the id of the final 'Ninguno' card)
 *   SA.friendsBoard.cards()  -> [{ id, animalId, icon, es, text, name, named, voice, none, current }]
 *       voice (AS-0648) is what a tap speaks as vocab keys: ['phrase:ninguno'], ['animal:conejo'], or a named friend's SA.nameVoice items
 *       one per rescued animal (SA.friend.candidates(): a named animal carries its name in text / name), then a final 'Ninguno' card
 *       (none: true, animalId ''). current is true on the card of the present choice (the follower, or Ninguno after choosing nobody);
 *       no card is current before the player has chosen anything.
 *   SA.friendsBoard.choose(cardId) -> bool   an animal card (id or animal id) makes it the one follower; 'none' sends the friend home
 *   SA.friendsBoard.build(deps?)             a separate instance ({ friend }) for tests
 */
(function (root) {
  'use strict';
  var SA = root.SA = root.SA || {};

  var NONE_ID = 'none';

  function create(deps) {
    deps = deps || {};
    function friend() { return 'friend' in deps ? deps.friend : SA.friend; }

    // AS-0648: what a tap speaks, as vocab keys: a named friend's name (SA.nameVoice; a typed name is a { text } item), else its species word.
    function voiceOf(c) {
      var named = [];
      if (c.named && SA.nameVoice && SA.names && SA.names.get) { try { named = SA.nameVoice.items(SA.names.get(c.id)); } catch (e) { named = []; } }
      return named.length ? named : ['animal:' + c.animalId];
    }

    function cards() {
      var fr = friend(), cur = null, none = false, list = [];
      if (!fr) return [];
      try { cur = fr.current(); } catch (e) { cur = null; }
      try { none = !!(fr.isNone && fr.isNone()); } catch (e) { none = false; }
      try { list = fr.candidates() || []; } catch (e) { list = []; }
      var out = list.map(function (c) {
        return { id: c.id, animalId: c.animalId, icon: c.icon, es: c.es, text: c.text || '', name: c.text || c.es, named: !!c.named,
          voice: voiceOf(c), none: false, current: !!cur && cur.id === c.id };
      });
      out.push({ id: NONE_ID, animalId: '', icon: '🏠', es: 'Ninguno', text: '', name: 'Ninguno', named: false, voice: ['phrase:ninguno'], none: true, current: none && !cur });
      return out;
    }

    function choose(cardId) {
      var fr = friend();
      if (!fr || typeof cardId !== 'string') return false;
      if (cardId === NONE_ID) return !!fr.chooseNone();
      return !!fr.choose(cardId);
    }

    return { TITLE: 'Mis amigos', TITLE_EN: 'My friends', NONE_ID: NONE_ID, cards: cards, choose: choose, build: create };
  }

  SA.friendsBoard = create();
})(typeof window !== 'undefined' ? window : globalThis);
