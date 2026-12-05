/* SA.hud: the one pure layout of the screen (no THREE, no DOM; loadable in node:vm).
 *
 *   SA.hud.layout({ width, height }, visibleIds?) -> { id: { left, top, width, height } }   (CSS px, integers)
 *       A rect for EVERY id in SA.hud.IDS. visibleIds (default: all) says which elements are on screen right now: those are
 *       packed into their zone and never overlap each other and stay fully on-screen. A hidden id gets the rect it would
 *       have if everything were visible (its reserved slot), so showing it later needs no re-layout of the others.
 *   SA.hud.mode(size) -> 'regular' | 'compact'     (compact below COMPACT_BELOW px wide (phones) or 560 px high (landscape small tablets); smaller element sizes)
 *   SA.hud.SIZES / SA.hud.ZONES: the data tables (element sizes per mode, and which ids live in which zone).
 *
 * Zones (stacking rules):
 *   topLeft       the mission prompt (a small pill: <= 6% of the height, <= 45% of the width), then the star badge below it            (stack down)
 *   topRight      the snapshot card only (no 🎒 menu, ⚙️ settings, 🔊 mute, 🏡 or 📖 buttons: AS-0438)   (right-aligned)
 *   transient     toast, pickupsToast, hotbarChip, pickingChip, reachCue, bedHint (AS-0381)      (stack down in the strip left of the right column,
 *                 under the star badge; each shows only while it has a message, so nothing is ever pushed off-screen)
 *   bottomCenter  the hotbar at the very bottom, the feed tray above it       (stack up, centred)
 *   bottomLeft    the joystick                                                (stack up, above the tray if it reaches it)
 *   bottomRight   orbit pad (2x2), and left of it use / jump / climb          (stack up, above the tray if it reaches it)
 *   step          stepCentre (medium, above the screen middle) and stepTop (small, top centre): the ONE mission step pill, first centred,
 *                 then settled at the top (SA.missionStepStage). stepTop replaces the free-roam prompt, so it may share its space; always reserved.
 *                 On a phone (< COMPACT_BELOW wide) stepTop spans the whole top row left of the snapshot and the star badge sits below it (AS-0424)
 *   floating      hintArrow and clickFx follow the camera / pointer; their rect is a free parking spot (nothing overlaps it)
 * Side columns always reserve the feed tray's slot, so touch buttons never jump when feeding starts.
 */
(function (root) {
  'use strict';
  var SA = root.SA = root.SA || {};

  var COMPACT_BELOW = 560;

  // [width, height] per element and mode; width 0 = flexible (filled by the zone). Element sizes live only here.
  var SIZES = {
    regular: {
      prompt: [0, 0], stepTop: [0, 0], stepCentre: [0, 0], careCard: [0, 0], stars: [110, 52],
      snapshot: [130, 130], toast: [360, 56], pickupsToast: [300, 52], hotbarChip: [260, 44], pickingChip: [380, 64],
      reachCue: [300, 52], bedHint: [300, 52], hotbar: [792, 72], feedTray: [535, 152], joystick: [136, 136], orbitPad: [120, 120],
      use: [84, 84], jump: [84, 84], climb: [72, 72], hintArrow: [72, 72], clickFx: [64, 64],
    },
    compact: {
      prompt: [0, 0], stepTop: [0, 0], stepCentre: [0, 0], careCard: [0, 0], stars: [90, 40],
      snapshot: [84, 100], toast: [360, 36], pickupsToast: [300, 32], hotbarChip: [260, 28], pickingChip: [380, 36],
      reachCue: [300, 32], bedHint: [300, 32], hotbar: [792, 48], feedTray: [535, 100], joystick: [88, 88], orbitPad: [96, 96],
      use: [52, 52], jump: [52, 52], climb: [44, 44], hintArrow: [48, 48], clickFx: [44, 44],
    },
  };
  // The mission prompt is a small pill, sized from the viewport (never a banner): at most PILL.height of the screen height and
  // PILL.width of its width (the width is also capped in px on big screens). Its SIZES entry is only a placeholder.
  // AS-0621: never below minHeight px (a readable, tappable pill on a short landscape phone, where 6% of 375 px is only 22 px).
  var PILL = { height: 0.06, width: 0.45, maxWidth: 480, minHeight: 32 };
  function pill(W, H) { return [Math.min(Math.floor(W * PILL.width), PILL.maxWidth), Math.max(Math.floor(H * PILL.height), PILL.minHeight)]; }
  // AS-0711: the merged care card (SA.careCard) is the pill's width and 1.5x its height (a line + a row for the part word / progress bar).
  function cardH(W, H) { return Math.round(pill(W, H)[1] * 1.5); }
  var HOTBAR_SLOTS = 10, HOTBAR_MIN = 48, HOTBAR_GAP = 8;   // AS-0639: 48 (was 44)   // the hotbar's most slots, smallest tap target (px) and its gap (px)
  var STRIP_MIN = 180;   // narrowest a transient text box may be squeezed beside the touch buttons (AS-0475)
  var GAP = { regular: 8, compact: 6 };
  var MARGIN = 12;
  var SNAPSHOT_MIN_H = 64;   // shortest the snapshot card may be squeezed above the orbit pad (AS-0583)

  var ZONES = {
    topLeft: ['prompt', 'stars'],
    topRight: ['snapshot'],
    transient: ['toast', 'pickupsToast', 'hotbarChip', 'pickingChip', 'reachCue', 'bedHint'],
    bottomCenter: ['hotbar', 'feedTray'],
    bottomLeft: ['joystick'],
    bottomRight: ['orbitPad', 'use', 'jump', 'climb'],
    step: ['stepTop', 'stepCentre', 'careCard'],
    floating: ['hintArrow', 'clickFx'],
  };
  var IDS = [];
  Object.keys(ZONES).forEach(function (z) { IDS = IDS.concat(ZONES[z]); });

  // AS-0252: compact also for short screens (a landscape small iPad / Chromebook, < COMPACT_SHORT px high): the regular controls
  // plus the feed tray's reserved slot would stack off the top of the screen.
  var COMPACT_SHORT = 560;
  function mode(size) { return size.width < COMPACT_BELOW || (size.height != null && size.height < COMPACT_SHORT) ? 'compact' : 'regular'; }
  function rect(l, t, w, h) { return { left: Math.round(l), top: Math.round(t), width: Math.round(w), height: Math.round(h) }; }
  function hit(a, b) { return a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height; }
  function inside(r, W, H) { return r.left >= 0 && r.top >= 0 && r.left + r.width <= W && r.top + r.height <= H; }

  // All of `ids` present in the `on` set, in zone order.
  function pick(zone, on) { return ZONES[zone].filter(function (id) { return on[id]; }); }

  function compute(size, on) {
    var W = size.width, H = size.height, m = mode(size), S = SIZES[m], G = GAP[m], M = MARGIN, out = {};
    function dim(id) { return id === 'prompt' ? pill(W, H) : S[id]; }

    // topRight column (right-aligned): only the snapshot card (the 🎒 menu and its buttons were removed, AS-0438).
    var y = M;
    if (on.snapshot) { var sd = dim('snapshot'); out.snapshot = rect(W - M - sd[0], y, sd[0], sd[1]); }
    var rightLimit = W - M - (on.snapshot ? dim('snapshot')[0] : 0) - M;   // content left of the right column ends here

    // topLeft: the prompt is a small pill, the star badge sits under it.
    // AS-0424: on a phone the step pill takes the whole top row, so the star badge always sits below it (even with no prompt).
    var phone = W < COMPACT_BELOW, ly = M;
    pick('topLeft', on).forEach(function (id) {
      var d = dim(id);
      if (id === 'stars' && phone) ly = Math.max(ly, M + cardH(W, H) + G);
      out[id] = rect(M, ly, d[0], d[1]);
      ly += d[1] + G;
    });

    // bottomCenter: hotbar at the bottom, feed tray above it.
    var hb = dim('hotbar'), hw = Math.min(hb[0], W - 2 * M);
    // AS-0475: too narrow for one row of HOTBAR_SLOTS slots of at least HOTBAR_MIN px (under ~484 px wide): two rows, so slots stay big targets.
    if (hw < HOTBAR_SLOTS * HOTBAR_MIN + (HOTBAR_SLOTS - 1) * HOTBAR_GAP) hb = [hb[0], 2 * hb[1] + HOTBAR_GAP];
    var hotbarTop = H - M - hb[1];
    if (on.hotbar) out.hotbar = rect((W - hw) / 2, hotbarTop, hw, hb[1]);
    var ft = dim('feedTray'), fw = Math.min(ft[0], W - 2 * M);
    var tray = rect((W - fw) / 2, hotbarTop - G - ft[1], fw, ft[1]);   // always reserved, shown or not
    if (on.feedTray) out.feedTray = tray;

    // side columns stack up from just above the hotbar, or above the tray's reserved slot when they would reach it.
    function baseFor(left, width) {
      var probe = rect(left, 0, width, H);
      return hit(probe, tray) ? tray.top - G : hotbarTop - G;
    }
    var js = dim('joystick');
    var jl = M + 4, jb = baseFor(jl, js[0]), joySlot = rect(jl, jb - js[1], js[0], js[1]);   // reserved slot, shown or not
    if (on.joystick) out.joystick = joySlot;
    var op = dim('orbitPad'), colB = pick('bottomRight', on).filter(function (id) { return id !== 'orbitPad'; });
    var bw = colB.length ? Math.max.apply(null, colB.map(function (id) { return dim(id)[0]; })) : 0;
    var rb = baseFor(W - M - op[0] - G - bw, op[0] + G + bw);
    if (on.orbitPad) out.orbitPad = rect(W - M - op[0], rb - op[1], op[0], op[1]);
    // AS-0583: on a short landscape phone (667x375) the pad's slot reaches up under the snapshot card: shorten the card (never below
    // SNAPSHOT_MIN_H) so it ends one gap above the pad. Both are reserved slots, so this holds whether or not either is showing.
    var padSlot = rect(W - M - op[0], rb - op[1], op[0], op[1]);
    if (out.snapshot && hit(out.snapshot, padSlot)) {
      out.snapshot.height = Math.max(SNAPSHOT_MIN_H, padSlot.top - G - out.snapshot.top);
    }
    var by = rb;
    colB.forEach(function (id) {
      var d = dim(id);
      by -= d[1];
      out[id] = rect(W - M - op[0] - G - d[0], by, d[0], d[1]);
      by -= G;
    });
    // use sits lowest, then jump, then climb (zone order: use, jump, climb)

    // transient strip under the star badge, centred in the space left of the right column.
    // (never higher than the bottom of the step pill, which sits at the top centre when the prompt is hidden)
    // AS-0475: the touch-button column can reach up beside the strip (a narrow phone's two-row hotbar lifts it; AS-0610: so does a short
    // landscape phone): any strip element that reaches down to the column stops short of it (left of the buttons).
    var colLeft = W - M - op[0] - G - bw - G, colTop = by;   // by is now one gap above the column's top button
    // (below STRIP_MIN px the text would not fit, as on a 320 px phone: the strip keeps its width; chips ignore pointer events)
    var tw = Math.max(0, rightLimit - M), ty = Math.max(ly, M + cardH(W, H) + G), twNarrow = Math.max(0, Math.min(rightLimit, colLeft) - M);
    // AS-0610: on a short landscape phone (667x375, 812x375) the single stack of chips runs down into the feed tray's slot. When it
    // would, the chips wrap into two columns above the tray (left of the touch buttons, right of the joystick when they meet it).
    var chips = pick('transient', on), wrapped = null;
    if (chips.length) {
      var stackEnd = ty - G;
      chips.forEach(function (id) { stackEnd += dim(id)[1] + G; });
      var xl = M, xr = M + tw, trayTop = tray.top;
      if (joySlot.top < trayTop && joySlot.top + joySlot.height > ty) xl = Math.max(xl, joySlot.left + joySlot.width + G);
      if (bw && colTop < trayTop) xr = Math.min(xr, colLeft);
      var colW = Math.floor((xr - xl - G) / 2);
      if (stackEnd > trayTop && hit(rect(xl, ty, xr - xl, stackEnd - ty), tray) && colW >= STRIP_MIN) {
        wrapped = {}; var cy = ty, cx = xl;
        chips.forEach(function (id) {
          var d = dim(id);
          if (cx === xl && cy > ty && cy + d[1] > trayTop) { cx = xl + colW + G; cy = ty; }
          var w = Math.min(d[0], colW);
          wrapped[id] = rect(cx + (colW - w) / 2, cy, w, d[1]);
          cy += d[1] + G;
        });
      }
    }
    chips.forEach(function (id) {
      if (wrapped) { out[id] = wrapped[id]; return; }
      var d = dim(id), cap = bw && ty + d[1] > colTop && twNarrow >= STRIP_MIN ? twNarrow : tw, w = Math.min(d[0], cap);
      var cl = M + (cap - w) / 2;
      // AS-0584: a chip whose row reaches the joystick's slot (a short landscape phone, 667x375) starts one gap right of it
      // and shrinks to stay inside the strip, instead of sitting on top of the joystick.
      // (only when the chip keeps STRIP_MIN px for its text; a very narrow phone keeps its old placement)
      if (hit(rect(cl, ty, w, d[1]), joySlot)) {
        var sl = joySlot.left + joySlot.width + G, sw = Math.min(w, M + cap - sl);
        if (sw >= Math.min(w, STRIP_MIN)) { cl = sl; w = sw; }
      }
      out[id] = rect(cl, ty, w, d[1]);
      ty += d[1] + G;
    });

    // Mission step prompt (AS-0422, SA.missionStepStage): ONE pill that is shown centred (medium) and then settles at the top centre
    // (small). Both rects are always reserved. stepTop is centred between the star badge and the right column (never overlaps
    // them) and takes the place of the free-roam prompt, so the two are never on screen together. stepCentre sits above the middle
    // of the screen (the kid stands there) and is pointer-events: none; it appears only for a moment, so it may cover transients.
    var pl = pill(W, H), leftEdge = M + dim('stars')[0] + M;
    var half = Math.max(0, Math.min(W / 2 - leftEdge, rightLimit - W / 2));
    var tw2 = Math.max(Math.min(pl[0], Math.floor(2 * half)), 1);
    // AS-0424: on a phone (< COMPACT_BELOW px wide) the centred pill would be only ~140 px wide: it takes the whole top row left of the
    // right column instead (about 255 px at 375 px wide), with the star badge pushed below it (see ly above).
    out.stepTop = phone ? rect(M, M, Math.max(rightLimit - M, 1), pl[1]) : rect(W / 2 - tw2 / 2, M, tw2, pl[1]);
    var cw2 = Math.min(Math.floor(W * 0.8), 640);
    var ch2 = Math.max(2 * pl[1], Math.round(H * 0.13)), cy2 = H * 0.3;
    if (W - 2 * M < HOTBAR_SLOTS * HOTBAR_MIN + (HOTBAR_SLOTS - 1) * HOTBAR_GAP) {   // AS-0475: the two-row hotbar lifts the touch buttons: stay above them
      ['use', 'jump', 'climb'].forEach(function (id) { if (out[id]) cy2 = Math.min(cy2, out[id].top - G - ch2); });
    }
    // AS-0621: on a short landscape phone (667x375) the joystick / touch buttons reach up beside the centred pill: it narrows
    // (still centred) to stay one gap clear of every control on its rows.
    [joySlot, padSlot, out.use, out.jump, out.climb, out.snapshot, out.stars].forEach(function (o) {
      if (!o || o.top >= cy2 + ch2 || o.top + o.height <= cy2) return;
      var edge = o.left + o.width <= W / 2 ? W / 2 - (o.left + o.width) - G : o.left - W / 2 - G;
      if (o.left < W / 2 && o.left + o.width > W / 2) return;   // straddles the centre line: nothing sensible to do
      cw2 = Math.max(1, Math.min(cw2, Math.floor(2 * edge)));
    });
    out.stepCentre = rect((W - cw2) / 2, cy2, cw2, ch2);
    // AS-0711: the care card sits where stepTop does (top centre; on a phone the whole top row beside the snapshot), 1.5 pills tall.
    out.careCard = phone ? rect(M, M, Math.max(rightLimit - M, 1), cardH(W, H)) : rect(W / 2 - tw2 / 2, M, tw2, cardH(W, H));

    // floating elements: park each at the free spot nearest the screen centre.
    var placed = Object.keys(out).filter(function (k) { return k !== 'stepCentre'; }).map(function (k) { return out[k]; });
    pick('floating', on).forEach(function (id) {
      var d = dim(id), best = null, bestD = Infinity, cx = W / 2, cy = H / 2;
      for (var yy = M; yy + d[1] <= H - M; yy += 8) {
        for (var xx = M; xx + d[0] <= W - M; xx += 8) {
          var dist = Math.pow(xx + d[0] / 2 - cx, 2) + Math.pow(yy + d[1] / 2 - cy, 2);
          if (dist >= bestD) continue;
          var r = rect(xx, yy, d[0], d[1]);
          if (placed.some(function (p) { return hit(p, r); })) continue;
          best = r; bestD = dist;
        }
      }
      out[id] = best || rect(cx - d[0] / 2, cy - d[1] / 2, d[0], d[1]);
      placed.push(out[id]);
    });
    return out;
  }

  function layout(size, visibleIds) {
    var all = {}, on = {};
    IDS.forEach(function (id) { all[id] = true; });
    if (Array.isArray(visibleIds)) visibleIds.forEach(function (id) { on[id] = true; }); else on = all;
    var full = compute(size, all), vis = compute(size, on), res = {};
    IDS.forEach(function (id) { res[id] = on[id] ? vis[id] : full[id]; });
    // AS-0703: during a care task the task card, step pill, toast and part pill steer clear of the animal's on-screen bounds
    return SA.hudAvoid ? SA.hudAvoid.apply(res, size, Array.isArray(visibleIds) ? visibleIds : null) : res;
  }

  // A copy of `r` kept on-screen (inside the margin) and moved the shortest way (left/right/up/down) clear of every rect in `others`.
  function nudge(r, others, W, H) {
    function clamp(x, y) { return rect(Math.max(MARGIN, Math.min(x, W - MARGIN - r.width)), Math.max(MARGIN, Math.min(y, H - MARGIN - r.height)), r.width, r.height); }
    var base = clamp(r.left, r.top), blockers = others.filter(function (o) { return hit(base, o); });
    if (!blockers.length) return base;
    var cands = [];
    others.forEach(function (o) {
      cands.push(clamp(o.left - r.width - 4, base.top), clamp(o.left + o.width + 4, base.top),
        clamp(base.left, o.top - r.height - 4), clamp(base.left, o.top + o.height + 4));
    });
    var best = null, bestD = Infinity;
    cands.forEach(function (c) {
      if (others.some(function (o) { return hit(c, o); })) return;
      var d = Math.abs(c.left - base.left) + Math.abs(c.top - base.top);
      if (d < bestD) { best = c; bestD = d; }
    });
    if (!best) {   // no edge-aligned spot is free (a cramped phone screen): the nearest free spot on an 8px grid
      for (var yy = MARGIN; yy + r.height <= H - MARGIN; yy += 8) {
        for (var xx = MARGIN; xx + r.width <= W - MARGIN; xx += 8) {
          var c = rect(xx, yy, r.width, r.height), d = Math.abs(xx - base.left) + Math.abs(yy - base.top);
          if (d < bestD && !others.some(function (o) { return hit(c, o); })) { best = c; bestD = d; }
        }
      }
    }
    return best || base;
  }

  // AS-0252: the hotbar slot edge (px) that fits `n` slots with `gap` between them in `rect` (the hotbar's placed rect): as big as the
  // rect's height, shrunk so the whole row fits the width (9 slots fit 600px wide: 56px each), never below `min` (default 24).
  // AS-0475: when one row would give slots under HOTBAR_MIN px and the rect is tall enough for two rows, the slots wrap into two
  // rows (hotbarRows) and the edge is the two-row size (9 slots at 375px wide: 5 + 4, 48px each).
  function hotbarRows(rect, n, gap) {
    var cnt = Math.max(1, n || 1), g = gap == null ? 8 : gap;
    var one = Math.min(rect.height, Math.floor((rect.width - g * (cnt - 1)) / cnt));
    return cnt > 1 && one < HOTBAR_MIN && rect.height >= 2 * HOTBAR_MIN + g ? 2 : 1;
  }
  function slotSize(rect, n, gap, min) {
    var cnt = Math.max(1, n || 1), g = gap == null ? 8 : gap, rows = hotbarRows(rect, cnt, g), per = Math.ceil(cnt / rows);
    var h = Math.floor((rect.height - g * (rows - 1)) / rows);
    if (rows === 1 && rect.height >= 2 * HOTBAR_MIN + g) h = Math.floor((rect.height - g) / 2);   // a few slots in a two-row rect stay one row of 2-row-size slots
    return Math.max(min || 24, Math.min(h, Math.floor((rect.width - g * (per - 1)) / per)));
  }

  SA.hud = { slotSize: slotSize, hotbarRows: hotbarRows, IDS: IDS, ZONES: ZONES, SIZES: SIZES, COMPACT_BELOW: COMPACT_BELOW, mode: mode, layout: layout, nudge: nudge, overlaps: hit, onScreen: inside };
})(typeof window !== 'undefined' ? window : globalThis);
