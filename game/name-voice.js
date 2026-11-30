/* SA.nameVoice (AS-0648): what the name card, the friend card and the friends board SPEAK, as vocab keys instead of runtime-built Spanish.
 * Pure (no THREE, no DOM; node:vm tested). Needs game/data/names.js (the 'petname:' / 'petadj:' keys), game/data/vocab.js and game/word-sequence.js.
 *
 *   SA.nameVoice.items({ name?, custom?, adj?, gender? }) -> the words of 'Luna la rápida' as a list: 'petname:luna', 'petadj:rapido-f'
 *       (the article + the adjective agreeing with the ANIMAL's gender: 'el rápido' / 'la rápida'). A typed (✏️) name has no clip, so it is
 *       the item { text: 'Max' } (the one documented exception: SA.nameVoice.speak hands it to the speech engine; see test/say-keys.test.js).
 *   SA.nameVoice.greeting(entry)  ['phrase:hola'].concat(items(entry))     entry = SA.names.get(id) | { name, custom, adj, gender }
 *   SA.nameVoice.forId(id, greeting?)  the same from a saved individual id ('conejo#2'); [] for an unnamed animal
 *   SA.nameVoice.speak(items, audio?, o?) -> { cancel }  speaks the list word after word (SA.wordSeq): each starts when the last has ended
 *       (or after its safety wait). o.later(fn, ms) is the timer (tests pass an immediate one).
 */
(function (root) {
  'use strict';
  var SA = root.SA;

  function known(key) { try { return !!(SA.data && SA.data.get('vocab', key)); } catch (e) { return false; } }
  function nameKey(nameId) { var k = 'petname:' + nameId; return typeof nameId === 'string' && known(k) ? k : null; }
  function adjKey(adjId, gender) { var k = 'petadj:' + adjId + '-' + (gender === 'f' ? 'f' : 'm'); return typeof adjId === 'string' && known(k) ? k : null; }

  function items(entry) {
    var out = [];
    if (!entry) return out;
    var custom = typeof entry.custom === 'string' ? entry.custom : '';
    if (custom) out.push({ text: custom });
    else if (nameKey(entry.name)) out.push(nameKey(entry.name));
    var a = entry.adj ? adjKey(entry.adj, entry.gender) : null;
    if (a && out.length) out.push(a);
    return out;
  }

  function greeting(entry) { var w = items(entry); return w.length ? ['phrase:hola'].concat(w) : []; }
  function forId(id, withGreeting) {
    var e = SA.names && SA.names.get ? SA.names.get(id) : null;
    return withGreeting ? greeting(e) : items(e);
  }

  var current = null;   // the sequence being spoken: a new one replaces it (a tap during a greeting never mixes the two)

  function speak(list, audio, o) {
    if (current) { current.cancel(); current = null; }
    var h = start(list, audio, o);
    current = h;
    return h;
  }

  function start(list, audio, o) {
    audio = audio || SA.audio;
    var words = Array.isArray(list) ? list : (list ? [list] : []);
    if (!audio || typeof audio.say !== 'function' || !words.length) return { cancel: function () {} };
    var later = (o && o.later) || (typeof root.setTimeout === 'function' ? function (fn, ms) { return root.setTimeout(fn, ms); } : null);
    var byKey = {};
    var keys = words.map(function (w, i) { var k = typeof w === 'string' ? w : '\u0000typed' + i; byKey[k] = w; return k; });
    function say(k, done) {
      try {
        var w = byKey[k];
        if (w && typeof w === 'object') audio.say(w.text, done);   // a typed pet name: no clip is possible, so the speech engine reads the child's own text
        else audio.say(k, done);
      } catch (e) { if (done) done(); }   // sound never breaks play
    }
    if (SA.wordSeq && SA.wordSeq.play && later) return SA.wordSeq.play(keys, { say: say, later: later });
    keys.forEach(function (k) { say(k); });   // no timer (a bare test context): just say them in order
    return { cancel: function () {} };
  }

  SA.nameVoice = { nameKey: nameKey, adjKey: adjKey, items: items, greeting: greeting, forId: forId, speak: speak };
})(typeof window !== 'undefined' ? window : globalThis);
