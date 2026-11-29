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
 */
(function (root) {
  'use strict';
  var SA = root.SA;

  var DURATION = 180;   // seconds of play time (3 minutes)
  var FADE = 20;        // the last seconds ease the sheen out
  var LOOK = { lighten: 0.14, saturate: 0.14, emissive: 0.1, specular: 0.38, shininess: 55 };
  var left = {};        // key -> seconds of shine left

  function start(key) { if (key) left[key] = DURATION; }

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

  function keys() { return Object.keys(left); }
  function clear() { left = {}; }
  function phraseKey(gender) { return gender === 'm' ? 'phrase:quebonito' : 'phrase:quebonita'; }

  SA.shine = { DURATION: DURATION, FADE: FADE, LOOK: LOOK, start: start, tick: tick, isShiny: isShiny, intensity: intensity,
    keys: keys, clear: clear, phraseKey: phraseKey };
})(typeof window !== 'undefined' ? window : globalThis);
