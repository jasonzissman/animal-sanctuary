/* SA.render.buildStation(THREE) -> THREE.Group: the research station from SA.station.layout(), flat-shaded primitives only
 * (no textures, no model files): plinth, walls around an open doorway, window, roof, satellite dish, antenna, an "Estación"
 * sign spelled in block letters with an atom icon, a bench and crates. Pure layout and collision live in game/station.js.
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  SA.render = SA.render || {};

  var COLORS = { wall: 0xf1e6d0, trim: 0x8a6a4a, roof: 0xc4553f, glass: 0x9fd8ea, plinth: 0x9a9a92, door: 0x5b3e2b, dish: 0xe8edf0,
    metal: 0x6e7880, sign: 0x2f6f8f, letter: 0xffffff, icon: 0xffd24a, wood: 0xb98a55, crate: 0xc99a5b, floor: 0xd9c9a8 };

  function mats(THREE) {
    var m = {};
    Object.keys(COLORS).forEach(function (k) { m[k] = new THREE.MeshPhongMaterial({ color: COLORS[k], flatShading: true, specular: 0x000000 }); });
    m.wallFront = new THREE.MeshPhongMaterial({ color: COLORS.wall, flatShading: true, specular: 0x000000 });   // AS-0670: the front wall fades alone from inside
    // AS-0671: the front wall's outside dressing (trim band, cornice, upper-window frames, sign) has its own copies of the materials so it can
    // fade with m.wallFront; otherwise it hangs in the air as a dark strip across the top of the doorway view.
    m.frontDress = ['trim', 'sign', 'letter', 'icon'].map(function (k) { var c = m[k].clone(); m[k + 'Front'] = c; return c; });
    return m;
  }

  function slab(THREE, mat, x0, x1, y0, y1, z0, z1) {
    var mesh = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), mat);
    mesh.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    return mesh;
  }

  /** The word on the sign, facing -z (toward the player at the door). Returns the group and its width. */
  function signText(THREE, m, text, px) { return SA.render.blockText(THREE, m.letter, text, px); }   // glyphs: render/block-text.js

  /** Atom icon: a gold nucleus with two crossing rings. */
  function atom(THREE, m) {
    var g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), m.icon));
    var ringA = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.035, 5, 14), m.icon);
    var ringB = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.035, 5, 14), m.icon);
    ringA.rotation.x = 1.0; ringB.rotation.x = -1.0;
    g.add(ringA, ringB);
    return g;
  }

  /** AS-0518 / AS-0543: the tall walls' dressing: a trim band at 40% height, a cornice under the roof and a row of upper windows on all four walls.
   *  The band and cornice are four thin strips hugging the OUTSIDE faces only (never a slab across the room, never past the inner faces), so the
   *  inside is one open double-height space; window frames sit outside too and the glass is flush with the walls (no inside ledge).
   *  Returns the dressing boxes { x0, x1, y0, y1, z0, z1 } (test/station-open.test.js checks none reaches the room). Decoration only. */
  function upperWalls(THREE, m, g, L, yTop) {
    var t = L.wallT / 2, x0 = L.cx - L.halfW, x1 = L.cx + L.halfW, z0 = L.cz - L.halfD, z1 = L.cz + L.halfD, e = 0.06, boxes = [];
    var bandY = L.floorY + L.wallH * 0.4, wy = bandY + 0.7, wh = 1.5, ww = 1.2, f = 0.1, hw = ww / 2;
    function add(mat, a, b, c, d, p, q) { g.add(slab(THREE, mat, a, b, c, d, p, q)); boxes.push({ x0: a, x1: b, y0: c, y1: d, z0: p, z1: q }); }
    [bandY, yTop - 0.35].forEach(function (y) {   // a ring of four strips just outside the walls' outer faces
      add(m.trimFront, x0 - t - e, x1 + t + e, y, y + 0.22, z0 - t - e, z0 - t);   // front (fades with the front wall, AS-0671)
      add(m.trim, x0 - t - e, x1 + t + e, y, y + 0.22, z1 + t, z1 + t + e);   // back
      add(m.trim, x0 - t - e, x0 - t, y, y + 0.22, z0 - t, z1 + t);           // west
      add(m.trim, x1 + t, x1 + t + e, y, y + 0.22, z0 - t, z1 + t);           // east
    });
    // side: -1 = the front / west wall, +1 = the back / east wall. The frame is a thin plate on the outer face; the glass fills the wall's thickness.
    function pane(x, z, alongX, side) {
      var out = side * t, a = out + (side < 0 ? -0.08 : 0), b = out + (side > 0 ? 0.08 : 0);
      if (alongX) {
        add(side < 0 ? m.trimFront : m.trim, x - hw - f, x + hw + f, wy - f, wy + wh + f, z + a, z + b);   // side < 0 on z0 = the front wall
        add(m.glass, x - hw, x + hw, wy, wy + wh, z - t - 0.04, z + t + 0.04);   // 4 cm proud each side: no z-fighting, no ledge
      } else {
        add(m.trim, x + a, x + b, wy - f, wy + wh + f, z - hw - f, z + hw + f);
        add(m.glass, x - t - 0.04, x + t + 0.04, wy, wy + wh, z - hw, z + hw);
      }
    }
    [-5.2, -2.6, 2.6, 5.2].forEach(function (u) { pane(L.cx + u, z0, true, -1); pane(L.cx + u, z1, true, 1); });   // front and back
    [-3.2, 0, 3.2].forEach(function (u) { pane(x0, L.cz + u, false, -1); pane(x1, L.cz + u, false, 1); });         // west and east
    return boxes;
  }

  SA.render.buildStation = function (THREE) {
    var L = SA.station.layout(), m = mats(THREE), g = new THREE.Group(), y0 = L.floorY, t = L.wallT / 2;
    g.userData.station = true;
    g.userData.climbId = 'station';   // the Space-target outline finds the building by its climb target's id
    var x0 = L.cx - L.halfW, x1 = L.cx + L.halfW, z0 = L.cz - L.halfD, z1 = L.cz + L.halfD, yTop = y0 + L.wallH;

    // Plinth: a low slab on the levelled pad (its box is in the layout, AS-0427), plus a floor so the doorway looks into a room.
    var pl = L.plinth;
    g.add(slab(THREE, m.plinth, pl.x0, pl.x1, pl.y0, pl.y1, pl.z0, pl.z1));
    g.add(slab(THREE, m.floor, x0, x1, y0, y0 + 0.08, z0, z1));

    // Walls: the solid pieces come from the layout (the doorway is the gap in the front wall).
    L.walls.forEach(function (b) { g.add(slab(THREE, b.z1 <= z0 + t + 1e-6 ? m.wallFront : m.wall, b.x0, b.x1, b.y0, b.y1, b.z0, b.z1)); });
    // Lintel over the door and a frame so the opening reads clearly.
    var d = L.door, dx0 = d.x - d.width / 2, dx1 = d.x + d.width / 2, fz = d.z;
    g.add(slab(THREE, m.wallFront, dx0, dx1, y0 + d.height, yTop, fz - t, fz + t));
    // The frame is plain decoration: the doorway is no Use target and has no tap volume (AS-0211); walking through just enters.
    g.add(slab(THREE, m.trim, dx0 - 0.12, dx0, y0, y0 + d.height + 0.1, fz - t - 0.04, fz + t + 0.04));
    g.add(slab(THREE, m.trim, dx1, dx1 + 0.12, y0, y0 + d.height + 0.1, fz - t - 0.04, fz + t + 0.04));
    g.add(slab(THREE, m.trim, dx0 - 0.12, dx1 + 0.12, y0 + d.height, y0 + d.height + 0.12, fz - t - 0.04, fz + t + 0.04));

    // Window: a glass pane set into the front wall, with a frame.
    var w = L.window;
    g.add(slab(THREE, m.trim, w.x - w.width / 2 - 0.1, w.x + w.width / 2 + 0.1, w.y - 0.1, w.y + w.height + 0.1, fz - t - 0.06, fz + t + 0.06));
    g.add(slab(THREE, m.glass, w.x - w.width / 2, w.x + w.width / 2, w.y, w.y + w.height, fz - t - 0.1, fz + t + 0.1));

    // AS-0518: the walls are 8.7 m tall: a trim band and a cornice break up the wall and a row of upper windows lights the room.
    g.userData.dressing = upperWalls(THREE, m, g, L, yTop);   // AS-0543: outside-only boxes, exposed for the test

    // Roof: a flat slab with an overhang, and a lower parapet-like cap.
    var o = L.roof.overhang;
    g.add(slab(THREE, m.roof, x0 - o, x1 + o, yTop, yTop + L.roof.thickness, z0 - o, z1 + o));

    // A low rail round the roof edge, open at the front (AS-0263; visual only: no collision, same standing height).
    if (SA.render.stationRail) g.add(SA.render.stationRail.build(THREE, m.trim, L));

    // Satellite dish: a tilted shallow cone on a post, pointing up and toward the front.
    var di = L.dish;
    var post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.6, 6), m.metal);
    post.position.set(di.x, yTop + L.roof.thickness + 0.3, di.z);
    var bowl = new THREE.Mesh(new THREE.ConeGeometry(di.radius, 0.35, 10, 1, true), m.dish);
    bowl.material = m.dish.clone(); bowl.material.side = THREE.DoubleSide;
    bowl.position.set(di.x, yTop + L.roof.thickness + 0.8, di.z);
    bowl.rotation.x = Math.PI + 0.6;   // opening up and tilted toward -z
    g.add(post, bowl);

    // The roof telescope for Mission 12 (AS-0371): tapping it (render/sky-view.js) opens the night-sky view.
    if (SA.render.buildTelescope && L.telescope) {
      var scope = SA.render.buildTelescope(THREE, L.telescope);
      g.add(scope);
      g.userData.telescope = scope;
    }

    // Antenna: a thin mast with a gold tip.
    var an = L.antenna;
    var mast = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.06, an.height, 5), m.metal);
    mast.position.set(an.x, yTop + L.roof.thickness + an.height / 2, an.z);
    var tip = new THREE.Mesh(new THREE.SphereGeometry(0.1, 6, 5), m.icon);
    tip.position.set(an.x, yTop + L.roof.thickness + an.height, an.z);
    g.add(mast, tip);

    // Sign over the door: a board with the atom icon and "Estación" in block letters (readable from the front, -z).
    var s = L.sign, px = 0.08, word = SA.render.blockText(THREE, m.letterFront, s.text, px), bw = word.width + 1.0;
    g.add(slab(THREE, m.signFront,s.x - bw / 2, s.x + bw / 2, s.y - 0.3, s.y + 0.3, s.z - 0.04, s.z + 0.08));
    word.group.position.set(s.x - 0.3, s.y, s.z - 0.08);
    var icon = atom(THREE, { icon: m.iconFront });
    icon.scale.setScalar(0.8);
    icon.position.set(s.x + bw / 2 - 0.4, s.y, s.z - 0.12);
    g.add(word.group, icon);

    // The "Lista de misiones" board on the inside of the back wall, facing the doorway (AS-0210).
    if (SA.render.createStationBoard && L.board) {
      var board = SA.render.createStationBoard(THREE);
      g.add(board.group);
      g.userData.board = board;
    }
    // The "Insignias" board on the front wall, left of the doorway, facing into the room (AS-0239).
    if (SA.render.createStationBoard && L.badgesBoard) {
      var badges = SA.render.createStationBoard(THREE, { key: 'badgesBoard', badges: true, id: 'station-badges' });
      g.add(badges.group);
      g.userData.badgesBoard = badges;
    }

    // The wardrobe / mirror cabinet in the back-west corner (AS-0431): Use opens the wardrobe (SA.wardrobe).
    if (SA.render.createStationWardrobe && SA.station.spots) {
      var armario = SA.render.createStationWardrobe(THREE);
      g.add(armario.group);
      g.userData.armario = armario;
    }

    // The "Mis fotos 📷" poster on the first free poster spot (AS-0439): latest photo thumbnails; Use opens the photo album.
    if (SA.render.createStationPoster && SA.station.fotosSpot && SA.station.fotosSpot() && SA.photoPoster) {
      var fotos = SA.render.createStationPoster(THREE);
      g.add(fotos.group);
      g.userData.fotosPoster = fotos;
    }

    // The "Animales vistos 🐾" poster on the second free poster spot (AS-0440): seen animals and silhouettes with a count; Use opens the seen list.
    if (SA.render.createStationVistos && SA.station.vistosSpot && SA.station.vistosSpot() && SA.seenAnimals) {
      var vistos = SA.render.createStationVistos(THREE);
      g.add(vistos.group);
      g.userData.vistosPoster = vistos;
    }

    // The "Para grandes 🔒" poster on the third free poster spot (AS-0441): a padlock; Use opens the hold-gated grown-up page.
    if (SA.render.createStationGrownup && SA.station.grownupSpot && SA.station.grownupSpot() && SA.grownupGate) {
      var grownup = SA.render.createStationGrownup(THREE);
      g.add(grownup.group);
      g.userData.grownupPoster = grownup;
    }

    // The "Mis amigos 🐾" board on the station's 'amigos' wall spot (AS-0468): a paw and hearts; Use opens the friends board.
    if (SA.render.createStationAmigos && SA.station.amigosSpot && SA.station.amigosSpot() && SA.friendsBoard) {
      var amigos = SA.render.createStationAmigos(THREE);
      g.add(amigos.group);
      g.userData.amigosBoard = amigos;
    }

    // The photo board on the west wall: one card per proof photo (AS-0207).
    if (SA.render.createPhotoBoard && L.photoBoard && SA.photoBoard) {
      var photos = SA.render.createPhotoBoard(THREE);
      g.add(photos.group);
      g.userData.photoBoard = photos;
    }

    // The bed inside, the porch lamp and the glowing window at night (AS-0170): g.userData.night.setDark(0..1) is driven by render/daynight.js.
    if (SA.render.buildStationNight && L.bed) {
      var night = SA.render.buildStationNight(THREE, { layout: L, glass: m.glass, wood: m.wood, trim: m.trim });
      g.add(night.group);
      g.userData.night = night;
    }

    // Bench: a plank seat on two legs, against the front wall.
    var b = L.bench, bx0 = b.x - b.w / 2, bx1 = b.x + b.w / 2, bz0 = b.z - b.d / 2, bz1 = b.z + b.d / 2, by = L.floorY;
    g.add(slab(THREE, m.wood, bx0, bx1, by + 0.42, by + 0.5, bz0, bz1));
    g.add(slab(THREE, m.trim, bx0 + 0.1, bx0 + 0.25, by, by + 0.42, bz0 + 0.05, bz1 - 0.05));
    g.add(slab(THREE, m.trim, bx1 - 0.25, bx1 - 0.1, by, by + 0.42, bz0 + 0.05, bz1 - 0.05));

    // Crates beside the door (one is stacked on top of the others).
    L.crates.forEach(function (c, i) {
      var base = c.stacked ? by + 0.8 : by;
      var crate = slab(THREE, i % 2 ? m.wood : m.crate, c.x - c.size / 2, c.x + c.size / 2, base, base + c.size, c.z - c.size / 2, c.z + c.size / 2);
      g.add(crate);
    });

    // AS-0669: the wall never fills the chase view. update(dt, player, camera) eases the wall material to SA.wallFade.target(): see-through
    // while the wall would cover > 25% of the view within ~7 m, opaque again further away. (No depth write while faded, so the room shows through.)
    // AS-0670: from inside, with the camera out the door, only the front wall (m.wallFront) fades; outside, both fade together.
    var fade = { opacity: 1, front: 1, hidden: false };
    function setOp(mat, cur, want, k) {
      var op = cur + (want - cur) * k;
      if (Math.abs(op - want) < 0.01) op = want;
      if (op === cur) return cur;
      var wasT = mat.transparent;
      mat.opacity = op; mat.transparent = op < 1; mat.depthWrite = op >= 1;
      if (wasT !== mat.transparent) mat.needsUpdate = true;
      return op;
    }
    fade.update = function (dt, player, camera) {
      if (!SA.wallFade || !player || !camera) return;
      var dir = new THREE.Vector3(); camera.getWorldDirection(dir);
      var eye = camera.position, look = { x: eye.x + dir.x, y: eye.y + dir.y, z: eye.z + dir.z };
      var want = SA.wallFade.target(player, eye, look, camera.fov, camera.aspect, L);
      var wantFront = SA.wallFade.inside(player, L) ? SA.wallFade.frontTarget(player, eye, L) : want;
      var k = Math.min(1, (dt || 0.016) * 8);
      fade.opacity = setOp(m.wall, fade.opacity, want, k);
      var prev = fade.front;
      fade.front = setOp(m.wallFront, fade.front, wantFront, k);
      if (fade.front !== prev) m.frontDress.forEach(function (d) { setOp(d, prev, fade.front, 1); });   // AS-0671: the front dressing follows the wall
      var hide = !!SA.wallFade.hideInside && SA.wallFade.hideInside(player, eye, L);   // AS-0688: camera inside the walls, avatar outside: boards would block
      if (hide !== fade.hidden) {
        fade.hidden = hide;
        ['board', 'badgesBoard', 'armario', 'fotosPoster', 'vistosPoster', 'grownupPoster', 'amigosBoard', 'photoBoard'].forEach(function (key) {
          var part = g.userData[key];
          if (part && part.group) part.group.visible = !hide;
        });
      }
    };
    g.userData.wallFade = fade;
    g.userData.frontDressing = m.frontDress;   // exposed for test/station-front-dressing.test.js
    return g;
  };
})(typeof window !== 'undefined' ? window : globalThis);
