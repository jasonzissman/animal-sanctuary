/* SA.render.createPicking(THREE, { canvas, camera, animals, container }): pointer -> pick volumes -> SA.picking.
 * - Raycasts ONLY the pick volumes of the animals (animalGroup.userData.pickVolumes), never the whole scene,
 *   and lets SA.animalPlan.choosePick decide which overlapping volume the player meant.
 * - A tap is a pointerdown + pointerup that did not drag (SA.picking.createTapTracker), so camera drags and
 *   pinches never pick. Mouse hover brightens the part under the cursor; a tap glows it more, plays its
 *   reaction (data: part.reaction) and shows a big chip: icon + Spanish label (+ English if settings.english).
 * - Speaks the part's Spanish label with SA.audio.say('part:<key>') (respects mute).
 * - Calls SA.picking.emit({ animalId, part }) so round/care loops can subscribe with SA.picking.onPick.
 * - Forgiving aim (SA.aim): every frame the in-reach parts are projected to the screen and the nearest one within ~48px of the
 *   mouse (or the screen centre for keyboard/touch play) is the sticky target; it stays highlighted. Space, a click or a tap
 *   on it uses the equipped item (SA.picking.emit gets `item`); empty hands just pet/inspect. A click or tap that misses every
 *   pick volume falls back to the nearest in-reach part within the radius (larger for touch).
 * - Arrow keys/WASD always move the player (no part-cycling mode, no Escape to unlock). This module has no key handler: the
 *   single Space dispatcher (SA.spaceUse, game/space-use.js) calls useTarget() when the highlighted part is Space's one target
 *   (parts beat trees and pickups there, so Space never both uses a part and grabs a find).
 * - Reach: with opts.getPlayer() (the walking avatar) a pick on an out-of-reach animal never reaches SA.picking.emit; it
 *   shows opts.reachCue ("¡Acércate!") and calls SA.reach.notifyFar instead. Rubbing out of reach is silently ignored.
 * - Click feedback (SA.clickOutcome): a click that picks nothing (empty ground, sky, the player's own avatar, which is never a
 *   pick volume so it never blocks) shows opts.clickFx.ripple(x, y) and, when an animal is on screen but out of reach, the
 *   opts.reachCue "¡Acércate!". Gentle only: nothing is emitted, nothing counts as a miss.
 * - AS-0128: parts exist as targets ONLY while a care/help task is active on that animal (SA.picking.partsActive, rule SA.aim.partsActive).
 *   Otherwise the animal is ONE target: pickAt/aim give { animalId, part: null, mesh: its body, node: the group } (the Space outline wraps
 *   `node`), nothing glows, no chip, no part speech, and SA.picking.emit carries { animalId, item? } with no part.
 * - AS-0416: setShutter(fn): while la cámara is equipped (and picking is not paused) a click/tap anywhere and useTarget() call fn (the shutter,
 *   SA.photoShutter) instead of picking, so a photo never depends on hitting a mesh.
 * Returns { update(dt), setShutter(fn), pickAt(clientX, clientY) -> {animalId, part, ...}|null, target() -> {animalId, part, mesh}|null, useTarget() -> bool }. Call update(dt) every frame.
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  SA.render = SA.render || {};

  var CHIP_SECONDS = 2.6, GLOW_SECONDS = 1.1;
  var RUB_PX = 45;                  // pointer travel over a care target that counts as one rub
  var GLOW = { 1: 0.28, 2: 0.6 };   // emissive strength: 1 = hover, 2 = tapped

  SA.render.createPicking = function (THREE, opts) {
    var canvas = opts.canvas, camera = opts.camera, animals = opts.animals, container = opts.container || root.document.body;
    var raycaster = new THREE.Raycaster();
    var ndc = new THREE.Vector2();
    var tracker = SA.picking.createTapTracker();
    var glowMats = {};
    var hovered = null;               // visible mesh currently under the mouse
    var tapped = [];                  // { mesh, left }
    var playing = [];                 // { mesh, reaction, t, base }
    var chip = null, chipLeft = 0, chipHit = null, chipLabel = null;   // chipHit = the picked part the bubble names

    function volumes() {
      var out = [];
      animals.children.forEach(function (g) {
        if (g.visible !== false && g.userData && g.userData.pickVolumes) out = out.concat(g.userData.pickVolumes);   // hidden eggs are not pickable
      });
      return out;
    }

    // AS-0400: every pick volume is at least SA.pickZone.MIN_PX (TOUCH_PX for a finger) wide on screen, so thin legs, paws, ears and
    // tails are easy to hit. Only the invisible boxes grow (from their planned size, userData.basePick); the drawn parts never change.
    // Animals farther than FIT_RANGE keep their last size (they cannot be reached anyway).
    var FIT_RANGE = 40, wv = new THREE.Vector3();
    function fitVolumes(r, touch) {
      if (!SA.pickZone) return;
      camera.updateMatrixWorld();
      animals.children.forEach(function (g) {
        if (g.visible === false || !g.userData || !g.userData.pickVolumes || camera.position.distanceTo(g.position) > FIT_RANGE) return;
        var scale = g.scale ? g.scale.x : 1;
        g.userData.pickVolumes.forEach(function (v) {
          var base = v.userData.basePick || (v.userData.basePick = [v.scale.x, v.scale.y, v.scale.z]);
          wv.setFromMatrixPosition(v.matrixWorld);
          var s = SA.pickZone.forView(base, { depth: camera.position.distanceTo(wv), fov: camera.fov || 50, viewH: r.height, scale: scale, touch: touch });
          if (s[0] === v.scale.x && s[1] === v.scale.y && s[2] === v.scale.z) return;
          v.scale.set(s[0], s[1], s[2]);
          v.updateMatrixWorld(true);
        });
      });
    }

    // How near a hit part is to the pointer: px to its projected centre as a fraction of its own tap radius (SA.pickZone.nearScore,
    // AS-0490), so with overlapping enlarged zones a big part keeps the taps on its own flank and a small part still wins its centre.
    function nearFn(r, clientX, clientY, touch) {
      return function (h) {
        var vis = visibleMesh(h.object.userData), depth = 0, rad = 0;
        if (vis) {
          wv.setFromMatrixPosition(vis.matrixWorld);
          depth = camera.position.distanceTo(wv);
          var g = vis.parent, sc = g && g.scale ? g.scale.x : 1;
          rad = SA.pickZone.drawnRadiusPx([vis.scale.x, vis.scale.y, vis.scale.z], { depth: depth, fov: camera.fov || 50, viewH: r.height, scale: sc });
        }
        wv.setFromMatrixPosition(h.object.matrixWorld).project(camera);
        return SA.pickZone.nearScore(Math.hypot(r.left + (wv.x * 0.5 + 0.5) * r.width - clientX, r.top + (-wv.y * 0.5 + 0.5) * r.height - clientY), rad, touch);
      };
    }

    function pickAt(clientX, clientY) {
      var r = canvas.getBoundingClientRect();
      if (!r.width || !r.height) return null;
      fitVolumes(r, lastType === 'touch');
      ndc.set(((clientX - r.left) / r.width) * 2 - 1, -(((clientY - r.top) / r.height) * 2 - 1));
      raycaster.setFromCamera(ndc, camera);
      var hit = SA.animalPlan.choosePick(raycaster.intersectObjects(volumes(), false), SA.pickZone ? nearFn(r, clientX, clientY, lastType === 'touch') : null, SA.picking.wantedPart ? SA.picking.wantedPart() : null);
      if (!hit) return null;
      var u = hit.object.userData;
      if (!partsOn(u.animalId, u.instanceId)) return wholeHit(u.animalId, u.instanceId);
      return { animalId: u.animalId, instanceId: u.instanceId || u.animalId, part: u.part, index: u.index, side: u.side || null, mesh: visibleMesh(u) };
    }

    // The group of a hit: its own herd instance (AS-0255), so reactions, reach and the chip use the one that was tapped.
    function groupOf(hit) { return SA.render.instances.get(animals, hit.instanceId || hit.animalId); }

    // AS-0128: parts are individually pickable only while a care/help task is active on that animal; otherwise it is ONE target.
    // AS-0285: only the ONE instance the task is on (the tapped / nearest when the task started), not its herd mates.
    function partsOn(animalId, instanceId) {
      var P = SA.picking;
      if (!P.partsActive || !P.partsActive(animalId)) return false;
      if (P.pinInstance && !(P.pinnedInstance && P.pinnedInstance())) {
        var g = SA.render.instances.get(animals, animalId);
        if (g) P.pinInstance(g.name);
      }
      return P.partsActive(animalId, instanceId || animalId);
    }

    // The whole animal as a target: no part (so no glow, chip or part speech); `mesh` (its body, for reach and aim position) and
    // `node` (the animal group, what the Space outline wraps) are only for the renderer.
    function wholeHit(animalId, instanceId) {
      var g = SA.render.instances.get(animals, instanceId || animalId), body = null;
      if (!g) return null;
      g.children.forEach(function (m) {
        var u = m.userData || {};
        if (u.pick || !u.part || m.geometry === undefined) return;
        if (!body || u.part === 'cuerpo') body = m;
      });
      return body ? { animalId: animalId, instanceId: g.name, part: null, index: 0, side: null, mesh: body, node: g } : null;
    }

    function visibleMesh(u) {
      var g = SA.render.instances.get(animals, u.instanceId || u.animalId), found = null;
      if (g) g.children.forEach(function (m) {
        if (!m.userData.pick && m.userData.part === u.part && m.userData.index === u.index) found = m;
      });
      return found;
    }

    function setGlow(mesh, level) {
      if (!mesh) return;
      if (!mesh.userData.baseMaterial) mesh.userData.baseMaterial = mesh.material;
      var base = mesh.userData.baseMaterial;
      if (!level) { mesh.material = base; return; }
      var key = base.uuid + ':' + level;
      if (!glowMats[key]) {
        glowMats[key] = base.clone();
        glowMats[key].emissive = new THREE.Color(0xffffff);
        glowMats[key].emissiveIntensity = GLOW[level];
      }
      mesh.material = glowMats[key];
    }

    function setHover(mesh) {
      if (mesh === hovered) return;
      if (hovered && !isTapped(hovered)) setGlow(hovered, 0);
      hovered = mesh;
      if (hovered && !isTapped(hovered)) setGlow(hovered, 1);
    }

    function isTapped(mesh) { return tapped.some(function (t) { return t.mesh === mesh; }); }
    function restLevel(mesh) { return mesh === hovered ? 1 : 0; }

    function react(mesh, name) {
      playing = playing.filter(function (p) {
        if (p.mesh !== mesh) return true;
        restore(p);
        return false;
      });
      playing.push({ mesh: mesh, reaction: name, t: 0, base: {
        pos: mesh.position.clone(), rot: mesh.rotation.clone(), scale: mesh.scale.clone() } });
    }

    function restore(p) {
      p.mesh.position.copy(p.base.pos);
      p.mesh.rotation.copy(p.base.rot);
      p.mesh.scale.copy(p.base.scale);
    }

    // The bubble's gate (SA.picking.labelVisible): a real, visible animal within reach; the avatar is never in `animals`.
    function chipCtx(hit) {
      var g = groupOf(hit), u = g && g.userData || {};
      var walking = !opts.getPlayer || !!opts.getPlayer();   // a walking game with no player yet has nothing in reach
      return { exists: !!g, visible: !g || g.visible !== false, avatar: !!u.avatar, inReach: walking && !!hit.mesh && inReach(hit) };
    }

    function hideChip() { chipHit = null; chipLeft = 0; if (chip) { chip.style.display = 'none'; if (SA.hudPlace) SA.hudPlace.refresh(); } }

    // AS-0710: during a care task the part pill is an 'instruction' in the one care-message slot (SA.careHudSlot): it shows only while it is the
    // top message and steps aside as soon as a newer one replaces it. Outside a care task the slot is off and nothing changes.
    var slot = SA.careHudSlot && SA.careHudSlot.shared;
    if (slot) slot.onChange(function () {
      if (chip && chip.style.display !== 'none' && slot.active() && !slot.shows('chip')) hideChip();
    });

    function showChip(label) {
      // AS-0711: during a care task there is no floating part pill: the tapped part's word shows inside the one care card instead.
      if (SA.careCard && SA.careCard.shared.active()) { SA.careCard.shared.flashPart(label, CHIP_SECONDS * 1000); chipHit = null; chipLeft = 0; return; }
      if (slot && slot.active() && !slot.isTop(slot.post({ kind: 'instruction', channel: 'chip', text: label.es, ttl: CHIP_SECONDS * 1000 }))) return;
      if (!chip) {
        chip = root.document.createElement('div');
        chip.setAttribute('aria-live', 'polite');
        chip.setAttribute('data-sa-message', '1');   // the hotbar's item chip stays hidden while this is showing
        chip.style.cssText = 'position:fixed;z-index:3;box-sizing:border-box;justify-content:center;white-space:nowrap;overflow:hidden;' +
          'pointer-events:none;display:none;align-items:center;gap:.6em;padding:0 .9em;' +
          'background:#fff;color:#24543a;border:.12em solid #24543a;border-radius:1em;' +
          'box-shadow:0 .15em .6em rgba(0,0,0,.3);font:700 2.4rem system-ui,sans-serif;';
        container.appendChild(chip);
        // Rect from SA.hud 'pickingChip' (transient zone, so it never covers the hotbar, joystick or buttons).
        // AS-0401: font/wrap come from SA.textFit so the Spanish (and the optional English) always sit inside the white box.
        if (SA.hudPlace) SA.hudPlace.register('pickingChip', chip, { onPlace: function (r) {
          if (chipLabel && SA.textFit) SA.textFit.place(chip, r, { text: chipLabel.es, icon: chipLabel.icon, en: chipLabel.en, maxFont: r.height * 0.55, padEm: 0.9, borderEm: 0.12, gapEm: 0.6 });
          else chip.style.fontSize = Math.round(r.height * 0.55) + 'px';
        } });
      }
      chipLabel = label;
      chip.innerHTML = '';
      var icon = root.document.createElement('span');
      icon.textContent = label.icon;
      var es = root.document.createElement('span');
      es.textContent = label.es;
      es.style.cssText = 'min-width:0;text-align:center;';
      chip.appendChild(icon);
      chip.appendChild(es);
      if (label.en) {
        var en = root.document.createElement('small');
        en.style.cssText = 'font-size:.5em;font-weight:500;opacity:.75';
        en.textContent = label.en;
        chip.appendChild(en);
      }
      chip.style.display = 'flex';
      chipLeft = CHIP_SECONDS;
      if (SA.hudPlace) SA.hudPlace.refresh();
    }

    var pv = new THREE.Vector3();
    var lastType = 'mouse';
    // AS-0416: with la cámara in hand a tap or click anywhere in the 3D view is the shutter (no aiming at a mesh; SA.photoShutter).
    var shutter = null;
    function shutterOn() {
      return !!shutter && !(SA.picking.isPaused && SA.picking.isPaused()) && !!SA.inventory && SA.inventory.equipped() === (SA.photo ? SA.photo.CAMERA : 'camara');
    }

    function tap(x, y) {
      var paused = !!(SA.picking.isPaused && SA.picking.isPaused());
      if (shutterOn()) { shutter(); return; }
      var hit = pickAt(x, y) || (paused ? null : aimedHit(x, y, lastType === 'touch'));
      if (!SA.clickOutcome) { select(hit); return; }
      // SA.clickOutcome decides the feedback; a click that picks nothing (ground, sky, the avatar) gets a ripple and,
      // with an animal in view but out of reach, the friendly ¡Acércate! (never a wrong pick, nothing is emitted).
      var farOne = !hit && !paused ? SA.clickOutcome.nearestFar(opts.getPlayer && opts.getPlayer(), onScreenAnimals()) : null;
      var o = SA.clickOutcome.decide({ hit: hit && hit.mesh ? hit : null, inReach: !!(hit && hit.mesh && inReach(hit)), paused: paused,
        farVisible: !!farOne });
      if (o.kind === 'pick' || o.kind === 'far') select(hit);
      else if (o.cue) {
        if (opts.reachCue) opts.reachCue.show();
        // AS-0689: the same guide arrows + halo as a far-part tap, toward the nearest visible far animal.
        if (farOne && SA.reach) SA.reach.notifyFar({ animalId: farOne.animalId, instanceId: farOne.instanceId });
      }
      if (o.ripple && opts.clickFx) opts.clickFx.ripple(x, y);
    }

    // Visible animals (never the avatar) with whether they are on screen, for SA.clickOutcome.farVisible.
    function onScreenAnimals() {
      var out = [];
      camera.updateMatrixWorld();
      animals.children.forEach(function (g) {
        if (g.visible === false || (g.userData && g.userData.avatar)) return;
        pv.set(g.position.x, g.position.y + 0.6, g.position.z).project(camera);
        out.push({ x: g.position.x, y: g.position.y, z: g.position.z,
          animalId: g.userData && g.userData.animalId, instanceId: g.userData && g.userData.instanceId,
          onScreen: pv.z > -1 && pv.z < 1 && Math.abs(pv.x) <= 1 && Math.abs(pv.y) <= 1,
          ignoreHeight: !!(g.userData && g.userData.perched && !SA.climb) });
      });
      return out;
    }

    // The one pick path: a mouse click or a tap (never the keyboard) ends up here.
    // Reach rule (SA.reach): too far from the animal = a friendly "¡Acércate!" bubble, the part glows and the hint arrow
    // points the way. It is never a wrong pick: nothing is emitted, so rounds and care tasks just keep waiting.
    var wp = new THREE.Vector3();
    function inReach(hit) {
      var player = opts.getPlayer && opts.getPlayer();
      var g = groupOf(hit);
      if (!player || !g || !SA.reach) return true;   // no walking player (or no rule): behave as before
      hit.mesh.getWorldPosition(wp);
      return SA.reach.canReach({ x: player.x, y: player.y || 0, z: player.z }, { x: g.position.x, y: g.position.y, z: g.position.z }, { y: wp.y },
        // Canopy perchers (userData.perched) are reachable from under their tree until a climb system (SA.climb) exists.
        { ignoreHeight: !!(g.userData && g.userData.perched && !SA.climb) });
    }

    function nudgeCloser(hit) {
      if (hit.part) {   // a whole animal (no task) never glows a part
        tapped.forEach(function (t) { if (t.mesh !== hit.mesh) setGlow(t.mesh, restLevel(t.mesh)); });
        tapped = [{ mesh: hit.mesh, left: GLOW_SECONDS }];
        setGlow(hit.mesh, 2);
      }
      if (opts.reachCue) opts.reachCue.show();
      SA.reach.notifyFar({ animalId: hit.animalId, instanceId: hit.instanceId, part: hit.part });   // AS-0685: instanceId lets SA.render.createFarCue glow this one
    }

    // ---- Forgiving aim: project the in-reach parts to the screen, keep the nearest one highlighted (SA.aim). ----
    var aim = SA.aim ? SA.aim.create() : null;
    var pointer = null;               // mouse position (client px) while it is over the canvas; null = aim from the screen centre
    function partRadiusPx(mesh, depth, h) {
      var g = mesh.geometry;
      if (!g || !(depth > 0)) return 0;
      if (!g.boundingSphere && g.computeBoundingSphere) g.computeBoundingSphere();
      if (!g.boundingSphere) return 0;
      var s = mesh.matrixWorld.getMaxScaleOnAxis ? mesh.matrixWorld.getMaxScaleOnAxis() : 1;
      return g.boundingSphere.radius * s / (2 * depth * Math.tan((camera.fov || 50) * Math.PI / 360)) * h;
    }

    function candidates(at) {
      var r = canvas.getBoundingClientRect(), out = [];
      if (!r.width || !r.height) return out;
      var direct = at ? pickAt(at.x, at.y) : null;
      camera.updateMatrixWorld();
      animals.children.forEach(function (g) {
        if (g.visible === false) return;
        var gid = g.name, aid = (g.userData && g.userData.animalId) || gid;   // gid = this herd instance, aid = its species
        if (!partsOn(aid, gid)) {          // no task here: the whole animal is ONE candidate (AS-0128)
          var whole = wholeHit(aid, gid);
          if (whole && inReach(whole)) {
            whole.mesh.getWorldPosition(pv);
            var wd = camera.position.distanceTo(pv);
            pv.project(camera);
            if (pv.z <= 1 && pv.z >= -1) out.push({
              id: gid + ':*', hit: whole, x: r.left + (pv.x * 0.5 + 0.5) * r.width, y: r.top + (-pv.y * 0.5 + 0.5) * r.height,
              r: partRadiusPx(whole.mesh, wd, r.height), direct: !!(direct && direct.instanceId === gid),
            });
          }
          return;
        }
        g.children.forEach(function (m) {
          var u = m.userData;
          if (!u || u.pick || !u.part || m.visible === false) return;
          var hit = { animalId: aid, instanceId: gid, part: u.part, index: u.index, side: u.side || null, mesh: m };
          if (!inReach(hit)) return;
          m.getWorldPosition(pv);
          var depth = camera.position.distanceTo(pv);
          pv.project(camera);
          if (pv.z > 1 || pv.z < -1) return;
          out.push({
            id: gid + ':' + hit.part + ':' + hit.index, hit: hit,
            x: r.left + (pv.x * 0.5 + 0.5) * r.width, y: r.top + (-pv.y * 0.5 + 0.5) * r.height,
            r: partRadiusPx(m, depth, r.height),
            direct: !!(direct && direct.instanceId === gid && direct.part === hit.part && direct.index === hit.index),
          });
        });
      });
      return out;
    }

    function centre() {
      var r = canvas.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }

    function refreshAim() {
      if (!aim) return;
      var t = null;
      if (SA.picking.isPaused && SA.picking.isPaused()) aim.clear();
      else t = aim.update(pointer || centre(), candidates(pointer));
      setHover(t && t.hit.part ? t.hit.mesh : null);   // only a part (during a task) glows; a whole animal gets the Space outline
    }

    function targetHit() { var t = aim && aim.target(); return t ? t.hit : null; }

    // Space / the use button: act on the highlighted part with whatever is in hand (nothing = pet / inspect).
    function useTarget() {
      if (shutterOn()) { shutter(); return true; }   // the touch use button with la cámara in hand is the shutter too
      var hit = targetHit();
      if (!hit || !hit.mesh) return false;
      select(hit);
      return true;
    }

    // A tap or click that missed every pick volume: take the nearest in-reach part within the (touch-scaled) radius.
    function aimedHit(x, y, touch) {
      if (!aim) return null;
      var n = SA.aim.nearest({ x: x, y: y }, candidates(null), { touch: touch });
      return n ? n.candidate.hit : null;
    }

    function select(hit) {
      if (!hit || !hit.mesh) return;
      if (!inReach(hit)) { nudgeCloser(hit); return; }
      // A sleeping animal (AS-0171) is never used: a yawn and "¡Shh! Está durmiendo", and it stays asleep.
      if (SA.sleep && SA.sleep.asleep(hit.instanceId || hit.animalId)) {
        SA.sleep.disturb(hit.instanceId || hit.animalId);
        if (opts.reachCue && opts.reachCue.show) opts.reachCue.show(SA.sleep.cue());
        return;
      }
      // The tapped herd instance: reactions that only know the species (round-fx, care-fx, ambient pin) now land on THIS one (AS-0255).
      if (hit.instanceId) SA.render.instances.tapped(hit.animalId, hit.instanceId);
      var heldItem = SA.inventory && SA.inventory.equipped ? SA.inventory.equipped() : null;
      if (!hit.part) {   // the whole animal: no glow, chip or part name; the loops get { animalId, item? }
        SA.picking.emit({ animalId: hit.animalId, item: heldItem || undefined });
        return;
      }
      var def = SA.data.get('parts', hit.part);
      tapped.forEach(function (t) { if (t.mesh !== hit.mesh) setGlow(t.mesh, restLevel(t.mesh)); });
      tapped = [{ mesh: hit.mesh, left: GLOW_SECONDS }];
      setGlow(hit.mesh, 2);
      react(hit.mesh, def ? def.reaction : 'wobble');
      var settings = (SA.save && SA.save.get && SA.save.get().settings) || {};
      var label = SA.picking.labelFor(hit.animalId, hit.part, !!settings.english);
      if (label && SA.picking.labelVisible(hit, chipCtx(hit))) { chipHit = hit; showChip(label); }
      SA.picking.speakPart(hit.part);
      var item = SA.inventory && SA.inventory.equipped ? SA.inventory.equipped() : null;
      SA.picking.emit({ animalId: hit.animalId, part: hit.part, index: hit.index, side: hit.side || undefined, item: item || undefined });
    }

    // Rubbing a care target: one rub per RUB_PX of travel over the part (quiet: no chip or part reaction).
    var rubDist = 0, rubLast = null;
    function rub(e) {
      var hit = pickAt(e.clientX, e.clientY);
      if (!SA.picking.isRubTarget(hit) || !hit.mesh || !inReach(hit)) { rubLast = null; return; }
      if (rubLast) rubDist += Math.hypot(e.clientX - rubLast.x, e.clientY - rubLast.y);
      rubLast = { x: e.clientX, y: e.clientY };
      if (rubDist >= RUB_PX) {
        rubDist = 0;
        if (hit.mesh) setGlow(hit.mesh, 1);
        if (hit.instanceId) SA.render.instances.tapped(hit.animalId, hit.instanceId);
        var held = SA.inventory && SA.inventory.equipped ? SA.inventory.equipped() : null;
        SA.picking.emit({ animalId: hit.animalId, part: hit.part, index: hit.index, side: hit.side || undefined, item: held || undefined });   // rubbing counts with the tool in hand
      }
    }

    canvas.addEventListener('pointerdown', function (e) { rubLast = null; rubDist = 0; tracker.down(e.pointerId, e.clientX, e.clientY); });
    canvas.addEventListener('pointermove', function (e) {
      tracker.move(e.pointerId, e.clientX, e.clientY);
      if (e.buttons && SA.picking.hasRubTarget()) rub(e);
      if (e.pointerType === 'mouse') pointer = { x: e.clientX, y: e.clientY };
    });
    canvas.addEventListener('pointerup', function (e) {
      var t = tracker.up(e.pointerId, e.clientX, e.clientY);
      lastType = e.pointerType === 'touch' || e.pointerType === 'pen' ? 'touch' : 'mouse';
      if (t) tap(t.x, t.y);
    });
    canvas.addEventListener('pointercancel', function () { tracker.cancel(); });
    canvas.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') pointer = null; });

    // No Space key here: the one Space dispatcher (SA.spaceUse) calls useTarget() when the aim part is the chosen target.

    return {
      pickAt: pickAt,
      useTarget: useTarget,
      // AS-0492: put a mesh back to the glow level picking expects now (tap 2, hover 1, else its own material).
      restGlow: function (mesh) { setGlow(mesh, isTapped(mesh) ? 2 : restLevel(mesh)); },
      setShutter: function (fn) { shutter = typeof fn === 'function' ? fn : null; },
      target: targetHit,
      update: function (dt) {
        refreshAim();
        playing = playing.filter(function (p) {
          p.t += dt;
          if (p.t >= SA.picking.DURATION) { restore(p); return false; }
          var o = SA.picking.reactionPose(p.reaction, p.t);
          p.mesh.rotation.set(p.base.rot.x + o.rx, p.base.rot.y + o.ry, p.base.rot.z + o.rz);
          p.mesh.scale.set(p.base.scale.x * o.sx, p.base.scale.y * o.sy, p.base.scale.z * o.sz);
          p.mesh.position.set(p.base.pos.x, p.base.pos.y + o.py, p.base.pos.z);
          return true;
        });
        tapped = tapped.filter(function (t) {
          t.left -= dt;
          if (t.left > 0) return true;
          setGlow(t.mesh, restLevel(t.mesh));
          return false;
        });
        if (chipLeft > 0) {
          chipLeft -= dt;
          // Gone when the timer ends or the picked part is no longer a valid target (walked out of reach, animal hidden).
          if (chipLeft <= 0 || !chipHit || !SA.picking.labelVisible(chipHit, chipCtx(chipHit))) hideChip();
        } else if (chip && chip.style.display !== 'none') hideChip();
      },
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
