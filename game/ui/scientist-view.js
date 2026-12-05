/* SA.scientistView.create(doc, o) -> { element: null, isOpen(), open(source), close() }: the scientist IS the mission board (AS-0713, slice 1/4 of AS-0699).
 * SA.npc.talk() (E / Enter on the outlined scientist, or a tap on her) opens the existing mission list: the station card
 * (SA.station.open('scientist') -> ui/missions-board-view.js renders SA.missionsBoard.cards from SA.missions). It plays a soft pop, says
 * "Elige una misión" (phrase:eligeunamision) and tracks SAT 'mission.list.open' { from: 'scientist' }. The old reminder/talk card is gone;
 * she never starts a mission herself (the list does, as at the station board). Picking is paused by the station card's own onToggle.
 *   (doc and o are unused: she has no DOM of her own; the signature is kept so main.js and old callers still work.)
 * No-op without SA.npc / SA.station.
 */
(function (root) {
  'use strict';
  var SA = root.SA;

  function create(doc, o) {
    var none = { element: null, isOpen: function () { return false; }, open: function () { return false; }, close: function () {} };
    if (!SA.npc || !SA.npc.onTalk || !SA.station || !SA.station.open) return none;

    function isOpen() { return !!(SA.station.isOpen && SA.station.isOpen() && SA.station.openSource && SA.station.openSource() === 'scientist'); }

    function open(source) {
      if (SA.station.isOpen && SA.station.isOpen()) return false;   // a card is already on screen: leave it alone
      var opened = SA.station.open('scientist');
      if (!opened) return false;
      try { if (root.SAT && root.SAT.track) root.SAT.track('mission.list.open', { from: 'scientist' }); } catch (e) { /* telemetry never blocks */ }
      if (SA.audio) {
        try { if (SA.audio.sfx) SA.audio.sfx('pop'); } catch (e) { /* silent */ }
        try { if (SA.audio.say) SA.audio.say('phrase:eligeunamision'); } catch (e) { /* silent */ }
      }
      return true;
    }
    function close() { if (isOpen() && SA.station.close) SA.station.close(); }

    SA.npc.onTalk(function (source) { return open(source); });
    return { element: null, isOpen: isOpen, open: open, close: close };
  }

  SA.scientistView = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
