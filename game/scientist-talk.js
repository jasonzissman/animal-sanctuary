/* SA.scientistTalk: what the scientist says when the kid uses her (AS-0204; pure, no THREE, no DOM; unit-tested in node:vm).
 * Text generation only; since AS-0713 talking to her opens the mission list (game/ui/scientist-view.js, via SA.npc.talk in game/npc.js), not a
 * card of these lines, and since AS-0715 there is no startup greeting either: nothing in the game shows these lines any more (dead code,
 * to be removed with its vocab keys in a later slice of AS-0699).
 *
 *   SA.scientistTalk.reminder({ missions? }) -> {
 *       state: 'active' | 'choose' | 'done',   an active mission / pick one at the board / every built mission finished
 *       lines: [{ role: 'general'|'mission'|'step'|'board'|'amigos'|'riddle' (never a choice/button role, AS-0469), es, icon, key }]   in the order they are spoken; key is a vocab key
 *              (a mission title's phrase:mision-* key, AS-0651) that SA.audio.say plays
 *       missionId: id | null }
 *   Each line also has `en` (scaffold text, '' when none). `icon` stays in the data (board cards etc.) but NO card draws it next to the
 *   message (AS-0227): the former startup greeting and talk card both rendered exactly these lines.
 *   Line 1 is always the one-line general mission ("¡Ayuda a los animales!", 4 words, AS-0639). Then the current mission's title
 *   card (its icon) plus the step it is on (find / help / follow / photo ...), or "choose a mission at the board" when none runs.
 *   It only reads SA.missions (active / next); it never starts, advances or abandons anything: missions start only at the
 *   Misiones board.
 */
(function (root) {
  'use strict';
  var SA = root.SA;

  // AS-0639: 4 words (was 7), paired with a big icon on the cards; a new key (the old 'phrase:recuerdo' stays in vocab.js, unused).
  var GENERAL = { role: 'general', es: '¡Ayuda a los animales!', icon: '🐾', key: 'phrase:ayudaanimales' };
  var BOARD = { role: 'board', es: 'Elige una misión en la estación', icon: '📋', key: 'phrase:eligemision' };
  var AMIGOS = { role: 'amigos', es: '¡Elige un amigo en el tablero!', icon: '🐾', key: 'phrase:eligeamigo' };
  var ALL_DONE = { role: 'board', es: '¡Muy bien! Pronto, más misiones.', icon: '🌟', key: 'phrase:masmisiones' };
  // One short spoken card per mission step kind (the runner's kinds, AS-0178). A kind missing here uses the step's own `line` (AS-0483); with neither, no step line.
  var STEPS = {
    find: { es: '¡Busca!', icon: '🔍', key: 'phrase:busca' },
    help: { es: '¡Ayuda!', icon: '🥢', key: 'phrase:pasoayuda' },
    follow: { es: '¡Sigue!', icon: '👣', key: 'phrase:pasosigue' },
    carry: { es: '¡Lleva!', icon: '🎒', key: 'phrase:pasolleva' },
    deliver: { es: '¡Entrega!', icon: '📬', key: 'phrase:pasoentrega' },
    collect: { es: '¡Recoge!', icon: '🧺', key: 'phrase:pasorecoge' },
    touch: { es: '¡Toca!', icon: '👆', key: 'phrase:pasotoca' },
    fill: { es: '¡Llena!', icon: '💧', key: 'phrase:pasollena' },
    goTo: { es: '¡Ve allí!', icon: '📍', key: 'phrase:pasove' },   // keyed by the runner's kind name (AS-0329: was 'go-to', never matched)
    talk: { es: '¡Habla!', icon: '💬', key: 'phrase:pasohabla' },
    photo: { es: 'Tómale una foto', icon: '📷', key: 'phrase:tomalefoto' },
    recover: { es: '¡Mañana estará mejor!', icon: '🌙', key: 'phrase:pasorecupera' }   // AS-0335: the animal rests until the next session
  };

  // English scaffold text (shown only when the English toggle is on) comes from the vocab entry of the line's key.
  function enOf(key) { try { var v = SA.vocab && SA.vocab.get(key); return (v && v.en) || ''; } catch (e) { return ''; } }
  function copy(o) { return { role: o.role, es: o.es, en: enOf(o.key), icon: o.icon, key: o.key }; }

  // AS-0651: the vocab key of a mission title (SA.missionsBoard.keyFor; falls back to SA.vocab.keyForText when the board module is absent).
  function titleKey(es) {
    try {
      if (SA.missionsBoard && SA.missionsBoard.keyFor) return SA.missionsBoard.keyFor(es);
      return (SA.vocab && SA.vocab.keyForText && SA.vocab.keyForText(es)) || es;
    } catch (e) { return es; }
  }

  function reminder(opts) {
    var m = (opts && opts.missions) || SA.missions, lines = [copy(GENERAL)], state = 'done', id = null, act = null, nxt = null;
    try { act = m && m.active ? m.active() : null; } catch (e) { act = null; }
    if (act && act.mission) {
      state = 'active'; id = act.id;
      lines.push({ role: 'mission', es: act.mission.es, en: act.mission.en || '', icon: act.mission.icon, key: titleKey(act.mission.es) });   // AS-0651: the phrase:mision-* key, never the raw text
      var st = act.stepData && STEPS[act.stepData.kind];
      var own = act.stepData && act.stepData.line;   // AS-0483: a kind missing in STEPS falls back to the step's own short line
      if (st) lines.push({ role: 'step', es: st.es, en: enOf(st.key), icon: st.icon, key: st.key });
      else if (own && own.es) lines.push({ role: 'step', es: own.es, en: own.en || enOf(own.key), icon: own.icon || act.mission.icon, key: own.key });   // AS-0649: the line's own vocab key
    } else {
      try { nxt = m && m.next ? m.next() : null; } catch (e) { nxt = null; }
      if (nxt) { state = 'choose'; lines.push(copy(BOARD)); } else lines.push(copy(ALL_DONE));
    }
    try {   // AS-0469: after the 3rd rescue (no choice made yet) one short line points at the Mis amigos board; no button, no choice role
      if (SA.friend && SA.friend.pending()) lines.push(copy(AMIGOS));
    } catch (e) { /* the pointer never breaks the talk */ }
    try {   // AS-0174: after 10 rescues she whispers the waterfall riddle (a plain line, no icon, no hint text anywhere else)
      var rd = SA.treasure && SA.treasure.riddle();
      if (rd) lines.push({ role: 'riddle', es: rd.es, en: enOf(rd.key), icon: '', key: rd.key });
    } catch (e) { /* the whisper never breaks the talk */ }
    return { state: state, lines: lines, missionId: id };
  }

  SA.scientistTalk = { reminder: reminder, GENERAL: GENERAL, STEPS: STEPS };
})(typeof window !== 'undefined' ? window : globalThis);
