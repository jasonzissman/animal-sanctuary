/* SA.render.createStuckNudgeFx(THREE, { animals, picking?, scene? }) -> { update(dt), active() }   (AS-0513)
 * The 3D side of SA.stuckNudge: while SA.stuckNudge.active() names a target, that target pulses a warm yellow emissive glow.
 *   level 1  a clue round: every mesh of the nearest right animal pulses; a care task: the asked-for part's meshes pulse
 *            (the whole animal when the task has no part, e.g. feeding).
 *   level 2  wider: the whole animal pulses (the part strongest), a soft ground ring breathes around it (needs `scene`), and in a
 *            clue round the nearest wrong animal dims (SA.stuckNudge.pickDimmed).
 * No text, no DOM, nothing moves. Data-driven: only the part key and the answer ids from the nudge are read, never an animal id.
 * Same material discipline as SA.render.createPartHintFx: each affected mesh gets its OWN private material clone, re-applied every
 * frame (the nudge wins over a hover swap) and put back through picking.restGlow(mesh) when the nudge ends. The ring is never a
 * pick volume and has a no-op raycast. Call update(dt) every frame.
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  SA.render = SA.render || {};

  var MIN = 0.2, MAX = 0.85, PULSE_HZ = 1.2, DIM = 0.45;

  SA.render.createStuckNudgeFx = function (THREE, opts) {
    var animals = opts.animals, picking = opts.picking || null, scene = opts.scene || null;
    var lit = [];            // { mesh, mat, base, weight } weight: 1 strongest pulse, 0 = dimmed (no pulse)
    var bound = '', t = 0, ring = null, ringMat = null, ringGroup = null, ringR = 1;

    function restoreAll() {
      lit.forEach(function (l) {
        if (l.mesh.material !== l.mat) return;   // something else already took the mesh over: leave it be
        if (picking && picking.restGlow) picking.restGlow(l.mesh);
        else if (l.base) l.mesh.material = l.base;
        if (l.mesh.material === l.mat && l.base) l.mesh.material = l.base;
      });
      lit.forEach(function (l) { if (l.mat.dispose) l.mat.dispose(); });
      lit = [];
      bound = '';
      if (ring) ring.visible = false;
      ringGroup = null;
    }

    function addMeshes(g, pick, weightFor, dim) {
      (g.children || []).forEach(function (m) {
        if (!m.userData || m.userData.pick || m.visible === false || !m.material) return;
        var w = dim ? 0 : weightFor(m);
        if (w === null) return;
        if (!m.userData.baseMaterial) m.userData.baseMaterial = m.material;
        var mat = m.userData.baseMaterial.clone();
        if (dim) { if (mat.color && mat.color.multiplyScalar) mat.color.multiplyScalar(DIM); }
        else { mat.emissive = new THREE.Color(0xffd84a); mat.emissiveIntensity = MIN; }
        lit.push({ mesh: m, mat: mat, base: m.userData.baseMaterial, weight: w });
      });
    }

    function dimTarget(n, target) {
      var best = {}, cands = [];
      (animals.children || []).forEach(function (g) {
        var id = g.userData && g.userData.animalId;
        if (!id || g === target || g.visible === false) return;
        var d = Math.hypot(g.position.x - target.position.x, g.position.z - target.position.z);
        if (!best[id] || d < best[id].d) best[id] = { g: g, d: d };
      });
      Object.keys(best).forEach(function (id) { cands.push({ id: id, dist: best[id].d }); });
      var pick = SA.stuckNudge.pickDimmed(n.animalIds, cands);
      return pick ? best[pick].g : null;
    }

    function showRing(g) {
      if (!scene || !THREE.RingGeometry) return;
      if (!ring) {
        ringMat = new THREE.MeshBasicMaterial({ color: 0xffd84a, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false, depthTest: false, fog: false });   // depthTest off: sloped ground never clips the ring (AS-0514)
        ring = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 32), ringMat);
        ring.rotation.x = -Math.PI / 2;
        ring.renderOrder = 5;
        ring.raycast = function () {};
        scene.add(ring);
      }
      var r = 1;
      try { var b = new THREE.Box3().setFromObject(g), s = b.getSize(new THREE.Vector3()); r = Math.max(s.x, s.z) / 2 + 0.4; } catch (e) { r = 1; }
      ringR = Math.max(0.8, Math.min(r, 4));
      ringGroup = g;
      ring.visible = true;
    }

    function light(n, target) {
      bound = [n.kind, n.level, target.name, n.part || ''].join('|');
      var part = n.kind === 'care' ? n.part : null;
      addMeshes(target, null, function (m) {
        if (!part || m.userData.part === part) return 1;
        return n.level >= 2 ? 0.4 : null;       // level 2: the rest of the animal joins in, softer
      }, false);
      if (n.level >= 2) {
        showRing(target);
        var other = n.kind === 'clue' ? dimTarget(n, target) : null;
        if (other) { bound += '|' + other.name; addMeshes(other, null, function () { return 0; }, true); }
      }
    }

    return {
      active: function () { return lit.length > 0 || (!!ring && ring.visible); },
      update: function (dt) {
        var n = SA.stuckNudge ? SA.stuckNudge.active() : null;
        var target = n && SA.render.instances ? SA.render.instances.nearest(animals, n.animalIds) : null;
        if (!n || !target) { if (lit.length || bound) restoreAll(); return; }
        var want = [n.kind, n.level, target.name, n.part || ''].join('|');
        if (bound.indexOf(want) !== 0) { restoreAll(); light(n, target); }
        t += dt || 0;
        var p = 0.5 + 0.5 * Math.sin(t * Math.PI * 2 * PULSE_HZ);
        var amp = n.level >= 2 ? 1 : 0.75;
        lit.forEach(function (l) {
          if (l.weight > 0) l.mat.emissiveIntensity = (MIN + (MAX - MIN) * p) * amp * l.weight;
          if (l.mesh.material !== l.mat) l.mesh.material = l.mat;
        });
        if (ring && ring.visible && ringGroup) {
          var k = ringR * (1.15 + 0.2 * p);
          ring.scale.set(k, k, 1);
          ring.position.set(ringGroup.position.x, ringGroup.position.y + 0.06, ringGroup.position.z);
          ringMat.opacity = 0.25 + 0.3 * p;
        }
      },
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
