/* First-gesture unlock for SA.audio and the silent 'm' mute key. There is NO mute button (or any mute icon) in the HUD (AS-0438).
 * SA.audioUI.mount(doc) hooks the first-gesture unlock on the window and the 'm' key; it is a harmless no-op without a DOM.
 * SA.audioUI.toggle() flips mute (silent pop only when sound just came back on). */
(function (root) {
  'use strict';
  var SA = root.SA = root.SA || {};
  var GESTURES = ['pointerdown', 'touchstart', 'mousedown', 'keydown'];

  // Unlock the AudioContext on the first user gesture, then stop listening.
  function hookGestures(target) {
    if (!target || typeof target.addEventListener !== 'function') return;
    function once() {
      SA.audio.unlock();
      GESTURES.forEach(function (g) { target.removeEventListener(g, once, true); });
    }
    GESTURES.forEach(function (g) { target.addEventListener(g, once, true); });
  }

  // Mute on/off from the M key: unlock, flip, a soft pop (silent when it just got muted, because sfx honours mute).
  function toggle() {
    SA.audio.unlock();
    SA.audio.toggleMute();
    SA.audio.sfx('pop');
  }

  // The 'm' key: ignored with a modifier, on key repeat, or while typing in a field.
  function onKey(e) {
    if (!e || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return false;
    if (e.key !== 'm' && e.key !== 'M') return false;
    var tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return false;
    toggle();
    return true;
  }

  function hookKey(target) {
    if (target && typeof target.addEventListener === 'function') target.addEventListener('keydown', onKey);
  }

  function mount() {
    hookGestures(root);
    hookKey(root);
    return null;
  }

  SA.audioUI = { mount: mount, hookGestures: hookGestures, hookKey: hookKey, onKey: onKey, toggle: toggle };
})(typeof window !== 'undefined' ? window : globalThis);
