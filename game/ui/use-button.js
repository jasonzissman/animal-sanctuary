/* SA.useButton.create(doc, picking, win, spaceUse) -> { update(), element }: the big icon-only "use" button for touch players.
 * With spaceUse (AS-0261) it follows SA.spaceUse.target(): it appears for a body part, tree, pickup or board / door / npc, and pressing
 * it calls spaceUse.use(), exactly what E / Enter does. Without spaceUse it falls back to picking.target() / picking.useTarget().
 * AS-0452: while a habitat hotbar item is armed (spaceUse.canBuild()) it also shows with no target; pressing it places / removes via use().
 * It shows the equipped item's icon for a body part (🤚 with empty hands) and 🤚 for anything else (no tool to show).
 * It sits just left of the orbit pad (both rects come from SA.hud, bottomRight zone) so it never covers those buttons.
 * Mouse-only players never see it (E / Enter and clicking cover them); it shows after the first touch or on a coarse pointer.
 * Call update() every frame. No text beyond the aria-label. No-op without a DOM.
 */
(function (root) {
  'use strict';
  var SA = root.SA;

  var EMPTY = { icon: '🤚', label: 'Usar' };

  function iconFor(itemId) {
    var it = itemId && SA.data && SA.data.get ? SA.data.get('items', itemId) : null;
    return it ? it.icon : EMPTY.icon;
  }

  /** Pure visibility rule (AS-0452): the button can act when the use dispatcher has a target OR a habitat item is armed and can build. */
  function canAct(target, building) { return !!target || !!building; }

  function create(doc, picking, win, spaceUse) {
    var none = { update: function () {}, element: null };
    if (!doc || typeof doc.createElement !== 'function' || !doc.body || !picking || !picking.target) return none;
    var touch = SA.touch ? SA.touch.get(win) : null;   // shared: coarse pointer, or the first touch / pen pointerdown
    var useSrc = spaceUse && typeof spaceUse.target === 'function' && typeof spaceUse.use === 'function' ? spaceUse : null;
    function building() { return !!(useSrc && typeof useSrc.canBuild === 'function' && useSrc.canBuild()); }
    function current() { return useSrc ? useSrc.target() : picking.target(); }
    var shown = null, icon = null;
    var b = doc.createElement('button');
    b.type = 'button';
    b.setAttribute('aria-label', EMPTY.label);
    b.style.cssText = 'position:fixed;z-index:4;display:none;margin:0;padding:0;' +   // rect from SA.hud ('use')
      'border-radius:50%;border:.12em solid #24543a;background:rgba(255,236,150,.95);font:700 2.6rem system-ui,sans-serif;' +
      'cursor:pointer;touch-action:none;user-select:none;-webkit-user-select:none;box-shadow:0 .1em .4em rgba(0,0,0,.35);pointer-events:auto;';
    b.addEventListener('pointerdown', function (e) { e.preventDefault(); e.stopPropagation(); if (useSrc) useSrc.use(); else picking.useTarget(); });
    b.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    doc.body.appendChild(b);
    if (SA.hudPlace) SA.hudPlace.register('use', b, { reserve: true, onPlace: function (r) { b.style.fontSize = Math.round(r.height * 0.31) + 'px'; } });

    function update() {
      var tgt = touch ? current() : null;
      var want = !!touch && SA.touch.visible(touch.is(), canAct(tgt, touch ? building() : false));   // touch only, and only while it can act
      if (want !== shown) { shown = want; b.style.display = want ? 'block' : 'none'; if (SA.hudPlace) SA.hudPlace.refresh(); }
      if (!want) return;
      var partish = !useSrc || building() || (tgt && tgt.kind === 'part');   // armed habitat item: show its icon
      var ic = iconFor(partish && SA.inventory && SA.inventory.equipped ? SA.inventory.equipped() : null);
      if (ic !== icon) { icon = ic; if (SA.icons) SA.icons.set(b, ic); else b.textContent = ic; }
    }
    return { update: update, element: b };
  }

  SA.useButton = { create: create, iconFor: iconFor, canAct: canAct, EMPTY: EMPTY };
})(typeof window !== 'undefined' ? window : globalThis);
