/* SA.render.createNeedHelpBubble(THREE, { scene, animals, doc? }) -> { update(dt, player, needs), count(), group }
 * The small bubble over the animal you face that has a need: what is wrong and how to help (AS-0540, slice 1 of AS-0529). Only
 * game/render/* touches THREE; WHICH animal and WHICH lines is SA.needHelp (pure).
 *
 *   bubble.update(dt, player, needs)   once per frame. player = { x, z, heading } (rig.getPlayer()); needs = SA.encounterFlow.needs()
 *                                      ([{ animalId, instanceId, icon, need }]). Fades in for the faced animal in reach, and fades out
 *                                      when it is out of reach, not faced, or its need is met (it is gone from `needs`).
 *
 * AS-0542: a multi-tap task (SA.needHelp.progress) adds a third row of big dots (one per tap, filled as you succeed, the newest pops), and
 * after a good tap the cheer ("¡Bien! ¡Otra vez!" / "¡Casi!") replaces the help line.
 * Two rows, icons first: [need icon] "Tiene miedo" / [help icon] "Acaríciale la barriga". With the English toggle on, a small English line
 * sits under each row. Each row's font shrinks until it fits its box (measureText), so text never spills (AS-0401). One canvas texture
 * per distinct bubble, made once and reused; one pooled sprite; no raycast, so it never blocks picking. Without a canvas it does nothing.
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  SA.render = SA.render || {};

  var W = 384, ROW = 72, SMALL = 32, PAD = 14, ICON = 44, MAX_FONT = 34, MIN_FONT = 16, WORLD_W = 2.6, LIFT = 1.3, FADE_IN = 6, FADE_OUT = 4, PULSE_HALF = 0.3, POP_TIME = 0.35;

  function heightOf(group) {
    var h = 0;
    (group.children || []).forEach(function (m) {
      if (!m || !m.position || !m.scale || (m.userData && m.userData.pick)) return;
      h = Math.max(h, m.position.y + m.scale.y / 2);
    });
    return Math.max(0.6, Math.min(h, 5));
  }

  function englishOn() { try { return !!(SA.settings && SA.settings.get().english); } catch (e) { return false; } }

  SA.render.createNeedHelpBubble = function (THREE, opts) {
    var doc = opts.doc || (typeof root.document !== 'undefined' ? root.document : null);
    var group = new THREE.Group();
    group.name = 'needHelpBubble';
    opts.scene.add(group);
    var picker = SA.needHelp ? SA.needHelp.create() : null;
    var textures = {}, sprite = null, spriteKey = null, alpha = 0, shown = 0, lastShown = null, clock = 0, lastFilled = 0, popLeft = 0;

    // big = the icon drawn ~25% larger (AS-0541: the ✋ pulses by swapping the normal and the big texture while a tool is in hand)
    function drawRow(ctx, y, row, english, big) {
      var textW = W - PAD * 2 - ICON - 18, font = MAX_FONT, isz = big ? ICON * 1.25 : ICON;
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.font = '700 ' + font + 'px system-ui, sans-serif';
      while (font > MIN_FONT && ctx.measureText && ctx.measureText(row.es).width > textW) { font -= 2; ctx.font = '700 ' + font + 'px system-ui, sans-serif'; }
      var cy = y + ROW / 2 - (english && row.en ? 9 : 0);
      if (!(SA.icons && SA.icons.draw(ctx, row.icon, PAD + ICON / 2, cy, isz))) {
        ctx.font = isz - 8 + 'px sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#000'; ctx.fillText(row.icon, PAD + ICON / 2, cy + 2);
        ctx.textAlign = 'left';
      }
      ctx.font = '700 ' + font + 'px system-ui, sans-serif';
      ctx.fillStyle = '#24543a'; ctx.fillText(row.es, PAD + ICON + 10, cy + 2, textW);
      if (english && row.en) { ctx.font = '600 ' + SMALL * 0.7 + 'px system-ui, sans-serif'; ctx.fillStyle = '#5a7a68'; ctx.fillText(row.en, PAD + ICON + 10, cy + 29, textW); }
    }

    // AS-0542: a row of big dots, one per tap needed, filled as the kid succeeds (no numbers). `pop` draws the newest dot a bit bigger.
    function drawDots(ctx, y, st, pop) {
      var n = st.total, r = Math.min(17, (W - PAD * 2) / (n * 2.6)), gap = r * 2.6, x0 = W / 2 - (n - 1) * gap / 2, cy = y + ROW / 2;
      for (var i = 0; i < n; i++) {
        var on = i < st.filled, rr = on && pop && i === st.filled - 1 ? r * 1.3 : r;
        ctx.beginPath(); ctx.arc(x0 + i * gap, cy, rr, 0, Math.PI * 2);
        ctx.fillStyle = on ? '#3fae6b' : '#e3ece6'; ctx.fill();
        ctx.lineWidth = 3; ctx.strokeStyle = on ? '#24543a' : '#9db3a5'; ctx.stroke();
      }
    }

    function textureFor(lines, english, big, prog, pop) {
      var cheer = prog && prog.cheer, dots = prog && prog.total > 1;
      var id = lines.why.key + '|' + lines.how.key + '|' + english + (big ? '|big' : '') +
        (dots ? '|d' + prog.filled + '/' + prog.total + (cheer ? cheer.key : '') + (pop ? 'p' : '') : '');
      if (textures[id] !== undefined) return textures[id];
      var tex = null, h = ROW * (dots ? 3 : 2) + 8;
      try {
        var canvas = doc && doc.createElement('canvas');
        var ctx = canvas && canvas.getContext && canvas.getContext('2d');
        if (ctx) {
          canvas.width = W; canvas.height = h;
          ctx.clearRect(0, 0, W, h);
          ctx.fillStyle = 'rgba(255,255,255,0.92)';
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(2, 2, W - 4, h - 4, 26); else ctx.rect(2, 2, W - 4, h - 4);
          ctx.fill();
          drawRow(ctx, 4, lines.why, english);
          // after a good tap the cheer replaces the help line (never repeated after a success)
          drawRow(ctx, 4 + ROW, cheer ? { icon: '✨', es: cheer.es, en: cheer.en } : lines.how, english, big);
          if (dots) drawDots(ctx, 4 + ROW * 2, prog, pop);
          tex = new THREE.CanvasTexture(canvas);
        }
      } catch (e) { tex = null; }
      textures[id] = tex;
      return tex;
    }

    function ensureSprite(tex, h) {
      if (!sprite) {
        sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false, fog: false }));
        sprite.raycast = function () {};
        sprite.name = 'needHelpBubble';
        sprite.renderOrder = 5;
        group.add(sprite);
      } else if (sprite.material.map !== tex) { sprite.material.map = tex; sprite.material.needsUpdate = true; }
      sprite.scale.set(WORLD_W, WORLD_W * h / W, 1);
    }

    var hooked = null, cardOn = true;
    function update(dt, player, needs) {
      var d = dt > 0 ? dt : 0, hit = null, g = null;
      if (picker && player && opts.animals) {
        var list = [];
        (needs || []).forEach(function (n) {
          if (!n || !n.need) return;
          var key = typeof n.instanceId === 'string' ? n.instanceId : n.animalId;
          var gg = SA.render.instances.get(opts.animals, key);
          if (!gg || !gg.visible) return;
          list.push({ animalId: n.animalId, instanceId: key, x: gg.position.x, z: gg.position.z, need: n.need, group: gg });
        });
        hit = picker.update({ player: player, needs: list });
        if (hit) g = list.filter(function (n) { return n.instanceId === hit.instanceId; })[0].group;
      } else if (picker) picker.reset();
      // AS-0710/AS-0711: during a care task the merged HUD card (SA.careCard: icon + line + part word + progress bar) says everything this bubble
      // did, so the bubble over the animal steps aside for the whole task (only the in-world part marker stays near the animal).
      // The answer is cached and refreshed on the slot's onChange (no per-frame filtering).
      var slot = SA.careHudSlot && SA.careHudSlot.shared;
      if (slot && hooked !== slot) { hooked = slot; cardOn = !slot.active(); slot.onChange(function () { cardOn = !slot.active(); }); }
      if (hit && slot && !cardOn) hit = null;
      // AS-0541: a hands task (✋ "Acaríciale la barriga") with a tool in hand: the ✋ pulses and the hotbar lights that slot.
      var hh = hit && hit.lines.hands && SA.needHelp ? SA.needHelp.handsHint(hit.needId) : null;
      if (SA.needHelp && SA.needHelp.setFocus) SA.needHelp.setFocus(hh && hh.holding ? hit.needId : null);
      clock += d;
      popLeft = Math.max(0, popLeft - d);
      if (!hit) lastFilled = 0;
      if (hit) {
        var pr = SA.needHelp && SA.needHelp.progress ? SA.needHelp.progress.state() : null;
        if (pr && pr.animalId !== hit.animalId) pr = null;
        var filled = pr ? pr.filled : 0;
        if (filled !== lastFilled) { if (filled > lastFilled) popLeft = POP_TIME; lastFilled = filled; }      // a dot just filled: a small pop
        var tex = textureFor(hit.lines, englishOn(), !!(hh && hh.pulseIcon) && Math.floor(clock / PULSE_HALF) % 2 === 1, pr, popLeft > 0);
        if (tex) {
          lastShown = { lines: hit.lines, g: g, h: heightOf(g), tex: tex, english: englishOn(), th: ROW * (pr && pr.total > 1 ? 3 : 2) + 8 };
          alpha = Math.min(1, alpha + d * FADE_IN);
        } else hit = null;
      }
      if (!hit) alpha = Math.max(0, alpha - d * FADE_OUT);
      shown = hit ? 1 : 0;
      if (lastShown && alpha > 0) {
        ensureSprite(lastShown.tex, lastShown.th);
        sprite.visible = true;
        sprite.material.opacity = alpha;
        sprite.position.set(lastShown.g.position.x, lastShown.g.position.y + lastShown.h + LIFT, lastShown.g.position.z);
      } else if (sprite) sprite.visible = false;
    }

    return { update: update, count: function () { return shown; }, group: group };
  };
})(typeof window !== 'undefined' ? window : globalThis);
