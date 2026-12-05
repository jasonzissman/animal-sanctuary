/* SA.render.createWaterfall(THREE, { scene, site? }): the montaña's small waterfall (SA.mountainPlan.get().waterfall, AS-0310, slice 4/4 of AS-0136).
 *   Parameterised by a site (opts.site, default the montaña's). A site with `local: true` (the selva's, SA.junglePlan.get().waterfall, AS-0389) gives its
 *   cliff/fx as offsets from (x, z) and the group is turned by `yaw` so local +x points downhill into the water; `moss: true` greens the cliff (mossy caps
 *   and patches); no `poolR` means no pool is built (the sheet lands in the existing pond). SA.render.createJungleWaterfall(THREE, opts) is the selva shortcut.
 *   - A stone cliff of three flat-shaded boxes (the middle one lower: the water runs through the notch), a stone-rimmed round pool at its foot
 *     (open rim wall + flat ring + a translucent water disc) and the falling sheet: ONE plane whose stripes scroll down in the fragment shader
 *     (a `uScroll` uniform), so the animation costs advancing one number.
 *   - Spray: SPRAY little white blobs in ONE InstancedMesh, each looping a short ballistic hop from the foot of the sheet; update() rewrites their matrices
 *     through pre-allocated scratch objects and typed arrays, so nothing is allocated per frame.
 *   opts.grotto (SA.grottoPlan site, AS-0174): the middle block becomes a lintel over the tunnel behind the curtain; fall.cliffMeshes lists the cliff
 *   meshes (render/grotto.js hides them while you stand inside the cave so the camera sees in).
 *   The curtain (AS-0557): SA.render.waterfallSheetBox(site, grotto) is the pure placement of the sheet and its lip (group-local, node:vm tested): the sheet hangs a
 *   hair IN FRONT of the middle block's face, wider than the tunnel, from the lip to the pool; a short sloped lip piece (scrolling too) carries the water over the
 *   notch; a pulsing white foam ring and the spray blobs mark the foot. fall.sheetBox / fall.lipBox expose the numbers. (Bug fixed: the selva's sheet, spray and
 *   pool used the site's WORLD z as their local z, so they floated far from the cliff.)
 * Built once; null when the layout found no site. Only code here touches THREE.
 *
 *   fall.group  THREE.Group (already added to the scene)   fall.update(dt)  advances the animation, allocates nothing
 *   fall.stats() { cliffBlocks, sprayParticles, drawCalls }   fall.uScroll  the scroll uniform { value }
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  SA.render = SA.render || {};

  var SPRAY = 14, LIFE = 1.1, SCROLL_SPEED = 1.5;

  var FOAM_LIFT = 0.14;   // AS-0571: the foam ring floats this far above the water level. The selva pond's wave crests reach 2 x 0.045 = 0.09 m (SA.waterBanks.WAVE), so 0.1 left a 1 cm margin; the pool disc sits at +0.1
  var FACE_GAP = 0.14, LIP_BACK = 1.0;   // the sheet hangs this far in front of the middle block's face; the lip runs this far back over the notch

  /** Pure placement (group-local, +x toward the pool) of the falling sheet and the lip piece over the notch (AS-0557). `face` is the middle block's front,
   *  `x` the sheet plane, `y0`/`y1` pool to lip, `w` across (wider than the tunnel so no gap shows at its edges); lip: back/front points of the sloped piece. */
  SA.render.waterfallSheetBox = function (W, G) {
    var ox = W.local ? 0 : W.x, mid = W.cliff[1], face = mid.x - ox + mid.d / 2, lipY = mid.y + mid.h;
    var tunnelW = G && G.tunnel ? G.tunnel.halfW * 2 : 1.6, y0 = W.poolY + 0.05, x = face + FACE_GAP;
    return { face: face, x: x, z: 0, y0: y0, y1: lipY, h: lipY - y0, w: Math.max(W.sheetW, tunnelW + 0.3),
      lip: { x0: face - LIP_BACK, y0: lipY + 0.12, x1: x, y1: lipY, len: 0 } };
  };

  function sheetMaterial(THREE, uScroll) {
    var mat = new THREE.MeshBasicMaterial({ color: '#b4e8fa', transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false });
    mat.onBeforeCompile = function (shader) {
      shader.uniforms.uScroll = uScroll;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vP;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uScroll;\nvarying vec3 vP;')
        .replace('#include <color_fragment>', '#include <color_fragment>\n' +
          'float s = fract(vP.y * 0.8 + uScroll + sin(vP.x * 7.0) * 0.18);\n' +
          'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), smoothstep(0.5, 0.9, s) * 0.75);\n' +
          'diffuseColor.a *= 0.72 + 0.28 * s;');
    };
    mat.customProgramCacheKey = function () { return 'waterfall-sheet'; };
    return mat;
  }

  SA.render.createWaterfall = function (THREE, opts) {
    var W = (opts && opts.site) || (SA.mountainPlan && SA.mountainPlan.get().waterfall);
    if (!W) return null;
    var group = new THREE.Group(), stone = new THREE.MeshPhongMaterial({ color: W.moss ? '#76806a' : '#8d9096', flatShading: true, specular: 0x000000 });
    var ox = W.local ? 0 : W.x, oz = W.local ? 0 : W.z, fxl = W.fx - ox, zl = 0;   // everything below is local to the group, which sits at (W.x, W.z); the sheet, pool and spray are at its z = 0 (AS-0557: the selva's used its WORLD z, far off the cliff)
    group.name = W.moss ? 'waterfall-selva' : 'waterfall';
    group.position.set(W.x, 0, W.z);
    group.rotation.y = W.yaw || 0;
    var drawCalls = 0;
    function add(mesh, name) { mesh.name = name; group.add(mesh); drawCalls++; return mesh; }

    var G = opts && opts.grotto, cliffMeshes = [];   // a grotto (AS-0174): the middle block is a lintel over the tunnel, so the curtain is a door
    W.cliff.forEach(function (c, i) {
      var y0 = c.y, h = c.h;
      if (G && i === 1) { y0 = Math.min(G.tunnel.top, c.y + c.h - 0.3); h = c.y + c.h - y0; }
      var m = add(new THREE.Mesh(new THREE.BoxGeometry(c.d, h, c.w), stone), 'waterfall-cliff-' + i);
      m.position.set(c.x - ox, y0 + h / 2, c.z - oz);
      m.castShadow = true;
      cliffMeshes.push(m);
    });
    if (W.moss) {   // mossy caps on each block and a green patch low on the face of the side blocks (flat boxes, a hair proud of the stone)
      var moss = new THREE.MeshPhongMaterial({ color: '#3f8a3c', flatShading: true, specular: 0x000000 });
      W.cliff.forEach(function (c, i) {
        if (i === 1) return;   // the notch has no cap: the water runs over its lip (AS-0557)
        var cap = add(new THREE.Mesh(new THREE.BoxGeometry(c.d + 0.25, 0.4, c.w + 0.25), moss), 'waterfall-moss-cap-' + i);
        cliffMeshes.push(cap);
        cap.position.set(c.x - ox, c.y + c.h + 0.05, c.z - oz);
        var patch = add(new THREE.Mesh(new THREE.BoxGeometry(0.12, c.h * 0.35, c.w * 0.8), moss), 'waterfall-moss-patch-' + i);
        patch.position.set(c.x - ox + c.d / 2 + 0.02, c.y + c.h * 0.45, c.z - oz);
      });
    }

    if (W.poolR) {   // The pool: an open rim wall from the lowest ground up to the rim, a flat ring on top and the water disc a little lower.
      var rimTop = W.poolY + 0.22, wallH = rimTop - W.lowY + 0.5;
      var wall = add(new THREE.Mesh(new THREE.CylinderGeometry(W.poolR + 0.45, W.poolR + 0.55, wallH, 12, 1, true), new THREE.MeshPhongMaterial({ color: '#767a80', flatShading: true, specular: 0x000000, side: THREE.DoubleSide })), 'waterfall-rim');
      wall.position.set(W.x - ox, rimTop - wallH / 2, zl);
      var ring = add(new THREE.Mesh(new THREE.RingGeometry(W.poolR - 0.05, W.poolR + 0.45, 12), stone), 'waterfall-rim-top');
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(W.x - ox, rimTop, zl);
      var water = add(new THREE.Mesh(new THREE.CircleGeometry(W.poolR, 14), new THREE.MeshPhongMaterial({ color: '#5bb4cf', transparent: true, opacity: 0.85, flatShading: true, specular: 0x000000, depthWrite: false })), 'waterfall-pool');
      water.rotation.x = -Math.PI / 2;
      water.position.set(W.x - ox, W.poolY + 0.1, zl);
      water.renderOrder = 1;
    }

    // The curtain (AS-0557): the sheet in front of the middle block's face, from the lip to the pool, plus a sloped lip piece carrying the water over the notch.
    var box = SA.render.waterfallSheetBox(W, G), uScroll = { value: 0 }, sheetMat = sheetMaterial(THREE, uScroll);
    var sheet = add(new THREE.Mesh(new THREE.PlaneGeometry(box.w, box.h, 1, 6), sheetMat), 'waterfall-sheet');
    sheet.rotation.y = Math.PI / 2;   // faces +x, downhill
    sheet.position.set(box.x, box.y0 + box.h / 2, zl);
    sheet.renderOrder = 4;
    var L = box.lip, ldx = L.x1 - L.x0, ldy = L.y0 - L.y1, slope = Math.atan2(ldy, ldx);
    L.len = Math.hypot(ldx, ldy);
    var lip = add(new THREE.Mesh(new THREE.PlaneGeometry(box.w - 0.2, L.len, 1, 2), sheetMat), 'waterfall-lip');
    lip.rotation.order = 'ZYX';   // yaw to face +x, then tilt about the across axis so local +y runs back up the slope (the stripes scroll down it)
    lip.rotation.y = Math.PI / 2;
    lip.rotation.z = Math.PI / 2 - slope;
    lip.position.set((L.x0 + L.x1) / 2, (L.y0 + L.y1) / 2 + 0.02, zl);
    lip.renderOrder = 4;
    // Foam where the sheet meets the water: a white ring on the surface that pulses.
    var foam = add(new THREE.Mesh(new THREE.RingGeometry(0.35, 0.8, 16), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.75, depthWrite: false, side: THREE.DoubleSide })), 'waterfall-foam');
    foam.rotation.x = -Math.PI / 2;
    foam.position.set(box.x + 0.3, W.poolY + FOAM_LIFT, zl);
    foam.renderOrder = 3;

    // Spray: one InstancedMesh; each particle i loops with its own phase and a fixed launch velocity (all from typed arrays).
    var blob = new THREE.InstancedMesh(new THREE.SphereGeometry(0.1, 5, 4), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.8, depthWrite: false }), SPRAY);
    var phase = new Float32Array(SPRAY), vx = new Float32Array(SPRAY), vy = new Float32Array(SPRAY), vz = new Float32Array(SPRAY), sx = new Float32Array(SPRAY);
    for (var i = 0; i < SPRAY; i++) {   // deterministic spread, no RNG needed
      phase[i] = (i * 0.6180339) % 1;
      vx[i] = 0.5 + ((i * 7) % 5) * 0.28;
      vy[i] = 1.6 + ((i * 3) % 4) * 0.5;
      vz[i] = (((i * 5) % 7) - 3) * 0.28;
      sx[i] = (((i * 11) % 9) - 4) * 0.13;
    }
    var o = new THREE.Object3D(), clock = 0, baseX = box.x + 0.2, baseY = W.poolY + 0.15;
    function placeSpray() {
      for (var k = 0; k < SPRAY; k++) {
        var u = (clock / LIFE + phase[k]) % 1, t = u * LIFE, fade = Math.sin(u * Math.PI);
        o.position.set(baseX + vx[k] * t, baseY + vy[k] * t - 4.9 * t * t * 0.6, zl + sx[k] + vz[k] * t);
        o.scale.setScalar(0.5 + fade * 1.0);
        o.updateMatrix();
        blob.setMatrixAt(k, o.matrix);
      }
      blob.instanceMatrix.needsUpdate = true;
    }
    blob.name = 'waterfall-spray';
    // AS-0731: the blobs hop about the foot of the sheet (a ~1.8 m x 3 m x 3 m puff, group-local), so give the mesh that sphere instead of opting out of culling.
    SA.render.chunkedInstances.setSphere(THREE, blob, { x: baseX + 0.9, y: baseY + 0.8, z: zl, r: 3 });
    blob.renderOrder = 5;
    group.add(blob);
    drawCalls++;
    placeSpray();

    if (opts && opts.scene) opts.scene.add(group);
    return {
      group: group, uScroll: uScroll, cliffMeshes: cliffMeshes, sheetBox: box, lipBox: box.lip,
      update: function (dt) { dt = dt || 0; uScroll.value += dt * SCROLL_SPEED; clock += dt; var k = 1 + 0.18 * Math.sin(clock * 5); foam.scale.set(k, k, k); placeSpray(); },
      stats: function () { return { cliffBlocks: W.cliff.length, sprayParticles: SPRAY, drawCalls: drawCalls }; },
    };
  };

  /** The selva's waterfall into the pond (AS-0389): the same builder, fed the jungle plan's site. Null when the plan found none. */
  SA.render.createJungleWaterfall = function (THREE, opts) {
    var site = SA.junglePlan && SA.junglePlan.get().waterfall;
    return site ? SA.render.createWaterfall(THREE, { scene: opts && opts.scene, site: site, grotto: opts && opts.grotto }) : null;
  };
})(typeof window !== 'undefined' ? window : globalThis);
