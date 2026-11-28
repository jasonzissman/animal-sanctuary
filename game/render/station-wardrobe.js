/* SA.render.createStationWardrobe(THREE) -> { group }: the wardrobe / mirror cabinet in the station's back-west 'armario' corner (AS-0431).
 * Flat-shaded primitives from SA.station.spots() 'armario' (world coordinates, like the rest of the station): a wooden body with a crown,
 * two doors (the left one a tall mirror), round knobs. No text: a shirt and trousers doodle on the right door says what it is. It carries an invisible, enlarged tap volume (userData.stationBoardPick) so a tap or click
 * anywhere on it opens the wardrobe (render/station-board-tap.js, SA.wardrobe). Its footprint is solid (SA.station.collisionBoxes()).
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  SA.render = SA.render || {};

  SA.render.createStationWardrobe = function (THREE) {
    var A = SA.station.spots().filter(function (s) { return s.id === 'armario'; })[0], b = A.box, H = SA.station.ARMARIO_H, y0 = A.y;
    var group = new THREE.Group();
    group.name = 'armario';
    function mat(c, extra) {
      var m = new THREE.MeshPhongMaterial({ color: c, flatShading: true, specular: 0x000000 });
      Object.keys(extra || {}).forEach(function (k) { m[k] = extra[k]; });
      return m;
    }
    var wood = mat(0xb98a55), trim = mat(0x8a6a4a), glass = mat(0xbfe6f2, { emissive: 0x2a4a58 }), knob = mat(0xffd24a), shirt = mat(0xe8553d), pants = mat(0x3a5fa8);
    function slab(m, x0, x1, ya, yb, z0, z1) {
      var mesh = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, yb - ya, z1 - z0), m);
      mesh.position.set((x0 + x1) / 2, (ya + yb) / 2, (z0 + z1) / 2);
      group.add(mesh);
      return mesh;
    }
    var fz = b.z0, mid = (b.x0 + b.x1) / 2;   // the front face looks into the room (-z)
    slab(wood, b.x0, b.x1, y0, y0 + H, b.z0, b.z1);                                    // body
    slab(trim, b.x0 - 0.05, b.x1 + 0.05, y0 + H, y0 + H + 0.1, b.z0 - 0.05, b.z1);    // crown
    slab(trim, b.x0 - 0.03, b.x1 + 0.03, y0, y0 + 0.12, b.z0 - 0.03, b.z1);           // plinth
    slab(trim, mid - 0.02, mid + 0.02, y0 + 0.14, y0 + H - 0.1, fz - 0.03, fz);        // the seam between the doors
    // Left door: a tall mirror in a frame.
    slab(trim, b.x0 + 0.08, mid - 0.05, y0 + 0.2, y0 + H - 0.14, fz - 0.03, fz);
    slab(glass, b.x0 + 0.15, mid - 0.12, y0 + 0.3, y0 + H - 0.24, fz - 0.05, fz - 0.03);
    // Right door: a shirt and trousers doodle, so it reads as clothes without a word.
    slab(shirt, mid + 0.2, mid + 0.6, y0 + 1.4, y0 + 1.75, fz - 0.04, fz - 0.01);
    slab(shirt, mid + 0.1, mid + 0.7, y0 + 1.55, y0 + 1.75, fz - 0.04, fz - 0.01);
    slab(pants, mid + 0.22, mid + 0.58, y0 + 0.6, y0 + 1.2, fz - 0.04, fz - 0.01);
    [-0.12, 0.12].forEach(function (dx) {   // knobs
      var k = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 5), knob);
      k.position.set(mid + dx, y0 + 1.0, fz - 0.07);
      group.add(k);
    });
    // The enlarged invisible tap volume: still raycast, never drawn or outlined.
    var pick = new THREE.Mesh(new THREE.BoxGeometry(A.w + 0.8, H + 0.4, A.d + 0.8), wood);
    pick.position.set(mid, y0 + H / 2, (b.z0 + b.z1) / 2 - 0.4);
    pick.visible = false;
    pick.userData = { stationBoardPick: true, pick: true };
    group.add(pick);
    return { group: group };
  };
})(typeof window !== 'undefined' ? window : globalThis);
