/* SA.animalTap: friendly feedback when a free-roam animal is tapped and nothing else answered it (AS-0637; pure, no THREE, no DOM;
 * unit-tested in node:vm). The prompt controllers (game/ui/prompt.js) call it for a whole-animal pick (no part) whose round / care / mission
 * handler returned 'ignored', so a round answer, a care task or a mission step never gets the name twice.
 *
 *   SA.animalTap.decide(pick) -> { animalId, key, icon, es, en, hop: 'boing' } | null
 *       null for a part pick, a shutter shot, a junk id or an animal with no vocab entry. The name row is the `animal:<id>` vocab entry
 *       (its Spanish already carries the article: "el zorro"); the icon is the animal's own emoji.
 *   SA.animalTap.create({ say(key), toast(text), hop(animalId, reaction), track?, now? }) -> { feedback(pick) -> decision | null }
 *       feedback speaks the clip (SA.audio.say falls back to speechSynthesis), toasts "🦊 el zorro" and makes the animal hop. The same animal
 *       tapped again within COOLDOWN_MS repeats nothing (no stacked voices). Never a wrong answer, nothing is counted as a miss.
 *       Emits 'animal.tap' { animalId } through `track` (or SAT.track).
 *   feedback(pick, { wrong: true }) (AS-0642): the wrong-pick path of a clue round. The name is given even for a body-part pick, the
 *       toast reads "¡Casi! 🙈 🦊 el zorro" and the animal does not hop (the round's own wobble stays the reaction).
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  var COOLDOWN_MS = 1200;
  var WRONG_LINE = '¡Casi! 🙈';

  function speciesOf(id) { return typeof id === 'string' ? id.split('#')[0] : ''; }

  function decide(pick) {
    if (!pick || pick.part || pick.shutter) return null;
    var id = speciesOf(pick.animalId);
    if (!/^[a-z0-9_-]+$/.test(id)) return null;
    var key = 'animal:' + id;
    var v = SA.vocab && SA.vocab.get ? SA.vocab.get(key) : null;
    if (!v) return null;
    var a = SA.data && SA.data.get ? SA.data.get('animals', id) : null;
    return { animalId: id, key: key, icon: (a && a.icon) || '🐾', es: v.es, en: v.en || '', hop: 'boing' };
  }

  function create(o) {
    o = o || {};
    var now = o.now || function () { return Date.now(); };
    var last = { id: null, at: -Infinity };

    function call(fn) {
      var a = Array.prototype.slice.call(arguments, 1);
      try { if (typeof fn === 'function') fn.apply(null, a); } catch (e) { /* feedback never breaks a tap */ }
    }
    function track(name, fields) { if (o.track) o.track(name, fields); else if (root.SAT && root.SAT.track) root.SAT.track(name, fields); }

    function feedback(pick, opts) {
      var wrong = !!(opts && opts.wrong);
      var d = decide(wrong && pick ? Object.assign({}, pick, { part: undefined }) : pick);
      if (!d) return null;
      var t = now();
      if (last.id === d.animalId && t - last.at < COOLDOWN_MS) return null;
      last = { id: d.animalId, at: t };
      call(o.say, d.key);
      call(o.toast, (wrong ? WRONG_LINE + ' ' : '') + d.icon + ' ' + d.es);
      if (!wrong) call(o.hop, pick.instanceId || d.animalId, d.hop);
      call(track, 'animal.tap', wrong ? { animalId: d.animalId, wrong: true } : { animalId: d.animalId });
      return d;
    }

    return { feedback: feedback };
  }

  SA.animalTap = { COOLDOWN_MS: COOLDOWN_MS, decide: decide, create: create };
})(typeof window !== 'undefined' ? window : globalThis);
