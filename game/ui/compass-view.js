/* SA.compassView.create({ doc, runtime?, rig, camera, track? }) -> { update(dt) }: the mission compass arrow (AS-0228).
 * One big soft arrow near the top centre that points toward the current mission step's world target (SA.missionRuntime.target()),
 * turning with the camera every frame (pure maths: SA.compass). It pulses and shrinks a little when the target is close, hides when
 * the target is near and on screen (or reached), ignores taps (pointer-events: none) and is placed by SA.compass.place so it never
 * sits on the prompt pill, the star badge or the fixed buttons. No text, no numbers. A no-op without a DOM.
 * `faint: true` (AS-0365) makes the same arrow a low-opacity (0.35) hint pointer: it shows only while SA.missionDirections.hint() is true (after the 2nd
 * 🔊 repeat of a listen-only step) and points at SA.missionRuntime.hintTarget(); it hides again when the next step starts. Same placement and maths.
 * `guide` (AS-0661): optional () -> target | null (SA.guide's `{ x, z, role: 'help' }`), tried after the mission step target and before the board cue; a 🐾 badge sits on the arrow.
 * `nudge` (AS-0624): optional () -> { pulse, t } from SA.idleNudge; while pulse is true the arrow beats bigger with a warm glow (one short pulse).
 *   rig  camera rig (getPlayer(), getState())      camera  object with `aspect`
 */
(function (root) {
  'use strict';
  var SA = root.SA, FAINT = 0.35;

  var SHADOW = 'drop-shadow(0 .1em .25em rgba(0,0,0,.35))';
  var CSS = 'position:fixed;z-index:3;display:none;margin:0;padding:0;pointer-events:none;filter:' + SHADOW + ';';
  var SVG = '<svg viewBox="0 0 100 100" width="100%" height="100%" aria-hidden="true">' +
    '<path d="M8 36 H52 V12 L94 50 L52 88 V64 H8 Z" fill="#ffd94a" stroke="#24543a" stroke-width="6" stroke-linejoin="round"/></svg>';

  function create(o) {
    var doc = o && o.doc;
    if (!doc || typeof doc.createElement !== 'function' || !doc.body) return { update: function () { return null; } };
    var el = doc.createElement('div');
    el.setAttribute('aria-hidden', 'true');
    el.style.cssText = CSS;
    el.innerHTML = SVG;
    doc.body.appendChild(el);
    // AS-0638: the 🏠 badge sits on the arrow (not rotated with it) while the arrow points home.
    var badge = null, badgeOn = false;   // made the first time the arrow points home
    function makeBadge() {
      badge = doc.createElement('div');
      badge.setAttribute('aria-hidden', 'true');
      badge.style.cssText = 'position:fixed;z-index:4;display:none;margin:0;padding:0;pointer-events:none;text-align:center;line-height:1;';
      doc.body.appendChild(badge);
    }
    if (o.faint) el.style.opacity = String(FAINT);
    var tracker = SA.compass.create({ track: o.faint ? function () {} : o.track }), shown = false, clock = 0, spot = null, spotKey = '', nudging = false;

    function runtime() { return o.runtime || SA.missionRuntime; }
    function directions() { return o.directions || SA.missionDirections; }
    function viewport() {
      var hp = SA.hudPlace;
      return hp && hp.viewport ? hp.viewport() : { width: root.innerWidth || 1280, height: root.innerHeight || 800 };
    }
    function hide() { if (shown) { el.style.display = 'none'; shown = false; } if (badgeOn) { badge.style.display = 'none'; badgeOn = false; } }

    return {
      update: function (dt) {
        clock += Math.max(0, dt || 0);
        var target = null;
        try {
          if (!o.faint) target = runtime() && runtime().target ? runtime().target() : null;
          else if (directions() && directions().hint()) target = runtime() && runtime().hintTarget ? runtime().hintTarget() : null;   // faint: only after the repeats
        } catch (e) { target = null; }
        // AS-0661: the first minute (and just after a finished task): the arrow points at the nearest animal that needs help (SA.guide), 🐾 on it.
        if (!target && !o.faint && typeof o.guide === 'function') { try { target = o.guide(); } catch (e) { target = null; } }
        // AS-0636/AS-0716: no mission running and one left to start -> the arrow points at the scientist (SA.missionCue; gone once a mission starts).
        if (!target && !o.faint) { try { if (SA.missionCue && SA.missionCue.active()) target = SA.missionCue.target(); } catch (e) { target = null; } }
        // AS-0638: nothing else to point at and the player is far from the station -> the arrow points home, with a 🏠 badge (SA.homeCue).
        if (!target && !o.faint) { try { if (SA.homeCue) target = SA.homeCue.target(o.rig.getPlayer()); } catch (e) { target = null; } }
        var res = tracker.update(dt, { target: target, player: o.rig.getPlayer(), cam: o.rig.getState(), aspect: o.camera && o.camera.aspect });
        if (!res.show) { hide(); return res; }
        var vp = viewport(), key = vp.width + 'x' + vp.height;
        if (key !== spotKey || !spot) { spot = SA.compass.place(vp); spotKey = key; }   // the spot only changes with the window
        var pulse = res.pulse ? 1 + 0.08 * Math.sin(clock * 6) : 1;
        // AS-0624 idle nudge: after ~20 s without input, one short pulse of 3 soft beats with a warm glow (SA.idleNudge); any input stops it.
        var nz = !o.faint && typeof o.nudge === 'function' ? o.nudge() : null, glow = !!(nz && nz.pulse);
        if (glow) pulse *= 1 + 0.3 * SA.idleNudge.beat(nz.t);
        if (glow !== nudging) { el.style.filter = (glow ? 'drop-shadow(0 0 .5em #fff3a0) drop-shadow(0 0 .9em #ffd94a) ' : '') + SHADOW; nudging = glow; }
        el.style.left = spot.left + 'px'; el.style.top = spot.top + 'px';
        el.style.width = spot.size + 'px'; el.style.height = spot.size + 'px';
        var big = !o.faint && typeof o.big === 'function' && !!o.big();   // AS-0684: the first-play guide: a larger arrow with a 📋 / 🐾 badge
        el.style.transform = 'rotate(' + (-res.angle) + 'rad) scale(' + (res.scale * pulse * (big ? 1.35 : 1)).toFixed(3) + ')';
        el.style.display = 'block';
        shown = true;
        var icon = target && target.role === 'home' ? (SA.homeCue ? SA.homeCue.ICON : '🏠') : target && target.role === 'help' ? (SA.guide ? SA.guide.ICON : '🐾') : big && target && target.role === 'scientist' && SA.missionCue ? SA.missionCue.ICON : '';
        var home = !!icon;
        if (home) {
          if (!badge) makeBadge();
          if (badge.textContent !== icon) badge.textContent = icon;
          var bs = Math.round(spot.size * 0.42);
          badge.style.left = Math.round(spot.left + (spot.size - bs) / 2) + 'px'; badge.style.top = Math.round(spot.top + (spot.size - bs) / 2) + 'px';
          badge.style.width = bs + 'px'; badge.style.height = bs + 'px'; badge.style.fontSize = bs + 'px';
          badge.style.display = 'block';
        } else if (badgeOn) badge.style.display = 'none';
        badgeOn = home;
        return res;
      },
    };
  }

  SA.compassView = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
