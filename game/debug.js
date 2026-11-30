// Debug-only teleport (AS-0590): open index.html#at=x,z to start the player at that ground point (so a browser tool can
// reach e.g. the giant canopies). Pure parsing here; the camera rig registers the real teleport. No network, no UI, and
// with no (or a malformed) hash nothing happens, so normal play is unchanged.
(function (root) {
  'use strict';
  var SA = root.SA = root.SA || {};
  var handler = null;

  /** '#at=10.4,9.2' (also '#a=1&at=-3,4') -> { x, z }, or null for anything missing, malformed or non-finite. */
  function parseAt(hash) {
    if (typeof hash !== 'string') return null;
    var m = /(?:^#?|&)at=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)(?:&|$)/.exec(hash);
    if (!m) return null;
    var x = parseFloat(m[1]), z = parseFloat(m[2]);
    return isFinite(x) && isFinite(z) ? { x: x, z: z } : null;
  }

  /** The camera rig registers fn(x, z); until then (and for bad input) teleport does nothing and returns false. */
  function setHandler(fn) { handler = typeof fn === 'function' ? fn : null; }
  function teleport(x, z) {
    if (!handler || typeof x !== 'number' || typeof z !== 'number' || !isFinite(x) || !isFinite(z)) return false;
    handler(x, z);
    return true;
  }
  /** Applies a location hash once at boot; true when it teleported. */
  function applyHash(hash) { var p = parseAt(hash); return p ? teleport(p.x, p.z) : false; }

  // AS-0600: index.html#open=<board> opens a station board or page at boot, so a browser tool can reach e.g. the grown-up page.
  var BOARDS = ['grownup', 'missions', 'badges', 'friends', 'photos', 'seen', 'wardrobe'];

  /** '#open=grownup' (also '#at=1,2&open=friends') -> the board id, or null for a missing, unknown or malformed value. */
  function parseOpen(hash) {
    if (typeof hash !== 'string') return null;
    var m = /(?:^#?|&)open=([a-z]+)(?:&|$)/.exec(hash);
    return m && BOARDS.indexOf(m[1]) >= 0 ? m[1] : null;
  }

  /** Opens the hash's board through opener(id) (the game wires each id to its view); true only when it opened. Never throws. */
  function applyOpen(hash, opener) {
    var id = parseOpen(hash);
    if (!id || typeof opener !== 'function') return false;
    try { return !!opener(id); } catch (e) { return false; }
  }

  SA.debug = { parseAt: parseAt, teleport: teleport, setHandler: setHandler, applyHash: applyHash, boards: BOARDS.slice(), parseOpen: parseOpen, applyOpen: applyOpen };
})(typeof window !== 'undefined' ? window : globalThis);
