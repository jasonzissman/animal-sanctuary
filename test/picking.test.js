import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadGame } from './helpers/vm.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOGIC = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/picking.js'];

test('tap tracker: a still press is a tap, a drag beyond the threshold is not', () => {
  const SA = loadGame(LOGIC);
  const t = SA.picking.createTapTracker({ threshold: 10 });
  t.down(1, 100, 100);
  assert.deepEqual({ ...t.up(1, 103, 104) }, { x: 103, y: 104 });
  t.down(1, 100, 100);
  t.move(1, 120, 100);
  t.move(1, 100, 100);                       // dragging out and back is still a drag
  assert.equal(t.up(1, 100, 100), null);
  t.down(1, 0, 0);                           // the next press starts clean
  assert.ok(t.up(1, 0, 0));
});

test('tap tracker: pinch (second pointer) and cancel never tap; unknown pointers are ignored', () => {
  const SA = loadGame(LOGIC);
  const t = SA.picking.createTapTracker();
  t.down(1, 5, 5);
  t.down(2, 50, 50);
  assert.equal(t.up(1, 5, 5), null);
  assert.equal(t.up(2, 50, 50), null);
  t.down(3, 5, 5);
  t.cancel();
  assert.equal(t.up(3, 5, 5), null);
  assert.equal(t.up(99, 1, 1), null);
});

test('onPick delivers { animalId, part }, can unsubscribe, and survives a throwing listener', () => {
  const SA = loadGame(LOGIC);
  const seen = [];
  SA.picking.onPick(() => { throw new Error('boom'); });
  const off = SA.picking.onPick((p) => seen.push(p));
  SA.picking.emit({ animalId: 'conejo', part: 'cola', extra: 1 });
  assert.deepEqual(seen.map((p) => ({ ...p })), [{ animalId: 'conejo', part: 'cola' }]);
  off();
  SA.picking.emit({ animalId: 'conejo', part: 'orejas' });
  assert.equal(seen.length, 1);
  assert.throws(() => SA.picking.onPick('nope'));
});

test('labelVisible: the part bubble shows only for a part of a real, visible, in-reach animal', () => {
  const SA = loadGame(LOGIC);
  const ok = { exists: true, visible: true, inReach: true };
  const hit = { animalId: 'conejo', part: 'cuerpo' };
  assert.equal(SA.picking.labelVisible(hit, ok), true);
  assert.equal(SA.picking.labelVisible(null, ok), false, 'no target at game start');
  assert.equal(SA.picking.labelVisible(hit, undefined), false);
  assert.equal(SA.picking.labelVisible({ animalId: 'conejo' }, ok), false, 'no part');
  assert.equal(SA.picking.labelVisible({ part: 'cuerpo' }, ok), false, 'no animal');
  assert.equal(SA.picking.labelVisible(hit, { ...ok, inReach: false }), false, 'out of reach');
  assert.equal(SA.picking.labelVisible(hit, { ...ok, exists: false }), false, 'animal gone');
  assert.equal(SA.picking.labelVisible(hit, { ...ok, visible: false }), false, 'hidden animal');
  assert.equal(SA.picking.labelVisible(hit, { ...ok, avatar: true }), false, 'never the player avatar');
  assert.equal(SA.picking.labelVisible({ animalId: 'player', part: 'cuerpo' }, ok), false);
});

test('labelFor gives the Spanish label + icon, English only when asked', () => {
  const SA = loadGame(LOGIC);
  const es = SA.picking.labelFor('conejo', 'cola', false);
  assert.equal(es.es, 'la cola');
  assert.equal(es.en, null);
  assert.ok(es.icon);
  assert.equal(SA.picking.labelFor('conejo', 'cola', true).en, 'tail');
  assert.equal(SA.picking.labelFor('conejo', 'nope', false), null);
  SA.data.all('parts').forEach((p) => assert.ok(SA.picking.ICONS[p.key], 'icon for ' + p.key));
});

test('every reaction starts and ends at rest and moves in between', () => {
  const SA = loadGame(LOGIC);
  SA.parts.REACTIONS.forEach((r) => {
    const a = SA.picking.reactionPose(r, 0), b = SA.picking.reactionPose(r, SA.picking.DURATION);
    [a, b].forEach((p) => {
      const rest = { rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1, py: 0 };
      Object.keys(rest).forEach((k) => assert.ok(Math.abs(p[k] - rest[k]) < 1e-9, r + ' ' + k));
    });
    let moved = false;
    for (let t = 0.05; t < SA.picking.DURATION; t += 0.05) {
      const p = SA.picking.reactionPose(r, t);
      if (p.rx || p.ry || p.rz || p.sx !== 1 || p.sy !== 1 || p.sz !== 1 || p.py) moved = true;
    }
    assert.ok(moved, r + ' moves');
  });
});

// --- THREE glue, with the real vendored three.js and a stub canvas/DOM ---------------------------------------

function makeEl() {
  return {
    style: {}, children: [], textContent: '', innerHTML: '',
    setAttribute() {}, appendChild(c) { this.children.push(c); },
  };
}

function stage(english, noTask) {
  const files = ['game/vendor/three.min.js', 'game/sa.js', 'game/data-registry.js', 'game/data/parts.js',
    'game/data/biomes.js', 'game/data/animals.js', 'game/map.js', 'game/animal-plan.js', 'game/render/zigzag.js', 'game/render/instances.js', 'game/render/animals.js',
    'game/picking.js', 'game/aim.js', 'game/pick-zone.js', 'game/render/picking.js'];
  const ctx = vm.createContext({ console });
  ctx.window = ctx; ctx.self = ctx;
  ctx.document = { createElement: makeEl, body: makeEl() };
  for (const f of files) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  const { SA, THREE } = ctx;
  if (english) SA.save = { get: () => ({ settings: { english: true } }) };
  const handlers = {};
  ctx.addEventListener = (n, f) => { handlers[n] = f; };
  const canvas = {
    addEventListener: (n, f) => { handlers[n] = f; },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
  };
  const animals = SA.render.buildAnimals(THREE, {});
  animals.updateMatrixWorld(true);
  const camera = new THREE.PerspectiveCamera(50, 800 / 600, 0.5, 400);
  const picking = SA.render.createPicking(THREE, { canvas, camera, animals, container: ctx.document.body });
  // Aim the camera at one animal's tail pick volume.
  const g = animals.children[0];
  const vol = g.userData.pickVolumes.find((v) => v.userData.part === 'cola') || g.userData.pickVolumes[0];
  const target = new THREE.Vector3(); vol.getWorldPosition(target);
  camera.position.set(target.x + 4, target.y + 3, target.z + 4);
  camera.lookAt(target);
  camera.updateMatrixWorld(true);
  // AS-0128: parts are only aimable while a care/help task is active on that animal (the default here); noTask = a free animal.
  if (!noTask) SA.picking.setActiveTask({ animalId: g.userData.animalId, done: false });
  return { SA, THREE, handlers, picking, animals, g, vol, ctx, camera };
}

function ev(x, y, extra) { return { pointerId: 1, pointerType: 'touch', clientX: x, clientY: y, buttons: 0, ...extra }; }

test('tapping the middle of the screen picks the part, glows it, reacts, shows the chip and emits onPick', () => {
  const s = stage(false);
  const picks = [];
  s.SA.picking.onPick((p) => picks.push(p));
  const said = [];
  s.SA.audio = { say: (k) => said.push(k) };
  const hit = s.picking.pickAt(400, 300);
  assert.ok(hit && hit.mesh, 'ray hits a pick volume');
  s.handlers.pointerdown(ev(400, 300));
  s.handlers.pointerup(ev(402, 301));
  assert.deepEqual(said, ['part:' + hit.part], 'tapping a part speaks its Spanish label');
  assert.deepEqual(picks.map((p) => ({ ...p })), [{ animalId: hit.animalId, part: hit.part, index: hit.index, ...(hit.side ? { side: hit.side } : {}) }]);   // AS-0701: the mesh index/side ride along
  assert.notEqual(hit.mesh.material, hit.mesh.userData.baseMaterial, 'glowing material swapped in');
  assert.ok(hit.mesh.material.emissiveIntensity > 0);
  const chip = s.ctx.document.body.children[0];
  assert.equal(chip.style.display, 'flex');
  assert.equal(chip.children.length, 2, 'icon + Spanish only');
  assert.equal(chip.children[1].textContent, s.SA.data.get('parts', hit.part).label.es);
  const y0 = hit.mesh.scale.y, r0 = hit.mesh.rotation.toArray().slice(0, 3);
  s.picking.update(0.1);
  const moving = hit.mesh.scale.y !== y0 || hit.mesh.rotation.toArray().slice(0, 3).some((v, i) => v !== r0[i]);
  assert.ok(moving, 'reaction animates the mesh');
  s.picking.update(5);                       // everything times out and returns to rest
  assert.equal(hit.mesh.material, hit.mesh.userData.baseMaterial);
  assert.equal(chip.style.display, 'none');
  assert.ok(Math.abs(hit.mesh.scale.y - y0) < 1e-9);
});

test('dragging never picks; tapping empty sky picks nothing; English chip only when enabled', () => {
  const s = stage(true);
  const picks = [];
  s.SA.picking.onPick((p) => picks.push(p));
  s.handlers.pointerdown(ev(400, 300));
  s.handlers.pointermove(ev(440, 300));
  s.handlers.pointerup(ev(440, 300));
  assert.equal(picks.length, 0, 'drag is not a pick');
  // Only the aimed animal stays pickable: a far-away tall animal (llama) may happen to stand on the corner pixel's ray.
  for (const c of s.animals.children) if (c !== s.g) c.visible = false;
  s.handlers.pointerdown(ev(2, 2));
  s.handlers.pointerup(ev(2, 2));
  assert.equal(picks.length, 0, 'sky is not a pick');
  s.handlers.pointerdown(ev(400, 300));
  s.handlers.pointerup(ev(400, 300));
  assert.equal(picks.length, 1);
  const chip = s.ctx.document.body.children[0];
  assert.equal(chip.children.length, 3, 'icon + Spanish + English');
  s.handlers.pointercancel(ev(0, 0));
});

test('mouse hover brightens the part under the cursor and clears when it leaves', () => {
  const s = stage(false);
  const hit = s.picking.pickAt(400, 300);
  s.handlers.pointermove(ev(400, 300, { pointerType: 'mouse' }));
  s.picking.update(0.016);
  assert.ok(hit.mesh.material.emissiveIntensity > 0, 'hover glow');
  assert.equal(s.picking.target().part, hit.part, 'the highlighted part is the target');
  s.handlers.pointermove(ev(2, 2, { pointerType: 'mouse' }));   // far from every part: the highlight clears
  s.picking.update(0.016);
  assert.equal(hit.mesh.material, hit.mesh.userData.baseMaterial);
  assert.equal(s.picking.target(), null);
});

test('forgiving aim: the pointer a few pixels off the part still highlights it, and Space uses the equipped item on it', () => {
  const s = stage(false);
  const hit = s.picking.pickAt(400, 300);
  s.handlers.pointermove(ev(400, 300, { pointerType: 'mouse' }));
  s.picking.update(0.016);
  const part = s.picking.target();
  assert.equal(part.part, hit.part);
  // Nudge the mouse a few pixels: the same part stays highlighted (sticky).
  s.handlers.pointermove(ev(400 + 2, 300 + 1, { pointerType: 'mouse' }));
  s.picking.update(0.016);
  assert.equal(s.picking.target().part, hit.part);
  s.SA.inventory = { equipped: () => 'pinzas' };
  const picks = [];
  s.SA.picking.onPick((p) => picks.push(p));
  assert.equal(s.handlers.keydown, undefined, 'no Space key here: SA.spaceUse calls useTarget');
  assert.equal(s.picking.useTarget(), true);
  assert.deepEqual({ ...picks[0] }, { animalId: part.animalId, part: part.part, index: part.index, ...(part.side ? { side: part.side } : {}), item: 'pinzas' });
  assert.equal(picks.length, 1);
  s.SA.inventory = { equipped: () => null };
  assert.equal(s.picking.useTarget(), true, 'the touch use button path');
  assert.deepEqual({ ...picks[1] }, { animalId: part.animalId, part: part.part, index: part.index, ...(part.side ? { side: part.side } : {}) }, 'empty hands: no item, just pet/inspect');
});

test('a tap that misses every pick volume still picks the nearest in-reach part within the touch radius', () => {
  const s = stage(false);
  const picks = [];
  s.SA.picking.onPick((p) => picks.push(p));
  const hit = s.picking.pickAt(400, 300);
  assert.ok(hit, 'test setup: the centre hits a part');
  // The first pixel to the right that misses every pick volume is just outside the part, well inside the touch radius.
  let found = null;
  for (let d = 1; d <= 70 && !found; d++) {
    for (const [dx, dy] of [[d, 0], [-d, 0], [0, d], [0, -d]]) if (!found && !s.picking.pickAt(400 + dx, 300 + dy)) found = [400 + dx, 300 + dy];
  }
  assert.ok(found, 'test setup: a pixel within the touch radius (72px) misses the volumes');
  s.handlers.pointerdown(ev(found[0], found[1]));
  s.handlers.pointerup(ev(found[0], found[1]));
  assert.equal(picks.length, 1, 'the fallback picks exactly one part');
  assert.equal(picks[0].animalId, hit.animalId);
});

test('a hidden easter egg cannot be picked, and can once it is shown', () => {
  const s = stage(false);
  const egg = s.animals.getObjectByName('raton#0');
  assert.equal(egg.visible, false);
  const vol = egg.userData.pickVolumes.find((v) => v.userData.part === 'cuerpo');
  const target = new s.THREE.Vector3(); vol.getWorldPosition(target);
  s.camera.position.set(target.x + 3, target.y + 2, target.z + 3);
  s.camera.lookAt(target);
  s.camera.updateMatrixWorld(true);
  const isEgg = (hit) => !!hit && hit.animalId === 'raton';
  assert.ok(!isEgg(s.picking.pickAt(400, 300)), 'an invisible animal is not hit');
  egg.visible = true;
  assert.ok(isEgg(s.picking.pickAt(400, 300)), 'a revealed animal is pickable');
});

test('no keyboard part-picking: nothing cycles parts, and the old cycler/keyAction helpers are gone', () => {
  const SA = loadGame(LOGIC);
  for (const k of ['createCycler', 'uniqueParts', 'keyAction']) assert.equal(SA.picking[k], undefined, k);
});

test('speakPart speaks via SA.audio.say when present and is silent without it', () => {
  const SA = loadGame(LOGIC);
  assert.equal(SA.picking.speakPart('cola'), false, 'no SA.audio: no error');
  const said = [];
  SA.audio = { say: (k) => said.push(k) };
  assert.equal(SA.picking.speakPart('cola'), true);
  assert.deepEqual(said, ['part:cola']);
  assert.equal(SA.picking.speakPart(null), false);
});

test('picking has no key handlers (movement keys always reach the player); parts are chosen by click/tap', () => {
  const s = stage(false);
  assert.equal(s.handlers.keyup, undefined);
  assert.equal(s.handlers.keydown, undefined);
  assert.equal(s.picking.useTarget(), false, 'nothing highlighted: using does nothing');
  // Parts are still chosen by click/tap.
  const picks = [];
  s.SA.picking.onPick((p) => picks.push(p));
  s.handlers.pointerdown(ev(400, 300));
  s.handlers.pointerup(ev(400, 300));
  assert.equal(picks.length, 1, 'a tap still picks the part');
});

// --- AS-0128: parts only while a care/help task is active on that animal ---------------------------------------

test('SA.aim.partsActive: only the animal with an unfinished task has aimable parts', () => {
  const SA = loadGame([...LOGIC, 'game/aim.js']);
  const task = { animalId: 'conejo', done: false };
  assert.equal(SA.aim.partsActive('conejo', task), true);
  assert.equal(SA.aim.partsActive('conejo', null), false, 'no task');
  assert.equal(SA.aim.partsActive('conejo', undefined), false);
  assert.equal(SA.aim.partsActive('vaca', task), false, 'another animal stays whole');
  assert.equal(SA.aim.partsActive('conejo', { animalId: 'conejo', done: true }), false, 'a finished task');
  assert.equal(SA.aim.partsActive(null, task), false);
  assert.equal(SA.aim.partsActive('', { animalId: '', done: false }), false);
});

test('SA.picking.setActiveTask drives partsActive; emit drops the part when there is none', () => {
  const SA = loadGame([...LOGIC, 'game/aim.js']);
  assert.equal(SA.picking.partsActive('conejo'), false);
  const task = { animalId: 'conejo', done: false };
  SA.picking.setActiveTask(task);
  assert.equal(SA.picking.partsActive('conejo'), true);
  assert.equal(SA.picking.partsActive('vaca'), false);
  task.done = true;                                   // SA.care mutates the task when it completes
  assert.equal(SA.picking.partsActive('conejo'), false);
  SA.picking.setActiveTask({ animalId: 'conejo', done: false });
  SA.picking.setActiveTask(null);
  assert.equal(SA.picking.partsActive('conejo'), false);
  const got = [];
  SA.picking.onPick((p) => got.push({ ...p }));
  SA.picking.emit({ animalId: 'conejo', item: 'camara' });
  SA.picking.emit({ animalId: 'conejo', part: 'cola' });
  assert.deepEqual(got, [{ animalId: 'conejo', item: 'camara' }, { animalId: 'conejo', part: 'cola' }]);
});

test('no task: the animal is one target (no part glow, chip or speech); Use/tap emits only the animal', () => {
  const s = stage(false, true);
  const said = [];
  s.SA.audio = { say: (k) => said.push(k) };
  const picks = [];
  s.SA.picking.onPick((p) => picks.push({ ...p }));
  const hit = s.picking.pickAt(400, 300);
  assert.ok(hit && hit.mesh && hit.node, 'the ray still hits the animal');
  assert.equal(hit.part, null, 'but never a part');
  s.handlers.pointermove(ev(400, 300, { pointerType: 'mouse' }));
  s.picking.update(0.016);
  const t = s.picking.target();
  assert.ok(t && t.part === null && t.node === s.g, 'the Space target is the whole animal group');
  s.g.children.forEach((m) => { if (m.userData && m.userData.part) assert.equal(m.material, m.userData.baseMaterial || m.material, 'no part glows'); });
  assert.ok(!s.g.children.some((m) => m.material && m.material.emissiveIntensity > 0 && m.material.emissive && m.material.emissive.r > 0), 'no emissive glow anywhere');
  s.SA.inventory = { equipped: () => 'camara' };
  assert.equal(s.picking.useTarget(), true);
  s.handlers.pointerdown(ev(400, 300));
  s.handlers.pointerup(ev(400, 300));
  assert.deepEqual(picks, [{ animalId: hit.animalId, item: 'camara' }, { animalId: hit.animalId, item: 'camara' }]);
  assert.equal(s.ctx.document.body.children.length, 0, 'no part chip was ever built');
  assert.deepEqual(said, [], 'no part name is spoken');
});

test('a task on one animal leaves the others whole; its own parts glow, chip and speak', () => {
  const s = stage(false, true);
  const other = s.animals.children.find((a) => a.userData.animalId !== s.g.userData.animalId && !a.userData.avatar);
  s.SA.picking.setActiveTask({ animalId: other.userData.animalId, done: false });   // a task, but on a different animal
  const said = [];
  s.SA.audio = { say: (k) => said.push(k) };
  const hit = s.picking.pickAt(400, 300);
  assert.equal(hit.animalId, s.g.userData.animalId);
  assert.equal(hit.instanceId, s.g.name, 'the hit names the tapped herd instance');
  assert.equal(hit.part, null, 'the animal without a task stays whole');
  s.SA.picking.setActiveTask({ animalId: s.g.userData.animalId, done: false });
  const part = s.picking.pickAt(400, 300);
  assert.ok(part.part, 'now its parts are individually pickable');
  // The tap is a touch pick (a bigger near-zone than the mouse pickAt above), so near-ties between overlapping parts can resolve
  // differently depending on the herd layout (AS-0288): the spoken part must be the part the tap itself emitted.
  const picks = [];
  s.SA.picking.onPick((p) => picks.push(p));
  s.handlers.pointerdown(ev(400, 300));
  s.handlers.pointerup(ev(400, 300));
  assert.equal(picks.length, 1);
  assert.ok(picks[0].part);
  assert.deepEqual(said, ['part:' + picks[0].part]);
  assert.equal(s.ctx.document.body.children[0].style.display, 'flex', 'the chip shows');
});

// ---- AS-0285: a task's aimable parts belong to ONE herd instance, not every instance of the species ----
test('SA.picking.partsActive: pinned to the helped instance, herd mates stay whole', () => {
  const SA = loadGame([...LOGIC, 'game/aim.js']);
  const task = { animalId: 'conejo', done: false };
  SA.picking.setActiveTask(task);
  assert.equal(SA.picking.partsActive('conejo', 'conejo#1'), true, 'not pinned yet: the species rule');
  SA.picking.pinInstance('conejo#1');
  assert.equal(SA.picking.pinnedInstance(), 'conejo#1');
  SA.picking.pinInstance('conejo#2');                       // the first pin sticks
  assert.equal(SA.picking.partsActive('conejo', 'conejo#1'), true);
  assert.equal(SA.picking.partsActive('conejo', 'conejo#2'), false, 'a herd mate is not aimable');
  assert.equal(SA.picking.partsActive('conejo'), true, 'species-only callers still see the task');
  assert.equal(SA.picking.partsActive('vaca', 'vaca#0'), false);
  SA.picking.setActiveTask(task, 'conejo#3');               // explicit instance
  assert.equal(SA.picking.partsActive('conejo', 'conejo#3'), true);
  assert.equal(SA.picking.partsActive('conejo', 'conejo#1'), false);
  SA.picking.setActiveTask(null);
  assert.equal(SA.picking.pinnedInstance(), null, 'cleared with the task');
  SA.picking.pinInstance('conejo#1');
  assert.equal(SA.picking.pinnedInstance(), null, 'no task, nothing to pin');
});

test('only the helped instance of a herd shows parts; its mates are whole animals', () => {
  const s = stage(false, true);
  const species = s.g.userData.animalId;
  const mates = s.animals.children.filter((a) => a.userData.animalId === species && a !== s.g);
  assert.ok(mates.length > 0, 'the species has herd mates');
  const mate = mates[0];
  s.SA.picking.setActiveTask({ animalId: species, done: false }, mate.name);   // the task is on a mate, not on the one in view
  const whole = s.picking.pickAt(400, 300);
  assert.equal(whole.instanceId, s.g.name);
  assert.equal(whole.part, null, 'the instance in view is not the one helped: whole animal');
  s.SA.picking.setActiveTask({ animalId: species, done: false }, s.g.name);
  const part = s.picking.pickAt(400, 300);
  assert.ok(part.part, 'the helped instance has aimable parts');
  // The renderer pins the tapped / nearest instance when nothing was pinned.
  s.SA.picking.setActiveTask({ animalId: species, done: false });
  s.SA.render.instances.tapped(species, s.g.name);
  assert.ok(s.picking.pickAt(400, 300).part, 'pinned to the tapped instance');
  assert.equal(s.SA.picking.pinnedInstance(), s.g.name);
});

// ---- AS-0400: bigger invisible pick volumes for thin parts; overlapping zones pick the part nearest the pointer ----
function legSpot(s, pxAside, noTask) {
  // The mono's thin legs: only that one monkey is visible, with a care task on it, so its parts are individually pickable.
  const { THREE, camera } = s;
  const g = s.animals.getObjectByName('mono#0');
  for (const c of s.animals.children) c.visible = c === g;
  s.SA.picking.setActiveTask(noTask ? null : { animalId: 'mono', done: false });
  s.animals.updateMatrixWorld(true);
  const leg = g.userData.pickVolumes.filter((v) => v.userData.part === 'patas').sort((a, b) => a.position.y - b.position.y)[0];
  const bottom = new THREE.Vector3(); leg.getWorldPosition(bottom);
  camera.position.set(bottom.x + 5, bottom.y + 1.5, bottom.z + 5);
  camera.lookAt(bottom); camera.updateMatrixWorld(true);
  const p = bottom.clone().project(camera);
  return { x: (p.x * 0.5 + 0.5) * 800 + pxAside, y: (-p.y * 0.5 + 0.5) * 600, leg };
}

test('a tap a little beside a leg (inside the enlarged zone) picks the leg; the drawn model is untouched', () => {
  const s = stage(false);
  const meshes = s.g.children.filter((m) => !m.userData.pick).map((m) => m.scale.toArray().join());
  const spot = legSpot(s, 21);
  const hit = s.picking.pickAt(spot.x, spot.y);
  assert.ok(hit && hit.part === 'patas', 'beside the leg still picks the leg: ' + JSON.stringify(hit && hit.part));
  assert.deepEqual(s.g.children.filter((m) => !m.userData.pick).map((m) => m.scale.toArray().join()), meshes, 'visible meshes unchanged');
  const base = spot.leg.userData.basePick;
  assert.ok(spot.leg.scale.x >= base[0] && spot.leg.scale.z >= base[2], 'never shrunk');
  assert.ok(spot.leg.scale.x > base[0], 'the thin leg zone grew');
  // How far beside the leg a tap still picks it: reaches farther than with the old, un-grown volumes (what made legs hard to click).
  const reach = (st) => {
    let px = 0;
    for (; px < 120; px += 2) {
      const sp = legSpot(st, px), h = st.picking.pickAt(sp.x, sp.y);
      if (!h || h.part !== 'patas') break;
    }
    return px;
  };
  const old = stage(false);
  delete old.SA.pickZone;
  assert.ok(reach(s) >= reach(old) + 6, 'the enlarged zone reaches farther beside the leg: ' + reach(s) + ' vs ' + reach(old));
});

test('partsActive rule unchanged: with no task a tap beside the leg is the whole animal, never a part', () => {
  const s = stage(false, true);
  const spot = legSpot(s, 16, true);
  const hit = s.picking.pickAt(spot.x, spot.y);
  assert.ok(!hit || hit.part === null);
});

test('a finger gets a bigger zone than a mouse', () => {
  const s = stage(false);
  const spot = legSpot(s, 0);
  s.picking.pickAt(spot.x, spot.y);
  const mouse = spot.leg.scale.x;
  s.handlers.pointerdown(ev(spot.x, spot.y));
  s.handlers.pointerup(ev(spot.x, spot.y));     // touch pointer: lastType = touch
  s.picking.pickAt(spot.x, spot.y);
  assert.ok(spot.leg.scale.x > mouse, 'touch zone is larger');
});

test('SA.picking.wantedPart is the active task\'s animal + part; null with no task, a done task or no part (AS-0491)', () => {
  const SA = loadGame(LOGIC);
  assert.equal(SA.picking.wantedPart(), null);
  const task = { animalId: 'conejo', part: 'cola', done: false };
  SA.picking.setActiveTask(task);
  assert.deepEqual({ ...SA.picking.wantedPart() }, { animalId: 'conejo', part: 'cola' });
  task.done = true;
  assert.equal(SA.picking.wantedPart(), null);
  SA.picking.setActiveTask({ animalId: 'conejo', part: null, kind: 'alimentar', done: false });
  assert.equal(SA.picking.wantedPart(), null, 'a feed task has no part');
  SA.picking.setActiveTask(null);
  assert.equal(SA.picking.wantedPart(), null);
});
