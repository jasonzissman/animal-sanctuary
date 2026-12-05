/* SA.careFlow: wires a care task (SA.care) to the prompt view, audio and the 3D care effects. Pure wiring with
 * injectable collaborators, so it is unit-tested in node:vm with stubs.
 *
 *   var flow = SA.careFlow.create({ care, view, fx?, audio?, later?, onDone?, react?, inventory? })
 *   (react(animalId, reaction) plays an animal reaction; inventory defaults to SA.inventory)
 *   flow.offer(animalId, force?, kind?, quiet?) -> boolean   (quiet: do not speak the prompt; an encounter speaks its own call first) maybe starts a task (force = no random chance, kind = only that task kind; shows "Lava las patas" with the tool's icon, speaks it, makes
 *                                     the part rub-able); false when no task was started
 *                                     AS-0700: offer() puts the task's tool in hand when the child owns it (las pinzas for a thorn; not over a placed prop), and an
 *                                     empty-hand tap on the task's part equips it and counts that tap, so the hotbar selection always matches what the care logic uses.
 *                                     AS-0701: in a thorn task (cue 'limp') only the thorny paw counts (SA.thornPaw: its leg or foot; a pick without an index counts);
 *                                     a tap on another paw returns { status: 'nudge' }: wobble + "¡Esta pata!" + fx.point(), no tug, no miss, no penalty.
 *   flow.active()                   a task is in progress     flow.current() the task | null     flow.nudge() counts one stuck-nudge hint (SA.stuckFlow, AS-0513)
 *   flow.peek(animalId, kind?)        AS-0477: the upcoming task { text, kind, ... } without starting it (SA.care.peek); the task that then starts is that one.
 *                                     mission-flow's Replay in the gap between two help tasks speaks its text
 *   flow.onPick({ animalId, part, item? })  routes a Space/click/tap/rub with the equipped item: the right tool on the right
 *                                     part (action table, game/data/actions.js) plays the action's sfx and reaction and takes
 *                                     spots away; any other pairing = boing + the tool and part names toasted and spoken (no
 *                                     penalty). The last rub celebrates, awards the star (in SA.care), calls onDone after NEXT_MS.
 *                                     On a feed task the item must be a food from the inventory: it is given and used up.
 *                                     A wrong PART (res.part !== task.part) also lights up the asked-for part for ~1.5 s (SA.partHint, AS-0492).
 *   flow.rebrush(pick) -> boolean     a brush on an already-shiny animal with no task on it: small sparkle + happy hop + phrase, no task (AS-0464);
 *                                     the controllers (game/ui/prompt.js, mission-flow.js) call it first and stop when it is true
 *   flow.onFeed(foodId)              feed task: a tray food was tapped; the asked food is counted aloud, anything else
 *                                     bounces back with a giggle and its name (no penalty); exactly `count` finishes
 *   (desenredar: "Quita la hoja de las alas"; each tug pulls a leaf bit off; the last one calls fx.fly(animalId), gives nothing
 *   (the leaf just falls and fades; an action's optional `gives` item still goes to the inventory) and speaks the action's `say` ("¡Ya puede volar!"))
 *   SA.careFlow.logRescue(task, deps?) the rescue-log entry for a finished task (AS-0276); prompt.js calls it from onDone (not for encounters)
 *   (AS-0542: a multi-tap task (rubs > 1) keeps SA.needHelp.progress: each right tap fills the card's progress bar (AS-0694), sparkles, posts the cheer as an
 *   instruction in SA.careHudSlot (AS-0712; it shows as the card's line) and speaks "¡Bien! ¡Otra vez!" / "¡Casi!" instead of the instruction; a miss changes nothing. fx.scrub's result = bits removed;
 *   with none, fx.sparkle() (optional) bursts on the part)
 *   flow.cancel()               a story mission started (SA.focus): the task on screen is put away quietly (no star, no miss)
 *   flow.replay()                   speaks the prompt again (a feed ask word by word, pulsing each food: view.pulseFood(id))
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  var NEXT_MS = 2200;
  var REBRUSH_SAY_MS = 3000;  // a repeated brushing of a shiny animal speaks its phrase at most this often
  var WORD_GAP_MS = 900;     // pause between the spoken tool name and part name

  function create(o) {
    var care = o.care, view = o.view, fx = o.fx, audio = o.audio || SA.audio;
    var later = o.later || function (fn, ms) { return root.setTimeout(fn, ms); };

    function say(key, done) {
      try {
        if (audio && audio.say) { if (done) audio.say(key, done); else audio.say(key); return; }
      } catch (e) { /* silent */ }
      if (done) done();
    }
    function sfx(name, vol, rate) { try { if (audio && audio.sfx) { if (vol === undefined) audio.sfx(name); else audio.sfx(name, vol, rate); } } catch (e) { /* silent */ } }
    // AS-0694: each filled step of the progress bar pops one step higher (1.0, 1.15, 1.3 ... capped at 1.9; SA.audio.sfx rate)
    function stepPop(n) { sfx('pop', 0.7, Math.min(1.9, 1 + 0.15 * (n - 1))); }
    var FLASH_MS = 650;      // the full bar flashes this long before the card goes away (the celebration shows meanwhile)
    function stars() { return SA.save.get().stars; }

    // AS-0710: the one care-message slot (SA.careHudSlot). A task begins it, posts its title; the tool hint, nudges and wrong-pairing lines are
    // instructions (view.instruct(text)); the part pill is posted by render/picking.js. The priority rule is in the slot only.
    function slot() { return o.slot || (SA.careHudSlot && SA.careHudSlot.shared) || null; }

    // An instruction line (the tool hint, a nudge, a wrong-pairing name): the view's instruct() (the slot's top priority), else a plain toast.
    // AS-0711: during a task the merged card (SA.careCard) IS the one message: an instruction replaces its line for ~1.8 s.
    function card() { return o.card || (SA.careCard && SA.careCard.shared) || null; }
    function instruct(text) {
      var c = card(), sl = slot();
      // AS-0712: the line is an 'instruction' in the one care-message slot too (the cheer, a hint, a nudge), so no toast / chip / pickup / cue shows
      // beside the card while it is up; the card itself shows the words (its line stays up as long as the slot's instruction, SA.careCard.LINE_MS).
      if (c && c.active()) { if (sl) sl.post({ kind: 'instruction', channel: 'card', text: String(text), ttl: (SA.careCard && SA.careCard.LINE_MS) || 1800 }); c.instruct(text); return; }
      if (typeof view.instruct === 'function') view.instruct(text); else view.toast(text);
    }
    // The part word shown in the card ("🐾 las patas"): the label SA.picking gives a tapped part, else the part's own Spanish label.
    function partLabel(task) {
      if (!task.part || task.kind === 'alimentar') return null;
      try {
        var l = SA.picking && SA.picking.labelFor ? SA.picking.labelFor(task.animalId, task.part, false) : null;
        if (l && l.es) return { icon: l.icon || '🐾', es: l.es };
        var def = SA.data.get('parts', task.part);
        return def && def.label ? { icon: def.icon || '🐾', es: def.label.es } : null;
      } catch (e) { return null; }
    }

    function vcall(name, arg) { if (typeof view[name] === 'function') view[name](arg); }
    function food(id) { return SA.data.get('foods', id); }

    // The icon of the tool that fits the task (🪮, the drawn botella), or an open hand: the prompt shows what to hold.
    // AS-0694: the icon at the full end of the card's progress bar: a feed task's food, else the task data's goalIcon (game/data/care.js).
    function goalIcon(task) {
      try {
        if (task.kind === 'alimentar') return food(task.food).icon;
        var def = SA.data.get('careTasks', task.taskId);
        return def && def.goalIcon ? def.goalIcon : '✨';
      } catch (e) { return '✨'; }
    }
    function itemDef(id) { try { return id ? SA.data.get('items', id) : null; } catch (e) { return null; } }
    function toolIcon(task) {
      if (SA.missionCard) return SA.missionCard.helpIcon(task);      // the one step -> icon mapping (game/mission-card.js)
      var it = task.item && task.item !== 'hands' && task.item !== 'food' ? itemDef(task.item) : null;
      return it ? it.icon : '✋';
    }

    // AS-0700: a task that needs a tool (las pinzas on a thorn, el cepillo, la botella) picks it up for the child: the hotbar selection is what
    // SA.picking sends as `item`, so with ✋ selected the paw taps were empty-hand taps and nothing counted. Returns true when the tool is now in hand.
    // Only a tool the child owns; a habitat item being placed is left alone (the empty-hand fallback in onPick then covers the first tap).
    function equipNeeded(task) {
      var need = SA.toolHint && SA.toolHint.neededItem ? SA.toolHint.neededItem(task) : null, inv = o.inventory || SA.inventory;
      if (!need || !inv || !inv.equip || !inv.equipped || !inv.count || inv.count(need) < 1) return false;
      if (inv.equipped() === need) return true;
      try {
        if (SA.hotbar && SA.hotbar.armedProp && SA.hotbar.armedProp()) return false;
        return !!inv.equip(need);
      } catch (e) { return false; }      // the inventory never breaks play
    }

    function offer(animalId, force, kind, quiet) {
      // A story mission is running: no random care offer. A forced offer (the mission's own 'help' step) always works (AS-0222).
      if (!force && SA.focus && !SA.focus.allowsSmall()) return false;
      var task = care.maybeStart(animalId, force, kind);
      if (!task) return false;
      if (SA.picking && SA.picking.setActiveTask) SA.picking.setActiveTask(task);   // its animal's parts become aimable (AS-0128)
      if (SA.needHelp && SA.needHelp.progress) SA.needHelp.progress.start(task);    // AS-0542: the card's bar for a multi-tap task
      if (fx) fx.show(task);
      var sl = slot();
      if (sl) { sl.begin(); sl.post({ kind: 'title', channel: 'card', text: task.text }); }   // the task card: shown unless an instruction is up
      equipNeeded(task);               // AS-0700: las pinzas / el cepillo / la botella are already in hand when the task appears
      var cd = card();                 // AS-0711: the ONE merged card: tool icon + the short line + the part word + the progress bar
      if (cd) cd.begin({ icon: task.kind === 'alimentar' ? food(task.food).icon : toolIcon(task), text: task.text, part: partLabel(task), total: task.kind === 'alimentar' ? task.count : task.rubs, goal: goalIcon(task) });
      if (task.kind === 'alimentar') {
        view.showCare({ text: task.text, icon: food(task.food).icon, stars: stars() });
        vcall('showFeed', { count: task.count, given: 0, icon: food(task.food).icon,
          items: task.items.map(function (it) { return { icon: food(it.food).icon, count: it.count, given: 0 }; }),
          tray: task.tray.map(function (id) { return { id: id, icon: food(id).icon, label: SA.vocab.get('food:' + id).es }; }) });
      } else {
        // brushing, petting and tugging are rubbed; a drink is a single tap on the head
        if (task.kind !== 'beber' && SA.picking && SA.picking.setRubTarget) SA.picking.setRubTarget(task.animalId, task.part);
        view.showCare({ text: task.text, icon: toolIcon(task), stars: stars() });
      }
      if (!quiet) speakTask(task);      // quiet: SA.encounterFlow speaks the animal's call and hint first, then replay()
      return true;
    }

    function finish(res) {
      var finished = care.current();      // handed to onDone: a rescue mission needs to know which task ended
      stopSeq();
      if (SA.needHelp && SA.needHelp.progress) SA.needHelp.progress.tap(res);       // bar full for the celebration; ended when the task is put away
      if (SA.picking && SA.picking.setActiveTask) SA.picking.setActiveTask(null);
      if (SA.picking && SA.picking.setRubTarget) SA.picking.setRubTarget(null);
      if (fx) fx.scrub(0);
      vcall('hideFeed');
      var sl = slot();
      if (sl) { sl.release('instruction'); sl.release('title'); }   // done: the card and any hint step aside for the celebration toast
      var cd = card(), cs = cd && cd.state ? cd.state() : null, flash = !!(cs && cs.total > 1);
      if (flash) { cd.setProgress(cs.total); stepPop(cs.total); }      // AS-0694: the last step fills to full and flashes, then the card goes
      else if (cd) cd.end();
      sfx(res.sfx || 'pop');
      react(res.animalId, res.reaction);
      view.celebrate({ icon: '✨', stars: res.stars });
      view.confetti();
      // A visible cue (action.cue) is over: a tangled bird flies a happy loop, a limping animal walks normally again; the
      // action's `gives` item is yours and its `say` phrase is spoken ("¡Ya puede volar!", "¡Ya camina bien!").
      if (res.cue && fx && fx.free) fx.free(res.animalId, res.cue);
      else if (res.tangled && fx && fx.fly) fx.fly(res.animalId);
      var inv = o.inventory || SA.inventory;
      if (res.gives && inv && inv.add) { try { inv.add(res.gives, 1); } catch (e) { /* inventory never breaks play */ } }
      var phrase = res.say && SA.vocab && SA.vocab.get(res.say);
      view.toast((phrase ? phrase.es : '¡Muy bien!') + ' ⭐');
      say(phrase ? res.say : 'phrase:muybien');
      if (o.onFinish) { try { o.onFinish(finished); } catch (e) { /* a hook never breaks play */ } }
      later(function () {
        if (SA.needHelp && SA.needHelp.progress && !care.active()) SA.needHelp.progress.end();
        if (sl && !care.active()) sl.end();      // a newer task may already have begun the slot again
        if (fx) fx.hide();
        if (o.onDone) o.onDone(finished);
      }, NEXT_MS);
      if (flash) later(function () { if (!care.active() && card()) card().end(); }, FLASH_MS);
    }

    function react(animalId, name) { try { if (o.react && animalId && name) o.react(animalId, name); } catch (e) { /* silent */ } }

    // A wrong tool or part: a funny harmless reaction, then the Spanish names ("el cepillo", "las patas") are said and shown.
    function wrongPairing(animalId, itemKey, itemEs, part) {
      sfx('boing');
      react(animalId, 'wobble');
      // AS-0540: helping a roaming animal's need: the wrong item gets the same short help line as the bubble ("🍓 Dale comida"), never a "wrong" message.
      var help = null;
      try { help = o.helpLine ? o.helpLine(animalId) : null; } catch (e) { help = null; }
      if (help) {
        instruct(help.icon + ' ' + help.text); say(help.key);
        // AS-0541: a tool tried on a hands task (belly rub): the hotbar slot of the held tool pulses ~2 s ("put it away"), no message.
        if (itemKey && help.need && SA.needHelp && SA.needHelp.pulseHands) SA.needHelp.pulseHands(help.need);
        return;
      }
      var partDef = part && SA.data.get('parts', part);
      instruct('🙈 ' + (itemEs ? itemEs + ' · ' : '') + (partDef ? partDef.label.es : ''));
      var keys = (itemKey ? ['item:' + itemKey] : []).concat(partDef ? ['part:' + part] : []);
      keys.forEach(function (k, i) { if (i) later(function () { say(k); }, WORD_GAP_MS); else say(k); });
    }

    // Empty hands on the right part of a task that needs a tool (las pinzas on a thorn): a gentle "Usa las pinzas" with the tool's
    // icon, a wobble, and the tool's hotbar slot lights up (SA.toolHint). Never a penalty. Returns false when no hint applies.
    function toolHint(task) {
      var it = task.item && task.item !== 'hands' && task.item !== 'food' ? itemDef(task.item) : null;
      if (!it || !SA.toolHint) return false;
      var h = SA.toolHint.show(task.item);
      if (!h) return false;
      sfx('boing');
      react(task.animalId, 'wobble');
      instruct(h.icon + ' ' + h.text);
      say('item:' + task.item);
      return true;
    }

    // AS-0701: a tap on a paw WITHOUT the thorn. No tug, no miss counted (the task is untouched), no telemetry: a funny wobble, "¡Esta pata!"
    // (spoken) and the thorny paw bobs (fx.point, optional). Returns { status: 'nudge' } so callers can tell it from a miss.
    var lastNudgeSay = -1e9;
    function nudgePaw(task) {
      var n = SA.thornPaw.nudge();
      sfx('boing');
      react(task.animalId, 'wobble');
      instruct(n.icon + ' ' + n.text);
      var t = clockNow();
      if (t - lastNudgeSay >= REBRUSH_SAY_MS) { lastNudgeSay = t; say(n.key); }   // the spoken line at most every 3 s on rapid taps
      if (fx && fx.point) { try { fx.point(); } catch (e) { /* the cue never breaks play */ } }
      return { status: 'nudge', animalId: task.animalId, part: task.part };
    }

    // AS-0251: after the funny wrong-tool reaction, the hotbar slot of the tool the task needs pulses for ~2 s (purely visual, no text).
    function pulseNeeded(task, res) {
      if (res.reason !== 'tool' || !SA.toolHint || !SA.toolHint.neededItem) return;
      var need = SA.toolHint.neededItem(task);
      if (need) SA.toolHint.pulse(need);
    }

    // Brushing an animal that is ALREADY shiny (AS-0464): a small sparkle, a happy hop and its "¡Qué bonito/a!" (at most every 3 s);
    // no care task is created or completed. The decision is pure (SA.shine.isRebrush); true when it handled the pick.
    var lastRebrush = -1e9, clockNow = o.now || function () { return Date.now(); };
    function rebrush(p) {
      if (!SA.shine || !SA.shine.isRebrush(p, care.active() ? care.current() : null)) return false;
      SA.shine.sparkle(p.animalId);
      sfx('chime');
      react(p.animalId, 'boing');
      var t = clockNow();
      if (t - lastRebrush >= REBRUSH_SAY_MS) {
        lastRebrush = t;
        var a = SA.data.get('animals', p.animalId);
        if (a) say(SA.shine.phraseKey(a.name.gender));
      }
      return true;
    }

    function onPick(p) {
      var cur = care.current();
      if (cur && cur.kind === 'alimentar') return onFeedPick(cur, p);
      // AS-0701: another paw of the same animal (any item, or empty hands): a gentle "this one", not a tug and not a miss. This runs BEFORE
      // the AS-0700 auto-equip so an empty-hand tap on the wrong paw never picks up the tool or counts.
      if (cur && !cur.done && cur.cue === 'limp' && p && p.animalId === cur.animalId && p.part === cur.part && SA.thornPaw && !SA.thornPaw.owns(cur.animalId, p)) {
        return nudgePaw(cur);
      }
      // AS-0700: empty hands on the right part of a tool task while the child owns the tool: pick it up and count this very tap
      // (a pre-reader never has to find the hotbar slot). Without the tool in the bag the gentle "Usa ..." hint below still shows.
      if (cur && !cur.done && p && p.animalId === cur.animalId && !p.item && p.part === cur.part && equipNeeded(cur)) {
        p = { animalId: p.animalId, part: p.part, side: p.side, index: p.index, item: SA.toolHint.neededItem(cur) };
      }
      var res = care.tap(p);
      if (res.status === 'scrub') {
        sfx(cur.sfx || 'splash');
        react(cur.animalId, cur.reaction);
        var removed = fx ? fx.scrub(res.spotsLeft) : 0;
        if (fx && !removed && fx.sparkle) fx.sparkle();      // AS-0542: a sparkle on the part even when no bit comes off (a pet or brush)
        // AS-0542: a short cheer replaces the instruction (never repeated after a success): "¡Bien! ¡Otra vez!", "¡Casi!" before the last.
        // AS-0710: a right tug means the instruction (the part pill render/picking.js just posted, the tool hint) has done its job: it steps
        // aside so the card with its progress bar is the one message on screen while the dot fills.
        var sl = slot();
        if (sl) sl.release('instruction');
        var pr = SA.needHelp && SA.needHelp.progress ? SA.needHelp.progress.tap(res) : null;
        if (pr && card()) { card().setProgress(pr.filled); stepPop(pr.filled); }      // AS-0711/AS-0694: the bar in the card fills, each step a higher pop
        // AS-0712: the cheer is an instruction in the slot (instruct()), no longer a text swap in the old pill (view.cheer).
        if (pr && pr.cheer) { instruct(pr.cheer.es); say(pr.cheer.key); }
      } else if (res.status === 'wrong') {
        if (!(res.reason === 'tool' && !res.item && res.part === cur.part && toolHint(cur))) {
          wrongPairing(cur.animalId, res.item, res.itemLabel, res.part);
          pulseNeeded(cur, res);
          if (SA.partHint) SA.partHint.trigger(cur, res);   // AS-0492: the asked-for part glows ~1.5 s after the funny reaction
        }
      } else if (res.status === 'done') {
        finish(res);
      }
      return res;
    }

    // Feeding by hand: Space with a food item equipped gives it to the animal and uses it up. Anything else held (a tool, or
    // empty hands) is a funny miss that names it. Foods only leave the inventory when the animal accepts them.
    function onFeedPick(task, p) {
      if (!p || p.animalId !== task.animalId) return { status: 'ignored' };
      var held = typeof p.item === 'string' && p.item ? p.item : null;
      if (!held || !SA.data.get('foods', held)) {
        var it = itemDef(held);
        wrongPairing(task.animalId, held, it ? it.name.es : null, p.part);
        return { status: 'wrong', reason: 'tool', item: held };
      }
      var inv = o.inventory || SA.inventory;
      if (inv && inv.count && inv.count(held) < 1) return { status: 'ignored' };
      return onFeed(held, inv);
    }

    // A tray food was tapped: each right one is counted aloud ("uno, dos, tres"); anything else bounces back with a giggle.
    // `hand` (the inventory, when the food came from the player's hand) is where an accepted food is removed from.
    function onFeed(foodId, hand) {
      var res = care.feed(foodId, !!hand);
      if (hand && (res.status === 'fed' || res.status === 'done') && hand.remove) hand.remove(foodId, 1);
      if (res.status === 'fed' || res.status === 'done') {
        var t = care.current();
        sfx('pop');
        var item = t.items.filter(function (it) { return it.food === foodId; })[0];
        say('number:' + item.given);        // counts each asked food on its own: "uno, dos" fresas, then "uno" zanahoria
        if (card() && res.status === 'fed') { card().setProgress(t.given); stepPop(t.given); }      // AS-0694: the feed count fills the bar too
        vcall('updateFeed', { given: t.given, items: t.items.map(function (it) { return { given: it.given }; }) });
        if (res.status === 'done') finish(res);
      } else if (res.status === 'wrong') {
        sfx('giggle');
        vcall('bounceFood', foodId);
        instruct('😄 ' + res.label);
        say('food:' + foodId);
      }
      return res;
    }

    // Replay of a feed ask: each task.words key is spoken in turn and its tray food pulses (SA.wordSeq, pure timing).
    // Without audio, or while muted, nothing extra happens. Other tasks (and no SA.wordSeq) speak the whole phrase.
    var seq = null;
    function stopSeq() { if (seq) { seq.cancel(); seq = null; } }
    function muted() { try { return !!(audio && audio.isMuted && audio.isMuted()); } catch (e) { return false; } }
    function replay() {
      var t = care.current();
      if (!t || !care.active()) return;
      speakTask(t);
    }
    // AS-0649: every task is spoken as its vocab keys (task.words: a feed ask's number/food words, else the verb phrase + the part), word by word.
    function speakTask(t) {
      stopSeq();
      if (!t || !t.words || !t.words.length) return;
      if (!SA.wordSeq) { t.words.forEach(function (key) { say(key); }); return; }   // no sequencer (a bare context): the keys in order
      if (!audio || !audio.say || muted()) return;
      var mine = seq = SA.wordSeq.play(t.words, {
        say: say, later: later,
        alive: function () { return care.active() && care.current() === t; },
        onWord: function (step) { if (step.food) vcall('pulseFood', step.food); },
        onEnd: function () { if (seq === mine) seq = null; }
      });
    }

    // A story mission starts while a task is on screen: put it away quietly (no star, no miss; highlight and tray removed).
    function cancel() {
      if (!care.active()) return false;
      stopSeq();
      care.cancel();
      if (SA.needHelp && SA.needHelp.progress) SA.needHelp.progress.end();
      if (SA.picking && SA.picking.setActiveTask) SA.picking.setActiveTask(null);
      if (SA.picking && SA.picking.setRubTarget) SA.picking.setRubTarget(null);
      if (fx) { fx.scrub(0); fx.hide(); }
      vcall('hideFeed');
      if (slot()) slot().end();
      if (card()) card().end();
      return true;
    }

    return { offer: offer, active: care.active, current: care.current, nudge: function () { return care.nudge ? care.nudge() : null; },
      peek: function (id, kind) { return care.peek ? care.peek(id, kind) : null; }, rebrush: rebrush, onPick: onPick, onFeed: onFeed, replay: replay, cancel: cancel };
  }

  // AS-0276: a finished care task is one rescue in the log (SA.rescueLog): the animal, the need word its task answers ('thorn', 'drink',
  // 'hungry'... from game/data/needs.js; none for a brush or a pet), its biome and whether it is night. Returns the log result
  // { added, earned } or null. Roaming encounters log themselves (SA.encounterFlow), so the caller skips those.
  function logRescue(task, deps) {
    deps = deps || {};
    try {
      if (!task || typeof task.animalId !== 'string') return null;
      var log = deps.log || SA.rescueLog, d = deps.data || SA.data;
      if (!log) return null;
      var animal = null, need = null;
      try { animal = d.get('animals', task.animalId); } catch (e) { /* unknown animal: no biome */ }
      try { need = d.all('needs').filter(function (n) { return n.care === task.taskId; })[0] || null; } catch (e) { /* no needs data */ }
      var night = false;
      try { night = !!(deps.daynight || SA.daynight).isNight(); } catch (e) { /* no day/night: daytime */ }
      var entry = { animalId: task.animalId, night: night };
      if (need) entry.need = need.word || need.id;
      if (animal && animal.biome) entry.biome = animal.biome;
      return log.record(entry);
    } catch (e) { return null; }   // the log never breaks play
  }

  SA.careFlow = { NEXT_MS: NEXT_MS, create: create, logRescue: logRescue };
})(typeof window !== 'undefined' ? window : globalThis);
