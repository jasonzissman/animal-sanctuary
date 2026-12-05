/* SA.prompt: the Scout & Spot prompt bar and the round controller (needs SA.round, SA.picking, SA.audio).
 *
 *   SA.prompt.start({ doc, fx, audio?, game? }) -> controller   (called by game/main.js)
 *       Builds the prompt bar, subscribes to SA.picking.onPick and begins the first round.
 *   SA.prompt.createController({ game, view, fx, audio, later }) -> { begin, onPick, replay, hint }
 *       Pure wiring (unit-tested with stubs): speaks the clue, plays chime/confetti/name on a correct pick,
 *       boing + wobble on a wrong one (the round just continues), then starts the next round after NEXT_MS.
 *   SA.prompt.createView(doc) -> view   the DOM pill (small, top-left; tap = replay the audio): silhouette/icon hint, short
 *       Spanish clue, a camera badge at the photo step of a rescue mission (SA.missionFlow, started by start({ mission })); plus the star counter, confetti and toast. Harmless no-op without a DOM.
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  var TAP_MIN = 44;        // smallest tap target (px) of the prompt pill
  var NEXT_MS = 2200;     // celebration time before the next clue
  var AUTO_HINT_MS = SA.hintStage ? SA.hintStage.DELAY_SECONDS * 1000 : 0;  // one source of truth: SA.hintStage.DELAY_SECONDS (0 = no hint stages loaded)

  // The icon lives in the animal's data (validated `icon` field); '🐾' only covers an id that is not registered.
  function iconFor(animalId) {
    var a = SA.data && SA.data.get('animals', animalId);
    return (a && a.icon) || '🐾';
  }

  function createController(o) {
    var game = o.game, view = o.view, fx = o.fx, audio = o.audio || SA.audio;
    var later = o.later || function (fn, ms) { return typeof root.setTimeout === 'function' ? root.setTimeout(fn, ms) : null; };

    function say(key) { try { if (audio && audio.say) audio.say(key); } catch (e) { /* silent */ } }
    // AS-0649: a clue is spoken as its vocab keys, one clip after another (clue.vocabKeys: lead phrase, part, adjective...), never as raw text.
    var clueSeq = null;
    function sayClue(clue) {
      if (clueSeq) { clueSeq.cancel(); clueSeq = null; }
      var keys = clue && clue.vocabKeys;
      if (!keys || !keys.length || !audio || !audio.say) return;
      if (!SA.wordSeq) { keys.forEach(function (k) { say(k); }); return; }
      clueSeq = SA.wordSeq.play(keys, { later: later, pauseMs: 80,
        say: function (k, done) { try { audio.say(k, done); } catch (e) { if (done) done(); } } });
    }
    function sfx(name) { try { if (audio && audio.sfx) audio.sfx(name); } catch (e) { /* silent */ } }

    var biomeFx = o.biomeFx || null;    // optional { show(biomeId), hide() }: the second-stage biome glow

    // Stuck without a correct pick: after each delay show the next hint stage (SA.hintStage). Hints never fail a round.
    function scheduleHint(r, seconds) {
      if (!SA.hintStage || r.stage >= SA.hintStage.MAX_STAGE) return;
      later(function () {
        if (game.current() !== r || r.done) return;
        var stage = SA.hintStage.next(r.level, seconds, r.stage);
        if (stage === 1) hint();
        else if (stage === 2) biomeHint();
        scheduleHint(r, seconds + AUTO_HINT_MS / 1000);
      }, AUTO_HINT_MS);
    }

    // A story mission started (SA.focus): clear the round on screen quietly (no miss, no round.complete).
    function pause() {
      if (care && care.cancel) care.cancel();
      if (game.cancel) game.cancel();
      if (biomeFx) biomeFx.hide();
      view.clear();
    }

    function begin() {
      if (SA.focus && !SA.focus.allowsSmall()) return null;      // no new clue round while a story mission runs
      // Stars/rounds may just have changed: let easter-egg unlocks run first so a new friend can join this clue.
      if (o.onProgress) { try { o.onProgress(); } catch (e) { /* unlocks never break play */ } }
      var r = game.start();
      if (!r) { view.clear(); return null; }
      view.showRound({ text: r.clue.text, icon: iconFor(r.answerId), hintShown: r.hintShown, stars: SA.save.get().stars, camera: false });
      sayClue(r.clue);
      if (biomeFx) biomeFx.hide();
      scheduleHint(r, AUTO_HINT_MS / 1000);
      return r;
    }

    var care = o.care || null;      // optional SA.careFlow: a care task may follow a correct pick

    function afterCelebration(animalId) {
      if (care && care.offer(animalId)) return;
      begin();
    }

    // Difficulty just moved: a wordless cue (star burst up, soft sparkle on Replay down). Sound only if SA.audio exists.
    function levelCue(change) {
      var lc = SA.levelCue;
      var cue = lc ? lc.cueFor(change) : null;
      if (!cue) return;
      try { if (view.levelCue) view.levelCue(cue); } catch (e) { /* a cue never breaks play */ }
      var name = lc.sfxFor(cue);
      if (name) sfx(name);
    }

    function onPick(p) {
      if (care && care.rebrush && care.rebrush(p)) return { status: 'sparkle' };   // brushing a shiny animal again: a sparkle, no task (AS-0464)
      if (care && care.active()) return care.onPick(p);
      return finish(game.pick(p), p);
    }

    function finish(res, p) {
      levelCue(res && res.levelChange);
      if (res.status === 'wrong') {
        sfx('boing');
        if (fx) fx.play(p.animalId, 'wobble');
        // AS-0642: the tapped animal is named too (voice + "¡Casi! 🙈 🦊 el zorro"); no penalty, the round goes on.
        if (clueSeq) { clueSeq.cancel(); clueSeq = null; }
        var named = null;
        try { named = o.tap ? o.tap.feedback(p, { wrong: true }) : null; } catch (e) { named = null; }
        if (!named) view.toast('¡Casi! 🙈');
        view.shake();
      } else if (res.status === 'correct') {
        if (biomeFx) biomeFx.hide();
        if (clueSeq) { clueSeq.cancel(); clueSeq = null; }   // a clue still being spoken stops when the answer is found
        sfx('chime');
        if (fx) fx.play(res.animalId, 'boing');
        view.celebrate({ icon: iconFor(res.animalId), stars: res.stars });
        view.confetti();
        var vocab = SA.vocab && SA.vocab.get('animal:' + res.animalId);
        view.toast('¡Muy bien! ⭐' + (vocab ? ' ' + vocab.es : ''));
        say('animal:' + res.animalId);
        later(function () { afterCelebration(res.animalId); }, NEXT_MS);
      }
      return res;
    }

    function replay() {
      if (care && care.active()) { care.replay(); return; }
      var r = game.current();
      if (r) sayClue(r.clue);
    }

    function hint() {
      var r = game.hint();
      if (r) view.showHint();
    }

    function biomeHint() {
      var id = game.biomeHint && game.biomeHint();
      if (!id || !biomeFx) return;
      try { biomeFx.show(id); } catch (e) { /* the glow never breaks play */ }
      // Say the biome's Spanish name once, as the glow first appears (the stage logic calls this once per round).
      var key = SA.vocab && SA.vocab.biomeKey ? SA.vocab.biomeKey(id) : null;
      var muted = false;
      try { muted = !!(audio && audio.isMuted && audio.isMuted()); } catch (e) { muted = false; }
      if (key && !muted) say(key);
    }

    /** Scout & Spot is the active loop (no care task, round not yet answered). */
    function canReroll() {
      var r = game.current();
      return !!r && !r.done && !(care && care.active());
    }

    /** The camera settled in another biome: quietly swap to a new round from there. No miss, no round.complete, no scolding. */
    function reroll() {
      if (!canReroll()) return null;
      var before = game.current();
      var from = before ? before.answerId : null;
      var r = begin();
      if (r) {
        view.toast('🌿');
        if (SA.reroll && SA.reroll.track) SA.reroll.track(root.SAT, from, r.answerId);
      }
      return r;
    }

    return { begin: begin, pause: pause, onPick: onPick, replay: replay, hint: hint, canReroll: canReroll, reroll: reroll };
  }

  // No screen offsets here: every position comes from SA.hud.layout (see place() below).
  // The mission pill (a small button: tap = replay the audio). Its size comes from SA.hud (<= 6% of the height, <= 45% of the width).
  var BAR_CSS = 'position:fixed;box-sizing:border-box;z-index:4;display:flex;align-items:center;gap:.35em;overflow:visible;' +
    'padding:0 .5em;background:#fff8d6;color:#24543a;border:.1em solid #24543a;border-radius:1em;cursor:pointer;' +
    'box-shadow:0 .1em .4em rgba(0,0,0,.3);font:700 2rem/1.05 system-ui,sans-serif;touch-action:manipulation;';

  function createView(doc, handlers) {
    var noop = function () {};
    if (!doc || typeof doc.createElement !== 'function' || !doc.body) {
      return { showRound: noop, showStep: noop, setKeyHint: noop, showChecklist: noop, showCare: noop, cheer: noop, celebrate: noop, clear: noop, toast: noop, instruct: noop, shake: noop, confetti: noop, showHint: noop,
        setStars: noop, setPill: noop, levelCue: noop, snapshot: noop, snapshotHide: noop, pulseReplay: noop, replayVisible: function () { return false; } };
    }
    handlers = handlers || {};
    function el(tag, css, text) {
      var e = doc.createElement(tag);
      if (css) e.style.cssText = css;
      if (text !== undefined) e.textContent = text;
      return e;
    }
    var bar = el('div', BAR_CSS);
    bar.setAttribute('aria-live', 'polite');
    bar.setAttribute('role', 'button');
    bar.setAttribute('aria-label', 'Otra vez');
    var icon = el('span', 'font-size:2.6rem;line-height:1;flex:none;', '❓');
    // Photo mission: the camera icon is a plain badge in the pill (la cámara is in the hotbar; no button for it here).
    var camEl = el('span', 'font-size:2rem;line-height:1;flex:none;display:none;', '📷');
    var TEXT_CSS = 'flex:1;min-width:0;overflow:hidden;';
    var text = el('span', TEXT_CSS);
    // AS-0423: a small key hint ("⏎ / tap") at the end of a photo step's pill while the camera is not in hand (SA.photoHint).
    var keyEl = el('span', 'flex:none;display:none;padding:0 .35em;border-radius:.5em;background:#fff;border:.06em solid #24543a;font-size:.6em;line-height:1.5;white-space:nowrap;');
    var starsEl = el('div', 'position:fixed;box-sizing:border-box;z-index:4;display:flex;align-items:center;justify-content:center;' +
      'white-space:nowrap;background:#fff8d6;border:.1em solid #24543a;border-radius:1em;font:700 2rem system-ui,sans-serif;' +
      'color:#24543a;', '⭐ 0');
    starsEl.setAttribute('data-sa-stars', '1');   // AS-0686: the hotbar pulses it when a locked slot is tapped
    var toastEl = el('div', 'position:fixed;box-sizing:border-box;z-index:5;display:none;align-items:center;justify-content:center;' +
      'white-space:nowrap;overflow:hidden;padding:0 .4em;background:#fff;color:#24543a;border-radius:1em;' +
      'font:700 2.2rem system-ui,sans-serif;box-shadow:0 .15em .6em rgba(0,0,0,.3);pointer-events:none;');
    // Photo mission: a white flash and a framed snapshot that slides in.
    var flashEl = el('div', 'position:fixed;left:0;top:0;right:0;bottom:0;z-index:6;background:#fff;opacity:0;display:none;pointer-events:none;');
    var snapEl = el('div', 'position:fixed;box-sizing:border-box;z-index:5;display:none;flex-direction:column;align-items:center;' +
      'justify-content:center;overflow:hidden;padding:.1em .3em;background:#fff;border:.1em solid #24543a;border-radius:.3em;box-shadow:0 .15em .6em rgba(0,0,0,.4);' +
      'font:700 1.3rem system-ui,sans-serif;color:#24543a;transform:translateX(140%) rotate(4deg);pointer-events:none;');
    var snapTimer = null;
    // AS-0690: a small 🔊 at the end of the pill says "tap to hear it again" (the pill itself is the replay button, >= 44 px high).
    var speakerEl = el('span', 'font-size:1.2em;line-height:1;flex:none;display:none;', '🔊');
    speakerEl.setAttribute('aria-hidden', 'true');
    // An invisible hit area (a child of the pill, so a tap on it replays too) grows the tap target to >= 44 px high when the pill is shorter.
    var hitEl = el('span', 'position:absolute;left:0;right:0;top:0;bottom:0;');
    bar.appendChild(hitEl);
    bar.appendChild(icon); bar.appendChild(camEl); bar.appendChild(text); bar.appendChild(keyEl); bar.appendChild(speakerEl);
    doc.body.appendChild(bar); doc.body.appendChild(starsEl); doc.body.appendChild(toastEl);
    doc.body.appendChild(flashEl); doc.body.appendChild(snapEl);
    // Feed tray: big food buttons along the bottom plus a row of counting dots (filled as food is given).
    var trayEl = el('div', 'position:fixed;box-sizing:border-box;z-index:4;display:none;' +
      'flex-direction:column;align-items:center;justify-content:flex-end;gap:.3em;font:700 2rem system-ui,sans-serif;');
    var dotsEl = el('div', 'padding:.1em .6em;background:#fff8d6;border:.1em solid #24543a;border-radius:1em;letter-spacing:.2em;');
    var foodsEl = el('div', 'display:flex;gap:.4em;');
    trayEl.appendChild(dotsEl); trayEl.appendChild(foodsEl);
    toastEl.setAttribute('data-sa-message', '1'); trayEl.setAttribute('data-sa-message', '1');   // the hotbar chip yields to these
    doc.body.appendChild(trayEl);
    var foodBtns = {}, feedIcon = '', feedCount = 0, feedItems = null;
    bar.addEventListener('click', function () { if (handlers.replay) handlers.replay(); });
    var toastTimer = null;

    // Positions: every rect comes from SA.hud.layout (pure; zones keep the prompt, stars, toast, snapshot card and feed tray
    // clear of each other and of every button). Re-applied on resize and whenever the feed tray is rebuilt.
    var rects = null;
    function viewport() {
      var d = doc.documentElement || {};
      return { width: root.innerWidth || d.clientWidth || 1280, height: root.innerHeight || d.clientHeight || 800 };
    }
    function place(e, r) {
      e.style.left = r.left + 'px'; e.style.top = r.top + 'px'; e.style.width = r.width + 'px'; e.style.height = r.height + 'px';
    }
    function px(n) { return Math.max(10, Math.round(n)) + 'px'; }
    // The free-roam prompt sits in the top-left; a mission step moves between the centre and the top centre (SA.stepPillView, AS-0422).
    // AS-0474: the pill's text size and wrapping come from SA.textFit.place (icon, camera badge and key hint counted as fixed em widths),
    // so a long clue or step line shrinks / wraps instead of clipping. Icon sizes are em of the bar's font, so they glide with it.
    var barText = '', barRect = null;
    function speakEl_show(on) { speakerEl.style.display = on ? '' : 'none'; }
    function fitBar(r) {
      barRect = r;
      var grow = Math.max(0, Math.ceil((TAP_MIN - r.height) / 2));            // AS-0690: the tap target is at least TAP_MIN px high
      hitEl.style.top = hitEl.style.bottom = '-' + (grow + 2) + 'px';        // (+2 covers the pill's border)
      var extra = 1.76 + 0.35;                                                  // the icon and its gap
      var speak = !!barText;                                                    // 🔊 shows only while a prompt line is up
      speakEl_show(speak);
      if (speak) extra += 1.2 + 0.35;
      if (camEl.style.display !== 'none') extra += 1.47 + 0.35;
      if (keyEl.style.display !== 'none') extra += SA.textFit ? SA.textFit.em(keyEl.textContent) * 0.6 + 0.7 + 0.35 : 3;
      var fit = SA.textFit && SA.textFit.place(bar, r, { text: barText, maxFont: r.height * 0.34, padEm: 0.5, borderEm: 0.1, gapEm: 0.35, extraEm: extra, lineHeight: 1.05 });
      if (!fit) { bar.style.fontSize = px(r.height * 0.34); bar.style.whiteSpace = 'normal'; }      // no text yet (or no textFit): two short lines
      icon.style.fontSize = '1.76em'; camEl.style.fontSize = '1.47em';
    }
    function refit() { if (barRect) fitBar(barRect); }
    function fitPrompt() {
      if (!rects) return;
      place(bar, rects.prompt); bar.style.transition = 'none';
      fitBar(rects.prompt);
    }
    function fitStep(r) { fitBar(r); }
    var stepView = SA.stepPillView && SA.missionStepStage ? SA.stepPillView.create({ bar: bar, root: root, rects: function () { return rects; }, fit: fitStep }) : null;
    function setKeyHint(h) { var on = typeof h === 'string' && h !== ''; keyEl.textContent = on ? h : ''; keyEl.style.display = on ? '' : 'none'; refit(); }
    function endStep() { setKeyHint(null); if (stepView && stepView.active()) { stepView.end(); fitPrompt(); } }
    // AS-0401: the toast's text adapts to its rect (smaller font or two lines) so a phrase never spills out of the white box.
    function fitToast() {
      if (!rects) return;
      if (toastMsg && SA.textFit) SA.textFit.place(toastEl, rects.toast, { text: toastMsg, maxFont: rects.toast.height * 0.62, padEm: 0.4, borderEm: 0, gapEm: 0.4 });
      else toastEl.style.fontSize = px(rects.toast.height * 0.62);
    }
    var toastMsg = '';
    function reflow() {
      if (!SA.hud) return;
      rects = SA.hud.layout(viewport());
      var r = rects;
      if (stepView && stepView.active()) stepView.reflow(); else fitPrompt();
      place(starsEl, r.stars); place(toastEl, r.toast); place(snapEl, r.snapshot); place(trayEl, r.feedTray);
      starsEl.style.fontSize = px(r.stars.height * 0.6); fitToast();
      snapEl.style.fontSize = px(r.snapshot.height * 0.11);
      var dots = Math.round(r.feedTray.height * 0.21);
      dotsEl.style.fontSize = px(dots);
      var names = Object.keys(foodBtns), n = Math.max(1, names.length);
      var size = Math.max(40, Math.min(96, Math.floor((r.feedTray.width - (n - 1) * 6) / n), Math.floor(r.feedTray.height - dots * 1.6 - 8)));
      names.forEach(function (k) {
        var s = foodBtns[k].style;
        s.width = size + 'px'; s.minWidth = size + 'px'; s.height = size + 'px'; s.fontSize = px(size * 0.55);
      });
    }
    reflow();
    if (typeof root.addEventListener === 'function') root.addEventListener('resize', reflow);
    if (SA.hudAvoid) SA.hudAvoid.onChange(reflow);      // AS-0703: the helped animal moved on screen: card and toast re-place clear of it

    function setIcon(emoji, silhouette) {
      if (SA.icons) SA.icons.set(icon, emoji); else icon.textContent = emoji;   // AS-0461: a drawn icon (las pinzas) is an inline SVG
      icon.style.filter = silhouette ? 'brightness(0) opacity(.7)' : 'none';
    }

    // The pill is visible while a small task is near its animal (pillOn) or while it shows a story-mission step (stepOn).
    // Without proximity wiring (handlers.gated off) it is always on, as before.
    var pillOn = !handlers.gated, stepOn = false;
    // AS-0710: during a care task the card is one of the slot's channels (SA.careHudSlot): it shows only while it is the top message.
    function careSlot() { return SA.careHudSlot && SA.careHudSlot.shared; }
    function slotShows(ch) { var s = careSlot(); return !s || s.shows(ch); }
    // AS-0711: during a care task the merged card (SA.careCardView) replaces this pill, so the pill hides while the card is up.
    function cardUp() { return !!(SA.careCard && SA.careCard.shared.active()); }
    function applyPill() { bar.style.display = !cardUp() && (stepOn || (pillOn && slotShows('card'))) ? 'flex' : 'none'; }
    applyPill();
    if (SA.careCardView) SA.careCardView.create(doc, { replay: function () { if (handlers.replay) handlers.replay(); } });
    if (SA.careCard) SA.careCard.shared.onChange(applyPill);
    if (careSlot()) careSlot().onChange(function () {
      applyPill();
      if (!slotShows('toast') && toastEl.style.display !== 'none') { toastEl.style.display = 'none'; if (SA.hudPlace) SA.hudPlace.refresh(); }
    });

    function showToast(msg, kind) {
      var sl = careSlot();
      if (sl && sl.active()) {
        var m = sl.post({ kind: kind === 'instruction' ? 'instruction' : 'toast', channel: 'toast', text: String(msg) });
        if (!sl.isTop(m)) return;      // a higher message is up: this one waits (and is dropped when stale)
      }
      toastMsg = String(msg);
      if (SA.icons) SA.icons.set(toastEl, msg); else toastEl.textContent = msg;
      fitToast();
      toastEl.style.display = 'flex';
      if (toastTimer !== null) root.clearTimeout(toastTimer);
      toastTimer = root.setTimeout(function () { toastEl.style.display = 'none'; toastTimer = null; }, 1400);
    }

    var current = '🐾';
    return {
      showRound: function (r) {
        endStep();      // one prompt at a time: the free-roam prompt takes the top-left again
        current = r.icon;
        text.textContent = r.text; barText = r.text;
        starsEl.textContent = '⭐ ' + r.stars;
        camEl.style.display = r.camera ? '' : 'none';
        if (r.hintShown) setIcon(r.icon, true); else setIcon('❓', false);
        refit();
      },
      // On a story mission (AS-0223, SA.missionPill): the pill shows only the current step's line + icon (no hint silhouette, no camera badge).
      setKeyHint: setKeyHint,
      showStep: function (s) {
        stepOn = true; applyPill(); setKeyHint(null);
        current = s.icon;
        text.style.cssText = TEXT_CSS;      // back from the census chips
        text.textContent = s.text; barText = s.text;
        camEl.style.display = 'none';
        setIcon(s.icon, false);
        // AS-0422: every step shows centred at medium size for ~2.5 s, then settles into the small top-centre pill.
        if (stepView) stepView.begin(); else fitPrompt();
      },
      // Census checklist (AS-0342, SA.missionPill): one chip per list entry ("🩶 0/3", "🩶 3/3 ✓") in place of the step text; the chips
      // whose index is in `bounced` (count just went up) hop. rows: [{ text, done }].
      showChecklist: function (rows, bounced) {
        stepOn = true; applyPill();
        if (stepView && !stepView.active()) stepView.begin();      // the chips ride the same pill (and its move) as the step line
        text.textContent = ''; barText = ''; speakEl_show(false);
        text.style.cssText = TEXT_CSS + 'display:flex;align-items:center;gap:.4em;white-space:nowrap;';
        rows.forEach(function (r, i) {
          var chip = el('span', 'flex:none;padding:0 .3em;border-radius:.6em;border:.08em solid #24543a;background:' + (r.done ? '#c9f0d2' : '#fff') + ';', r.text);
          text.appendChild(chip);
          if (bounced && bounced.indexOf(i) >= 0 && typeof chip.animate === 'function') {
            chip.animate([{ transform: 'translateY(0) scale(1)' }, { transform: 'translateY(-.5em) scale(1.3)' },
              { transform: 'translateY(0) scale(.95)' }, { transform: 'translateY(0) scale(1)' }], { duration: 500, easing: 'ease-out' });
          }
        });
      },
      // s: { icon, text, stamp?, hold? }. White flash, then a framed snapshot (animal icon + its Spanish name) slides in from the right.
      // With `stamp` ("¡Está bien!") a red stamp thumps onto the photo (the rescue proof card); with `hold` the card stays until
      // snapshotHide() (the mission flow hides it when the next mission starts), otherwise it slides out by itself after ~2.4 s.
      snapshot: function (s) {
        flashEl.style.transition = 'none'; flashEl.style.opacity = '0.9'; flashEl.style.display = 'block';
        snapEl.textContent = '';
        snapEl.appendChild(el('div', 'font-size:' + px(rects ? rects.snapshot.height * 0.42 : 56) + ';line-height:1.1;background:#d9f0e0;' +
          'border-radius:.2em;padding:0 .2em;', s.icon || '🐾'));
        snapEl.appendChild(el('div', '', s.text || ''));
        var stamp = null;
        if (s.stamp) {
          stamp = el('div', 'margin-top:-.2em;padding:0 .25em;border:.12em solid #c62828;border-radius:.3em;color:#c62828;' +
            'background:rgba(255,255,255,.85);font-size:1.15em;line-height:1.2;white-space:nowrap;opacity:0;' +
            'transform:scale(2.6) rotate(-14deg);', s.stamp);
          snapEl.appendChild(stamp);
        }
        snapEl.style.transition = 'none'; snapEl.style.transform = 'translateX(140%) rotate(4deg)'; snapEl.style.display = 'flex';
        if (snapTimer) root.clearTimeout(snapTimer);
        snapTimer = null;
        root.setTimeout(function () {
          flashEl.style.transition = 'opacity .35s'; flashEl.style.opacity = '0';
          snapEl.style.transition = 'transform .4s ease-out'; snapEl.style.transform = 'translateX(0) rotate(-3deg)';
        }, 40);
        root.setTimeout(function () { flashEl.style.display = 'none'; }, 450);
        if (stamp) root.setTimeout(function () {
          stamp.style.transition = 'transform .25s cubic-bezier(.2,1.4,.4,1), opacity .15s';
          stamp.style.opacity = '1'; stamp.style.transform = 'scale(1) rotate(-14deg)';
        }, 550);
        if (s.hold) return;
        snapTimer = root.setTimeout(function () {
          snapEl.style.transition = 'transform .4s ease-in'; snapEl.style.transform = 'translateX(140%) rotate(4deg)';
          snapTimer = root.setTimeout(function () { snapEl.style.display = 'none'; snapTimer = null; }, 450);
        }, 2400);
      },
      snapshotHide: function () {
        if (snapTimer) root.clearTimeout(snapTimer);
        snapEl.style.transition = 'transform .4s ease-in'; snapEl.style.transform = 'translateX(140%) rotate(4deg)';
        snapTimer = root.setTimeout(function () { snapEl.style.display = 'none'; snapTimer = null; }, 450);
      },
      showCare: function (r) {      // care prompt: short text + tool icon (never a silhouette), no hint button
        endStep();
        text.textContent = r.text; barText = r.text;
        starsEl.textContent = '⭐ ' + r.stars;
        camEl.style.display = 'none';
        setIcon(r.icon, false);
        refit();
      },
      // r: { count, given, icon, items?: [{ icon, count }], tray: [{ id, icon, label }] }  (items: one row per asked food)
      showFeed: function (r) {
        feedIcon = r.icon; feedCount = r.count;
        feedItems = r.items && r.items.length > 1 ? r.items : null;
        foodsEl.textContent = '';
        foodBtns = {};
        r.tray.forEach(function (f) {
          var b = el('button', 'font-size:3.2rem;min-width:96px;height:96px;border-radius:1em;border:.06em solid #24543a;' +
            'background:#fff;cursor:pointer;padding:0;touch-action:manipulation;', f.icon);
          b.type = 'button';
          b.setAttribute('aria-label', f.label);
          b.addEventListener('click', function () { if (handlers.feed) handlers.feed(f.id); });
          foodBtns[f.id] = b;
          foodsEl.appendChild(b);
        });
        trayEl.style.display = 'flex';
        reflow();
        this.updateFeed({ given: r.given, items: r.items });
      },
      updateFeed: function (r) {
        var s = '';
        if (feedItems && r.items) {      // two-food ask: one group of dots per food, e.g. "🍓🍓 🥕"
          s = feedItems.map(function (it, k) {
            var g = r.items[k] ? r.items[k].given : 0, d = '';
            for (var j = 0; j < it.count; j++) d += j < g ? it.icon : '⚪';
            return d;
          }).join(' ');
        } else {
          for (var i = 0; i < feedCount; i++) s += i < r.given ? feedIcon : '⚪';
        }
        dotsEl.textContent = s;
      },
      hideFeed: function () { trayEl.style.display = 'none'; },
      bounceFood: function (id) {      // a food that was not wanted hops back (never punishing)
        var b = foodBtns[id];
        if (b && typeof b.animate === 'function') {
          b.animate([{ transform: 'translateY(0) rotate(0deg)' }, { transform: 'translateY(-40px) rotate(-12deg)' },
            { transform: 'translateY(0) rotate(8deg)' }, { transform: 'translateY(-14px) rotate(-4deg)' },
            { transform: 'translateY(0) rotate(0deg)' }], { duration: 600 });
        }
      },
      pulseFood: function (id) {       // highlights a tray food while its word is spoken (Replay of a feed ask)
        var b = foodBtns[id];
        if (b && typeof b.animate === 'function') {
          b.animate([{ transform: 'scale(1)', boxShadow: '0 0 0 0 rgba(255,217,61,0)' },
            { transform: 'scale(1.25)', boxShadow: '0 0 16px 8px rgba(255,217,61,.9)' },
            { transform: 'scale(1)', boxShadow: '0 0 0 0 rgba(255,217,61,0)' }], { duration: 800 });
        }
      },
      // AS-0625: the idle nudge beats the 🔊 pill (b = 0..1; 0 puts it back). replayVisible says whether the pill shows a prompt.
      pulseReplay: function (b) {
        b = b > 0 ? b : 0;
        bar.style.transform = b ? 'scale(' + (1 + 0.12 * b).toFixed(3) + ')' : '';
        bar.style.boxShadow = b ? '0 0 ' + Math.round(6 + 14 * b) + 'px ' + Math.round(2 + 6 * b) + 'px rgba(255,217,61,.9)' : '0 .1em .4em rgba(0,0,0,.3)';
      },
      replayVisible: function () { return (pillOn || stepOn) && !!barText; },
      setStars: function (n) { starsEl.textContent = '⭐ ' + n; },
      showHint: function () { setIcon(current, true); },
      celebrate: function (r) { setIcon(r.icon, false); starsEl.textContent = '⭐ ' + r.stars; },
      // AS-0542: a good tug/rub of a multi-tap care task: the cheer ("¡Bien! ¡Otra vez!", "¡Casi!") replaces the instruction in the pill
      cheer: function (msg) { text.textContent = String(msg); barText = String(msg); refit(); },
      clear: function () { text.textContent = ''; barText = ''; speakEl_show(false); stepOn = false; endStep(); applyPill(); },
      // Proximity (AS-0225, SA.taskGate): a small task's pill shows only near its animal. Hiding keeps its content for when you return.
      setPill: function (on) { pillOn = !!on; applyPill(); },
      // AS-0710: toast = anything else; instruct = the current thing to do (higher priority). During a care task the slot decides which shows.
      toast: function (msg) { showToast(msg, 'toast'); },
      instruct: function (msg) { showToast(msg, 'instruction'); },
      shake: function () {
        if (typeof bar.animate === 'function') {
          bar.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-12px)' }, { transform: 'translateX(12px)' },
            { transform: 'translateX(-8px)' }, { transform: 'translateX(0)' }], { duration: 450 });
        }
      },
      // cue: 'star-burst' (level up: stars fly out of the star badge) or 'soft-sparkle' (level down: a quiet shimmer on Replay).
      levelCue: function (cue) {
        function puff(emoji, css, from, to, ms) {
          var n = el('div', 'position:fixed;z-index:6;pointer-events:none;' + css, emoji);
          doc.body.appendChild(n);
          if (typeof n.animate === 'function') n.animate([from, to], { duration: ms, easing: 'ease-out' });
          root.setTimeout(function () { if (n.parentNode) n.parentNode.removeChild(n); }, ms + 100);
        }
        if (cue === 'star-burst') {
          var plan = SA.levelCue.burstPlan();      // pure fan-out (dx/dy); the origin is the star badge's rect from SA.hud
          var sb = rects ? rects.stars : { left: 0, top: 0, width: 0, height: 0 };
          var ox = Math.round(sb.left + sb.width / 2 - plan.size / 2), oy = Math.round(sb.top + sb.height / 2 - plan.size / 2);
          plan.stars.forEach(function (s) {
            puff('⭐', 'left:' + ox + 'px;top:' + oy + 'px;font-size:2.2rem;line-height:1;',
              { transform: 'translate(0,0) scale(.4)', opacity: 1 },
              { transform: 'translate(' + s.dx + 'px,' + s.dy + 'px) scale(1.1)', opacity: 0 }, 900);
          });
        } else if (cue === 'soft-sparkle' && typeof bar.animate === 'function') {
          bar.animate([{ boxShadow: '0 0 0 0 rgba(255,217,61,0)' }, { boxShadow: '0 0 14px 6px rgba(255,217,61,.8)' },
            { boxShadow: '0 0 0 0 rgba(255,217,61,0)' }], { duration: 1200 });
        }
      },
      confetti: function () {
        var colors = ['#ff6b6b', '#ffd93d', '#6bcB77', '#4d96ff', '#c77dff'];
        for (var i = 0; i < 28; i++) {
          var c = el('div', 'position:fixed;z-index:6;pointer-events:none;width:14px;height:14px;border-radius:3px;' +
            'top:' + Math.round(viewport().height * 0.3) + 'px;left:' + Math.round(viewport().width * (0.2 + Math.random() * 0.6)) + 'px;' +
            'background:' + colors[i % colors.length] + ';');
          doc.body.appendChild(c);
          if (typeof c.animate === 'function') {
            c.animate([{ transform: 'translate(0,0) rotate(0deg)', opacity: 1 },
              { transform: 'translate(' + ((Math.random() - 0.5) * 300) + 'px,' + (150 + Math.random() * 250) + 'px) rotate(' +
                (Math.random() * 720) + 'deg)', opacity: 0 }], { duration: 1200 + Math.random() * 600, easing: 'ease-out' });
          }
          (function (node) {
            root.setTimeout(function () { if (node.parentNode) node.parentNode.removeChild(node); }, 1900);
          })(c);
        }
      },
    };
  }

  // o.careFx (optional): the 3D care effects (SA.render.createCareFx); enables the care loop.
  function start(o) {
    o = o || {};
    var ctl = null, pill = null;
    var view = createView(o.doc, {
      replay: function () { if (pill && pill.replay()) return; if (ctl) ctl.replay(); },
      feed: function (id) { if (careFlow) careFlow.onFeed(id); },
      gated: !!(o.nearby && o.mission && SA.missionFlow && SA.taskGate),
    });
    var careFlow = o.care || null, encFlow = null;
    if (!careFlow && o.careFx !== undefined && SA.careFlow && SA.care) {
      careFlow = SA.careFlow.create({ care: SA.care.create(), view: view, fx: o.careFx, audio: o.audio, later: o.later,
        react: function (id, name) { if (o.fx && o.fx.play) o.fx.play(id, name); },
        helpLine: function (id) { return encFlow && encFlow.helpLine ? encFlow.helpLine(id) : null; },      // AS-0540: a wrong item shows the help line
        onFinish: function (task) { if (ctl && ctl.onCareFinish) ctl.onCareFinish(task); },      // AS-0267: Replay in the gap names the upcoming card
        onDone: function (task) {
          // A 'help' mission step ends with its care task (SA.missionRuntime, AS-0230).
          if (SA.missionRuntime && task) { try { SA.missionRuntime.report({ type: 'helped', animal: task.animalId, careTask: task.taskId }); } catch (e) { /* missions never break play */ } }
          // A roaming encounter's help (AS-0245): logged as a rescue and resolved; the card then clears like any finished small task.
          if (encFlow && encFlow.onCareDone(task)) { if (ctl) ctl.begin(); return; }
          // Any other finished care task is one rescue in the log (AS-0276); a newly earned badge toasts like an encounter's.
          var logged = SA.careFlow.logRescue(task);
          if (logged && logged.earned && logged.earned.length) view.toast(logged.earned.map(function (b) { return b.icon; }).join(' ') + ' ' + logged.earned[0].es);
          if (!ctl) return; if (ctl.onCareDone) ctl.onCareDone(task); else ctl.begin(); } });
    }
    // o.mission (SA.mission): the rescue flow (find, help, photo; game/ui/mission-flow.js) drives the card instead of a plain round.
    // o.nearby = { player(), animals() } (AS-0225): gated free roam (AS-0246): no clue round starts by itself; only encounters show, near
    // their animal (SA.taskGate; main.js polls ctl.updateTasks()).
    var gated = !!(o.nearby && o.mission && SA.missionFlow && SA.taskGate);
    // AS-0637: a whole-animal tap that no round, care task or mission step took gets its name (voice + "🦊 el zorro" bubble) and a hop.
    // AS-0642: a clue round's wrong pick uses the same feedback (the controller gets it as `tap`).
    var tapFx = SA.animalTap ? SA.animalTap.create({ toast: view.toast, track: o.track,
      say: function (key) { var a = o.audio || SA.audio; if (a && a.say) a.say(key); },
      hop: function (id, reaction) { if (o.fx && o.fx.play) o.fx.play(id, reaction); } }) : null;
    var common = { tap: tapFx, view: view, fx: o.fx, audio: o.audio, later: o.later, biomeFx: o.biomeFx, care: careFlow, onProgress: o.onProgress, pin: o.pin };
    ctl = o.mission && SA.missionFlow ? SA.missionFlow.create(Object.assign({ mission: o.mission, gated: gated }, common))
      : createController(Object.assign({ game: o.game || SA.round.create() }, common));
    ctl.careFlow = careFlow;      // AS-0513: SA.stuckFlow nudges a care task and counts it
    SA.picking.onPick(function (p) {
      var res = ctl.onPick(p);
      if (tapFx && (!res || res.status === 'ignored')) tapFx.feedback(p);
      return res;
    });
    ctl.begin();
    // Easter-egg unlocks: a toast plus confetti (the 3D reveal and sounds are done by SA.unlockFlow).
    ctl.celebrate = function (msg) { view.toast(msg); view.confetti(); };
    ctl.toast = view.toast;   // a short line with no confetti (SA.missionFragile's "¡Despacio!")
    // Refresh the star badge after spending or refunding (hotbar habitat building).
    ctl.setStars = view.setStars;
    ctl.pulseReplay = view.pulseReplay; ctl.replayVisible = view.replayVisible;      // AS-0625: the idle nudge beats the 🔊 pill
    // On a story mission only the mission shows: the pill follows the current step (main.js polls ctl.updatePill() each frame).
    if (gated) {
      // Roaming encounters (AS-0179/0245): animals needing small help, through the same gate, ring and care flow.
      if (careFlow && SA.encounters && SA.encounterFlow) {
        encFlow = SA.encounterFlow.create({ encounters: SA.encounters.create(), care: careFlow, audio: o.audio, track: o.track,
          later: o.later || function (fn, ms) { return root.setTimeout(fn, ms); },
          onEarned: function (rows) { view.toast(rows.map(function (b) { return b.icon; }).join(' ') + ' ' + rows[0].es); } });
        if (ctl.pause) {
          var basePause = ctl.pause;
          ctl.pause = function () { encFlow.cancel(); return basePause.apply(ctl, arguments); };      // a story mission: encounters wait
        }
        ctl.encounterNeeds = encFlow.needs;
      }
      var gate = SA.taskGate.create({ flow: ctl, game: o.mission, view: view, player: o.nearby.player, animals: o.nearby.animals, track: o.track,
        encounters: encFlow });
      ctl.updateTasks = gate.update;
      // What the 3D task ring shows (AS-0226): the animal the gate shows a task for, and whether that round just finished.
      ctl.taskShown = function () {
        var sh = gate.shown();
        if (!sh) return null;
        var cur = o.mission.current();
        return { animalId: sh.animalId, instanceId: sh.instanceId || sh.animalId, kind: sh.kind, done: !!(cur && cur.done) };
      };
    }
    if (SA.missionPill) {
      pill = SA.missionPill.create({ view: view, audio: o.audio });
      ctl.updatePill = pill.update;
    }
    ctl.snapshot = view.snapshot;      // the white flash + framed photo card (the camera shutter, AS-0416)
    return ctl;
  }

  SA.prompt = { NEXT_MS: NEXT_MS, AUTO_HINT_MS: AUTO_HINT_MS, iconFor: iconFor, createController: createController, createView: createView, start: start };
})(typeof window !== 'undefined' ? window : globalThis);
