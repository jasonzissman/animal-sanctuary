/* Badge voice keys (AS-0648): registers a vocab entry for every badge's spoken name ('badge:primer-rescate') and goal ('goal:rescata-5-conejos'),
 * so a tap on an Insignias row speaks two clips (the name, then its goal) instead of raw Spanish text. Pure data; no THREE, no DOM.
 * Needs game/data/vocab.js, game/data/badges.js and game/badges-board.js (it builds the goal phrase and the key). The text equals what the row
 * shows and used to speak ('Amigo de los conejos' / 'Rescata 5 conejos'), so the spoken words are unchanged. The bronce / plata / oro badges
 * of one species share a name key (same text). The rules: SA.badgesBoard.keyOf(group, text).
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  var board = SA.badgesBoard, seen = {}, items = [];
  if (!board || !board.keyOf) return;
  try { SA.data.all('vocab'); SA.data.all('badges'); } catch (e) { return; }   // a test that loads only some data kinds: nothing to register

  function add(group, es) {
    var key = board.keyOf(group, es);
    if (seen[key]) return;
    seen[key] = true;
    items.push({ id: key, key: key, es: es, clip: null });
  }
  SA.data.all('badges').forEach(function (b) {
    add('badge', b.es);
    add('goal', board.goal(b.rule));
  });
  SA.data.register('vocab', items);
})(typeof window !== 'undefined' ? window : globalThis);
