/* SA.shine: which animals are shiny after a good brushing (AS-0463; pure, no THREE, no DOM; unit-tested in node:vm).
 * Finishing a 'cepillar' care task (SA.care) makes that animal shiny for DURATION seconds of PLAY time (SA.shine.tick(dt) is called
 * from the render loop, so a paused tab or a long frame never burns it). The last FADE seconds ease the look back out. Never saved:
 * a reload starts with nobody shiny. The key is the animal id the care task names (a species); SA.render.createShineFx binds it to the
 * animal on screen. Nothing here knows an animal id.
 *
 *   SA.shine.start(key)        mark `key` shiny (a second brushing restarts the clock)
 *   SA.shine.tick(dt)          advance play time by dt seconds; expired keys are forgotten
 *   SA.shine.isShiny(key)      true while shiny
 *   SA.shine.intensity(key)    0..1: 1 for most of the time, easing to 0 over the last FADE seconds (0 when not shiny)
 *   SA.shine.keys()            every shiny key
 *   SA.shine.clear()           forget everyone (tests)
 *   SA.shine.phraseKey(gender) vocab key of the happy phrase: 'm' -> 'phrase:quebonito', else 'phrase:quebonita'
 *   SA.shine.LOOK              the render's tuning (all fractions): lighten, saturate, emissive, specular, shininess
 *
 * Sparkles (AS-0464, slice 2 of AS-0396; drawn by SA.render.createShineSparkles from one shared pool, never saved):
 *   SA.shine.on(fn)            fn({ type: 'start' | 'sparkle', key }): 'start' = a brushing just finished (the big burst, BURST particles),
 *                              'sparkle' = an already-shiny animal was brushed again (a small one, SMALL particles). A throwing fn is ignored.
 *   SA.shine.sparkle(key)      emit 'sparkle' for a shiny key (false when not shiny)
 *   SA.shine.isRebrush(pick, task)  true when `pick` ({ animalId, part?, item? }, as emitted by SA.picking) is a brush (item 'cepillo')
 *                              on the WHOLE animal that is already shiny, with no care task running on it: a small sparkle and a happy
 *                              reaction, and NO care task is created or completed (the caller never offers one)
 *   SA.shine.glintCount(key)   lingering ✨ glints around the animal: GLINTS while shiny, 0 once the shine ends
 *   SA.shine.glintAlpha(key)   0..1 glow of those glints (follows intensity, so they fade out with the sheen)
 */
(function (root) {
  'use strict';
  var SA = root.SA;

  var DURATION = 180;   // seconds of play time (3 minutes)
  var FADE = 20;        // the last seconds ease the sheen out
  var LOOK = { lighten: 0.14, saturate: 0.14, emissive: 0.1, specular: 0.38, shininess: 55 };
  var BURST = 12;       // sparkle particles when a brushing finishes
  var SMALL = 4;        // sparkle particles when an already-shiny animal is brushed again
  var GLINTS = 3;       // lingering glints around a shiny animal
  var BRUSH_ITEM = 'cepillo';
  var left = {};        // key -> seconds of shine left
  var listeners = [];

  function emit(type, key) {
    listeners.slice().forEach(function (fn) { try { fn({ type: type, key: key }); } catch (e) { /* a sparkle never breaks play */ } });
  }
  function on(fn) { if (typeof fn === 'function') listeners.push(fn); }

  function start(key) { if (key) { left[key] = DURATION; emit('start', key); } }

  function tick(dt) {
    if (!(dt > 0)) return;
    Object.keys(left).forEach(function (k) {
      left[k] -= dt;
      if (left[k] <= 0) delete left[k];
    });
  }

  function isShiny(key) { return left[key] > 0; }

  function intensity(key) {
    var s = left[key];
    if (!(s > 0)) return 0;
    return s >= FADE ? 1 : s / FADE;
  }

  function sparkle(key) {
    if (!isShiny(key)) return false;
    emit('sparkle', key);
    return true;
  }

  function isRebrush(pick, task) {
    if (!pick || typeof pick.animalId !== 'string' || pick.part || pick.item !== BRUSH_ITEM || !isShiny(pick.animalId)) return false;
    return !(task && !task.done && task.animalId === pick.animalId);
  }

  function glintCount(key) { return isShiny(key) ? GLINTS : 0; }
  function glintAlpha(key) { return intensity(key); }

  function keys() { return Object.keys(left); }
  function clear() { left = {}; }
  function phraseKey(gender) { return gender === 'm' ? 'phrase:quebonito' : 'phrase:quebonita'; }

  SA.shine = { BURST: BURST, SMALL: SMALL, GLINTS: GLINTS, on: on, sparkle: sparkle, isRebrush: isRebrush, glintCount: glintCount,
    glintAlpha: glintAlpha, DURATION: DURATION, FADE: FADE, LOOK: LOOK, start: start, tick: tick, isShiny: isShiny, intensity: intensity,
    keys: keys, clear: clear, phraseKey: phraseKey };
})(typeof window !== 'undefined' ? window : globalThis);
