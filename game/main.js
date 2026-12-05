/* Game entry: builds the stage and runs the render loop. Loaded last by index.html. */
(function (root) {
  'use strict';
  var SA = root.SA;

  function start() {
    if (SA.audioUI) SA.audioUI.mount(root.document);
    var boot = root.document.getElementById('boot');
    var stage;
    try {
      stage = SA.render.createStage(root.THREE, root.document.getElementById('game'), { avatar: SA.save && SA.save.get().avatar });
    } catch (e) {
      if (boot) boot.textContent = '🐾 Necesitas un navegador con WebGL';
      if (root.SAT) root.SAT.track('render.unavailable', { message: String(e && e.message).slice(0, 200) });
      return;
    }
    // Scout & Spot starts right away; a failure here must never stop the render loop.
    function report(source, e) {
      if (root.SAT) root.SAT.track('error', { message: String(e && e.message).slice(0, 200), source: source, line: 0, stack: String(e && e.stack).slice(0, 500) });
    }
    // AS-0590 debug: index.html#at=x,z starts the player there (no hash, or a malformed one: nothing changes).
    try {
      if (SA.debug && stage.rig && stage.rig.teleport) { SA.debug.setHandler(stage.rig.teleport); SA.debug.applyHash(root.location && root.location.hash); }
    } catch (e) { report('debug.teleport', e); }
    // AS-0617 debug: index.html#follow=<animalId> starts with that animal following you, by a tree and a rock (combines with #at=).
    try {
      if (SA.debug && SA.debug.applyFollow && SA.decorPlan && SA.friend && stage.rig) SA.debug.applyFollow(root.location && root.location.hash, {
        friend: SA.friend, plan: SA.decorPlan.plan(), teleport: stage.rig.teleport, ref: stage.rig.getPlayer(),
        kindOf: function (id) { var d = SA.data.get('decor', id); return !d || !d.solid ? null : d.kind ? 'tree' : d.height && !d.prick ? 'rock' : null; } });
    } catch (e) { report('debug.follow', e); }
    // AS-0628 debug: index.html#canopy=<animalId> starts up the nearest palm with that animal perched in it (combines with #at=).
    try {
      if (SA.debug && SA.debug.applyCanopy && stage.climbTargets && stage.ambient && stage.rig) SA.debug.applyCanopy(root.location && root.location.hash, {
        trees: stage.climbTargets(), rig: stage.rig, ref: stage.rig.getPlayer(), perch: stage.ambient.debugPerch });
    } catch (e) { report('debug.canopy', e); }
    // AS-0629 debug: index.html#mission=<id>&step=<n> starts that mission at that step, the player by a tree and a rock, its followers beside them.
    try {
      if (SA.debug && SA.debug.applyMission && SA.missions && SA.missions.debugStart && SA.decorPlan && stage.rig) SA.debug.applyMission(root.location && root.location.hash, {
        missions: SA.missions, friends: SA.missionFriends, plan: SA.decorPlan.plan(), teleport: stage.rig.teleport, ref: stage.rig.getPlayer(),
        kindOf: function (id) { var d = SA.data.get('decor', id); return !d || !d.solid ? null : d.kind ? 'tree' : d.height && !d.prick ? 'rock' : null; } });
    } catch (e) { report('debug.mission', e); }
    var ctl = null, unlocks = null, hintFlow = null;
    // A soft pop on every animal / body-part pick (wrong picks also get their boing from the round/care controllers).
    try { SA.pickSfx.install(); } catch (e) { report('pickSfx.start', e); }
    // Easter eggs: hidden animals appear (fanfare + sparkles) when their data-defined condition is met.
    try {
      var flow = SA.unlockFlow.create({ group: stage.animals, fx: stage.fx, rig: stage.rig, celebrate: function (msg) { if (ctl && ctl.celebrate) ctl.celebrate(msg); } });
      unlocks = SA.unlocks.create({ onUnlock: flow.reveal });
      stage.onTreeTap = function (t) {
        unlocks.tap('tree', t.id, t.biome);
        if (SA.treeCue.shouldSparkle(unlocks.tapCount('tree', t.id, t.biome)) && stage.treeTap.sparkle) stage.treeTap.sparkle(t.id);
      };
    } catch (e) { report('unlocks.start', e); }
    // Every photo of an animal also keeps a small picture in IndexedDB (AS-0236); the album view that shows them comes next.
    try {
      if (SA.albumPics && SA.render.createPhotoCapture) {
        SA.albumPics.setCapture(SA.render.createPhotoCapture(root.THREE, { renderer: stage.renderer, scene: stage.scene, camera: stage.camera, animals: stage.animals,
          groups: function () { return stage.missionGroups ? stage.missionGroups() : []; },   // story animals placed by missions (AS-0349)
          extras: function () { return stage.photoExtras ? stage.photoExtras() : []; },   // the race medal belongs in the finish picture (AS-0363)
          special: { cielo: function () { return stage.skyView ? stage.skyView.capture() : null; } } }));   // the sky photo (AS-0371)
      }
    } catch (e) { report('photoCapture.start', e); }
    // Startup sweep (AS-0277): remove pictures a closed session left behind (stored but dropped from save.album). Best effort.
    try { if (SA.albumPics && SA.albumPics.sweep) SA.albumPics.sweep(); } catch (e) { report('albumPics.sweep', e); }
    var game = null, nearbyList = [], nearbyPool = [];   // reused by the nearby-animals callback below (AS-0286)
    // The rescue mission (SA.mission, played by SA.missionFlow): find an animal that fits, help it, then la cámara photo.
    try { game = SA.mission.create({ biome: function () { return SA.round.biomeForRig(stage.rig); } });
      // Your animal friend (AS-0175) leads the way whenever a hint is used (silhouette, biome glow or the arrow): it runs toward the nearest answer.
      var askHint = game.hint;
      game.hint = function () {
        var r = askHint.apply(this, arguments);
        try {
          var m = game.current && game.current(), ids = m && !m.done ? (m.answerIds && m.answerIds.length ? m.answerIds : [m.answerId]) : null;
          var obj = ids && SA.render.instances ? SA.render.instances.nearest(stage.animals, ids) : null;
          if (obj && SA.friend) SA.friend.hint({ x: obj.position.x, z: obj.position.z });
        } catch (e) { /* the friend never breaks a hint */ }
        return r;
      };
      ctl = SA.prompt.start({ doc: root.document, fx: stage.fx, careFx: stage.careFx, pin: stage.ambient, biomeFx: stage.biomeGlow,
        onProgress: function () { if (unlocks) unlocks.check(); }, mission: game,
        // Small tasks appear only near their animal (AS-0225): the gate reads where the player and the visible animals are.
        // AS-0255: every herd instance is listed under its species id; SA.render.instances.get resolves that id to the nearest one,
        // so the glow ring, need icon and care task land on the instance the player is walking up to.
        // AS-0286: the list and its entries are reused every frame (no filter/map allocation); consumers read it synchronously.
        nearby: { player: function () { var p = stage.rig.getPlayer(); if (p && SA.render.instances) SA.render.instances.setNear(p.x, p.z); return p; }, animals: function () {
          var kids = stage.animals.children, n = 0;
          for (var i = 0; i < kids.length; i++) {
            var g = kids[i];
            if (!g.visible) continue;
            var e = nearbyPool[n];
            if (!e) e = nearbyPool[n] = { id: '', instanceId: '', x: 0, z: 0 };
            nearbyList[n] = e;
            e.id = g.userData.animalId; e.instanceId = g.name; e.x = g.position.x; e.z = g.position.z;
            n++;
          }
          nearbyList.length = n;
          return nearbyList;
        } } });
      if (ctl.taskShown) stage.getTask = ctl.taskShown;      // the glow ring round the current small-task animal (AS-0226)
      if (ctl.encounterNeeds) stage.getNeeds = ctl.encounterNeeds;      // floating need icons over animals that ask for help (AS-0245)
      game = ctl.game || game;     // the round-like adapter that hint arrow and biome reroll read
    } catch (e) { report('prompt.start', e); }
    // Gentle arrow toward the target animal when it is off-screen after ~10 s (counts as a hint when tapped).
    try { if (game) hintFlow = SA.hintFlow.create({ doc: root.document, game: game, animals: stage.animals, rig: stage.rig, camera: stage.camera }); }
    catch (e) { report('hintFlow.start', e); }
    // Gentle stuck nudge (AS-0513): ~8 s without a correct answer pulses the target's glow; ~15 s widens it and replays the prompt.
    var stuckFlow = null;
    try {
      if (game && ctl && SA.stuckFlow) {
        stuckFlow = SA.stuckFlow.create({ game: game, care: ctl.careFlow, replay: function () { ctl.replay(); },
          busy: function () { return !!(SA.audio && SA.audio.speaking && SA.audio.speaking()); },
          paused: function () { return SA.picking.isPaused(); } });
      }
    } catch (e) { report('stuckFlow.start', e); }
    // Camera settles in another biome for ~2 s with no pick yet: gently start a new round from there.
    var rerollWatch = null;
    try {
      if (game && ctl && SA.reroll) {
        rerollWatch = SA.reroll.createWatcher({ game: game,
          biome: function () { return SA.round.biomeForRig(stage.rig); },
          canReroll: function () { return ctl.canReroll() && !SA.picking.isPaused(); },
          onReroll: function () { ctl.reroll(); } });
      }
    } catch (e) { report('reroll.start', e); }
    // One focus rule (SA.focus): a story mission started at the station board puts the small task on screen away quietly;
    // when it is done or abandoned, small tasks start again. Polled once per frame in loop().
    try {
      if (SA.focus && ctl) SA.focus.onChange(function (mode) {
        if (mode === 'mission') { if (ctl.pause) ctl.pause(); } else ctl.begin();
      });
    } catch (e) { report('focus.start', e); }
    // Live game events drive the active story mission (AS-0230): picks/photos, talking to the scientist, pickups and care tasks
    // (the last two report from their own modules). The pill then shows and speaks each new step; the finish cheers once.
    var rt = SA.missionRuntime || null;
    try {
      if (rt) {
        rt.celebrateHook = function () { if (ctl && ctl.celebrate) ctl.celebrate('¡Lo lograste! ⭐'); };
        rt.onStars = function (n) { if (ctl && ctl.setStars) ctl.setStars(n); };
        // The baby reached mamá (AS-0235): one short line with an icon and confetti; SA.missionReunion speaks the family words.
        if (SA.missionReunion) SA.missionReunion.onReunion = function () { if (ctl && ctl.celebrate) ctl.celebrate('💕 ¡La familia está junta!'); };
        // The egg hatched (AS-0315): one short line; the call and words are spoken by SA.missionHatch.
        // Mission stickers (missions 2-12) are no longer toasted here: the earn pop-up (SA.stickerPop, AS-0168) is the only celebration (AS-0368).
        if (SA.missionHatch) SA.missionHatch.onHatch = function () { if (ctl && ctl.celebrate) ctl.celebrate('🐥 ¡Pío pío!'); };
        // The scientist hands over the flower crown (mission 4, AS-0326); SA.missionRuntime speaks "la corona".
        // Winning the race: the one short line "🏅 ¡Ganaste!" (the medal over the player is drawn by game/render/mission-race.js) (AS-0356).
        // The sky view's controls pause the world's taps while the view is open (mission 12, AS-0371).
        if (SA.skyViewUi) SA.skyViewUi.create(root.document, { onToggle: function (on) { SA.picking.setPaused(on); } });
        if (SA.missionRace) SA.missionRace.onMedal = function () { if (ctl && ctl.celebrate) ctl.celebrate('🏅 ¡Ganaste!'); };
        // Mission 7 census (AS-0341): a la cámara shot of an animal ticks the list (the trait word is spoken by SA.missionCensus).
        if (SA.missionCensus) {
          SA.missionCensus.onTick = function (r) { if (ctl && ctl.celebrate && r && r.entry) ctl.celebrate(r.entry.icon + ' ' + r.entry.value); };
          // AS-0417: the shutter emits one pick per listed animal in the frame, so one photo can tick several entries.
          SA.picking.onPick(function (p) { if (SA.photo && SA.photo.isShot(p)) SA.missionCensus.photo(p.animalId, { recorded: p.recorded === true }); });
        }
        rt.onGive = function (id) { if (id === 'corona' && ctl && ctl.celebrate) ctl.celebrate('👑 ¡La corona!'); };
        SA.picking.onPick(rt.onPick);
        if (SA.npc && SA.npc.onTalk) SA.npc.onTalk(function () { rt.report({ type: 'talked', who: 'scientist' }); return false; });
      }
    } catch (e) { report('missionRuntime.start', e); }
    // Mission compass (AS-0228): a big arrow toward the current step's world target (the piglet, then mamá), turning with the camera.
    // Idle nudge (AS-0624): ~20 s without input, the arrow beats once with a glow; any input stops it. The same idle clock feeds session.end.
    var idle = null;
    try {
      if (SA.idleNudge) {
        idle = SA.idleNudge.create();
        ['keydown', 'pointerdown', 'touchstart', 'wheel'].forEach(function (n) { root.addEventListener(n, function () { if (idle) idle.input(); }, { capture: true, passive: true }); });
        if (root.SAT && root.SAT.setContext) root.SAT.setContext(function () {
          var a = SA.missions && SA.missions.active ? SA.missions.active() : null;
          return SA.idleNudge.context(a, SA.picking.isPaused(), idle.idleSeconds());
        });
      }
    } catch (e) { report('idle.start', e); }
    var nudge = { pulse: false, t: 0 }, arrowShown = false, arrowReason = 'none', idleDrive = null;
    // AS-0625: when the arrow is hidden (a noArrow step, or the target is near and on screen) the same pulse glows the target or beats the 🔊 pill.
    try {
      if (SA.idleNudge && SA.idleNudge.driver && SA.stuckNudge) {
        idleDrive = SA.idleNudge.driver({
          target: function () { return stuckFlow && stuckFlow.target ? stuckFlow.target() : null; },
          canReplay: function () { return !!(ctl && ctl.replayVisible && ctl.replayVisible()); },
          highlight: function (info) { SA.stuckNudge.setActive(info); },
          active: function () { return SA.stuckNudge.active(); },
          replay: function (b) { if (ctl && ctl.pulseReplay) ctl.pulseReplay(b); } });
      }
    } catch (e) { report('idle.drive.start', e); }
    // First-minute guide (AS-0661): the arrow points at the nearest animal that needs help (and again after each finished task), with one short
    // spoken Spanish phrase (SA.guide). It yields to a running mission, an open card and the care task itself.
    var guide = null, guideRes = null, guideSay = false, guideNeeds = [], startKey, pathView = null, pathClock = 0;
    try { if (SA.guide) guide = SA.guide.create(); } catch (e) { report('guide.start', e); }
    // AS-0684: on a fresh save, pulsing ground arrows lead from the kid to the Misiones board (or the animal in need) until a mission starts.
    try { if (SA.render && SA.render.createGuidePath && root.THREE) pathView = SA.render.createGuidePath(root.THREE, { scene: stage.scene }); } catch (e) { report('guidePath.start', e); }
    function updateGuide(dt) {
      var list = ctl && ctl.encounterNeeds ? ctl.encounterNeeds() : [], n = 0;
      for (var i = 0; i < list.length; i++) {
        var g = SA.render && SA.render.instances ? SA.render.instances.get(stage.animals, list[i].instanceId || list[i].animalId) : null;
        if (g && g.position) guideNeeds[n++] = { animalId: list[i].animalId, instanceId: list[i].instanceId, x: g.position.x, z: g.position.z };
      }
      guideNeeds.length = n;
      var sv = SA.save.get(), busy = !!(SA.missions && SA.missions.active && SA.missions.active()) || SA.picking.isPaused() || !!(SA.station && SA.station.isOpen && SA.station.isOpen());
      var finished = ((sv.rounds && sv.rounds.completed) || 0) + ((sv.missions && sv.missions.completions) || 0);
      var boardOn = !!(SA.boardCue && SA.boardCue.active());
      if (startKey === undefined) startKey = greeting && greeting.isOpen() && greeting.keys ? greeting.keys()[0] || null : null;   // AS-0684: what the start card speaks
      guideRes = guide.update(dt, { player: stage.rig.getPlayer(), needs: guideNeeds, busy: busy, board: boardOn, done: finished,
        fresh: finished === 0, boardTarget: boardOn ? SA.boardCue.target() : null, said: startKey });
      if (pathView) { try { pathView.update(guideRes.path ?SA.guide.path(stage.rig.getPlayer(), guideRes.path, pathClock += dt) : []); } catch (e) { pathView = null; report('guidePath.update', e); } }
      if (guideRes.speak) guideSay = true;
      if (guideSay && guideRes.active && !(SA.audio && SA.audio.speaking && SA.audio.speaking())) {      // wait for the greeting / a spoken line to end
        guideSay = false;
        try { SA.audio.say(guideRes.key); } catch (e) { /* the arrow still guides */ }
        try { if (ctl && ctl.toast) ctl.toast((guideRes.board ? '📋' : SA.guide.ICON) + ' ' + guideRes.es); } catch (e) { /* no toast */ }
      }
    }
    var compass = null;
    try { if (SA.compassView) compass = SA.compassView.create({ doc: root.document, runtime: rt, rig: stage.rig, camera: stage.camera, nudge: function () { return nudge; },
      guide: function () { return guideRes && guideRes.target; }, big: function () { return !!(guideRes && guideRes.fresh); } }); }
    catch (e) { report('compass.start', e); }
    // Target ring (AS-0626): a soft ground ring at the step's target while the arrow is hidden because the target is near and on screen.
    var ringLogic = null, ringView = null, ringTarget = null;
    try {
      if (SA.targetRing && SA.render && SA.render.createTargetRing && root.THREE) {
        ringLogic = SA.targetRing.create();
        ringView = SA.render.createTargetRing(root.THREE, { scene: stage.scene });
      }
    } catch (e) { report('targetRing.start', e); }
    // Your animal friend also leads the way to the compass target and the faint hint pointer's target (AS-0385).
    var friendLead = null;
    try { if (SA.friendLead) friendLead = SA.friendLead.create({ runtime: rt, getPlayer: function () { return stage.rig.getPlayer(); } }); }
    catch (e) { report('friendLead.start', e); }
    // Faint hint pointer (AS-0365): the same arrow, low opacity, only after repeating a spoken direction twice.
    var hintCompass = null;
    try { if (SA.compassView) hintCompass = SA.compassView.create({ doc: root.document, runtime: rt, rig: stage.rig, camera: stage.camera, faint: true }); }
    catch (e) { report('hintCompass.start', e); }
    // Mission 10 countdown numerals (AS-0360): a big 3 · 2 · 1 · ¡Ya! in step with the spoken countdown.
    var raceCount = null;
    try { if (SA.raceCountView) raceCount = SA.raceCountView.create({ doc: root.document }); }
    catch (e) { report('raceCount.start', e); }
    // Virtual joystick (bottom-left, shown at the first touch) so touch players can walk without a keyboard.
    try { if (SA.joystickView) SA.joystickView.create(root.document, stage.rig, root); } catch (e) { report('joystick.start', e); }
    // Icon-only climb button: 🧗 next to a tree, ⬇️ while up one (same as Space / C).
    var climbBtn = null;
    try { if (SA.climbButton) climbBtn = SA.climbButton.create(root.document, stage.rig, root); } catch (e) { report('climbButton.start', e); }
    // Icon-only ⬆️ jump button (appears at the first touch, like the joystick): the same hop as Space.
    try { if (SA.jumpButton) SA.jumpButton.create(root.document, stage.rig, root); } catch (e) { report('jumpButton.start', e); }
    // Icon-only hotbar (bottom centre): tap a slot or press 1-9 to equip, tap it again or press 0 to empty your hands.
    var hotbar = null;
    try {
      if (SA.hotbarView) hotbar = SA.hotbarView.create(root.document);
      // Digits are not movement/orbit/climb keys, so this never fights the camera rig's key handling.
      root.addEventListener('keydown', function (e) {
        if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
        var t = e.target && e.target.tagName;
        if (t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT') return;
        if (SA.hotbar.pressKey(e.key).action !== 'none' && hotbar) hotbar.update();
      });
    } catch (e) { report('hotbar.start', e); }
    // Big icon-only "use" button for touch (shows while SA.spaceUse has a target: part, tree, pickup, board; same path as E / Enter).
    var useBtn = null;
    try { if (SA.useButton) useBtn = SA.useButton.create(root.document, stage.picking, root, stage.spaceUse); } catch (e) { report('useButton.start', e); }
    // The Use hint near the station bed (AS-0381): "🛏️ Dormir" at night, dimmed with 🌙 by day; using it by day answers "Es de día".
    var bedHint = null;
    try { if (SA.bedHint) bedHint = SA.bedHint.create(root.document, stage.spaceUse); } catch (e) { report('bedHint.start', e); }
    // The camera's shutter (AS-0416): with la cámara equipped, Enter / E, a tap in the 3D view and the big 📷 button all take a photo
    // of what is in view (flash, sound, album, the mission); E / Enter then never open the use chooser. The capture phase runs first.
    var shutterBtn = null, viewfinder = null;
    try {
      if (SA.viewfinder) viewfinder = SA.viewfinder.create(root.document);
      if (SA.photoShutter && SA.photo && SA.photo.subjects) {
        var T = root.THREE, camPos = new T.Vector3(), camDir = new T.Vector3(), animalPos = new T.Vector3();
        var listed = function (out, group, onlyIds) {
          if (!group) return;
          group.children.forEach(function (g) {
            var u = g.userData || {};
            if (g.visible === false || u.avatar || typeof u.animalId !== 'string') return;
            g.getWorldPosition(animalPos);
            out.push({ id: u.animalId, size: SA.photo.sizeOf(u.animalId), position: { x: animalPos.x, y: animalPos.y + 0.6, z: animalPos.z } });
          });
        };
        var shutter = SA.photoShutter.create({
          camera: function () {
            stage.camera.updateMatrixWorld();
            stage.camera.getWorldPosition(camPos); stage.camera.getWorldDirection(camDir);
            // AS-0707: the photo range is measured from the PLAYER (chest height, so a climb counts), not from the trailing chase camera.
            var pl = stage.rig && stage.rig.getPlayer ? stage.rig.getPlayer() : null;
            return { position: { x: camPos.x, y: camPos.y, z: camPos.z }, forward: { x: camDir.x, y: camDir.y, z: camDir.z }, fov: stage.camera.fov, aspect: stage.camera.aspect,
              player: pl ? { x: pl.x, y: (pl.y || 0) + (pl.lift || 0) + 0.8, z: pl.z } : undefined };
          },
          // AS-0417: a photo step's subjects (the family at the nest, the big tree...) come from SA.photoMissions at their own spots.
          animals: function () {
            var out = []; listed(out, stage.animals); listed(out, stage.missionGroup && stage.missionGroup());
            return SA.photoMissions ? SA.photoMissions.merge(out) : out;
          },
          // AS-0708: real 3D occluders (trees' trunks + canopies, rocks, buildings), the moving footprints, and the terrain for ridge blocking.
          occluders: stage.photoOccluders, obstacles: stage.photoObstacles, ground: SA.map ? SA.map.groundHeight : undefined,
          sfx: function (n) { if (SA.audio && SA.audio.sfx) SA.audio.sfx(n); },
          flash: function (s) {
            var a = s && SA.data.get('animals', s.id);
            if (ctl && ctl.snapshot) ctl.snapshot({ icon: a && a.icon ? a.icon : '📷', text: a && a.name ? a.name.es : '' });
          },
          // AS-0418: a too-far subject gets the viewfinder's "¡Más cerca!" icon cue (the reach bubble is the fallback).
          cue: function () {
            if (viewfinder && viewfinder.element) viewfinder.cue('far');
            else if (stage.reachCue && stage.reachCue.show) stage.reachCue.show();
          }
        });
        // Capture phase: runs before SA.spaceUse (E / Enter) and stops them while the camera is in hand; Space is never taken, so the rig still jumps (AS-0526).
        root.addEventListener('keydown', function (e) {
          if (shutter.onKey(e)) { e.preventDefault(); e.stopImmediatePropagation(); }
        }, true);
        stage.picking.setShutter(shutter.shoot);
        if (SA.shutterButton) shutterBtn = SA.shutterButton.create(root.document, { shoot: shutter.shoot });
      }
    } catch (e) { report('shutter.start', e); }
    // Habitat building (AS-0448): the hotbar's 🌳 / 🌼 / 💧 / 🌉 are armed like any tool; a ground tap places it, a tap on a placed prop of
    // the same kind removes it. No mode, no tray: picking and the hotbar stay on. Saved props come back on reload. Never blocks the loop.
    var habitatBox = null;
    try {
      if (SA.sandbox && stage.props) {
        var view = SA.sandboxView.create(root.document);
        var setStars = function (n) { if (ctl && ctl.setStars) ctl.setStars(n); };
        habitatBox = SA.sandbox.create({ scene: stage.props, view: { toast: view.toast, setStars: setStars } });
        stage.props.bind({ active: habitatBox.active, selected: habitatBox.selected, onGround: habitatBox.onGround, onPropTap: habitatBox.onPropTap });
        if (stage.spaceUse && stage.spaceUse.setHabitat) stage.spaceUse.setHabitat({ active: habitatBox.active, useAhead: habitatBox.useAhead });   // E / Enter builds ahead (AS-0449)
        habitatBox.restore();
      }
    } catch (e) { report('sandbox.start', e); }
    // Photo album (no HUD button: opened from code, the "Mis fotos" poster will call it): every photographed animal with its name and parts. Pauses picking while open.
    try {
      if (SA.albumView) SA.albumView.create(root.document, { onToggle: function (on) { SA.picking.setPaused(on); } });
    } catch (e) { report('album.start', e); }
    // Seen-animals list (AS-0440): opened by the "Animales vistos" station poster, like the album. Pauses picking while open.
    try {
      if (SA.seenView) SA.seenView.create(root.document, { onToggle: function (on) { SA.picking.setPaused(on); } });
    } catch (e) { report('seen.start', e); }
    // Grown-up page (AS-0441): opened by the station's "Para grandes" poster; the controls appear only after a ~2 s press-and-hold. Pauses picking while open.
    try {
      if (SA.grownupView) SA.grownupView.create(root.document, { onToggle: function (on) { SA.picking.setPaused(on); } });
    } catch (e) { report('grownup.start', e); }
    // "Mis amigos" board (AS-0468): opened by the station's friends board (E / Enter / tap): pick who follows you, or nobody; ✏️ renames. Pauses picking while open.
    try {
      if (SA.friendsBoardView) SA.friendsBoardView.create(root.document, { onToggle: function (on) { SA.picking.setPaused(on); } });
    } catch (e) { report('friendsBoard.start', e); }
    // Station menu hook (AS-0146): the door opens SA.station.open(); this is the placeholder card until the customizer (AS-0144).
    try {
      var stationMenu = SA.stationMenuView ? SA.stationMenuView.create(root.document, { onToggle: function (on) { SA.picking.setPaused(on); } }) : null;
      // Misiones board (AS-0197) renders into the station card: done (replay), next (start), locked and En curso cards.
      if (stationMenu && stationMenu.body && SA.missionsBoardView) SA.missionsBoardView.create(root.document, { body: stationMenu.body, setTitle: stationMenu.setTitle });
      // Insignias board (AS-0239): the card the front-wall badges board opens (source 'badges'); the missions card hides for it.
      if (stationMenu && stationMenu.body && SA.badgesBoardView) SA.badgesBoardView.create(root.document, { body: stationMenu.body, setTitle: stationMenu.setTitle });
    } catch (e) { report('station.menu', e); }
    // The wardrobe (AS-0431): the cabinet in the station's armario corner opens a full-screen icon-only overlay; ✓ saves and repaints the in-game kid.
    try {
      if (SA.wardrobeView) SA.wardrobeView.create(root.document, { THREE: root.THREE, onToggle: function (on) { SA.picking.setPaused(on); },
        onSave: function (avatar) { if (stage.avatar && stage.avatar.setLook) stage.avatar.setLook(avatar); } });
    } catch (e) { report('wardrobe.start', e); }
    // The scientist's hello (AS-0213): on every load, one card with two short lines; closes on ✕ / Enter / E / a tap / walking.
    // It starts no mission: missions are chosen at the board in the station.
    var greeting = null;
    try {
      if (SA.greetingView) greeting = SA.greetingView.create(root.document, { onToggle: function (on) { SA.picking.setPaused(on); },
        player: function () { return stage.rig.getPlayer(); } });
    } catch (e) { report('greeting.start', e); }
    // First-seconds movement hint (AS-0639): animated arrow keys (or a touch finger) until the first step; never returns this session.
    var moveHint = null;
    try { if (SA.moveHintView) moveHint = SA.moveHintView.create(root.document, root, {}); } catch (e) { report('moveHint.start', e); }
    // Using the scientist (AS-0204): a one-line mission reminder plus the current mission (never starts a mission).
    try {
      if (SA.scientistView) SA.scientistView.create(root.document, { onToggle: function (on) { SA.picking.setPaused(on); }, getPlayer: function () { return stage.rig.getPlayer(); } });
    } catch (e) { report('scientist.start', e); }
    // The scientist cheers once per proof photo sent to the station when the kid walks near her (AS-0206).
    var cheer = null;
    try {
      if (SA.scientistCheer) cheer = SA.scientistCheer.create(root.document, { player: function () { return stage.rig.getPlayer(); },
        paused: function () { return SA.picking.isPaused(); } });
    } catch (e) { report('cheer.start', e); }
    // A proof photo sent to the station: a little envelope flies to the station icon with a soft whoosh (AS-0208). Never blocks play.
    var envelope = null;
    try { if (SA.envelopeFly) envelope = SA.envelopeFly.create({ doc: root.document, rig: stage.rig, camera: stage.camera }); }
    catch (e) { report('envelope.start', e); }
    // A newly earned badge pops up as a big sticker, is named aloud and slaps onto the album's Pegatinas page (AS-0168). Never blocks play.
    try { if (SA.stickerPop) SA.stickerPop.create({ doc: root.document }); }
    catch (e) { report('stickers.start', e); }
    // Naming (AS-0169): after a rescue photo the skippable '¿Cómo se llama?' card offers 3 names, then 3 adjectives ('Luna la rápida').
    // The individual is the herd instance the player just worked with (SA.render.instances); using a named animal greets it by name.
    try {
      if (SA.nameCard && SA.names) {
        var instOf = function (animalId) {
          var g = SA.render.instances && SA.render.instances.get(stage.animals, animalId);
          return g && g.name ? g.name : null;
        };
        var nameCard = SA.nameCard.create(root.document, { onToggle: function (on) { SA.picking.setPaused(on); }, resolve: instOf });
        SA.names.onRescued(function (animalId) {
          var id = instOf(animalId);      // pinned now: the card opens after the "¡Está bien!" proof has been said
          if (id) root.setTimeout(function () { nameCard.offer(id); }, 1500);      // an instance id resolves to itself
        });
        var greetedAt = {};
        SA.picking.onPick(function (p) {
          if (!p || p.part || p.item === 'camara') return;       // only a plain Use on the whole animal (no care part, no photo)
          // AS-0649: the greeting is keys ('phrase:hola' + the name's words, SA.nameVoice), never built Spanish text.
          var id = instOf(p.animalId), words = id && SA.nameVoice ? SA.nameVoice.forId(id, true) : [];
          if (!words.length || Date.now() - (greetedAt[id] || 0) < 4000) return;
          greetedAt[id] = Date.now();
          root.setTimeout(function () { SA.nameVoice.speak(words, SA.audio); }, 450);   // after the picked animal's own word
        });
      }
    } catch (e) { report('names.start', e); }
    // AS-0600 debug: index.html#open=grownup|missions|badges|friends|photos|seen|wardrobe|name opens that board or page at boot (no/unknown hash: nothing).
    // It runs after the name card exists (AS-0618): `name` opens the pet name card for the first non-story animal (its herd instance when there is one).
    try {
      if (SA.debug && SA.debug.applyOpen) SA.debug.applyOpen(root.location && root.location.hash, function (id) {
        if (greeting && greeting.isOpen && greeting.isOpen()) greeting.close();
        var views = { grownup: SA.grownupView, friends: SA.friendsBoardView, photos: SA.albumView, seen: SA.seenView };
        if (views[id]) return views[id].open();
        if (id === 'wardrobe') return !!SA.wardrobe && SA.wardrobe.open();
        if (id === 'name') {
          var pet = SA.debug.nameAnimal(SA.data.all('animals')), g = pet && SA.render.instances && SA.render.instances.get(stage.animals, pet);
          return !!nameCard && !!pet && nameCard.offer(g && g.name ? g.name : pet, { exact: true, force: true });
        }
        return !!SA.station && SA.station.open(id === 'badges' ? 'badges' : 'board');
      });
    } catch (e) { report('debug.open', e); }
    // Your animal friend (AS-0175): the picture cards (from the scientist or the station's 'Mi amigo' row) and the rename card; it cheers on a rescue.
    try {
      if (SA.friendCard && SA.friend) {
        SA.friendCard.create(root.document, { nameCard: nameCard });
        if (SA.names) SA.names.onRescued(function () { SA.friend.celebrate(); });
        // After the 3rd rescue the scientist only points at the Mis amigos board (scientist-talk); she offers no buttons.
      }
    } catch (e) { report('friend.start', e); }
    // No 🎒 menu, ⚙️ drawer or 🔊 button (AS-0438). The saved graphics choice is still applied (pin a level, or Auto = fps-driven).
    try { if (SA.settings && SA.settings.applyQuality) SA.settings.applyQuality(); }
    catch (e) { report('settings.quality', e); }
    // Running or jumping with the fragile egg: a worried quack and "¡Despacio!" (AS-0314), rate-limited; never a penalty.
    var fragileWatch = null;
    try { if (SA.missionFragile) fragileWatch = SA.missionFragile.create({ toast: function (m) { if (ctl && ctl.toast) ctl.toast(m); } }); }
    catch (e) { report('missionFragile.start', e); }
    // Day and night (AS-0170): the clock is saved; at nightfall and at sunrise a soft voice greets and names the sky; the station bed sleeps to morning.
    var clock = null;
    try {
      if (SA.daynight) {
        clock = SA.daynight.instance();
        clock.onPhase(function (ev) {
          var night = ev.to === 'night', morning = ev.to === 'dawn';
          if (!night && !morning) return;
          if (ctl && ctl.toast) ctl.toast(night ? '🌙 ¡Buenas noches!' : '☀️ ¡Buenos días!');
          SA.audio.say(night ? 'phrase:buenasnoches' : 'phrase:buenosdias', function () {
            SA.audio.say(night ? 'thing:luna' : 'thing:sol', function () { if (night) SA.audio.say('thing:estrellas'); });
          });
        });
      }
      if (SA.sleepView) SA.sleepView.create(root.document);
    } catch (e) { report('daynight.start', e); }
    var last = null;
    function loop(now) {
      var dt = last === null ? 0 : Math.min((now - last) / 1000, 0.25);
      last = now;
      // A fragile carried thing wobbles when the kid jumps (SA.carry, AS-0231); hand-item.js draws the wobble in stage.render.
      if (SA.carry) { try { SA.carry.update(dt, stage.rig.getPlayer()); } catch (e) { SA.carry = null; report('carry.update', e); } }
      if (fragileWatch) { try { fragileWatch.update(dt, stage.rig.getPlayer()); } catch (e) { fragileWatch = null; report('missionFragile.update', e); } }
      if (clock) { try { clock.update(dt); } catch (e) { clock = null; report('daynight.update', e); } }
      stage.render(dt);
      if (hotbar) { try { hotbar.update(); } catch (e) { hotbar = null; report('hotbar.update', e); } }
      if (habitatBox) { try { habitatBox.sync(); } catch (e) { habitatBox = null; report('sandbox.sync', e); } }
      if (shutterBtn) { try { shutterBtn.update(); } catch (e) { shutterBtn = null; report('shutterButton.update', e); } }
      if (viewfinder) { try { viewfinder.update(dt); } catch (e) { viewfinder = null; report('viewfinder.update', e); } }
      if (useBtn) { try { useBtn.update(); } catch (e) { useBtn = null; report('useButton.update', e); } }
      if (bedHint) { try { bedHint.update(); } catch (e) { bedHint = null; report('bedHint.update', e); } }
      if (greeting && greeting.isOpen()) { try { greeting.update(stage.rig.getPlayer()); } catch (e) { greeting = null; report('greeting.update', e); } }
      if (cheer) { try { cheer.update(dt); } catch (e) { cheer = null; report('cheer.update', e); } }
      if (envelope) { try { envelope.update(dt); } catch (e) { envelope = null; report('envelope.update', e); } }
      if (climbBtn) { try { climbBtn.update(); } catch (e) { climbBtn = null; report('climbButton.update', e); } }
      if (SA.focus) { try { SA.focus.update(); } catch (e) { report('focus.update', e); } }
      if (rt) { try { rt.update(stage.rig.getPlayer()); } catch (e) { rt = null; report('missionRuntime.update', e); } }
      if (ctl && ctl.updateTasks) { try { ctl.updateTasks(); } catch (e) { ctl.updateTasks = null; report('taskGate.update', e); } }
      if (ctl && ctl.updatePill) { try { ctl.updatePill(); } catch (e) { ctl.updatePill = null; report('missionPill.update', e); } }
      if (idle) { try { nudge = idle.update(dt, { pos: stage.rig.getPlayer(), busy: SA.picking.isPaused() }); } catch (e) { idle = null; nudge = { pulse: false, t: 0 }; report('idle.update', e); } }
      if (guide) { try { updateGuide(dt); } catch (e) { guide = null; guideRes = null; report('guide.update', e); } }
      if (compass) { try { var cres = compass.update(dt); arrowShown = !!(cres && cres.show); arrowReason = cres && cres.reason || 'none'; } catch (e) { compass = null; arrowShown = false; arrowReason = 'none'; report('compass.update', e); } }
      if (ringLogic && ringView) {
        try {
          ringTarget = rt && rt.target ? rt.target() : null;
          var rs = ringLogic.update(dt, { target: ringTarget, arrow: arrowShown, reason: arrowReason });
          ringView.update(rs, dt);
        } catch (e) { ringLogic = null; if (ringView) ringView.mesh.visible = false; report('targetRing.update', e); }
      }
      if (moveHint) { try { moveHint.update(dt, stage.rig.getPlayer()); } catch (e) { moveHint = null; report('moveHint.update', e); } }
      if (idleDrive) { try { idleDrive.update(nudge, arrowShown); } catch (e) { idleDrive = null; report('idle.drive', e); } }
      if (hintCompass) { try { hintCompass.update(dt); } catch (e) { hintCompass = null; report('hintCompass.update', e); } }
      if (friendLead) { try { friendLead.update(dt); } catch (e) { friendLead = null; report('friendLead.update', e); } }
      if (raceCount) { try { raceCount.update(dt); } catch (e) { raceCount = null; report('raceCount.update', e); } }
      if (hintFlow) { try { hintFlow.update(dt); } catch (e) { hintFlow = null; report('hintFlow.update', e); } }
      if (stuckFlow) { try { stuckFlow.update(dt); } catch (e) { stuckFlow = null; report('stuckFlow.update', e); } }
      if (rerollWatch) { try { rerollWatch.update(dt); } catch (e) { rerollWatch = null; report('reroll.update', e); } }
      if (root.SAT && root.SAT.frame) { try { root.SAT.frame(dt); } catch (e) { /* telemetry never stops the loop */ } }
      if (SA.quality) { try { SA.quality.frame(dt, !!(root.document && root.document.hidden)); } catch (e) { /* quality never stops the loop */ } }
      if (boot) { boot.parentNode.removeChild(boot); boot = null; }
      root.requestAnimationFrame(loop);
    }
    root.requestAnimationFrame(loop);
  }

  start();
})(window);
