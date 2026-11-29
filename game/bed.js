/* SA.bed: what the station bed shows and says (AS-0381; pure, no THREE, no DOM; unit-tested in node:vm).
 * The bed (AS-0170, SA.station.bedTarget, SA.sleepView, SA.daynight sleep()) skips dusk / night to the morning. By day it used to do nothing
 * and show nothing, so it looked broken. It is also the station's hook for future rest features (docs/DIRECTION.md): keep it.
 *
 *   SA.bed.isBedTarget(target)   -> true for the SA.spaceUse target that is the bed ({ id: 'station-bed' } or source 'bed')
 *   SA.bed.canSleep(phase)       -> true at 'dusk' and 'night' only
 *   SA.bed.hint(phase)           -> { icon: '🛏️', text: 'Dormir', moon: bool, dim: bool, label }: the Use hint near the bed.
 *                                   At dusk / night { label: '🛏️ Dormir' }; by day (or dawn) moon + dim, label '🛏️ Dormir 🌙'
 *   SA.bed.notNow()              -> { vocab, text }: the friendly "not now" answer (spoken, then listeners bounce): 'Es de día. Duerme por la noche 🌙'.
 *                                   Nothing else happens: the clock is never touched.
 *   SA.bed.onNotNow(fn)          -> unsubscribe; fn({ vocab, text }) runs on every notNow() (the hint chip bounces and shows the line)
 */
(function (root) {
  'use strict';
  var SA = root.SA = root.SA || {};

  var ICON = '🛏️', MOON = '🌙', WORD = 'Dormir', VOCAB = 'phrase:esdedia', LINE = 'Es de día. Duerme por la noche ' + MOON;
  var listeners = [];

  function isBedTarget(t) { return !!t && (t.id === 'station-bed' || t.source === 'bed'); }
  function canSleep(phase) { return phase === 'dusk' || phase === 'night'; }

  function hint(phase) {
    var ok = canSleep(phase);
    return { icon: ICON, text: WORD, moon: !ok, dim: !ok, label: ICON + ' ' + WORD + (ok ? '' : ' ' + MOON) };
  }

  function notNow() {
    var ans = { vocab: VOCAB, text: LINE };
    try { if (SA.audio && SA.audio.say) SA.audio.say(VOCAB); } catch (e) { /* the voice is optional */ }
    for (var i = 0; i < listeners.length; i++) { try { listeners[i](ans); } catch (e) { /* a view never blocks the answer */ } }
    return ans;
  }

  function onNotNow(fn) {
    if (typeof fn !== 'function') return function () {};
    listeners.push(fn);
    return function () { var i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); };
  }

  SA.bed = { ICON: ICON, MOON: MOON, WORD: WORD, VOCAB: VOCAB, LINE: LINE, isBedTarget: isBedTarget, canSleep: canSleep, hint: hint, notNow: notNow, onNotNow: onNotNow };
})(typeof window !== 'undefined' ? window : globalThis);
