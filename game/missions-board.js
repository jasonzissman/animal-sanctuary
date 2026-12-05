/* SA.missionsBoard: pure mapping for the Misiones board in the station menu (no THREE, no DOM; unit-tested in node:vm).
 *
 *   SA.missionsBoard.cards(list, opts?) -> [row]   list = SA.missions.list() (in order); opts.english adds the English title.
 *       One row per mission (AS-0445, a clean list): { id, n, state: 'done'|'next'|'locked'|'active', icon, glyph, es, en|null, speak,
 *       tappable, silhouette, waiting, note, action, label, busy }
 *       done   -> glyph ✓, action 'restart', label "Otra vez ↻" (same rules as starting; if another mission runs the view asks first).
 *       active -> note "En curso"; action 'active': the row shows Continuar and Abandonar inline.
 *       next   -> action 'start', label "¡Vamos!" (one tap starts it, AS-0714). busy = another mission is running.
 *       locked -> glyph 🔒, no icon and NO title text (es is ''), speak "Misión N": nothing is spoiled.
 *       waiting (AS-0371): a `night: true` mission that is open while opts.isNight === false (day): 🌙, tapping says ESPERA_NOCHE.
 *   SA.missionsBoard.restartPlan(list, id) -> 'start' | 'confirm' | 'none'   restarting a done row: 'confirm' when ANOTHER mission runs.
 *   SA.missionsBoard.layout(count, viewW, viewH) -> { availW, rowH, gap, maxH, needed, scroll }
 *       One column of rows sized to the screen: availW never exceeds the screen, rows are >= 64px tall, and when the rows are taller than
 *       maxH (half the screen, inside the station card's 90vh) the list scrolls inside the board (AS-0376, AS-0445).
 *   SA.missionsBoard.pointAndStartFirst() -> { ok, id?, reason? }   see below; the scientist's intro/celebration logic is SA.missionsDialogue.
 *       row.key (AS-0586) is the vocab 'phrase:' key of the spoken name (mission names have keys in game/data/vocab.js; a locked "Misión N" has phrase:mision-numero-N
 *       (AS-0612)). SA.missionsBoard.keyFor(es) maps CONTINUAR / CAMBIAR / ESPERA_NOCHE / ¡Vamos! / Otra vez ↻ / Próximamente the same way; the view
 *       speaks keys, not text. SA.missionsBoard.labels() lists those fixed labels (test/missions-board.test.js checks each has a key).
 *   SA.missionsBoard.EN_CURSO / CONTINUAR / ABANDONAR / VAMOS / OTRA_VEZ / CAMBIAR   the short Spanish phrases.
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  var EN_CURSO = 'En curso', OTRA_VEZ = 'Otra vez ↻', VAMOS = '¡Vamos!';   // AS-0714: the next card's button is ¡Vamos! (one tap starts it)

  var STATE_OF = { done: 'done', available: 'next', active: 'active', locked: 'locked' };
  var GLYPH = { done: '✓', next: '⭐', active: '▶️', locked: '🔒' };

  // Vocab 'phrase:' key whose Spanish text is `es` (AS-0586), else `es` itself: what the board passes to SA.audio.say so the recorded clip
  // plays (speechSynthesis only when a text has no key, e.g. a locked row's "Misión N").
  // AS-0612: "Otra vez ↻" is keyed by its word (the arrow is only a glyph), so a button label and a locked "Misión N" resolve too.
  function keyFor(es) {
    var k = null, text = typeof es === 'string' ? es.replace(/\s*↻\s*$/, '') : es;
    try { k = SA.vocab && SA.vocab.keyForText ? SA.vocab.keyForText(text) : null; } catch (e) { k = null; }
    return k || es;
  }

  // Every fixed Spanish string the board can speak or show as a label (AS-0612); a test checks each resolves to a vocab key.
  function labels() {
    return ['Continuar', VAMOS, OTRA_VEZ, '¿Cambiar de misión?', 'Próximamente', 'Espera a la noche'];
  }

  function cards(list, opts) {
    var english = !!(opts && opts.english);
    var rows = Array.isArray(list) ? list : [];
    var busy = rows.some(function (m) { return m.status === 'active'; });
    return rows.map(function (m) {
      var state = STATE_OF[m.status] || 'locked';
      var locked = state === 'locked';
      return {
        id: m.id, n: m.n, state: state, glyph: GLYPH[state],
        icon: locked ? '' : m.icon, es: locked ? '' : m.es, en: !locked && english ? m.en : null,
        speak: locked ? 'Misión ' + m.n : m.es,
        key: keyFor(locked ? 'Misión ' + m.n : m.es),
        tappable: !locked, silhouette: locked,
        // AS-0371: a night mission that is open (next or done) while it is day waits for night: a 🌙 row that only says a gentle line when tapped
        waiting: m.night === true && (state === 'next' || state === 'done') && !!opts && opts.isNight === false,
        note: state === 'active' ? EN_CURSO : '',
        action: state === 'done' ? 'restart' : state === 'next' ? 'start' : state === 'active' ? 'active' : null,
        label: state === 'done' ? OTRA_VEZ : state === 'next' ? VAMOS : '',
        busy: busy && state !== 'active'
      };
    });
  }

  // Restarting a done mission follows the same rules as starting one: with nothing running it just starts; with ANOTHER mission running the
  // board asks first (a short, gentle confirm) before switching.
  function restartPlan(list, id) {
    var rows = Array.isArray(list) ? list : [];
    var row = rows.filter(function (m) { return m.id === id; })[0];
    if (!row || row.status !== 'done') return 'none';
    return rows.some(function (m) { return m.status === 'active' && m.id !== id; }) ? 'confirm' : 'start';
  }

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  // The list sits inside the station card: its padding (~1.6em each side) and the page margin are taken off the screen width.
  function layout(count, viewW, viewH) {
    var w = Number(viewW) > 0 ? Number(viewW) : 800, h = Number(viewH) > 0 ? Number(viewH) : 600;
    var gap = 8, rowH = 72;
    var availW = Math.floor(Math.min(w, clamp(w * 0.9 - 80, 200, 640)));
    var n = Math.max(0, Math.floor(count) || 0);
    var maxH = Math.floor(Math.max(rowH, h * 0.5));
    var needed = n * rowH + Math.max(0, n - 1) * gap;
    return { availW: availW, rowH: rowH, gap: gap, maxH: maxH, needed: needed, scroll: needed > maxH };
  }

  // The hook the intro conversation (AS-0142) ends with: open the station on the Misiones board, point at the next row (mission 1 on
  // a fresh save); its "¡Vamos!" starts it in one tap. Returns { ok, id?, reason? }. The board view
  // (ui/missions-board-view.js) replaces this no-op once it is mounted; without a DOM it stays { ok: false, reason: 'no-board' }.
  function pointAndStartFirst() { return { ok: false, reason: 'no-board' }; }

  SA.missionsBoard = { cards: cards, keyFor: keyFor, labels: labels, restartPlan: restartPlan, layout: layout, pointAndStartFirst: pointAndStartFirst, EN_CURSO: EN_CURSO,
    CONTINUAR: 'Continuar', ABANDONAR: 'Abandonar', VAMOS: VAMOS, OTRA_VEZ: OTRA_VEZ, CAMBIAR: '¿Cambiar de misión?',
    PROXIMAMENTE: 'Próximamente', ESPERA_NOCHE: 'Espera a la noche', ESPERA_NOCHE_EN: 'Wait for night' };
})(typeof window !== 'undefined' ? window : globalThis);
