/* SA.station missions-board target and menu hook (pure, no THREE or DOM; node:vm tested). Extends SA.station (game/station.js).
 * The "Lista de misiones" board inside the research station (layout().board, AS-0210) is the "Use" target that opens the missions
 * (AS-0211): SA.spaceTarget kind 'board', outlined like every other target. E / Enter (SA.spaceUse) or a tap on the board calls
 * SA.station.open(); ui/missions-board-view.js (and the customizer) attach to that hook, so nothing here knows what the menu shows.
 * The door frame is NOT a target: walking through the doorway just enters.
 *
 *   SA.station.boardTarget()           -> { id: 'station-board', kind: 'board', x, y, z, reach } (the board's centre; one stable object)
 *   SA.station.badgesTarget()          -> { id: 'station-badges', kind: 'board', source: 'badges', x, y, z, reach }: the "Insignias" board
 *                                         on the front wall (AS-0239). Same Use pattern; it opens the card with source 'badges'
 *   SA.station.bedTarget()             -> { id: 'station-bed', kind: 'board', source: 'bed', x, y, z, reach }: the bed (AS-0170); it sleeps, it opens no card
 *   SA.station.armarioTarget()         -> { id: 'station-armario', kind: 'board', source: 'armario', x, y, z, reach }: the wardrobe cabinet (AS-0431).
 *                                         It opens the wardrobe (SA.wardrobe), not the station card
 *   SA.station.fotosTarget()           -> { id: 'station-fotos', kind: 'board', source: 'fotos', x, y, z, reach }: the "Mis fotos 📷" poster on the first free
 *                                         poster spot (AS-0439, SA.station.fotosSpot()). It opens the photo album (SA.albumView), not the station card
 *   SA.station.fotosSpot()             -> the poster spot the "Mis fotos" poster hangs on ({ id, wall, x, y, z, facing, width, height })
 *   SA.station.vistosTarget()          -> { id: 'station-vistos', kind: 'board', source: 'vistos', x, y, z, reach }: the "Animales vistos 🐾" poster on the second free
 *                                         poster spot (AS-0440, SA.station.vistosSpot()). It opens the seen list (SA.seenView), not the station card
 *   SA.station.vistosSpot()            -> the poster spot the "Animales vistos" poster hangs on (the one after the "Mis fotos" spot)
 *   SA.station.grownupTarget()         -> { id: 'station-grownup', kind: 'board', source: 'grownup', x, y, z, reach }: the "Para grandes 🔒" poster on the third free
 *                                         poster spot (AS-0441, SA.station.grownupSpot()). It opens the hold-gated grown-up page (SA.grownupView), not the station card
 *   SA.station.grownupSpot()           -> the poster spot the "Para grandes" poster hangs on (the third poster spot)
 *   SA.station.amigosTarget()        -> { id: 'station-amigos', kind: 'board', source: 'amigos', x, y, z, reach }: the "Mis amigos 🐾" board on the 'amigos' wall
 *                                         spot (AS-0468, SA.station.amigosSpot()). It opens the friends board (SA.friendsBoardView), not the station card
 *   SA.station.photoBoardTarget()      -> { id: 'station-photoboard', kind: 'board', source: 'fotosboard', ... }: the photo-proof board (AS-0564); Use opens a card's picture big
 *   SA.station.boardTargets()        -> [boardTarget(), badgesTarget(), bedTarget(), armarioTarget(), fotosTarget(), vistosTarget(), amigosTarget(), grownupTarget()] (the list SA.spaceUse feeds the chooser; stable array, nothing allocated)
 *   SA.station.canTapBoard(player, target?) -> true when a tap on a board (default: the missions one) may open it (within TAP_REACH of it)
 *   SA.station.openSource()            -> the source the card was opened with ('board' | 'tap' | 'badges' | ...), null while closed
 *   SA.station.open(source?)           -> true when it newly opened, false when it already was open. Fires onOpen listeners and
 *                                         SAT.track('station.open', { source: 'board' | 'tap' | ... }) once per opening
 *   SA.station.close()                 -> true when it closed, false when it was not open. Fires onClose listeners
 *   SA.station.toggle(source?)         -> open or close, returns true when the menu is open afterwards
 *   SA.station.isOpen()
 *   SA.station.onOpen(fn) / onClose(fn)   register a listener (fn(source)); returns an unsubscribe function
 * Space is the jump key (AS-0112), so the "use" keys are E / Enter; no key is bound here (SA.spaceUse owns them).
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  if (!SA || !SA.station) return;

  var BOARD_REACH = 3.0;  // the board is the Use target when the player is this close to it (SA.spaceTarget.BOARD_REACH)
  var TAP_REACH = 8;      // a tap on the board opens it from this far (generous: little hands, small screens; the room is ~11 deep, ~14 wide)
  var board = null, badges = null, bed = null, armario = null, fotos = null, vistos = null, grownup = null, amigos = null, photoB = null, list = null, opened = false, openSource = null, openers = [], closers = [];

  function boardTarget() {
    if (!board) {
      var B = SA.station.layout().board;
      board = { id: 'station-board', kind: 'board', x: B.x, y: B.y, z: B.z, reach: BOARD_REACH };
    }
    return board;
  }
  function badgesTarget() {
    if (!badges) {
      var K = SA.station.layout().badgesBoard;
      badges = { id: 'station-badges', kind: 'board', source: 'badges', x: K.x, y: K.y, z: K.z, reach: BOARD_REACH };
    }
    return badges;
  }
  // The bed (AS-0170): the same Use pattern with source 'bed'. The scene turns it into SA.daynight.sleep() (no card opens).
  function bedTarget() {
    if (!bed) {
      var B = SA.station.layout().bed;
      bed = { id: 'station-bed', kind: 'board', source: 'bed', x: B.x, y: SA.station.layout().floorY + B.h, z: B.z, reach: BOARD_REACH };
    }
    return bed;
  }
  // The wardrobe (AS-0431): the same Use pattern with source 'armario'. The scene turns it into SA.wardrobe.open() (no station card).
  function armarioTarget() {
    if (!armario) {
      var A = SA.station.spots().filter(function (s) { return s.id === 'armario'; })[0];
      armario = { id: 'station-armario', kind: 'board', source: 'armario', x: A.x, y: A.y + 1.0, z: A.z, reach: BOARD_REACH };
    }
    return armario;
  }
  // The "Mis fotos" poster (AS-0439): the first free poster spot; the same Use pattern with source 'fotos'. The scene opens the photo album.
  function fotosSpot() { return SA.station.posterSpots()[0] || null; }
  function fotosTarget() {
    if (!fotos) {
      var P = fotosSpot();
      fotos = P ? { id: 'station-fotos', kind: 'board', source: 'fotos', x: P.x, y: P.y, z: P.z, reach: BOARD_REACH } : null;
    }
    return fotos;
  }
  // The "Animales vistos" poster (AS-0440): the second free poster spot; the same Use pattern with source 'vistos'. The scene opens the seen list.
  function vistosSpot() { return SA.station.posterSpots()[1] || null; }
  function vistosTarget() {
    if (!vistos) {
      var P = vistosSpot();
      vistos = P ? { id: 'station-vistos', kind: 'board', source: 'vistos', x: P.x, y: P.y, z: P.z, reach: BOARD_REACH } : null;
    }
    return vistos;
  }
  // The "Para grandes" poster (AS-0441): the third free poster spot; the same Use pattern with source 'grownup'. The scene opens the hold-gated page.
  function grownupSpot() { return SA.station.posterSpots()[2] || null; }
  function grownupTarget() {
    if (!grownup) {
      var P = grownupSpot();
      grownup = P ? { id: 'station-grownup', kind: 'board', source: 'grownup', x: P.x, y: P.y, z: P.z, reach: BOARD_REACH } : null;
    }
    return grownup;
  }
  // The "Mis amigos" board (AS-0468): the 'amigos' anchor of SA.station.spots(); the same Use pattern with source 'amigos'. The scene opens the friends board.
  function amigosSpot() { return SA.station.spots().filter(function (s) { return s.id === 'amigos'; })[0] || null; }
  function amigosTarget() {
    if (!amigos) {
      var P = amigosSpot();
      amigos = P ? { id: 'station-amigos', kind: 'board', source: 'amigos', x: P.x, y: P.y, z: P.z, reach: BOARD_REACH } : null;
    }
    return amigos;
  }
  // The photo board (AS-0564): Use while it is outlined opens a picture in the big Mis fotos viewer (source 'fotosboard').
  function photoBoardTarget() {
    if (!photoB) {
      var P = SA.station.layout().photoBoard;
      photoB = P ? { id: 'station-photoboard', kind: 'board', source: 'fotosboard', x: P.x, y: P.y, z: P.z, reach: BOARD_REACH } : null;
    }
    return photoB;
  }
  function boardTargets() { return list || (list = [boardTarget(), badgesTarget(), bedTarget(), armarioTarget(), fotosTarget(), vistosTarget(), amigosTarget(), grownupTarget(), photoBoardTarget()].filter(Boolean)); }

  function canTapBoard(p, target) {
    if (!p || typeof p.x !== 'number' || typeof p.z !== 'number' || !isFinite(p.x) || !isFinite(p.z)) return false;
    var b = target || boardTarget(), dx = p.x - b.x, dz = p.z - b.z;
    return dx * dx + dz * dz <= TAP_REACH * TAP_REACH;
  }

  function fire(fns, arg) {
    fns.slice().forEach(function (fn) { try { fn(arg); } catch (e) { /* a listener never breaks play */ } });
  }
  function listen(fns, fn) {
    if (typeof fn !== 'function') return function () {};
    fns.push(fn);
    return function () { var i = fns.indexOf(fn); if (i >= 0) fns.splice(i, 1); };
  }

  function open(source) {
    if (opened) return false;
    opened = true; openSource = source || 'api';
    try { if (root.SAT && root.SAT.track) root.SAT.track('station.open', { source: openSource }); } catch (e) { /* telemetry never blocks */ }
    fire(openers, openSource);
    return true;
  }
  function close() {
    if (!opened) return false;
    opened = false;
    fire(closers, openSource);
    return true;
  }
  function toggle(source) { if (opened) close(); else open(source); return opened; }

  SA.station.boardTarget = boardTarget;
  SA.station.badgesTarget = badgesTarget;
  SA.station.bedTarget = bedTarget;
  SA.station.armarioTarget = armarioTarget;
  SA.station.fotosTarget = fotosTarget;
  SA.station.fotosSpot = fotosSpot;
  SA.station.vistosTarget = vistosTarget;
  SA.station.vistosSpot = vistosSpot;
  SA.station.grownupTarget = grownupTarget;
  SA.station.grownupSpot = grownupSpot;
  SA.station.amigosTarget = amigosTarget;
  SA.station.amigosSpot = amigosSpot;
  SA.station.photoBoardTarget = photoBoardTarget;
  SA.station.boardTargets = boardTargets;
  SA.station.openSource = function () { return opened ? openSource : null; };
  SA.station.canTapBoard = canTapBoard;
  SA.station.open = open;
  SA.station.close = close;
  SA.station.toggle = toggle;
  SA.station.isOpen = function () { return opened; };
  SA.station.onOpen = function (fn) { return listen(openers, fn); };
  SA.station.onClose = function (fn) { return listen(closers, fn); };
  SA.station.BOARD_REACH = BOARD_REACH;
  SA.station.TAP_REACH = TAP_REACH;
})(typeof window !== 'undefined' ? window : globalThis);
