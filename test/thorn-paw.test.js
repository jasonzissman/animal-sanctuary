import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { loadGame } from './helpers/vm.js';

const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js',
  'game/data/vocab.js', 'game/data/foods.js', 'game/data/props.js', 'game/data/clues.js', 'game/clues.js', 'game/save.js', 'game/audio.js', 'game/picking.js',
  'game/data/items.js', 'game/inventory.js', 'game/hotbar.js', 'game/tool-hint.js', 'game/data/actions.js', 'game/data/care.js', 'game/care.js', 'game/ui/care-flow.js',
  'game/map.js', 'game/animal-plan.js', 'game/wander.js', 'game/gait.js', 'game/render/instances.js', 'game/render/ambient.js'];

function setup() {
  const SA = loadGame(FILES);
  SA.save.reset();
  const calls = [];
  const care = SA.care.create({ rng: SA.clues.makeRng(7), level: 1, track: () => {} });
  const rec = (name) => (...a) => calls.push([name, ...a]);
  const view = { showCare: rec('showCare'), celebrate: rec('celebrate'), confetti: rec('confetti'), toast: rec('toast') };
  const fx = { show: rec('fx.show'), scrub: rec('fx.scrub'), hide: rec('fx.hide'), fly: rec('fx.fly'), free: rec('fx.free') };
  const forced = { ...care, maybeStart: (id) => care.maybeStart(id, true, 'espina') };
  const flow = SA.careFlow.create({ care: forced, view, fx, audio: { say: rec('say'), sfx: rec('sfx') }, later: () => {}, react: rec('react') });
  const withPatas = (a) => a.parts.some((p) => p.part === 'patas');
  const walkers = SA.data.all('animals').filter((a) => !a.easterEgg && withPatas(a));
  return { SA, care, flow, calls, walkers };
}

test('quitar la espina is data: needs las pinzas, a limp cue, gives nothing, says the new phrase; cue is validated', () => {
  const { SA } = setup();
  const a = SA.data.get('actions', 'quitarespina');
  assert.deepEqual([a.item, [...a.parts], a.cue, a.gives, a.say], ['pinzas', ['patas'], 'limp', undefined, 'phrase:yacaminabien']);
  assert.equal(SA.vocab.get('phrase:yacaminabien').es, '¡Ya camina bien!');
  assert.ok(!SA.data.get('items', 'espina'), 'AS-0460: the espina item is gone');
  assert.ok(!SA.data.all('items').some((i) => i.id === 'espina'));
  const task = SA.data.get('careTasks', 'quitarespina');
  assert.equal(task.rubs, 2);
  assert.ok(task.prompt.startsWith('Quita '));
  const bad = (patch, re) => assert.throws(() => SA.data.register('actions', [{ ...a, id: 'prueba', ...patch }]), re);
  bad({ cue: 'dance' }, /cue/);
  bad({ tangled: true }, /alias/);
  bad({ gives: 'martillo' }, /unknown item/);
});

test('tangled stays an alias of cue "tangled" in both directions', () => {
  const { SA } = setup();
  const w = SA.data.get('actions', 'desenredar');
  assert.deepEqual([w.cue, w.tangled], ['tangled', true]);
  const base = SA.data.get('actions', 'quitarespina');
  SA.data.register('actions', [{ ...base, id: 'pruebauno', cue: undefined, tangled: true, say: undefined }]);
  assert.equal(SA.data.get('actions', 'pruebauno').cue, 'tangled');
  assert.equal(SA.data.get('actions', 'quitarespina').tangled, undefined, 'a limp action is not tangled');
});

test('only animals with patas can get the thorn task; it is a limp cue, not a tangle', () => {
  const { SA, care, walkers } = setup();
  assert.ok(walkers.length >= 5);
  for (const a of SA.data.all('animals')) {
    care.cancel();
    const t = care.maybeStart(a.id, true, 'espina');
    const has = a.parts.some((p) => p.part === 'patas');
    if (a.easterEgg && SA.save.get().unlockedAnimals.indexOf(a.id) < 0) assert.equal(t, null, a.id + ' hidden');
    else if (!has) assert.equal(t, null, a.id + ' has no patas');
    else {
      assert.ok(t, a.id);
      assert.deepEqual([t.kind, t.part, t.cue, t.tangled, t.action, t.item], ['espina', 'patas', 'limp', false, 'quitarespina', 'pinzas']);
      assert.equal(t.text, 'Quita la espina de las patas');
    }
  }
});

test('two tugs with las pinzas finish it; the done result carries the cue and the phrase, gives nothing', () => {
  const { SA, care, walkers } = setup();
  const id = walkers[0].id;
  care.maybeStart(id, true, 'espina');
  assert.equal(care.tap({ animalId: id, part: 'patas', item: 'cepillo' }).reason, 'tool');
  assert.equal(care.tap({ animalId: id, part: 'patas' }).reason, 'tool', 'empty hands do not pull it out');
  assert.equal(care.tap({ animalId: id, part: 'cola', item: 'pinzas' }).reason, 'part');
  assert.equal(care.current().remaining, 2);
  assert.equal(care.tap({ animalId: id, part: 'patas', item: 'pinzas' }).status, 'scrub');
  const done = care.tap({ animalId: id, part: 'patas', item: 'pinzas' });
  assert.deepEqual([done.status, done.cue, done.tangled, done.gives, done.say], ['done', 'limp', false, null, 'phrase:yacaminabien']);
  assert.equal(SA.save.get().stars, 1);
});

test('flow: with pinzas, after 2 tugs the cue is freed, the phrase plays and no espina item is added', () => {
  const { SA, flow, calls, walkers } = setup();
  const id = walkers[0].id, before = JSON.stringify(SA.inventory.list());
  assert.equal(flow.offer(id), true);
  assert.equal(flow.onPick({ animalId: id, part: 'patas', item: 'pinzas' }).status, 'scrub');
  assert.ok(!calls.some((c) => c[0] === 'fx.free'));
  assert.equal(flow.onPick({ animalId: id, part: 'patas', item: 'pinzas' }).status, 'done');
  assert.equal(JSON.stringify(SA.inventory.list()), before, 'the pulled thorn is not kept');
  assert.equal(SA.inventory.count('espina'), 0);
  assert.ok(calls.some((c) => c[0] === 'fx.free' && c[1] === id && c[2] === 'limp'));
  assert.ok(!calls.some((c) => c[0] === 'fx.fly'), 'no happy flight for a limp');
  assert.ok(calls.some((c) => c[0] === 'say' && c[1] === 'phrase:yacaminabien'));
  assert.ok(calls.some((c) => c[0] === 'toast' && /Ya camina bien/.test(c[1])));
});

test('AS-0700: starting a thorn task puts las pinzas in hand; a paw tap with them counts as a tug', () => {
  const { SA, flow, care, walkers } = setup();
  const id = walkers[0].id;
  assert.equal(SA.inventory.equipped(), null, 'the hand is selected by default');
  assert.equal(SA.inventory.count('pinzas'), 1);
  assert.equal(flow.offer(id), true);
  assert.equal(SA.inventory.equipped(), 'pinzas', 'selected for the child');
  assert.equal(SA.hotbar.slots().find((s) => s.id === 'pinzas').equipped, true, 'the hotbar shows the same selection the picking uses');
  assert.equal(SA.hotbar.slots().find((s) => s.id === 'mano').equipped, false);
  // what SA.picking sends: the equipped item
  const res = flow.onPick({ animalId: id, part: 'patas', item: SA.inventory.equipped() });
  assert.equal(res.status, 'scrub');
  assert.equal(care.current().remaining, 1);
});

test('AS-0700: a camera in hand is swapped for las pinzas, but a habitat prop being placed is left alone', () => {
  const { SA, flow, walkers } = setup();
  const id = walkers[0].id;
  SA.inventory.equip('camara');
  assert.equal(flow.offer(id), true);
  assert.equal(SA.inventory.equipped(), 'pinzas');
  flow.cancel();
  SA.inventory.equip('arbol');
  assert.equal(flow.offer(id), true);
  assert.equal(SA.hotbar.armedProp(), 'arbol', 'placing a tree is not interrupted');
});

test('AS-0700: the first empty-hand tap on the thorny paw picks las pinzas up and counts; other parts do not', () => {
  const { SA, flow, care, calls, walkers } = setup();
  const id = walkers[0].id;
  assert.equal(flow.offer(id), true);
  SA.inventory.unequip();           // the child went back to ✋
  const miss = flow.onPick({ animalId: id, part: 'cola' });
  assert.equal(miss.status, 'wrong');
  assert.equal(SA.inventory.equipped(), null, 'a wrong part picks nothing up');
  assert.equal(flow.onPick({ animalId: id, part: 'patas' }).status, 'scrub');
  assert.equal(SA.inventory.equipped(), 'pinzas');
  assert.equal(care.current().remaining, 1, 'that tap counted as a tug');
  assert.ok(!calls.some((c) => c[0] === 'toast' && /Usa las pinzas/.test(c[1])), 'no hint: it just worked');
  assert.equal(flow.onPick({ animalId: id, part: 'patas' }).status, 'done');
});

test('flow: empty hands on the thorny paw show "Usa las pinzas" with the icon, light the pinzas slot, and never remove the thorn', () => {
  const { SA, flow, care, calls, walkers } = setup();
  const id = walkers[0].id;
  assert.equal(flow.offer(id), true);
  // the hint is for a child who does not own las pinzas (AS-0700: with them, the tap picks them up instead)
  SA.inventory.remove('pinzas', 1);
  SA.inventory.unequip();
  for (let i = 0; i < 3; i++) {
    const r = flow.onPick({ animalId: id, part: 'patas' });
    assert.deepEqual([r.status, r.reason], ['wrong', 'tool']);
  }
  assert.equal(care.current().remaining, 2, 'still 2 tugs to go');
  assert.ok(care.active());
  const toasts = calls.filter((c) => c[0] === 'toast').map((c) => c[1]);
  assert.deepEqual(toasts, Array(3).fill(SA.data.get('items', 'pinzas').icon + ' Usa las pinzas'));
  assert.ok(calls.some((c) => c[0] === 'react' && c[2] === 'wobble'), 'a gentle wobble, no penalty');
  assert.ok(calls.some((c) => c[0] === 'say' && c[1] === 'item:pinzas'));
  assert.equal(SA.toolHint.current().item, 'pinzas', 'the hint is live (no slot to light: they are not in the bag)');
  assert.equal(SA.toolHint.current({ now: () => Date.now() + SA.toolHint.SHOW_MS + 1 }).item, null, 'the hint fades');
  SA.inventory.add('pinzas', 1);
  const slot = SA.hotbar.slots().find((s) => s.id === 'pinzas').slot;
  assert.equal(SA.toolHint.current().highlightSlot, slot, 'once owned, the pinzas slot is lit');
  SA.inventory.equip('pinzas');
  assert.equal(SA.toolHint.current().highlightSlot, null, 'picking the pinzas up ends it');
  // a wrong tool (not empty hands) keeps the old funny names, and a wrong part with empty hands is not a tool hint
  SA.toolHint.clear();
  flow.onPick({ animalId: id, part: 'cola' });
  assert.ok(calls.some((c) => c[0] === 'toast' && /🙈/.test(c[1])));
  assert.equal(SA.toolHint.current().highlightSlot, null);
});

test('AS-0251: a wrong tool pulses the needed tool slot for ~2 s, purely visual, and clears itself', () => {
  const { SA, flow, care, calls, walkers } = setup();
  const id = walkers[0].id;
  SA.toolHint.clear();
  assert.equal(flow.offer(id), true);
  const wrong = SA.data.all('items').find((i) => i.id !== 'pinzas' && i.kind === 'tool');
  assert.ok(wrong, 'a different tool exists');
  SA.inventory.equip(wrong.id);      // the child swapped las pinzas for another tool (AS-0700: offer() had picked las pinzas up)
  assert.equal(SA.inventory.equipped(), wrong.id);
  const r =flow.onPick({ animalId: id, part: 'patas', item: wrong.id });
  assert.deepEqual([r.status, r.reason], ['wrong', 'tool']);
  assert.ok(care.active(), 'no penalty: the task continues');
  const slot = SA.hotbar.slots().find((s) => s.id === 'pinzas').slot;
  assert.equal(SA.toolHint.pulseSlot(), slot, 'the pinzas slot pulses');
  assert.equal(SA.toolHint.pulseSlot({ now: () => Date.now() + SA.toolHint.PULSE_MS - 200 }), slot, 'still pulsing just before 2 s');
  assert.equal(SA.toolHint.pulseSlot({ now: () => Date.now() + SA.toolHint.PULSE_MS + 50 }), null, 'clears itself after ~2 s');
  assert.equal(SA.toolHint.pulseSlot(), null, 'and stays cleared');
  assert.ok(calls.some((c) => c[0] === 'toast' && /🙈/.test(c[1])), 'the funny reaction is unchanged');
  // right tool on the wrong part is a part miss, not a tool miss: no pulse
  flow.onPick({ animalId: id, part: 'cola', item: 'pinzas' });
  assert.equal(SA.toolHint.pulseSlot(), null);
});

test('AS-0251: neededItem/pulse/pulseSlot are pure helpers', () => {
  const { SA } = setup();
  const T = SA.toolHint;
  assert.equal(T.neededItem({ item: 'cepillo' }), 'cepillo');
  assert.equal(T.neededItem({ item: 'hands' }), null);
  assert.equal(T.neededItem({ item: 'food' }), null);
  assert.equal(T.neededItem({ item: 'martillo' }), null);
  assert.equal(T.neededItem(null), null);
  assert.equal(T.pulse('martillo'), false);
  const slots = [{ slot: 1, id: 'botella' }, { slot: 3, id: 'cepillo' }];
  let t = 1000;
  assert.equal(T.pulse('cepillo', { now: () => t }), true);
  assert.equal(T.pulseSlot({ now: () => t + 1999, equipped: null, slots }), 3);
  assert.equal(T.pulseSlot({ now: () => t + 1000, equipped: 'cepillo', slots }), null, 'in hand: the pulse ends');
  T.pulse('cepillo', { now: () => t });
  assert.equal(T.pulseSlot({ now: () => t + 10, equipped: null, slots: [] }), null, 'not on the bar');
  T.pulse('cepillo', { now: () => t });
  assert.equal(T.pulseSlot({ now: () => t + 2000, equipped: null, slots }), null, 'expired at PULSE_MS');
});

test('toolHint: phrase and show are pure helpers; unknown items give nothing', () => {
  const { SA } = setup();
  assert.equal(SA.toolHint.phrase('pinzas'), 'Usa las pinzas');
  assert.equal(SA.toolHint.phrase('cepillo'), 'Usa el cepillo');
  assert.equal(SA.toolHint.phrase('martillo'), null);
  assert.equal(SA.toolHint.show('martillo'), null);
  assert.equal(SA.toolHint.current().item, null);
  assert.equal(SA.toolHint.current({ now: () => 0 }).item, null, 'nothing shown yet');
  assert.deepEqual({ ...SA.toolHint.show('pinzas') }, { text: 'Usa las pinzas', icon: SA.data.get('items', 'pinzas').icon, item: 'pinzas' });
  assert.deepEqual({ ...SA.toolHint.current({ equipped: null, slots: [] }) }, { item: 'pinzas', highlightSlot: null }, 'not on the bar: text only');
});

test('saves holding the retired espina item (and equipping it) migrate without it', () => {
  const { SA } = setup();
  const store = { santuario_save_v1: JSON.stringify({ version: 7, stars: 3, inventory: { items: [{ id: 'camara', count: 1 }, { id: 'pinzas', count: 1 },
    { id: 'espina', count: 4 }, { id: 'fresa', count: 2 }], equipped: 'espina' } }) };
  SA.save.reset();
  const SA2 = loadGame(FILES, { localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; }, removeItem: (k) => { delete store[k]; } } });
  const inv = SA2.save.get().inventory;
  assert.deepEqual([...inv.items.map((i) => i.id)], ['camara', 'pinzas', 'fresa']);
  assert.equal(inv.equipped, null);
  assert.equal(SA2.save.get().stars, 3, 'the rest of the save is kept');
  assert.equal(SA2.inventory.count('espina'), 0);
});

function fakeWalker(id) {
  const leg = (side, index, z) => ({ userData: { animalId: id, part: 'patas', side, index }, position: { x: side === 'left' ? -0.3 : 0.3, y: 0.3, z },
    rotation: { x: 0, y: 0, z: 0 }, scale: { x: 0.2, y: 0.6, z: 0.2 } });
  return { name: id, userData: { animalId: id }, position: { x: 3, y: 0, z: 3 }, rotation: { x: 0, y: 0, z: 0 },
    scale: { x: 1, y: 1, z: 1, set(a, b, c) { this.x = a; this.y = b; this.z = c; } },
    children: [leg('left', 0, 0.5), leg('right', 0, 0.5), leg('left', 1, -0.5), leg('right', 1, -0.5)] };
}

test('ambient: the limp cue gives an uneven walk (sore paw barely swings, body dips) and clears when freed', () => {
  const SA = loadGame(FILES);
  SA.picking = { onPick() {} };
  const id = SA.data.all('animals').find((a) => !a.easterEgg && a.traits.movement !== 'vuela' && a.traits.movement !== 'repta'
    && a.perch !== 'tree' && a.parts.some((p) => p.part === 'patas')).id;
  const g = fakeWalker(id);
  const amb = SA.render.createAmbient({ animals: { children: [g] }, avoid: [] });
  amb.hold(id);
  const range = (xs) => Math.max(...xs) - Math.min(...xs);
  const run = (n) => {
    const swing = [[], [], [], []], y = [], roll = [];
    for (let i = 0; i < n; i++) {
      amb.update(1 / 30);
      g.children.forEach((l, k) => swing[k].push(l.rotation.x));
      y.push(g.position.y - SA.map.groundHeight(g.position.x, g.position.z)); roll.push(g.rotation.z);
    }
    return { swing: swing.map(range), y: range(y), roll: range(roll) };
  };
  const before = run(60);
  assert.ok(before.swing.every((s) => s < 0.01) && before.y < 0.001 && before.roll === 0, 'held and healthy: standing still');
  amb.setCue(id, 'limp');
  const limp = run(90);
  assert.ok(limp.swing[0] < limp.swing[1] * 0.4, 'the first paw is the sore one: ' + limp.swing);
  assert.ok(limp.swing[1] > 0.3 && limp.swing[2] > 0.3, 'the other paws step');
  assert.ok(limp.y > 0.03, 'the body dips on the sore step: ' + limp.y);
  assert.ok(limp.roll > 0.05, 'and leans');
  amb.setTangled(id, false);
  assert.ok(run(40).roll > 0, 'clearing a tangle never clears a limp');
  amb.setCue(id, null);
  const after = run(60);
  assert.ok(after.y < 0.001 && after.roll === 0 && g.rotation.z === 0, 'walks normally again');
});

test('care fx: a limp task puts thorn bits on ONE paw and sets the limp cue; free() clears it without a flight', () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const ctx = vm.createContext({ console });
  ctx.window = ctx;
  ctx.self = ctx;
  for (const f of ['game/vendor/three.min.js', 'game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js',
    'game/data/animals.js', 'game/map.js', 'game/animal-plan.js', 'game/render/zigzag.js', 'game/render/instances.js', 'game/render/animals.js', 'game/render/care-fx.js']) {
    vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
  }
  const { SA, THREE } = ctx;
  const animals = SA.render.buildAnimals(THREE, {});
  const calls = [];
  const ambient = { hold: (id) => calls.push(['hold', id]), release: (id) => calls.push(['release', id]),
    setCue: (id, cue) => calls.push(['cue', id, cue]), flyLoop: (id) => calls.push(['loop', id]) };
  const fx = SA.render.createCareFx(THREE, { animals, ambient });
  const id = animals.children.map((g) => g.userData.animalId).find((a) => SA.data.get('animals', a).parts.some((p) => p.part === 'patas') && !SA.data.get('animals', a).easterEgg);
  const group = animals.getObjectByName(id + '#0');
  const before = group.children.length;
  assert.equal(fx.show({ animalId: id, part: 'patas', spots: 2, kind: 'espina', cue: 'limp' }), true);
  assert.equal(group.children.length, before + 2);
  const thorns = group.children.filter((m) => m.userData.spot);
  assert.ok(thorns.every((m) => m.geometry.type === 'ConeGeometry'), 'thorn-shaped, not round blobs');
  const legs = group.children.filter((m) => !m.userData.pick && m.userData.part === 'patas');
  const nearest = (b) => legs.map((w) => w.position.distanceTo(b.position)).indexOf(Math.min(...legs.map((w) => w.position.distanceTo(b.position))));
  assert.equal(new Set(thorns.map(nearest)).size, 1, 'all the thorn bits are on the same paw');
  assert.deepEqual(calls.filter((c) => c[0] === 'cue'), [['cue', id + '#0', 'limp']]);
  fx.scrub(0);
  fx.free(id, 'limp');
  assert.deepEqual(calls.slice(-1)[0], ['cue', id + '#0', null]);
  assert.ok(!calls.some((c) => c[0] === 'loop'));
  fx.hide();
  assert.equal(group.children.length, before);
});
