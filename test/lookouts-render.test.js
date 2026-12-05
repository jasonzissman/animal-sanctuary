// AS-0160: the lookout towers' merged mesh builds with the real vendored three.js (no WebGL needed for geometry).
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILES = ['game/vendor/three.min.js', 'game/sa.js', 'game/data-registry.js', 'game/map.js', 'game/peaks.js', 'game/station.js', 'game/camera.js',
  'game/player.js', 'game/forest-paths.js', 'game/forest-streams.js', 'game/fallen-logs.js', 'game/surfaces.js', 'game/lookouts.js', 'game/render/telescope.js', 'game/render/lookouts.js'];

test('createLookouts builds one merged mesh with every tower and adds it to the scene', () => {
  const ctx = vm.createContext({ console });
  ctx.window = ctx; ctx.self = ctx;
  for (const f of FILES) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  const { THREE, SA } = ctx;
  const scene = new THREE.Scene();
  const view = SA.render.createLookouts(THREE, { scene });
  assert.equal(scene.children.length, 1);
  assert.equal(view.mesh.name, 'lookouts');
  assert.equal(view.stats().towers, SA.lookouts.towers().length);
  assert.ok(view.stats().triangles > 500);
  // The platform surface is exactly the tower's topY: the highest box top below the railing lies there.
  const t = SA.lookouts.towers()[0];
  view.mesh.geometry.computeBoundingBox();
  assert.ok(view.mesh.geometry.boundingBox.max.y >= t.topY + t.railH - 1e-6, 'railing and ladder reach above the platform');
  const proxy = view.nodeFor(t.id);   // AS-0705: one tower's own outline proxy, never the all-towers mesh
  assert.ok(proxy && proxy !== view.mesh);
  assert.equal(view.nodeFor(t.id), proxy, 'cached');
  assert.equal(view.nodeFor('nope'), null);
});

// AS-0705: the yellow outline of a lookout sits exactly on that tower at every pulse phase (no offset, sliding copy).
test('the outline shell of every lookout keeps the tower\'s own bounding-box centre at every pulse phase', () => {
  const ctx = vm.createContext({ console });
  ctx.window = ctx; ctx.self = ctx;
  for (const f of [...FILES, 'game/render/target-outline.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  const { THREE, SA } = ctx;
  const scene = new THREE.Scene();
  const view = SA.render.createLookouts(THREE, { scene });
  const list = SA.lookouts.towers();
  assert.ok(list.length > 1, 'several towers share the merged mesh');
  let target = null;
  const outline = SA.render.createTargetOutline(THREE, { getTarget: () => target, nodeFor: (kind, ref) => view.nodeFor(ref.id) });
  const centre = (obj) => { obj.updateMatrixWorld(true); return new THREE.Box3().setFromObject(obj).getCenter(new THREE.Vector3()); };
  for (const t of list) {
    const ref = SA.lookouts.targets ? SA.lookouts.targets().find((x) => x.id === t.id) : { kind: 'ladder', id: t.id };
    target = { kind: 'tree', ref: ref || { kind: 'ladder', id: t.id } };
    outline.update(0.0001);
    assert.ok(outline.active(), 'outlined ' + t.id);
    const proxy = view.nodeFor(t.id), shell = proxy.children.find((c) => c.userData.outline);
    assert.ok(shell, 'a shell on the proxy');
    proxy.geometry.computeBoundingBox();
    const want = proxy.geometry.boundingBox.getCenter(new THREE.Vector3());
    // The tower's own box is inside the merged mesh's (the merged mesh also holds the other towers, far away).
    assert.ok(want.distanceTo(new THREE.Vector3(t.x, want.y, t.z)) < 1.5, 'the proxy is this tower, not the whole map');
    for (let step = 0; step < 12; step++) {   // a full pulse (1.4 Hz)
      outline.update(1 / 1.4 / 12);
      const got = centre(shell);
      assert.ok(got.distanceTo(want) < 0.1, t.id + ' phase ' + step + ' off by ' + got.distanceTo(want));
    }
  }
});

test('each platform gets a visual-only telescope at the computed spot (no pick volume)', () => {
  const ctx = vm.createContext({ console });
  ctx.window = ctx; ctx.self = ctx;
  for (const f of FILES) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  const { THREE, SA } = ctx;
  const view = SA.render.createLookouts(THREE, { scene: new THREE.Scene() });
  const scopes = view.group.children.filter((c) => c.name === 'lookout-telescope');
  const list = SA.lookouts.towers();
  assert.equal(scopes.length, list.length);
  assert.equal(view.stats().telescopes, list.length);
  scopes.forEach((sc, i) => {
    const s = SA.lookouts.telescopeSpot(list[i]);
    assert.ok(Math.abs(sc.position.x - s.x) < 1e-9 && Math.abs(sc.position.z - s.z) < 1e-9 && sc.position.y === list[i].topY);
    sc.traverse((o) => assert.ok(!o.userData.telescopePick, 'no pick volume on the prop'));
  });
});
