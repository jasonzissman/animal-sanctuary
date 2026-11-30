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

  SA.debug = { parseAt: parseAt, teleport: teleport, setHandler: setHandler, applyHash: applyHash };
})(typeof window !== 'undefined' ? window : globalThis);
