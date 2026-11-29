import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// AS-0490: a headless stand-in for "tap every part in a browser". The real animals are built with the real THREE r128 and the
// real pick rule (SA.pickZone growth + SA.animalPlan.choosePick with the projected-centre nearness of game/render/picking.js);
// a grid of screen points is cast at the DRAWN meshes (what the player sees under the finger) and at the pick volumes (what the
// game would pick). A point is a "hit" when both name the same part.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILES = ['game/vendor/three.min.js', 'game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js',
  'game/map.js', 'game/animal-plan.js', 'game/pick-zone.js', 'game/render/zigzag.js', 'game/render/instances.js', 'game/render/animals.js'];
const ctx = vm.createContext({ console });
ctx.window = ctx;
ctx.self = ctx;
for (const f of FILES) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
const { SA, THREE } = ctx;
const build = SA.render.animalBuilder(THREE);

const SMALL = ['patas', 'orejas', 'cola', 'ojos', 'hocico', 'pico', 'alas', 'nariz'];
const BIG = ['cuerpo', 'barriga', 'cabeza'];

// Same growth as game/render/picking.js fitVolumes (kept in step by hand; the sizing maths itself is SA.pickZone).
function fit(g, camera, viewH, touch) {
  camera.updateMatrixWorld();
  const wv = new THREE.Vector3();
  g.updateMatrixWorld(true);
  for (const v of g.userData.pickVolumes) {
    const base = v.userData.basePick || (v.userData.basePick = [v.scale.x, v.scale.y, v.scale.z]);
    wv.setFromMatrixPosition(v.matrixWorld);
    const s = SA.pickZone.forView(base, { depth: camera.position.distanceTo(wv), fov: camera.fov, viewH, scale: g.scale.x, touch });
    v.scale.set(s[0], s[1], s[2]);
    v.updateMatrixWorld(true);
  }
}

// Taps over the animal's silhouette. Returns { part: { n, ok, stolenBy: {part: n} } }.
function tapGrid(animal, o) {
  const g = build(animal, { x: 0, y: 0, z: 0, rotY: o.yaw });
  const camera = new THREE.PerspectiveCamera(45, o.w / o.h, 0.1, 200);
  camera.position.set(o.depth * Math.cos(o.pitch), 0.6 + o.depth * Math.sin(o.pitch), o.depth * 0.0 + 0.001);
  camera.position.set(0, 0.6 + o.depth * Math.sin(o.pitch), o.depth * Math.cos(o.pitch));
  camera.lookAt(0, 0.6, 0);
  camera.updateMatrixWorld(true);
  fit(g, camera, o.h, o.touch);
  const drawn = g.children.filter((m) => !m.userData.pick && m.userData.part);
  const rc = new THREE.Raycaster();
  const wv = new THREE.Vector3();
  const stats = {};
  const step = Math.max(2, Math.round(o.h / 110));
  for (let y = 0; y < o.h; y += step) {
    for (let x = 0; x < o.w; x += step) {
      const ndc = new THREE.Vector2((x / o.w) * 2 - 1, -((y / o.h) * 2 - 1));
      rc.setFromCamera(ndc, camera);
      const seen = rc.intersectObjects(drawn, false)[0];
      if (!seen) continue;
      const want = seen.object.userData.part;
      const near = (h) => {
        wv.setFromMatrixPosition(h.object.matrixWorld).project(camera);
        const d = Math.hypot((wv.x * 0.5 + 0.5) * o.w - x, (-wv.y * 0.5 + 0.5) * o.h - y);
        if (!o.weigh) return d;
        const u = h.object.userData, vis = g.children.find((m) => !m.userData.pick && m.userData.part === u.part && m.userData.index === u.index);
        const r = SA.pickZone.drawnRadiusPx([vis.scale.x, vis.scale.y, vis.scale.z], { depth: camera.position.distanceTo(vis.position.clone().applyMatrix4(g.matrixWorld)), fov: camera.fov, viewH: o.h, scale: g.scale.x });
        return SA.pickZone.nearScore(d, r, o.touch);
      };
      // o.task (AS-0491): the active task asks for the part the player is aiming at (the drawn part under the finger).
      const pick = SA.animalPlan.choosePick(rc.intersectObjects(g.userData.pickVolumes, false), near, o.task ? { animalId: animal.id, part: want } : null);
      const got = pick ? pick.object.userData.part : '(nothing)';   // a drawn pixel outside every pick volume (e.g. a rounded edge)
      const st = stats[want] || (stats[want] = { n: 0, ok: 0, stolenBy: {} });
      st.n++;
      if (got === want) st.ok++; else st.stolenBy[got] = (st.stolenBy[got] || 0) + 1;
    }
  }
  return stats;
}

const animals = () => SA.data.all('animals').filter((a) => !a.story);
function survey(o) {
  const tot = {};
  for (const a of animals()) {
    const s = tapGrid(a, o);
    for (const [p, v] of Object.entries(s)) {
      const t = tot[p] || (tot[p] = { n: 0, ok: 0, stolenBy: {} });
      t.n += v.n; t.ok += v.ok;
      for (const [k, c] of Object.entries(v.stolenBy)) t.stolenBy[k] = (t.stolenBy[k] || 0) + c;
    }
  }
  return tot;
}

const rate = (t, keys) => { let n = 0, ok = 0; keys.forEach((k) => { if (t[k]) { n += t[k].n; ok += t[k].ok; } }); return ok / n; };

// Findings (AS-0490, all animals, 3/4 + side view, pointer swept over the drawn animal, camera 6-10 m away):
//   old rule (nearest centre in px): small parts ~84-90%, big parts (cuerpo/barriga/cabeza) 41-62%: small zones stole the flanks.
//   new rule (distance / own tap radius): small parts 80-90%, big parts 42-81%. MIN_PX / TOUCH_PX are unchanged: small parts were
//   already easy to hit; the problem was the big parts losing their own taps.
// AS-0491: with a task asking for the part under the finger, that part wins the overlap. Baseline = the AS-0490 rule (no task).
const OVERLAPPED = ['cola', 'garras', 'joroba', 'pelo', 'manchas'];
for (const [name, o] of [['mouse', { touch: false, w: 1000, h: 600 }], ['touch', { touch: true, w: 800, h: 450 }]]) {
  test(`tap simulation (${name}): the active task's part wins overlapping volumes`, () => {
    const run = (task) => survey({ ...o, weigh: true, task, depth: 6, yaw: Math.PI / 4, pitch: 0.3 });
    const base = run(false), task = run(true);
    const report = [];
    for (const p of OVERLAPPED) {
      if (!base[p]) continue;
      report.push(`${p} ${(rate(base, [p]) * 100).toFixed(0)}% -> ${(rate(task, [p]) * 100).toFixed(0)}%`);
      assert.ok(rate(task, [p]) >= rate(base, [p]), p + ' does not get worse: ' + report.join(', '));
      assert.ok(rate(task, [p]) >= 0.9, p + ' with its task: ' + report.join(', '));
    }
    assert.ok(report.length >= 3, 'the sweep covers the overlapped parts');
    assert.ok(rate(task, OVERLAPPED) > rate(base, OVERLAPPED), 'overall improvement: ' + report.join(', '));
    console.log(`pick-sim ${name} (AS-0491): ` + report.join(', '));
  });
}

for (const [name, o, minBig] of [['mouse', { touch: false, w: 1000, h: 600 }, 0.7], ['touch', { touch: true, w: 800, h: 450 }, 0.55]]) {
  test(`tap simulation (${name}, 6 m): small parts stay easy to hit and big parts keep their own taps`, () => {
    const run = (weigh) => survey({ ...o, weigh, depth: 6, yaw: Math.PI / 4, pitch: 0.3 });
    const old = run(false), now = run(true);
    assert.ok(rate(now, SMALL) >= 0.75, 'small parts hit rate ' + rate(now, SMALL));
    assert.ok(rate(now, SMALL) >= rate(old, SMALL) - 0.06, 'small parts do not get much harder');
    assert.ok(rate(now, BIG) >= rate(old, BIG) + 0.05, 'big parts hit rate ' + rate(old, BIG) + ' -> ' + rate(now, BIG));
    assert.ok(rate(now, BIG) >= minBig, 'big parts hit rate ' + rate(now, BIG));
  });
}
