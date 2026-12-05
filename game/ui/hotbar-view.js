/* SA.hotbarView.create(doc) -> { update(), setHidden(bool), element }: icon-only hotbar fixed at the bottom centre.
 * One big (72px) button per SA.hotbar slot: the item icon, a count badge for stacks (> 1) and a bright ring on the
 * equipped slot. Tapping a slot calls SA.hotbar.tapSlot (tap the equipped one again to go back to ✋ la mano:
 * AS-0549 it is always the first slot and selected whenever nothing else is held).
 * AS-0686: habitat slots carry a "⭐N" cost badge; tapping one without enough stars (SA.hotbar.lockedCue) still arms it but wobbles the slot,
 * pulses the prompt's star counter ([data-sa-stars]) and floats a "⭐ N" bubble over the slot for ~1.6 s.
 * update() is cheap (compares SA.hotbar.signature()) and rebuilds only when the inventory changed; call it every frame.
 * A chip in the HUD's transient strip flashes the equipped item's icon and Spanish name ("el cepillo") for ~1.5 s after an
 * equip (SA.hotbar.chipVisible), never on load with the restored item and never while a [data-sa-message] element (toast, part
 * or animal name, feed tray...) is visible. Equipping speaks it via SA.audio.say('item:<id>'); the equipped slot stays ringed.
 * Each button has an aria-label with the Spanish item name; no visible text. No-op without a DOM.
 */
(function (root) {
  'use strict';
  var SA = root.SA;

  var SLOT = 'position:relative;margin:0;padding:0;border-radius:.6em;border:.12em solid #24543a;' +
    'background:rgba(255,248,214,.92);font:700 2.2rem system-ui,sans-serif;line-height:1;cursor:pointer;touch-action:manipulation;' +
    'user-select:none;-webkit-user-select:none;box-shadow:0 .1em .4em rgba(0,0,0,.3);pointer-events:auto;';
  var ON = 'border-color:#ff9f1c;background:#fff;box-shadow:0 0 0 .14em #ff9f1c,0 .1em .5em rgba(0,0,0,.4);transform:translateY(-6px);';
  // AS-0423: the camera slot on a photo step until la cámara is equipped (SA.photoHint): a green glow, pulsing unless reduced motion.
  var HI = 'border-color:#2e9e5b;background:#fff;box-shadow:0 0 0 .14em #2e9e5b,0 0 .9em .2em rgba(46,158,91,.7);';
  var BADGE ='position:absolute;right:2px;bottom:2px;min-width:1.3em;padding:0 .25em;border-radius:1em;background:#24543a;' +
    'color:#fff;font:700 1.25rem system-ui,sans-serif;line-height:1.3;text-align:center;pointer-events:none;';

  var CHIP = 'position:fixed;z-index:4;display:none;align-items:center;justify-content:center;box-sizing:border-box;overflow:hidden;' +
    'gap:.4em;padding:0 .8em;border-radius:1em;background:rgba(255,248,214,.95);border:.1em solid #ff9f1c;color:#24543a;' +
    'font:700 1.6rem system-ui,sans-serif;box-shadow:0 .1em .4em rgba(0,0,0,.3);pointer-events:none;white-space:nowrap;';

  function create(doc) {
    var none = { update: function () {}, setHidden: function () {}, element: null };
    if (!doc || typeof doc.createElement !== 'function' || !doc.body || !SA.hotbar) return none;
    var bar = doc.createElement('div');
    // Rects come from SA.hud: 'hotbar' (the slots shrink to fit narrow screens) and 'hotbarChip' (the name flash).
    bar.style.cssText = 'position:fixed;z-index:4;display:flex;gap:8px;justify-content:center;align-items:flex-end;' +
      'box-sizing:border-box;pointer-events:none;';
    doc.body.appendChild(bar);
    var chip = doc.createElement('div');
    chip.style.cssText = CHIP;
    chip.setAttribute('aria-live', 'polite');
    doc.body.appendChild(chip);
    var chipText = '', shown = null, hidden = false, buttons = [], badges = [], chipId = SA.inventory ? (SA.inventory.equipped() || 'mano') : null;
    var barRect = null, slot = 72;
    function relayout() { if (SA.hudPlace) SA.hudPlace.refresh(); }
    function sizeSlots() {
      var rect = barRect || { width: 9999, height: 72 }, gap = 8, n = Math.max(1, buttons.length);
      slot = SA.hud ? SA.hud.slotSize(rect, n, gap) : Math.max(24, Math.min(rect.height, Math.floor((rect.width - gap * (n - 1)) / n)));   // AS-0252
      // AS-0475: on a narrow phone the slots wrap into two rows; side padding keeps each row at its slot count (5 + 4), centred.
      var rows = SA.hud && SA.hud.hotbarRows ? SA.hud.hotbarRows(rect, n, gap) : 1, per = Math.ceil(n / rows);
      var pad = rows > 1 ? Math.max(0, Math.floor((rect.width - per * slot - gap * (per - 1)) / 2)) : 0;
      bar.style.flexWrap = rows > 1 ? 'wrap' : 'nowrap';
      bar.style.alignContent = 'flex-end';
      bar.style.paddingLeft = bar.style.paddingRight = pad + 'px';
      // AS-0639: bigger icons (55% of the slot, was 40%) and cost / count numbers (30% of the slot, at least 16px) for small touch fingers.
      var badgePx = Math.max(16, Math.round(slot * 0.3));
      buttons.forEach(function (b, i) {
        b.style.width = slot + 'px'; b.style.height = slot + 'px'; b.style.fontSize = Math.round(slot * 0.55) + 'px';
        if (badges[i]) badges[i].style.fontSize = badgePx + 'px';
      });
    }
    if (SA.hudPlace) {
      SA.hudPlace.register('hotbar', bar, { reserve: true, onPlace: function (r) { barRect = r; sizeSlots(); } });
      SA.hudPlace.register('hotbarChip', chip, { onPlace: function (r) {
        if (chipText && SA.textFit) SA.textFit.place(chip, r, { text: chipText, maxFont: r.height * 0.5, padEm: 0.8, borderEm: 0.1, gapEm: 0.4 });   // AS-0401
        else chip.style.fontSize = Math.round(r.height * 0.5) + 'px';
      } });
    }

    // AS-0121: the chip is a ~1.5 s confirmation after an equip (never for the item restored from the save) and it never covers a
    // message: any visible [data-sa-message] element (toast, pickup toast, reach cue, part/animal name, feed tray) hides it.
    var equippedAt = null, chipOn = false;
    function now() { return root.Date.now(); }
    function messageShown() {
      var list = doc.querySelectorAll ? doc.querySelectorAll('[data-sa-message]') : [];
      for (var i = 0; i < list.length; i++) {
        var s = list[i].style;
        if (s.display !== 'none' && s.visibility !== 'hidden') return true;
      }
      return false;
    }
    function refreshChip() {
      var since = equippedAt === null ? null : now() - equippedAt;
      // AS-0712: during a care task the item chip (e.g. the auto-equip of las pinzas) never shows beside the care card: only the slot's own 'hotbar' toast may.
      var slot = SA.careHudSlot && SA.careHudSlot.shared, asked = !slot || slot.shows('hotbar');
      var on = !hidden && !!chipId && asked && SA.hotbar.chipVisible({ sinceEquip: since, messageShown: messageShown() });
      if (on) {
        var left = SA.hotbar.CHIP_MS - since;
        chip.style.opacity = left < 300 ? String(Math.max(0.05, left / 300)) : '1';   // fade out at the end
      }
      if (on === chipOn) return;
      chipOn = on;
      chip.style.display = on ? 'flex' : 'none';
      relayout();
    }

    // Start the chip when the equipped item changes; speak it on equip (not for the item restored from the save).
    function syncChip() {
      var id = SA.inventory ? (SA.inventory.equipped() || 'mano') : null;   // AS-0549: no tool in hand = ✋ la mano
      if (id === chipId) return;
      chipId = id;
      var c = SA.hotbar.nameChip(id);
      if (!c) { equippedAt = null; return; }
      chipText = c.icon + ' ' + c.text;
      if (SA.icons) SA.icons.set(chip, c.icon + ' ' + c.text); else chip.textContent = c.icon + ' ' + c.text;   // AS-0461: the pinzas icon is drawn
      equippedAt = now();
      if (SA.careHudSlot) SA.careHudSlot.shared.offer('hotbar', chipText, SA.hotbar.CHIP_MS);   // AS-0712: inside a care task the slot says whether the chip may show
      if (SA.audio && SA.audio.say) SA.audio.say(c.key);
    }

    function highlightSlot() {
      try {
        var photo = SA.photoHint ? SA.photoHint.current().highlightSlot : null;
        if (photo) return photo;
        var tool = SA.toolHint ? SA.toolHint.current().highlightSlot : null;     // AS-0460: "Usa las pinzas" lights the tool's slot
        if (!tool && SA.needHelp && SA.needHelp.handsSlot) tool = SA.needHelp.handsSlot();   // AS-0541/0549: a tool in hand near a hands task: the ✋ slot (0)
        if (tool || tool === 0) return tool;
        return SA.toolHint ? SA.toolHint.pulseSlot() : null;                     // AS-0251: ~2 s pulse on the needed tool after a wrong tool
      } catch (e) { return null; }
    }
    function reduced() {
      try { return typeof root.matchMedia === 'function' && !!root.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; }
    }

    // AS-0686: tapping a habitat slot with too few stars. Wobble the slot, pulse the star counter ([data-sa-stars], the prompt's) and float a
    // "⭐ 2" bubble over the slot for ~1.6 s. Gentle (a short shake, no sound, no loss); reduced motion keeps only the bubble. No-op without animate().
    var cueEl = null, cueTimer = null;
    function showLocked(btn, cue) {
      if (!btn || !cue) return;
      var calm = reduced();
      if (!calm && typeof btn.animate === 'function') {
        try { btn.animate([{ transform: 'translateY(-6px) rotate(0)' }, { transform: 'translateY(-6px) rotate(-12deg)' }, { transform: 'translateY(-6px) rotate(10deg)' },
          { transform: 'translateY(-6px) rotate(-6deg)' }, { transform: 'translateY(-6px) rotate(0)' }], { duration: 450, easing: 'ease-in-out' }); } catch (e) { /* static */ }
      }
      var counter = doc.querySelector ? doc.querySelector('[data-sa-stars]') : null;
      if (counter && !calm && typeof counter.animate === 'function') {
        try { counter.animate([{ transform: 'scale(1)', background: '#fff8d6' }, { transform: 'scale(1.35)', background: '#ffd84d' }, { transform: 'scale(1)', background: '#fff8d6' }],
          { duration: 700, iterations: 2, easing: 'ease-in-out' }); } catch (e) { /* static */ }
      }
      if (!cueEl) {
        cueEl = doc.createElement('div');
        cueEl.style.cssText = 'position:fixed;z-index:5;box-sizing:border-box;padding:.1em .5em;border-radius:1em;background:#fff;border:.08em solid #ff9f1c;' +
          'color:#24543a;font:700 2rem system-ui,sans-serif;white-space:nowrap;box-shadow:0 .1em .4em rgba(0,0,0,.3);pointer-events:none;transform:translateX(-50%);';
        cueEl.setAttribute('aria-live', 'polite');
        doc.body.appendChild(cueEl);
      }
      var r = typeof btn.getBoundingClientRect === 'function' ? btn.getBoundingClientRect() : null;
      cueEl.textContent = cue.text;
      cueEl.style.fontSize = Math.max(18, Math.round(slot * 0.45)) + 'px';
      if (r) { cueEl.style.left = Math.round(r.left + r.width / 2) + 'px'; cueEl.style.top = Math.max(4, Math.round(r.top - slot * 0.75)) + 'px'; }
      cueEl.style.display = 'block';
      if (typeof root.setTimeout !== 'function') return;
      if (cueTimer) root.clearTimeout(cueTimer);
      cueTimer = root.setTimeout(function () { cueEl.style.display = 'none'; cueTimer = null; }, 1600);
    }

    function build() {
      buttons.forEach(function (old) { bar.removeChild(old); });
      buttons = [];
      badges = [];
      var hi = highlightSlot();
      var handsHi = SA.needHelp && SA.needHelp.handsSlot ? SA.needHelp.handsSlot() : null;   // AS-0541: the HELD tool's slot may pulse too
      SA.hotbar.slots().forEach(function (s) {
        var b = doc.createElement('button');
        b.type = 'button';
        var lit = hi === s.slot && (!s.equipped || handsHi === s.slot);
        b.style.cssText = SLOT + (s.equipped ? ON : lit ? HI : '');
        if (lit && !reduced() && typeof b.animate === 'function') {
          try { b.animate([{ transform: 'translateY(0) scale(1)' }, { transform: 'translateY(-6px) scale(1.08)' }, { transform: 'translateY(0) scale(1)' }], { duration: 1200, iterations: Infinity, easing: 'ease-in-out' }); } catch (e) { /* static glow */ }
        }
        if (lit) b.setAttribute('data-sa-highlight', '1');
        if (SA.icons) SA.icons.set(b, s.icon); else b.textContent = s.icon;
        b.setAttribute('aria-label', SA.data.get('items', s.id).name.es);
        b.setAttribute('aria-pressed', s.equipped ? 'true' : 'false');
        // A stack shows its count; a habitat item (AS-0448) shows its star cost as a small number: just a digit, no words.
        // AS-0486: an always-on item at count 0 (la fresa) stays on the bar dimmed, with "0".
        var empty = s.count === 0;
        if (empty) { b.style.opacity = '0.45'; b.setAttribute('data-sa-empty', '1'); }
        // AS-0451: a habitat item the player cannot afford yet is dimmed (icon only; a tap still arms it and the ghost reaction explains).
        if (s.affordable === false) { b.style.opacity = '0.45'; b.setAttribute('data-sa-unaffordable', '1'); }
        // AS-0488: the mission slot shows how many of the step's items are gathered (s.progress), digits only.
        // AS-0686: a habitat slot's badge is "⭐ cost" (a star plus the number), so a child sees stars are what it takes.
        var tag = typeof s.cost === 'number' ? '⭐' + s.cost : typeof s.progress === 'number' ? String(s.progress) : (s.count > 1 || empty ? String(s.count) : '');
        if (tag) {
          var badge = doc.createElement('span');
          badge.style.cssText = BADGE;
          badges[buttons.length] = badge;
          badge.textContent = tag;
          b.appendChild(badge);
        }
        var index = buttons.length;
        b.addEventListener('pointerdown', function (e) {
          e.preventDefault(); e.stopPropagation();
          var cue = SA.hotbar.lockedCue ? SA.hotbar.lockedCue(s.id) : null;   // AS-0686: no stars yet: wobble, pulse the counter, show ⭐ cost
          SA.hotbar.tapSlot(s.slot); update();
          if (cue) showLocked(buttons[index], cue);
        });
        b.addEventListener('contextmenu', function (e) { e.preventDefault(); });
        bar.appendChild(b);
        buttons.push(b);
      });
      sizeSlots();
    }

    function update() {
      syncChip();
      refreshChip();
      var sig = SA.hotbar.signature() + '#' + highlightSlot();
      if (sig === shown) return;
      shown = sig;
      build();
    }

    update();
    return {
      update: update,
      setHidden: function (h) {
        hidden = !!h;
        bar.style.display = hidden ? 'none' : 'flex';
        refreshChip();
        relayout();
      },
      element: bar
    };
  }

  SA.hotbarView = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
