/* SA.photoHint: what to show a kid on a photo mission step while the camera is not in hand (AS-0423, slice 2 of AS-0375).
 * Pure (no THREE, no DOM; unit-tested in node:vm). Load after game/photo.js, game/hotbar.js and game/missions.js.
 *
 *   SA.photoHint.KEY_HINT = '⏎ / tap'
 *   SA.photoHint.needsCamera(step) -> bool   a 'photo' or 'census' step needs la cámara in hand (shutter rule, AS-0416/0417);
 *                                            the telescope's sky photo ('photo' step with target 'cielo') has its own 📷 button, so no.
 *   SA.photoHint.state({ step?, stepKind?, equipped, slots? }) -> { keyHint: string|null, highlightSlot: number|null }
 *       step       the mission's step data ({ kind, target? }); stepKind is a shortcut for just the kind
 *       equipped   the item id in hand (or null)
 *       slots      SA.hotbar.slots() (default: read live); highlightSlot = the camera's slot number (1-9), null when it is not on the bar
 *       Both fields are set only on a photo step with the camera NOT equipped; once it is equipped (or on any other step) both are null.
 *   SA.photoHint.current() -> the same, read live from SA.missions.active() (or an active SA.missionFlow photo step, AS-0476), SA.inventory.equipped() and SA.hotbar.slots(); never throws.
 */
(function (root) {
  'use strict';
  var SA = root.SA = root.SA || {};
  var KEY_HINT = '⏎ / tap';
  var CAMERA = 'camara';

  function needsCamera(step) {
    var kind = step && (step.kind || step.stepKind);
    if (kind === 'census') return true;
    return kind === 'photo' && !(step && step.target === 'cielo');
  }

  function state(o) {
    o = o || {};
    var step = o.step || { kind: o.stepKind };
    var cam = (SA.photo && SA.photo.CAMERA) || CAMERA;
    var none = { keyHint: null, highlightSlot: null };
    if (!needsCamera(step) || o.equipped === cam) return none;
    var slots = Array.isArray(o.slots) ? o.slots : [], slot = null;
    for (var i = 0; i < slots.length; i++) if (slots[i] && slots[i].id === cam) { slot = slots[i].slot; break; }
    return { keyHint: KEY_HINT, highlightSlot: slot };
  }

  function current() {
    var step = null, equipped = null, slots = [];
    try {
      var a = SA.missions && SA.missions.active();
      step = a && a.stepData || null;
      // AS-0476: a clue-round photo step (SA.missionFlow) needs the camera too, so the slot glow outlasts the ~6 s toolHint.
      if (!needsCamera(step) && SA.missionFlow && SA.missionFlow.photoStepActive && SA.missionFlow.photoStepActive()) step = { kind: 'photo' };
      equipped = SA.inventory ? SA.inventory.equipped() : null;
      slots = SA.hotbar ? SA.hotbar.slots() : [];
    } catch (e) { return { keyHint: null, highlightSlot: null }; }
    return state({ step: step, equipped: equipped, slots: slots });
  }

  SA.photoHint = { KEY_HINT: KEY_HINT, needsCamera: needsCamera, state: state, current: current };
})(typeof window !== 'undefined' ? window : globalThis);
