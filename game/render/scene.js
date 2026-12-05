/* SA.render.createStage(THREE, container): renderer + scene + lights + sky + world + camera rig.
 * Returns { render(dt), resize(), scene, camera, renderer, rig }.
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  SA.render = SA.render || {};

  var SKY = 0xbfe6f5;

  // options.avatar: the saved avatar object (SA.avatar) the player's kid is painted with; stage.avatar.setLook(avatar) repaints it later.
  SA.render.createStage = function (THREE, container, options) {
    var renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(root.devicePixelRatio || 1, SA.quality ? SA.quality.params().pixelRatio : 2));   // capped by the quality level (AS-0412)
    renderer.setClearColor(SKY, 1);
    renderer.domElement.style.display = 'block';
    container.appendChild(renderer.domElement);

    var scene = new THREE.Scene();
    scene.background = new THREE.Color(SKY);
    scene.fog = new THREE.Fog(SKY, 70, 150);

    var hemi = new THREE.HemisphereLight(0xffffff, 0x6a8f5a, 0.75);
    scene.add(hemi);
    var sun = new THREE.DirectionalLight(0xfff2d6, 0.85);
    sun.position.set(-30, 50, 20);
    scene.add(sun);

    // Big dark-green apron so the area outside the map never shows the sky colour.
    var apron = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), new THREE.MeshLambertMaterial({ color: 0x4d8a4a }));
    apron.rotation.x = -Math.PI / 2;
    apron.position.y = -3.2;
    scene.add(apron);

    var world = SA.render.buildWorld(THREE);
    scene.add(world);
    var decor = SA.render.buildDecor(THREE);
    scene.add(decor);
    // The research station beside the spawn (AS-0145): its walls block the player (obstacles below), its footprint stays clear.
    var station = SA.render.buildStation && SA.station ? SA.render.buildStation(THREE) : null;
    if (station) scene.add(station);
    var stationWalls = SA.station ? SA.station.obstacles() : [];
    // The scientist NPC (AS-0203) stands on the porch beside the door, never moves, and the player walks around her.
    var scientist = SA.render.createScientist && SA.npc ? SA.render.createScientist(THREE) : null;
    if (scientist) { scene.add(scientist.group); stationWalls = stationWalls.concat([SA.npc.obstacle()]); }
    var avoid = decor.children.map(function (o) { return [o.position.x, o.position.z]; });
    if (SA.station) avoid = avoid.concat(SA.station.avoidPoints());
    if (SA.junglePlan) avoid = avoid.concat(SA.junglePlan.avoidPoints());   // animals and pickups keep off the giant trunks (AS-0388)
    var animals = SA.render.buildAnimals(THREE, { avoid: avoid });
    scene.add(animals);

    var camera = new THREE.PerspectiveCamera(SA.camera.DEFAULTS.fovDeg, 1, 0.5, 400);
    var picking, stageApi = {};
    // While a care task is rubbing a part, a drag that starts on that part rubs it instead of orbiting.
    // Third person: the player walks as a kid avatar; animals, decor and placed props push the avatar aside.
    var solidPropPoints = [];   // placed props that block the player (flores don't); rebuilt in refreshAvoid
    // Only things that should stop the player count: trees, rocks, ponds, bridges and big animals. Flowers, grass and small
    // animals are soft (SA.blocking reads that from data), so the player walks straight through them.
    var streamStones = SA.forestStreams ? SA.forestStreams.stoneSolids() : [];   // low solids [x, z, r, h] (AS-0301), static
    var logSolids = SA.fallenLogs ? SA.fallenLogs.solids() : [];   // low solids [x, z, r, h] along each fallen log (AS-0302), static
    var desertSolids = SA.desertPlan ? SA.desertPlan.solids() : [];   // the rock arch's pillars, the oasis pool and palm trunks (AS-0308), static; the gap under the arch stays open
    var boulderSolids = SA.mountainPlan ? SA.mountainPlan.solids() : [];   // the montaña's boulder field (AS-0309), static; low flat stones can be jumped
    var giantSolids = (SA.junglePlan ? SA.junglePlan.solids() : []).concat(SA.grottoPlan ? SA.grottoPlan.solids() : []);   // the selva's giant tree trunks (AS-0388) and the grotto walls behind the falls (AS-0174), static; too tall to jump
    var towerSolids =SA.lookouts ? SA.lookouts.solids() : [];   // the lookout towers' legs and sides on the ground (AS-0160), static
    var lookoutsView = null;   // the towers' merged mesh, built with the other static scenery below
    // AS-0723: the static scenery (trees, rocks, peaks, giants, boulders, logs, stones, arch, pools, grotto, bridge posts) comes from SA.solids through
    // SA.blocking.scenery(); the station walls (+ scientist), the towers' legs, live bridge rails and mission logs are the few extras. One reused list: no per-frame allocation.
    var obsBuf = [], obsExtra = [stationWalls, towerSolids, null, null], obsSrc = { scenery: true, extra: obsExtra, propPoints: solidPropPoints, animalNodes: animals.children };
    function obstacles() {
      var pl = rig && rig.getPlayer ? rig.getPlayer() : null, rope = pl && SA.surfaces && SA.surfaces.ropeSolidsAt ? SA.surfaces.ropeSolidsAt(pl.x, pl.z, pl.y) : null;
      if (rope) return rope;   // up on the rope bridge (AS-0159) only its rails block: not the peak's ring or a boulder far below
      obsExtra[2] = SA.surfaces ? SA.surfaces.solids() : null;   // live: placed puentes add rails
      obsExtra[3] = SA.missionLog ? SA.missionLog.solids() : null;
      obsSrc.propPoints = solidPropPoints;   // rebuilt (new array) in refreshAvoid
      return SA.blocking.obstacles(obsSrc, obsBuf);
    }
    // AS-0708: what hides an animal from the photo camera: real 3D volumes (tree trunks + canopies, rocks, logs, boulders, the station, the
    // towers; SA.photoOccluders), built once from the same data as the walk lists above, which stay untouched. The terrain is SA.map.groundHeight.
    var photoVolumes = null;
    function staticPhotoVolumes() {
      if (photoVolumes) return photoVolumes;
      var st = SA.station, lay = st && st.layout ? st.layout() : null;
      photoVolumes = SA.photoOccluders ? SA.photoOccluders.build({
        decor: decor.children.map(function (o) { return { x: o.position.x, y: o.position.y, z: o.position.z, decor: o.userData && o.userData.decor, scale: o.scale ? o.scale.x : 1 }; }),
        giants: SA.junglePlan ? SA.junglePlan.get().giants : [],
        solids: [].concat(streamStones, logSolids, desertSolids, boulderSolids, SA.grottoPlan ? SA.grottoPlan.solids().map(function (s) { return [s[0], s[1], s[2], 2.4]; }) : []),   // the grotto's rock walls are about tunnel height
        towers: SA.lookouts ? SA.lookouts.towers() : [],
        boxes: st && st.collisionBoxes ? st.collisionBoxes() : [],
        roof: lay ? { x0: lay.cx - lay.halfW - lay.roof.overhang, x1: lay.cx + lay.halfW + lay.roof.overhang, z0: lay.cz - lay.halfD - lay.roof.overhang, z1: lay.cz + lay.halfD + lay.roof.overhang, y: lay.roof.y, thickness: lay.roof.thickness } : null,
        ground: SA.map.groundHeight,
      }) : [];
      return photoVolumes;
    }
    // AS-0709: the placed habitat props (trees, rocks...) are real volumes too, from each prop's data `occluder`; rebuilt by refreshAvoid.
    var placedVolumes = [];
    function photoOccluders() { return staticPhotoVolumes().concat(placedVolumes); }
    // What still moves (big animals) stays a walk-list footprint: [x, z, r] ground circles. Placed props are volumes now (placedVolumes).
    function photoDynamic() {
      return SA.blocking.obstacles({ decor: [], propPoints: [], animals: animals.children.map(function (g) { var u = g.userData || {}; return { x: g.position.x, z: g.position.z, animalId: u.animalId, perched: u.perched }; }) });
    }
    // The cacti (data prick: true) never move: their circles are read once.
    var prickCircles = null;
    function pricklies() {
      return prickCircles || (prickCircles = SA.blocking.pricklies(decor.children.map(function (o) { return { x: o.position.x, z: o.position.z, decor: o.userData && o.userData.decor }; })));
    }
    // Perched (tree-dwelling) animals' world positions: the chase camera frames them when they are above the player (SA.camera.frameAbove).
    function perchedAnimals() {
      var out = [];
      animals.children.forEach(function (g) { if (g.userData && g.userData.perched) out.push({ x: g.position.x, y: g.position.y, z: g.position.z }); });
      return out;
    }
    // A Use target on the ground in reach (an animal part, a pickup or NPC at about the player's height): the camera must not tilt away from it (AS-0216).
    function groundTarget() {
      var t = spaceUse && spaceUse.target();
      if (!t) return false;
      if (t.kind === 'part') return true;
      return t.kind === 'pickup' && !!t.ref && (typeof t.ref.y !== 'number' || t.ref.y - (rig.getPlayer().y || 0) < SA.camera.FRAME_DEFAULTS.minAbove);
    }
    var wadeRipple = SA.render.createWadeRipple ? SA.render.createWadeRipple(THREE, { parent: scene }) : null;   // AS-0303: splash rings at the feet while wading
    var rig = SA.render.createCameraRig(THREE, renderer.domElement, camera, { wade: function (x, y, z) { if (wadeRipple) wadeRipple.spawn(x, y, z); }, chase: { obstacles: obstacles, pricklies: pricklies, trees: function () { return climbables; }, above: perchedAnimals, ground: groundTarget }, canOrbit: function (e) {
      return !(SA.picking.hasRubTarget() && picking && SA.picking.isRubTarget(picking.pickAt(e.clientX, e.clientY)));
    } });
    var avatar = SA.render.createAvatar(THREE, options && options.avatar);
    scene.add(avatar.group);
    // AS-0666: the scientist is not drawn only while she is at the camera (her head would fill a corner over the hotbar); walking up to her she stays drawn.
    // Her yellow Use rim alone is dropped while she stands right behind the avatar's head (it read as a second head with a ring). `outline` is declared below.
    function cullScientist() {
      if (!scientist || !SA.npcCull) return;
      var cam = camera.position, pl = rig.getPlayer(), post = SA.npc.scientist();
      scientist.group.visible = !SA.npcCull.hidden(cam, pl, post);
      if (outline && outline.material) {   // the rim material is shared, so only drop it while HER rim is the one showing
        var tg = spaceUse && spaceUse.target ? spaceUse.target() : null;
        outline.material.visible = !(tg && tg.kind === 'npc' && tg.ref && tg.ref.id === 'scientist' && SA.npcCull.outlineHidden(cam, pl, post));
      }
    }
    // The equipped item (SA.inventory) shows as a small model in the avatar's right hand; it swaps as the equipped item changes.
    var handItem = SA.render.createHandItem ? SA.render.createHandItem(THREE, { hand: avatar.parts.armR }) : null;
    // Taps on an animal out of the walking player's reach show "¡Acércate!" above the avatar (SA.reach) instead of picking.
    var reachCue = SA.render.createReachCue ? SA.render.createReachCue(THREE, { camera: camera, container: container, getPlayer: rig.getPlayer }) : null;
    var clickFx = SA.render.createClickFx ? SA.render.createClickFx({ container: container }) : null;   // ripple where a click found nothing
    picking = SA.render.createPicking(THREE, { canvas: renderer.domElement, camera: camera, animals: animals, container: container,
      getPlayer: rig.getPlayer, reachCue: reachCue, clickFx: clickFx });
    // AS-0703: the task card, toast and part pill keep off the animal being helped (SA.hudAvoid gets its on-screen box every frame).
    var careAvoid = SA.render.createCareAvoid ? SA.render.createCareAvoid(THREE, { camera: camera, animals: animals, canvas: renderer.domElement }) : null;

    var treeTap = SA.render.createTreeTap(THREE, { canvas: renderer.domElement, camera: camera, decor: decor,
      hitsAnimal: function (x, y) { return !!picking.pickAt(x, y); },
      onTap: function (t) { if (stageApi.onTreeTap) stageApi.onTreeTap(t); } });

    var props = SA.render.createProps(THREE, { canvas: renderer.domElement, camera: camera });
    scene.add(props.group);
    if (props.ghostGroup) scene.add(props.ghostGroup);

    var treeNodes = decor.children.filter(function (o) { return o.userData && o.userData.tree; });
    var trees = treeNodes.map(function (o) {
      return { x: o.position.x, z: o.position.z, y: o.position.y, scale: o.scale.y, kind: o.userData.kind };
    });
    // One combined climb-target list (AS-0193): the trees plus the data-driven peaks (SA.peaks.targets()). The camera rig, the
    // Space/E chooser, the outline and the auto-climb ring all read this same list, so a peak climbs exactly like a tree.
    // The station building (AS-0194) is a third kind of data target in the same list.
    var climbables = trees.concat(SA.peaks ? SA.peaks.targets() : [], SA.station && SA.station.climbTarget ? [SA.station.climbTarget()] : [], SA.lookouts ? SA.lookouts.targets() : [], SA.junglePlan ? SA.junglePlan.targets() : []);   // + the lookout-tower ladders (AS-0160) and the selva's giant trees (AS-0388)
    // AS-0685: a tap on an animal out of reach (¡Acércate!) glows it and leads ground arrows to a spot the kid can stand (the foot of its tree).
    var farCue = null;
    try { if (SA.render.createFarCue && SA.farPath && SA.reach && SA.reach.onFar) farCue = SA.render.createFarCue(THREE, { scene: scene, animals: animals, getPlayer: rig.getPlayer, targets: function () { return climbables.slice(); }, obstacles: obstacles }); }
    catch (e) { if (root.SAT && root.SAT.error) root.SAT.error('farCue.create', e); }
    // Collectable finds (SA.pickups): fruit up in the canopies, rocks/flowers/leaves on the ground, fish on the banks.
    // Canopy trees for perch spots and fruit: the decor trees plus the selva's giants with their seeded perch/fruit counts (AS-0392).
    var canopyTrees = trees.concat(SA.junglePlan && SA.junglePlan.canopyTrees ? SA.junglePlan.canopyTrees() : []);
    var pickups = SA.render.createPickups && SA.pickups ? SA.render.createPickups(THREE, { getPlayer: rig.getPlayer, trees: canopyTrees, avoid: avoid, seed: 80, container: container }) : null;
    if (pickups) scene.add(pickups.group);
    // Use targets of the station area: the boards inside and the scientist (AS-0204, she opens the mission list), stable lists. The doorway is none.
    var boardTargets = SA.station && SA.station.boardTargets ? SA.station.boardTargets() : [];
    var npcTargets = scientist && SA.npc.useTargets ? SA.npc.useTargets() : [];
    // The "Mis fotos" poster's Use (AS-0439): open the existing photo album, once (a second press while it is open does nothing).
    var photoTap = null;   // the photo board's tap/Use handler (AS-0564), set below
    // AS-0565: the photo board is the outlined Use target: its selected card is outlined and Tab / arrows move the selection.
    function photoBoardActive() { var t = spaceUse && spaceUse.target(); return !!(t && t.kind === 'board' && t.ref && t.ref.source === 'fotosboard'); }
    function openAlbum() {
      if (!SA.albumView || !SA.albumView.current || !SA.albumView.current() || SA.albumView.current().isOpen()) return false;
      try { if (root.SAT && root.SAT.track) root.SAT.track('station.open', { source: 'fotos' }); } catch (e) { /* telemetry never blocks */ }
      return SA.albumView.open();
    }
    // The "Animales vistos" poster's Use (AS-0440): open the seen list, once.
    function openSeen() {
      if (!SA.seenView || !SA.seenView.current || !SA.seenView.current() || SA.seenView.current().isOpen()) return false;
      try { if (root.SAT && root.SAT.track) root.SAT.track('station.open', { source: 'vistos' }); } catch (e) { /* telemetry never blocks */ }
      return SA.seenView.open();
    }
    // The "Para grandes" poster's Use (AS-0441): open the hold-gated grown-up page, once.
    function openGrownup() {
      if (!SA.grownupView || !SA.grownupView.current || !SA.grownupView.current() || SA.grownupView.current().isOpen()) return false;
      try { if (root.SAT && root.SAT.track) root.SAT.track('station.open', { source: 'grownup' }); } catch (e) { /* telemetry never blocks */ }
      return SA.grownupView.open();
    }
    // The "Mis amigos" board's Use (AS-0468): open the friends board, once.
    function openAmigos() {
      if (!SA.friendsBoardView || !SA.friendsBoardView.current || !SA.friendsBoardView.current() || SA.friendsBoardView.current().isOpen()) return false;
      try { if (root.SAT && root.SAT.track) root.SAT.track('station.open', { source: 'amigos' }); } catch (e) { /* telemetry never blocks */ }
      return SA.friendsBoardView.open();
    }
    // The one Space key: acts on the single chosen target (aim part > tree/pickup in reach), see game/space-use.js.
    var spaceUse = SA.spaceUse ? SA.spaceUse.create({ getPlayer: rig.getPlayer, trees: function () { return climbables; }, picking: picking, rig: rig,
      pickups: pickups ? pickups.world : null, collect: pickups ? pickups.collectSpot : function () { return null; },
      // The station's boards are Use targets: E / Enter opens each one (the Insignias board via the station hook).
      // The porch scientist (AS-0204) is an 'npc' Use target: E / Enter talks to her.
      boards: function () { return boardTargets; },
      // The waiting lost baby of a story mission (AS-0234) is one more npc target: E / Enter uses it to find it.
      npcs: function () {
        var baby = SA.missionBaby && SA.missionBaby.useTarget();
        var fam = SA.missionHatch && SA.missionHatch.useTargets ? SA.missionHatch.useTargets() : [];   // the duckling and mamá for the family photo (AS-0317)
        var pup = SA.missionLog && SA.missionLog.useTargets ? SA.missionLog.useTargets() : [];   // the wet puppy on the bank (AS-0324)
        var sick = SA.missionDoctor && SA.missionDoctor.useTargets ? SA.missionDoctor.useTargets() : [];   // the sick animal's forehead (AS-0334)
        var chick = SA.missionNest && SA.missionNest.useTargets ? SA.missionNest.useTargets() : [];   // the eagle chick waiting for la pluma (AS-0339)
        return baby || fam.length || pup.length || sick.length || chick.length ? npcTargets.concat(baby ? [baby] : [], fam, pup, sick, chick) : npcTargets;
      },
      openBoard: function (board) {
        if (board && board.source === 'bed') { if (SA.sleepView) SA.sleepView.use(); return true; }   // the bed sleeps until morning (AS-0170): no card
        if (board && board.source === 'armario') return !!SA.wardrobe && SA.wardrobe.open();   // the wardrobe overlay (AS-0431): no station card
        if (board && board.source === 'fotos') return openAlbum();   // the "Mis fotos" poster (AS-0439) opens the photo album
        if (board && board.source === 'fotosboard') return !!photoTap && photoTap.use();   // the photo board (AS-0564): a picture opens in the big Mis fotos viewer
        if (board && board.source === 'amigos') return openAmigos();   // the "Mis amigos" board (AS-0468) opens the friends board
        if (board && board.source === 'grownup') return openGrownup();   // the "Para grandes" poster (AS-0441) opens the hold-gated grown-up page
        if (board && board.source === 'vistos') return openSeen();   // the "Animales vistos" poster (AS-0440) opens the seen list
        if (!SA.station || !SA.station.toggle) return false;
        SA.station.toggle(board && board.source ? board.source : 'board');   // the Insignias board opens with source 'badges' (AS-0239)
        return true;
      },
      talk: function (npc) {
        if (npc && npc.source === 'hatch') return !SA.picking.isPaused() && SA.missionHatch.use(rig.getPlayer());   // the same action as a tap on the family (AS-0317)
        if (npc && npc.source === 'pup') return !SA.picking.isPaused() && SA.missionLog.use(rig.getPlayer());   // the same brush stroke as a tap on the puppy (AS-0324)
        if (npc && npc.source === 'doctor') return !SA.picking.isPaused() && SA.missionDoctor.use(rig.getPlayer());   // the same touch as a tap on the forehead (AS-0334)
        if (npc && npc.source === 'nest') return !SA.picking.isPaused() && SA.missionNest.use(rig.getPlayer());   // the same gift as a tap on the chick (AS-0339)
        if (npc && npc.id === 'baby') return !SA.picking.isPaused() && !!SA.missionBaby && SA.missionBaby.use();
        return !SA.picking.isPaused() && SA.npc.talk('use');
      }, root: root }) : null;
    // Tapping or clicking a board (an invisible pick volume in its group) does the same as Use; a tap on the
    // scientist's pick volume talks to her (she opens the mission list), and wins where the two volumes overlap.
    var scientistTap = scientist && SA.render.createScientistTap && SA.npc ? SA.render.createScientistTap(THREE, { canvas: renderer.domElement,
      camera: camera, node: scientist.group, getPlayer: rig.getPlayer, hitsAnimal: function (x, y) { return !!picking.pickAt(x, y); } }) : null;
    // A tap on the bed sleeps until morning (AS-0170).
    if (station && station.userData.night && SA.render.createStationBoardTap && SA.station && SA.station.bedTarget) {
      SA.render.createStationBoardTap(THREE, { canvas: renderer.domElement, camera: camera, node: station.userData.night.group,
        getPlayer: rig.getPlayer, target: SA.station.bedTarget(), act: function () { if (SA.sleepView) SA.sleepView.use(); },
        hitsAnimal: function (x, y) { return !!picking.pickAt(x, y) || !!(scientistTap && scientistTap.hits(x, y)); } });
    }
    // A tap on the wardrobe cabinet opens the wardrobe (AS-0431).
    if (station && station.userData.armario && SA.render.createStationBoardTap && SA.station && SA.station.armarioTarget && SA.wardrobe) {
      SA.render.createStationBoardTap(THREE, { canvas: renderer.domElement, camera: camera, node: station.userData.armario.group,
        getPlayer: rig.getPlayer, target: SA.station.armarioTarget(), act: function () { SA.wardrobe.open(); },
        hitsAnimal: function (x, y) { return !!picking.pickAt(x, y) || !!(scientistTap && scientistTap.hits(x, y)); } });
    }
    // A tap on the "Mis fotos" poster opens the photo album (AS-0439).
    if (station && station.userData.fotosPoster && SA.render.createStationBoardTap && SA.station && SA.station.fotosTarget && SA.station.fotosTarget()) {
      SA.render.createStationBoardTap(THREE, { canvas: renderer.domElement, camera: camera, node: station.userData.fotosPoster.group,
        getPlayer: rig.getPlayer, target: SA.station.fotosTarget(), act: openAlbum,
        hitsAnimal: function (x, y) { return !!picking.pickAt(x, y) || !!(scientistTap && scientistTap.hits(x, y)); } });
    }
    // A tap on the "Animales vistos" poster opens the seen list (AS-0440).
    if (station && station.userData.vistosPoster && SA.render.createStationBoardTap && SA.station && SA.station.vistosTarget && SA.station.vistosTarget()) {
      SA.render.createStationBoardTap(THREE, { canvas: renderer.domElement, camera: camera, node: station.userData.vistosPoster.group,
        getPlayer: rig.getPlayer, target: SA.station.vistosTarget(), act: openSeen,
        hitsAnimal: function (x, y) { return !!picking.pickAt(x, y) || !!(scientistTap && scientistTap.hits(x, y)); } });
    }
    // A tap on the "Para grandes" poster opens the hold-gated grown-up page (AS-0441).
    if (station && station.userData.grownupPoster && SA.render.createStationBoardTap && SA.station && SA.station.grownupTarget && SA.station.grownupTarget()) {
      SA.render.createStationBoardTap(THREE, { canvas: renderer.domElement, camera: camera, node: station.userData.grownupPoster.group,
        getPlayer: rig.getPlayer, target: SA.station.grownupTarget(), act: openGrownup,
        hitsAnimal: function (x, y) { return !!picking.pickAt(x, y) || !!(scientistTap && scientistTap.hits(x, y)); } });
    }
    // A tap on a photo-board page arrow turns the page (AS-0278); a tap on a card opens its picture big (AS-0564).
    if (station && station.userData.photoBoard && SA.render.createPhotoBoardTap && SA.station && SA.photoBoard) {
      photoTap = SA.render.createPhotoBoardTap(THREE, { canvas: renderer.domElement, camera: camera, node: station.userData.photoBoard.group, photos: station.userData.photoBoard, active: photoBoardActive,
        getPlayer: rig.getPlayer, hitsAnimal: function (x, y) { return !!picking.pickAt(x, y) || !!(scientistTap && scientistTap.hits(x, y)); } });
    }
    // A tap on the "Mis amigos" board opens the friends board (AS-0468).
    if (station && station.userData.amigosBoard && SA.render.createStationBoardTap && SA.station && SA.station.amigosTarget && SA.station.amigosTarget()) {
      SA.render.createStationBoardTap(THREE, { canvas: renderer.domElement, camera: camera, node: station.userData.amigosBoard.group,
        getPlayer: rig.getPlayer, target: SA.station.amigosTarget(), act: openAmigos,
        hitsAnimal: function (x, y) { return !!picking.pickAt(x, y) || !!(scientistTap && scientistTap.hits(x, y)); } });
    }
    // The roof telescope (Mission 12, AS-0371): a tap opens the night-sky view, drawn in place of the world while it is open.
    var skyView = null;
    try {
      if (station && station.userData.telescope && SA.render.createSkyView && SA.missionSky) {
        skyView = SA.render.createSkyView(THREE, { renderer: renderer, canvas: renderer.domElement, camera: camera, station: station, getPlayer: rig.getPlayer });
      }
    } catch (e) { skyView = null; if (root.SAT && root.SAT.error) root.SAT.error('skyView.start', e); }
    // The same tap for the Insignias board (AS-0239): opens the card with source 'badges'.
    if (station && station.userData.badgesBoard && SA.render.createStationBoardTap && SA.station && SA.station.badgesTarget) {
      SA.render.createStationBoardTap(THREE, { canvas: renderer.domElement, camera: camera, node: station.userData.badgesBoard.group,
        getPlayer: rig.getPlayer, target: SA.station.badgesTarget(), source: 'badges',
        hitsAnimal: function (x, y) { return !!picking.pickAt(x, y) || !!(scientistTap && scientistTap.hits(x, y)); } });
    }
    // The one outline: whatever spaceUse chose (part, tree or pickup) glows, nothing else (AS-0101).
    var outline = spaceUse && SA.render.createTargetOutline ? SA.render.createTargetOutline(THREE, { getTarget: spaceUse.target, nodeFor: function (kind, ref) {
      if (kind === 'part') return ref && (ref.node || ref.mesh) || null;   // a whole-animal target outlines the whole animal (AS-0128)
      if (kind === 'tree') {
        var i = trees.indexOf(ref);
        if (i >= 0) return treeNodes[i];
        var found = null;   // any data target (peak, building): the node carrying its id as userData.climbId
        if (ref && ref.id) decor.children.concat(station ? [station] : []).forEach(function (o) { if (o.userData && o.userData.climbId === ref.id) found = o; });
        if (!found && ref && ref.kind === 'ladder' && lookoutsView) found = lookoutsView.nodeFor(ref.id);   // a lookout tower glows whole
        return found;
      }
      if (kind === 'npc' && ref && ref.source === 'hatch') return missionHatch ? missionHatch.familyNode(ref.role) : null;   // the duckling or mamá glows (AS-0317)
      if (kind === 'npc' && ref && ref.source === 'pup') return missionLog && missionLog.pupNode ? missionLog.pupNode() : null;   // the wet puppy glows (AS-0324)
      if (kind === 'npc' && ref && ref.source === 'doctor') return missionDoctor && missionDoctor.animalNode ? missionDoctor.animalNode() : null;   // the sick animal glows (AS-0334)
      if (kind === 'npc' && ref && ref.source === 'nest') return missionNest && missionNest.chickNode ? missionNest.chickNode() : null;   // the eagle chick glows (AS-0339)
      if (kind === 'npc' && ref && ref.id === 'baby') return missionAnimals ? missionAnimals.babyNode() : null;   // the lost baby (AS-0234)
      if (kind === 'npc') return scientist ? scientist.group : null;   // her pick volume is invisible, so only the model glows
      if (kind === 'board' && ref && ref.id === 'station-bed') return station && station.userData && station.userData.night ? station.userData.night.group : null;
      if (kind === 'board' && ref && ref.id === 'station-armario') return station && station.userData && station.userData.armario ? station.userData.armario.group : null;
      if (kind === 'board' && ref && ref.id === 'station-fotos') return station && station.userData && station.userData.fotosPoster ? station.userData.fotosPoster.group : null;
      if (kind === 'board' && ref && ref.id === 'station-photoboard') return station && station.userData && station.userData.photoBoard ? station.userData.photoBoard.group : null;
      if (kind === 'board' && ref && ref.id === 'station-amigos') return station && station.userData && station.userData.amigosBoard ? station.userData.amigosBoard.group : null;
      if (kind === 'board' && ref && ref.id === 'station-grownup') return station && station.userData && station.userData.grownupPoster ? station.userData.grownupPoster.group : null;
      if (kind === 'board' && ref && ref.id === 'station-vistos') return station && station.userData && station.userData.vistosPoster ? station.userData.vistosPoster.group : null;
      if (kind === 'board' && ref && ref.id === 'station-badges') return station && station.userData && station.userData.badgesBoard ? station.userData.badgesBoard.group : null;
      return kind === 'pickup' && pickups ? pickups.nodeFor(ref) : null;
    } }) : null;
    // The filling ring round a trunk while the player pushes into it (AS-0157, SA.climb.autoStep).
    var autoRing = SA.render.createAutoClimbRing ? SA.render.createAutoClimbRing(THREE, { scene: scene, getAutoClimb: rig.autoClimb }) : null;
    // Wanderers also keep out of the spawn circle, so the player never starts beside (or has to wait for) an animal.
    var spawnZone = SA.player && SA.player.spawnZone ? [SA.player.spawnZone()] : [];
    // AS-0732 (SA.simLod): far animals update at a low rate; the following friend and animals with a need always run every frame.
    var lodFrame = -1, lodNeeds = null, lodFriend = null;   // needs + friend are read once per frame, not once per far animal
    var ambient = SA.render.createAmbient({ animals: animals, avoid: avoid.concat(spawnZone), getPlayer: rig.getPlayer,
      priority: function (key, g, frame) {
        if (frame !== lodFrame) {
          var cur = SA.friend && SA.friend.current ? SA.friend.current() : null;
          lodFrame = frame; lodFriend = cur ? cur.id : null; lodNeeds = stageApi.getNeeds ? stageApi.getNeeds() : null;
        }
        return SA.simLod.isPriority(key, g.userData.animalId, lodNeeds, lodFriend);
      }, trees: canopyTrees });
    // Tree animals give a tell from the ground (AS-0117): a shadow below them, now and then rustling leaves and a soft call.
    // Built after the ambient system, which marks the tree dwellers (userData.perched).
    // AS-0293 / AS-0501: every placed animal (missions, friends, your friend) is passed here when built; safe before sunShadow exists or without it.
    function markCaster(node) { if (sunShadow) sunShadow.mark(node); }
    // The animals a story mission places (mission 1:the lost piglet and mamá, AS-0233): same animal builder, own group, solids = the walk list.
    var missionAnimals = SA.render.createMissionSpawn && SA.missionSpawn ? SA.render.createMissionSpawn(THREE, { scene: scene, solids: obstacles, getPlayer: rig.getPlayer,
      baby: SA.missionBaby, canvas: renderer.domElement, camera: camera,
      onSpawn: markCaster }) : null;   // the placed animals cast the sun shadow too (AS-0293)
    // The carried thing and its nest (mission 2, the lost egg, AS-0313): primitives only, placed by SA.missionCarry from the mission row.
    var missionCarry = SA.render.createMissionCarry && SA.missionCarry ? SA.render.createMissionCarry(THREE, { scene: scene, solids: function () { return obstacles(); },getPlayer: rig.getPlayer }) : null;
    // The egg hatches in the nest, mamá pato and the duckling, the tracks to the egg and the family photo tap (AS-0315).
    var missionHatch = SA.render.createMissionHatch && SA.missionHatch ? SA.render.createMissionHatch(THREE, { scene: scene, getPlayer: rig.getPlayer, canvas: renderer.domElement, camera: camera, onSpawn: markCaster }) : null;
    // The river rock with the stranded puppy and the log you push across to it (mission 3, AS-0319).
    var missionLog = SA.render.createMissionLog && SA.missionLog ? SA.render.createMissionLog(THREE, { scene: scene, solids: function () { return obstacles(); }, getPlayer: rig.getPlayer, canvas: renderer.domElement, camera: camera }) : null;
    // The monkey's birthday bananas in the selva (mission 4, AS-0326): they exist only while that mission runs.
    var missionBananas = SA.render.createMissionBananas && SA.missionBananas ? SA.render.createMissionBananas(THREE, { scene: scene, solids: function () { return obstacles(); } }) : null;
    var missionGather = SA.render.createMissionGather && SA.missionGather ? SA.render.createMissionGather(THREE, { scene: scene }) : null;   // AS-0351; its solids come from the one SA.missionSolids.set below (AS-0484)
    // The party friends and the monkey's tree (mission 4, AS-0327): invited friends follow the player (SA.missionFriends -> SA.follow.stepGroup).
    var missionFriends = SA.render.createMissionFriends && SA.missionFriends ? SA.render.createMissionFriends(THREE, { scene: scene, solids: function () { return obstacles(); }, getPlayer: rig.getPlayer, onSpawn: markCaster, onProp: markCaster }) : null;
    // Your animal friend (AS-0175): one rescued animal follows you (SA.friend -> SA.follow), idles, sleeps at night and leads to hints.
    var friend = SA.render.createFriend && SA.friend ? SA.render.createFriend(THREE, { scene: scene, camera: camera, solids: function () { return obstacles(); }, getPlayer: rig.getPlayer, onSpawn: markCaster }) : null;
    // The party at the monkey's tree (mission 4, AS-0328): balloons, confetti and the party photo tap; the friends renderer does the dancing.
    var missionParty = SA.render.createMissionParty && SA.missionParty && missionFriends ? SA.render.createMissionParty(THREE, { scene: scene, getPlayer: rig.getPlayer, canvas: renderer.domElement,
      camera: camera, getTargets: missionFriends.partyNodes }) : null;
    // The sick camel by the oasis, its thermometer and the bucket (mission 5, AS-0331): they exist only while that mission runs.
    var missionDoctor = SA.render.createMissionDoctor && SA.missionDoctor ? SA.render.createMissionDoctor(THREE, { scene: scene, solids: function () { return obstacles(); }, getPlayer: rig.getPlayer, canvas: renderer.domElement, camera: camera }) : null;
    // The feather by the mountain trail and the eagle's nest on the far peak (mission 6, AS-0336): they exist only while that mission runs.
    var missionNest = SA.render.createMissionNest && SA.missionNest ? SA.render.createMissionNest(THREE, { scene: scene, solids: function () { return obstacles(); }, getPlayer: rig.getPlayer, canvas: renderer.domElement, camera: camera }) : null;
    // The hidden hollow tree with the mouse family and the strawberry pantry (mission 8, AS-0346): they exist only while that mission runs.
    var missionPantry = SA.render.createMissionPantry && SA.missionPantry ? SA.render.createMissionPantry(THREE, { scene: scene, solids: function () { return obstacles(); }, getPlayer: rig.getPlayer, canvas: renderer.domElement, camera: camera, onSpawn: markCaster, onProp: markCaster }) : null;
    // The empty basket, paw prints, crumbs and the log to walk under (mission 8, AS-0347): the prints show only on the 'Sigue las huellas' step.
    var missionTrail = SA.render.createMissionTrail && SA.missionTrail ? SA.render.createMissionTrail(THREE, { scene: scene }) : null;
    // The build spot and the new rabbit family beside it (mission 9, AS-0350): they exist only while that mission runs.
    var missionHome = SA.render.createMissionHome && SA.missionHome ? SA.render.createMissionHome(THREE, { scene: scene, getPlayer: rig.getPlayer, canvas: renderer.domElement, camera: camera, onSpawn: markCaster, onProp: markCaster }) : null;
    // ONE call gives Mission 9's build spot and its gathered materials the same live walk list, so they cannot diverge (AS-0484).
    if (SA.missionSolids) SA.missionSolids.set(function () { return obstacles(); });
    // The race course: start line with the rabbit, a path of flags and the big tree (mission 10, AS-0354): it exists only while that mission runs.
    var missionRace = SA.render.createMissionRace && SA.missionRace ? SA.render.createMissionRace(THREE, { scene: scene, getPlayer: rig.getPlayer, canvas: renderer.domElement, camera: camera }) : null;
    // The mailbox on the lookout tower for the lost-message mission (mission 11, AS-0364): it exists only while that mission runs.
    var missionLetter = SA.render.createMissionLetter && SA.missionLetter ? SA.render.createMissionLetter(THREE, { scene: scene, getPlayer: rig.getPlayer, canvas: renderer.domElement, camera: camera }) : null;
    var treetop = SA.render.createTreetopTell &&SA.treetopTell ? SA.render.createTreetopTell(THREE, { animals: animals, trees: trees, treeNodes: treeNodes, getPlayer: rig.getPlayer, scene: scene }) : null;
    // Placed props (this session and restored from the save) join the decor in the wander avoid list. The save is
    // already updated when the sandbox calls add/remove, so the list is rebuilt from SA.habitat.list().
    function refreshAvoid() {
      if (SA.propAvoid && SA.habitat) {
        var records = SA.habitat.list();
        solidPropPoints = SA.blocking.solidProps(records);
        placedVolumes = SA.photoOccluders ? SA.photoOccluders.build({ props: records, ground: SA.map.groundHeight }) : [];
        if (SA.surfaces) SA.surfaces.setPlaced(records);   // the placed puentes are walkable decks (AS-0158)
        ambient.setAvoid(avoid.concat(spawnZone, SA.propAvoid.points(records)));   // wanderers still keep clear of every prop
      }
    }
    ['add', 'remove'].forEach(function (k) {
      var orig = props[k];
      props[k] = function () { var r = orig.apply(props, arguments); refreshAvoid(); return r; };
    });
    refreshAvoid();
    var fx = SA.render.createRoundFx({ animals: animals });
    var biomeGlow = SA.render.createBiomeGlow ? SA.render.createBiomeGlow(THREE, { scene: scene }) : null;
    var taskRing = SA.render.createTaskRing ? SA.render.createTaskRing(THREE, { scene: scene, animals: animals }) : null;   // glow round the current small-task animal (AS-0226)
    var needHelpBubble = SA.render.createNeedHelpBubble ? SA.render.createNeedHelpBubble(THREE, { scene: scene, animals: animals }) : null;   // "what is wrong / how to help" near the faced needy animal (AS-0540)
    var needIcons = SA.render.createNeedIcons ? SA.render.createNeedIcons(THREE, { scene: scene, animals: animals }) : null;   // floating emoji over animals that need help (AS-0245)
    var friendTwin = SA.render.friendTwin && friend ? SA.render.friendTwin.create({ animals: animals, friend: friend.group }) : null;   // AS-0507: the herd twin of your friend is not drawn while it follows
    var nameLabels = SA.render.createNameLabels ? SA.render.createNameLabels(THREE, { scene: scene, animals: animals, camera: camera, canvas: renderer.domElement, friend: friend ? friend.group : null }) : null;   // 'Luna la rápida' over a named animal you are near (AS-0169)
    var careFx = SA.render.createCareFx(THREE, { animals: animals, ambient: ambient, rig: rig, camera: camera, picking: picking });   // AS-0702: marks + frames the task's part
    var partHintFx = SA.render.createPartHintFx ? SA.render.createPartHintFx(THREE, { animals: animals, picking: picking }) : null;   // AS-0492
    var stuckFx = SA.render.createStuckNudgeFx ? SA.render.createStuckNudgeFx(THREE, { animals: animals, picking: picking, scene: scene }) : null;   // AS-0513
    var shineFx = SA.render.createShineFx && SA.shine ? SA.render.createShineFx(THREE, { animals: animals }) : null;   // a brushed animal looks brighter with a sheen (AS-0463)
    var shineSparkles = SA.render.createShineSparkles && SA.shine ? SA.render.createShineSparkles(THREE, { scene: scene, animals: animals }) : null;   // burst + lingering ✨ glints (AS-0464)
    // Animals asleep (AS-0171): floating "Z z z" above them and a soft snore when you are near.
    var sleepFx = SA.render.createSleepFx ? SA.render.createSleepFx(THREE, { scene: scene, camera: camera, ambient: ambient, getPlayer: rig.getPlayer }) : null;
    // The sun casts soft shadows (AS-0292) from animals, the avatar, trees, rocks and peaks onto the ground, in a window that follows the player.
    var sunShadow = SA.render.createSunShadow ? SA.render.createSunShadow(THREE, { renderer: renderer, scene: scene, sun: sun, getPlayer: rig.getPlayer,
      world: world, casters: [decor, avatar.group, station], dynamic: [animals] }) : null;

    // Graphics quality (AS-0412): the fps-driven level caps the pixel ratio and sizes the sun's shadow map; re-applied on every level change.
    if (SA.quality && SA.render.applyQuality) {
      var applyQ = function () {
        SA.render.applyQuality({ renderer: renderer, sun: sun, params: SA.quality.params(), dpr: root.devicePixelRatio || 1 });
        if (SA.qualityDetail) { camera.far = SA.qualityDetail.cameraFar(SA.quality.params()); camera.updateProjectionMatrix(); }   // draw distance follows the level (AS-0413); fog is scaled in daynight.js
      };
      applyQ();
      SA.quality.onChange(function (info) {
        try { applyQ(); } catch (e) { if (root.SAT && root.SAT.error) root.SAT.error('quality.apply', e); }
        if (root.SAT && root.SAT.track) root.SAT.track('quality.change', { from: info.from, to: info.to, fps: info.fps });
      });
    }

    // The day/night cycle (AS-0170): sky, fog, sun, moon, stars, fireflies and the station's lamps follow SA.daynight (ticked by main.js).
    var daynightView = null;
    if (SA.render.createDaynight && SA.daynight) {
      try { daynightView = SA.render.createDaynight(THREE, { scene: scene, renderer: renderer, hemi: hemi, sun: sun, getPlayer: rig.getPlayer, station: station }); }
      catch (e) { if (root.SAT && root.SAT.error) root.SAT.error('daynight.create', e); }
    }

    // Instanced grass tufts and tiny plants (AS-0294): soft, so in no obstacle list; the instance pool is recycled around the player.
    var groundCover = SA.render.createGroundCover && SA.groundCoverPlan ? SA.render.createGroundCover(THREE, { scene: scene, getPlayer: rig.getPlayer, getCamera: function () { return camera.position; } }) : null;

    // Foam along the water edges plus instanced pebbles and reeds on the banks (AS-0298): soft, static, in no obstacle list.
    if (SA.render.createWaterBanks && SA.waterBanks) {
      try { SA.render.createWaterBanks(THREE, { scene: scene, world: world }); } catch (e) { if (root.SAT && root.SAT.error) root.SAT.error('waterBanks.create', e); }
    }

    // The small forest streams (AS-0301): one moving water ribbon plus instanced stepping stones; the stones are low solids you can stand on.
    if (SA.render.createForestStreams && SA.forestStreams) {
      try { SA.render.createForestStreams(THREE, { scene: scene, world: world }); } catch (e) { if (root.SAT && root.SAT.error) root.SAT.error('forestStreams.create', e); }
    }

    // The fallen logs (AS-0302): one merged bark mesh; their footprint is in the obstacles above (hop over, stand on top).
    if (SA.render.createBridges && SA.surfaces) {   // the two river bridges (AS-0158)
      try { SA.render.createBridges(THREE, { scene: scene }); } catch (e) { if (root.SAT && root.SAT.error) root.SAT.error('bridges.create', e); }
    }
    if (SA.render.createLookouts && SA.lookouts) {   // the lookout towers with ladders (AS-0160)
      try { lookoutsView = SA.render.createLookouts(THREE, { scene: scene }); } catch (e) { if (root.SAT && root.SAT.error) root.SAT.error('lookouts.create', e); }
    }
    if (SA.render.createDesertLandmarks && SA.desertPlan) {   // the desierto's rock arch and oasis (AS-0308)
      try { SA.render.createDesertLandmarks(THREE, { scene: scene }); } catch (e) { if (root.SAT && root.SAT.error) root.SAT.error('desertLandmarks.create', e); }
    }
    var ropeBridge = null;   // the swaying rope bridge between two peaks (AS-0159); update(dt, player) sways it and creaks under your feet
    if (SA.render.createRopeBridge && SA.ropeBridge) {
      try { ropeBridge = SA.render.createRopeBridge(THREE, { scene: scene }); } catch (e) { if (root.SAT && root.SAT.error) root.SAT.error('ropeBridge.create', e); }
    }
    if (SA.render.createJungleGiants && SA.junglePlan) {   // the selva's giant trees with hanging vines, instanced (AS-0388)
      try { SA.render.createJungleGiants(THREE, { scene: scene }); } catch (e) { if (root.SAT && root.SAT.error) root.SAT.error('jungleGiants.create', e); }
    }
    var undergrowth = null;   // the selva's soft big-leaf undergrowth (AS-0390): instanced, no colliders; update(dt) only advances the wind
    if (SA.render.createJungleUndergrowth && SA.junglePlan && SA.junglePlan.undergrowthGet && SA.render.plantShapes) {
      try { undergrowth = SA.render.createJungleUndergrowth(THREE, { scene: scene }); } catch (e) { if (root.SAT && root.SAT.error) root.SAT.error('jungleUndergrowth.create', e); }
    }
    if (SA.render.createJungleFlowers && SA.junglePlan && SA.junglePlan.flowersGet) {   // bright instanced flowers in and round the sunny clearings (AS-0391): static, soft
      try { SA.render.createJungleFlowers(THREE, { scene: scene }); } catch (e) { if (root.SAT && root.SAT.error) root.SAT.error('jungleFlowers.create', e); }
    }
    var clearings = null;   // a soft light shaft over each sunny clearing (AS-0391); update() only sets one opacity
    if (SA.render.createJungleClearings && SA.junglePlan) {
      try { clearings = SA.render.createJungleClearings(THREE, { scene: scene }); } catch (e) { if (root.SAT && root.SAT.error) root.SAT.error('jungleClearings.create', e); }
    }
    if (SA.render.createMountainBoulders && SA.mountainPlan && SA.render.rocks) {   // the montaña's boulder field, instanced (AS-0309)
      try { SA.render.createMountainBoulders(THREE, { scene: scene }); } catch (e) { if (root.SAT && root.SAT.error) root.SAT.error('mountainBoulders.create', e); }
    }
    var waterfall = null;   // the montaña's waterfall (AS-0310): a scrolling sheet and instanced spray; update(dt) allocates nothing
    if (SA.render.createWaterfall && SA.mountainPlan) {
      try { waterfall = SA.render.createWaterfall(THREE, { scene: scene, grotto: SA.grottoPlan ? SA.grottoPlan.get('montana') : null }); } catch (e) { if (root.SAT && root.SAT.error) root.SAT.error('waterfall.create', e); }
    }
    var jungleFall = null;   // the selva's waterfall into the pond (AS-0389): same builder, same allocation-free update
    if (SA.render.createJungleWaterfall && SA.junglePlan) {
      try { jungleFall = SA.render.createJungleWaterfall(THREE, { scene: scene, grotto: SA.grottoPlan ? SA.grottoPlan.get('selva') : null }); } catch (e) { if (root.SAT && root.SAT.error) root.SAT.error('jungleWaterfall.create', e); }
    }
    var scenicFalls = [];   // AS-0734: the extra waterfalls of the bigger map (no grotto behind them): the same builder, one per extra site of each plan
    [SA.mountainPlan, SA.junglePlan].forEach(function (plan) {
      if (!plan || !SA.render.createWaterfall) return;
      (plan.get().waterfalls || []).forEach(function (site) {
        if (!site.extra) return;
        try { var f = SA.render.createWaterfall(THREE, { scene: scene, site: site }); if (f) scenicFalls.push(f); } catch (e) { if (root.SAT && root.SAT.error) root.SAT.error('scenicWaterfall.create', e); }
      });
    });
    var grotto = null;   // the hidden grottos behind both falls (AS-0174): crystals, an old chest; update(dt, player) opens it when you walk up
    if (SA.render.createGrotto && SA.grottoPlan) {
      try { grotto = SA.render.createGrotto(THREE, { scene: scene, container: container, reachCue: reachCue, falls: { montana: waterfall, selva: jungleFall } }); } catch (e) { if (root.SAT && root.SAT.error) root.SAT.error('grotto.create', e); }
    }
    if (SA.render.createFallenLogs && SA.fallenLogs) {
      try { SA.render.createFallenLogs(THREE, { scene: scene }); } catch (e) { if (root.SAT && root.SAT.error) root.SAT.error('fallenLogs.create', e); }
    }

    function resize() {
      var w = container.clientWidth || root.innerWidth || 800;
      var h = container.clientHeight || root.innerHeight || 600;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    resize();
    root.addEventListener('resize', resize);

    // stageApi.onTreeTap({ id, biome }) is set by main.js (easter-egg unlocks).
    stageApi = {
      scene: scene, camera: camera, renderer: renderer, rig: rig, picking: picking, props: props, fx: fx, careFx: careFx, biomeGlow: biomeGlow, ambient: ambient, resize: resize, taskRing: taskRing, getTask: null, needIcons: needIcons, getNeeds: null,
      animals: animals, treeTap: treeTap, onTreeTap: null, skyView: skyView, climbTargets: function () { return climbables.slice(); },   // climbTargets: AS-0628 debug
      avatar: avatar, pickups: pickups, spaceUse: spaceUse,
      // The photo shutter (AS-0416, SA.photoShutter): the walk list (what hides an animal), the "¡Acércate!" bubble and the mission's animals.
      obstacles: obstacles, photoOccluders: photoOccluders, photoObstacles: photoDynamic, reachCue: reachCue, missionGroup: function () { return missionAnimals ? missionAnimals.group : null; },
      // AS-0349: every mission render group that holds built animals (lost baby + mamá, duckling family, eagle chick, mouse family), for the photobook's picture lookup.
      missionGroups: function () { return [missionAnimals, missionHatch, missionNest, missionPantry].filter(function (m) { return m && m.group; }).map(function (m) { return m.group; }); },
      // AS-0363: extra things the album picture's crop must include (the race medal hanging over the player).
      photoExtras: function () { var m = missionRace && missionRace.medalNode ? missionRace.medalNode() : null; return m ? [m] : []; },
      render: function (dt) { if (station && station.userData.badgesBoard) station.userData.badgesBoard.update(); if (station && station.userData.photoBoard) station.userData.photoBoard.update(photoBoardActive()); if (station && station.userData.fotosPoster) station.userData.fotosPoster.update(rig.getPlayer()); if (station && station.userData.vistosPoster) station.userData.vistosPoster.update(rig.getPlayer()); if (station && station.userData.amigosBoard) station.userData.amigosBoard.update(); if (station && station.userData.grownupPoster) station.userData.grownupPoster.update(); rig.update(dt); if (station && station.userData.wallFade) { try { station.userData.wallFade.update(dt, rig.getPlayer(), camera); } catch (e) { station.userData.wallFade = null; if (root.SAT && root.SAT.error) root.SAT.error('wallFade.update', e); } } if (wadeRipple) wadeRipple.update(dt); avatar.update(dt, rig.getPlayer()); cullScientist(); if (scientist) scientist.update(dt, rig.getPlayer()); if (handItem) handItem.update(); if (pickups) pickups.update(dt); picking.update(dt); if (careAvoid) { try { careAvoid.update(); } catch (e) { careAvoid = null; if (root.SAT && root.SAT.error) root.SAT.error('careAvoid.update', e); } } if (spaceUse) spaceUse.update(); if (props.frontGhost) { try { props.frontGhost(rig.getPlayer()); } catch (e) { props.frontGhost = null; if (root.SAT && root.SAT.error) root.SAT.error('props.frontGhost', e); } } if (outline) outline.update(dt); if (autoRing) autoRing.update(dt); if (reachCue) reachCue.update(dt); if (clickFx) clickFx.update(dt); if (farCue) { try { farCue.update(dt); } catch (e) { farCue = null; if (root.SAT && root.SAT.error) root.SAT.error('farCue.update', e); } } treeTap.update(dt); ambient.update(dt); if (missionAnimals) { try { missionAnimals.update(dt); } catch (e) { missionAnimals = null; if (root.SAT && root.SAT.error) root.SAT.error('missionSpawn.update', e); } } if (missionCarry) { try { missionCarry.update(dt, rig.getPlayer()); } catch (e) { missionCarry = null; if (root.SAT && root.SAT.error) root.SAT.error('missionCarry.update', e); } } if (missionHatch) { try { missionHatch.update(dt); } catch (e) { missionHatch = null; if (root.SAT && root.SAT.error) root.SAT.error('missionHatch.update', e); } } if (missionLog) { try { missionLog.update(dt); } catch (e) { missionLog = null; if (root.SAT && root.SAT.error) root.SAT.error('missionLog.update', e); } } if (missionBananas) { try { missionBananas.update(dt); } catch (e) { missionBananas = null; if (root.SAT && root.SAT.error) root.SAT.error('missionBananas.update', e); } } if (missionGather) { try { missionGather.update(dt); } catch (e) { missionGather = null; if (root.SAT && root.SAT.error) root.SAT.error('missionGather.update', e); } } if (missionFriends) { try { missionFriends.update(dt); } catch (e) { missionFriends = null; if (root.SAT && root.SAT.error) root.SAT.error('missionFriends.update', e); } } if (missionParty) { try { missionParty.update(dt); } catch (e) { missionParty = null; if (root.SAT && root.SAT.error) root.SAT.error('missionParty.update', e); } } if (missionDoctor) { try { missionDoctor.update(dt, rig.getPlayer()); } catch (e) { missionDoctor = null; if (root.SAT && root.SAT.error) root.SAT.error('missionDoctor.update', e); } } if (missionNest) { try { missionNest.update(dt); } catch (e) { missionNest = null; if (root.SAT && root.SAT.error) root.SAT.error('missionNest.update', e); } } if (missionPantry) { try { missionPantry.update(dt); } catch (e) { missionPantry = null; if (root.SAT && root.SAT.error) root.SAT.error('missionPantry.update', e); } } if (missionHome) { try { missionHome.update(dt); } catch (e) { missionHome = null; if (root.SAT && root.SAT.error) root.SAT.error('missionHome.update', e); } } if (missionRace) { try { missionRace.update(dt); } catch (e) { missionRace = null; if (root.SAT && root.SAT.error) root.SAT.error('missionRace.update', e); } } if (missionLetter) { try { missionLetter.update(dt); } catch (e) { missionLetter = null; if (root.SAT && root.SAT.error) root.SAT.error('missionLetter.update', e); } } if (missionTrail) { try { missionTrail.update(dt); } catch (e) { missionTrail = null; if (root.SAT && root.SAT.error) root.SAT.error('missionTrail.update', e); } } if (friend) { try { friend.update(dt); } catch (e) { friend = null; if (root.SAT && root.SAT.error) root.SAT.error('friend.update', e); } } if (friendTwin) { try { friendTwin.update(); } catch (e) { friendTwin = null; if (root.SAT && root.SAT.error) root.SAT.error('friendTwin.update', e); } } if (treetop) treetop.update(dt); fx.update(dt); careFx.update(dt); if (partHintFx) { try { partHintFx.update(dt); } catch (e) { partHintFx = null; if (root.SAT && root.SAT.error) root.SAT.error('partHintFx.update', e); } } if (stuckFx) { try { stuckFx.update(dt); } catch (e) { stuckFx = null; if (root.SAT && root.SAT.error) root.SAT.error('stuckFx.update', e); } }if (shineFx) { try { shineFx.update(dt); } catch (e) { shineFx = null; if (root.SAT && root.SAT.error) root.SAT.error('shineFx.update', e); } } if (shineSparkles) { try { shineSparkles.update(dt); } catch (e) { shineSparkles = null; if (root.SAT && root.SAT.error) root.SAT.error('shineSparkles.update', e); } } if (biomeGlow) biomeGlow.update(dt); if (daynightView) { try { daynightView.update(dt); } catch (e) { daynightView = null; if (root.SAT && root.SAT.error) root.SAT.error('daynight.update', e); } } if (sunShadow) sunShadow.update(); if (decor.userData.update) { try { decor.userData.update(dt); } catch (e) { decor.userData.update = null; if (root.SAT && root.SAT.error) root.SAT.error('decor.update', e); } } if (world.userData.update) world.userData.update(dt); if (ropeBridge) { try { ropeBridge.update(dt, rig.getPlayer()); } catch (e) { ropeBridge = null; if (root.SAT && root.SAT.error) root.SAT.error('ropeBridge.update', e); } } if (waterfall) { try { waterfall.update(dt); } catch (e) { waterfall = null; if (root.SAT && root.SAT.error) root.SAT.error('waterfall.update', e); } } if (jungleFall) { try { jungleFall.update(dt); } catch (e) { jungleFall = null; if (root.SAT && root.SAT.error) root.SAT.error('jungleWaterfall.update', e); } } for (var sf = 0; sf < scenicFalls.length; sf++) { try { scenicFalls[sf].update(dt); } catch (e) { scenicFalls.splice(sf--, 1); if (root.SAT && root.SAT.error) root.SAT.error('scenicWaterfall.update', e); } } if (grotto) { try { grotto.update(dt, rig.getPlayer()); } catch (e) { grotto = null; if (root.SAT && root.SAT.error) root.SAT.error('grotto.update', e); } } if (undergrowth) undergrowth.update(dt); if (clearings) clearings.update(dt);if (groundCover) { try { groundCover.update(dt); } catch (e) { groundCover = null; if (root.SAT && root.SAT.error) root.SAT.error('groundCover.update', e); } } if (taskRing) { try { taskRing.update(dt, stageApi.getTask ? stageApi.getTask() : null); } catch (e) { taskRing = null; if (root.SAT && root.SAT.error) root.SAT.error('taskRing.update', e); } } if (needIcons) { try { needIcons.update(dt, stageApi.getNeeds ? stageApi.getNeeds() : null); } catch (e) { needIcons = null; if (root.SAT && root.SAT.error) root.SAT.error('needIcons.update', e); } } if (needHelpBubble) { try { needHelpBubble.update(dt, rig.getPlayer(), stageApi.getNeeds ? stageApi.getNeeds() : null); } catch (e) { needHelpBubble = null; if (root.SAT && root.SAT.error) root.SAT.error('needHelpBubble.update', e); } } if (nameLabels) { try { nameLabels.update(dt, rig.getPlayer()); } catch (e) { nameLabels = null; if (root.SAT && root.SAT.error) root.SAT.error('nameLabels.update', e); } } if (sleepFx) { try { sleepFx.update(dt); } catch (e) { sleepFx = null; if (root.SAT && root.SAT.error) root.SAT.error('sleepFx.update', e); } } if (skyView && skyView.active()) { try { skyView.render(); } catch (e) { skyView = null; if (root.SAT && root.SAT.error) root.SAT.error('skyView.render', e); renderer.render(scene, camera); } } else renderer.render(scene, camera); },
    };
    return stageApi;
  };
})(typeof window !== 'undefined' ? window : globalThis);
