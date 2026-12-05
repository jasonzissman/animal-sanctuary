/* SA.hudAvoid: keeps the care HUD text off the animal being helped (AS-0703). Pure (no THREE, no DOM; loadable in node:vm).
 *
 *   SA.hudAvoid.IDS                      the HUD ids that move: prompt (the task card), stepTop, toast and pickingChip (the "🐾 las patas" pill)
 *   SA.hudAvoid.set(rect|null) -> bool   the animal's on-screen bounds (CSS px { left, top, width, height }) or null when no care task is on.
 *                                        Returns true when the change is big enough (STEP px) that the HUD must be laid out again; listeners are told too.
 *   SA.hudAvoid.get()                    the current bounds or null          SA.hudAvoid.onChange(fn)  fn() runs after each effective change
 *   SA.hudAvoid.bounds(points, size, pad?) -> rect|null   the screen box of projected points [{x, y}] (clamped to the screen, grown by pad px)
 *   SA.hudAvoid.apply(layout, size, visibleIds?) -> layout   (called by SA.hud.layout) a copy where every shown id of IDS that overlaps the bounds
 *                                        is moved the shortest way clear of the bounds and the controls (SA.hud.nudge); other rects are untouched.
 * Order matters (prompt, stepTop, toast, pickingChip): a later one also steers clear of the earlier ones, so the card and the pill never overlap
 * each other either. Without bounds the layout is returned as is, so nothing changes outside a care task.
 */
(function (root) {
  'use strict';
  var SA = root.SA = root.SA || {};

  var IDS = ['careCard', 'prompt', 'stepTop', 'toast', 'pickingChip'];
  var STEP = 24;          // a smaller move of the animal on screen does not re-lay-out the HUD (no flicker while it wiggles)
  var ESSENTIAL = ['hotbar', 'snapshot', 'stars'];      // never covered, whatever else gives way
  var NEVER_OBSTACLES = { stepCentre: 1, hintArrow: 1, clickFx: 1 };
  var current = null, listeners = [];

  function same(a, b) {
    if (!a || !b) return !a && !b;
    return Math.abs(a.left - b.left) < STEP && Math.abs(a.top - b.top) < STEP && Math.abs(a.width - b.width) < STEP && Math.abs(a.height - b.height) < STEP;
  }

  function set(rect) {
    var next = rect ? { left: Math.round(rect.left), top: Math.round(rect.top), width: Math.round(rect.width), height: Math.round(rect.height) } : null;
    if (same(current, next)) return false;
    current = next;
    listeners.slice().forEach(function (fn) { try { fn(); } catch (e) { /* a listener never breaks play */ } });
    return true;
  }

  function bounds(points, size, pad) {
    if (!points || !points.length) return null;
    var p = pad == null ? 8 : pad, x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    points.forEach(function (q) {
      if (!q || !isFinite(q.x) || !isFinite(q.y)) return;
      x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y);
    });
    if (x0 === Infinity) return null;
    x0 = Math.max(0, x0 - p); y0 = Math.max(0, y0 - p); x1 = Math.min(size.width, x1 + p); y1 = Math.min(size.height, y1 + p);
    if (x1 <= x0 || y1 <= y0) return null;      // entirely off-screen: nothing to avoid
    return { left: Math.round(x0), top: Math.round(y0), width: Math.round(x1 - x0), height: Math.round(y1 - y0) };
  }

  // The bottom-centre spot of the care card: one gap above the hotbar (and the feed tray when it is showing), same size, centred.
  function bottomCard(r, layout, size, visibleIds) {
    var hb = layout.hotbar, ft = layout.feedTray;
    if (!hb) return null;
    var top = hb.top, G = 8;
    if (ft && (!visibleIds || visibleIds.indexOf('feedTray') >= 0)) top = Math.min(top, ft.top);
    var w = Math.min(r.width, size.width - 24);
    var low = { left: Math.round((size.width - w) / 2), top: top - G - r.height, width: w, height: r.height };
    return low.top >= 12 ? low : null;
  }

  // AS-0706: on a small portrait phone (under PHONE_W wide) the 255 px toast / pill that has to move off the animal has no free spot
  // beside the joystick, so it takes a narrower variant (COMPACT_W px, kept centred on its old spot). SA.textFit shrinks the font or
  // wraps to two lines inside the rect, so the (short) text still fits. Desktop, tablets and landscape phones are not touched.
  var PHONE_W = 420, COMPACT_W = 168;
  function compactVariant(r, size) {
    if (!(size.width < PHONE_W && size.height > size.width) || r.width <= COMPACT_W) return r;
    return { left: Math.round(r.left + (r.width - COMPACT_W) / 2), top: r.top, width: COMPACT_W, height: r.height };
  }

  function apply(layout, size, visibleIds) {
    if (!current || !SA.hud) return layout;
    var explicit = Array.isArray(visibleIds), out = {};
    // Three obstacle sets, tried in turn (a small phone has little free screen): A = the animal + every control's reserved slot, B = only controls
    // that are really on screen (explicit list), C = the animal + the always-visible essentials. A message that fits nowhere better keeps C's spot.
    var tiers = [[current], [current], [current]];
    Object.keys(layout).forEach(function (id) {
      out[id] = layout[id];
      if (IDS.indexOf(id) >= 0 || NEVER_OBSTACLES[id]) return;
      var shown = explicit && visibleIds.indexOf(id) >= 0;
      if (SA.hud.ZONES.transient.indexOf(id) >= 0) { if (shown) { tiers[0].push(layout[id]); tiers[1].push(layout[id]); } return; }
      tiers[0].push(layout[id]);
      var essential = ESSENTIAL.indexOf(id) >= 0;
      if (shown || essential) tiers[1].push(layout[id]);
      if (essential) tiers[2].push(layout[id]);
    });
    function clear(r, list) { return !list.some(function (o) { return SA.hud.overlaps(r, o); }); }
    var pair = [];      // the prompt and the step pill share one place and are never on screen together: not obstacles for each other
    IDS.forEach(function (id) {
      if (!layout[id] || (explicit && visibleIds.indexOf(id) < 0)) return;
      var r = layout[id], isPair = id === 'prompt' || id === 'stepTop';
      if (!isPair && pair.length) { var flush = pair; pair = []; tiers.forEach(function (t) { flush.forEach(function (p) { t.push(p); }); }); }
      if (id === 'careCard') {
        // AS-0711: the merged care card never wanders: it is at the top centre, or (when the animal is up there) at the bottom centre above the hotbar.
        var low = bottomCard(r, layout, size, explicit ? visibleIds : null);
        if (SA.hud.overlaps(r, current) && low && clear(low, tiers[1])) { r = low; out[id] = r; }
        return;      // the card is the ONLY care message on screen (the slot hides the toast and part pill), so nothing else steers around it
      } else if (SA.hud.overlaps(r, current)) {      // else already clear: stays put
        r = compactVariant(r, size);      // AS-0706: a narrower box on a small portrait phone, so it fits beside the controls
        var pick = null;
        for (var i = 0; i < tiers.length && !pick; i++) {
          var cand = SA.hud.nudge(r, tiers[i], size.width, size.height);
          if (clear(cand, tiers[i])) pick = cand;
          else if (i === tiers.length - 1) pick = cand;
        }
        r = pick; out[id] = r;
      }
      if (isPair) pair.push(r); else tiers.forEach(function (t) { t.push(r); });
    });
    return out;
  }

  SA.hudAvoid = { IDS: IDS, STEP: STEP, set: set, get: function () { return current; }, bounds: bounds, apply: apply,
    onChange: function (fn) { if (typeof fn === 'function') listeners.push(fn); } };
})(typeof window !== 'undefined' ? window : globalThis);
