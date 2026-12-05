import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadGame } from './helpers/vm.js';

// AS-0540: the "what is wrong / how to help" bubble near an animal with a need.
const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js',
  'game/data/vocab.js', 'game/data/foods.js', 'game/data/clues.js', 'game/clues.js', 'game/save.js', 'game/audio.js', 'game/picking.js',
  'game/data/items.js', 'game/inventory.js', 'game/data/actions.js', 'game/data/care.js', 'game/care.js', 'game/icons.js',
  'game/data/needs.js', 'game/need-help.js', 'game/ui/care-flow.js', 'game/render/instances.js', 'game/render/need-help-bubble.js'];

const words = (s) => s.trim().split(/\s+/).length;

test('every need has a help line: icon + two short Spanish phrases with English; a need without one is rejected', () => {
  const SA = loadGame(FILES);
  const needs = SA.data.all('needs');
  assert.ok(needs.length >= 5);
  for (const n of needs) {
    const l = SA.needHelp.lines(n);
    assert.ok(l, n.id + ' has help');
    assert.equal(l.why.icon, n.icon, 'the why row wears the need icon');
    assert.ok(n.help.icon, n.id);
    for (const r of [l.why, l.how]) {
      assert.ok(words(r.es) <= 4, n.id + ': "' + r.es + '" is at most 4 words');
      assert.ok(r.en, n.id + ': English under settings.english');
    }
    assert.ok(!/mal|wrong|error|incorrect/i.test(l.why.es + l.how.es + l.why.en + l.how.en), 'never a wrong message');
  }
  const bad = { ...needs[0], id: 'prueba' };
  delete bad.help;
  assert.throws(() => SA.data.register('needs', [bad]), /help/);
  assert.throws(() => SA.data.register('needs', [{ ...bad, help: { icon: '🍓', why: 'phrase:nadaaqui', key: 'phrase:ayuda-comida' } }]), /help/);
});

test('the scared need reads clearly: 😨 plus "Tiene miedo" and a pet-the-tummy line', () => {
  const SA = loadGame(FILES);
  const l = SA.needHelp.lines(SA.data.get('needs', 'susto'));
  assert.deepEqual([l.icon, l.why.es, l.how.icon, l.how.es], ['😨', 'Tiene miedo', '✋', 'Acaríciale la barriga']);
  assert.equal(SA.needHelp.lines(SA.data.get('needs', 'espina')).how.icon, 'icon:pinzas');
  assert.equal(SA.needHelp.lines(SA.data.get('needs', 'sed')).how.icon, 'icon:botella');
  assert.equal(SA.needHelp.line('susto').text, 'Acaríciale la barriga');
  assert.equal(SA.needHelp.line('nada'), null);
});

function scene(SA) {
  const susto = SA.data.get('needs', 'susto'), hambre = SA.data.get('needs', 'hambre');
  const nh = SA.needHelp.create();
  const needs = [{ animalId: 'ardilla', x: 0, z: 3, need: susto }, { animalId: 'conejo', x: 0.5, z: 4, need: hambre }, { animalId: 'pato', x: 0, z: -3, need: hambre }];
  return { nh, needs };
}

test('only the one faced animal in reach shows a bubble; behind, far or unfaced shows nothing', () => {
  const SA = loadGame(FILES);
  const { nh, needs } = scene(SA);
  const r = nh.update({ player: { x: 0, z: 0, heading: 0 }, needs });   // facing +z
  assert.equal(r.animalId, 'ardilla', 'the one straight ahead, not the herd');
  assert.equal(r.needId, 'susto');
  assert.equal(r.lines.how.es, 'Acaríciale la barriga');
  assert.equal(nh.update({ player: { x: 0, z: 0, heading: Math.PI }, needs }).animalId, 'pato', 'turn around: the other animal');
  assert.equal(nh.update({ player: { x: 0, z: 0, heading: Math.PI / 2 }, needs }), null, 'facing sideways: none');
  assert.equal(nh.update({ player: { x: 0, z: -9, heading: 0 }, needs }), null, 'out of reach');
  assert.equal(nh.update({ player: { x: 0, z: 0, heading: 0 }, needs: [] }), null, 'no open need: nothing');
  assert.equal(nh.update({}), null);
  assert.equal(nh.update({ player: { x: 0, z: 0, heading: 0 }, needs: [{ animalId: 'x', x: 0, z: 1, need: { id: 'z', icon: '?' } }] }), null, 'a need with no help line shows nothing');
});

test('it hides once the need is met (it leaves the list) and does not flicker at the edge of reach', () => {
  const SA = loadGame(FILES);
  const { nh, needs } = scene(SA);
  const R = SA.needHelp.REACH;
  const one = needs.slice(0, 1);   // ardilla alone, 3 m ahead on +z
  assert.ok(nh.update({ player: { x: 0, z: 3 - R + 0.2, heading: 0 }, needs: one }), 'inside reach');
  assert.ok(nh.update({ player: { x: 0, z: 3 - R - 0.5, heading: 0 }, needs: one }), 'a little past reach: kept (hysteresis)');
  assert.equal(nh.update({ player: { x: 0, z: 3 - R - 2, heading: 0 }, needs: one }), null, 'well past: hidden');
  assert.equal(nh.update({ player: { x: 0, z: 3 - R - 0.5, heading: 0 }, needs: one }), null, 'a fresh bubble needs real reach again');
  assert.ok(nh.update({ player: { x: 0, z: 1, heading: 0 }, needs }));
  assert.equal(nh.update({ player: { x: 0, z: 1, heading: 0 }, needs: needs.slice(1) }).animalId, 'conejo', 'ardilla helped: its bubble is gone');
  assert.equal(nh.shown().animalId, 'conejo');
  nh.reset();
  assert.equal(nh.shown(), null);
});

test('a wrong item on a needy animal shows the help line, never a "wrong" message', () => {
  const SA = loadGame(FILES);
  SA.save.reset();
  const calls = [];
  const rec = (name) => (...a) => calls.push([name, ...a]);
  const care = SA.care.create({ rng: SA.clues.makeRng(7), level: 1, track: () => {} });
  const forced = { ...care, maybeStart: (id) => care.maybeStart(id, true, 'acariciar') };
  const view = { showCare: rec('showCare'), celebrate: rec('celebrate'), confetti: rec('confetti'), toast: rec('toast') };
  const fx = { show: rec('fx.show'), scrub: rec('fx.scrub'), hide: rec('fx.hide'), fly: rec('fx.fly'), free: rec('fx.free') };
  const id = SA.data.all('animals').find((a) => !a.easterEgg && a.parts.some((p) => p.part === 'barriga')).id;
  const flow = SA.careFlow.create({ care: forced, view, fx, audio: { say: rec('say'), sfx: rec('sfx') }, later: () => {}, react: rec('react'),
    helpLine: (a) => (a === id ? SA.needHelp.line('susto') : null) });
  assert.equal(flow.offer(id), true);
  assert.equal(flow.onPick({ animalId: id, part: 'barriga', item: 'cepillo' }).status, 'wrong');
  const toast = calls.filter((c) => c[0] === 'toast').map((c) => c[1]);
  assert.deepEqual(toast, ['✋ Acaríciale la barriga']);
  assert.ok(calls.some((c) => c[0] === 'say' && c[1] === 'phrase:ayuda-barriga'));
  assert.ok(calls.some((c) => c[0] === 'react' && c[2] === 'wobble'), 'still the gentle wobble');
});

// ---- AS-0541: a hands task + a tool in hand -> the ✋ pulses and the held tool's hotbar slot lights ----
test('hands tasks are decided from the need\'s care data; a held tool pulses the ✋ and lights its hotbar slot (pure)', () => {
  const SA = loadGame(FILES);
  const hands = SA.data.all('needs').filter((n) => SA.needHelp.isHands(n)).map((n) => n.id);
  assert.deepEqual([...hands], ['hoja', 'susto'], 'the belly rub and the leaf on a wing want empty hands (decided by rule, not by id)');
  assert.equal(SA.needHelp.lines('susto').hands, true);
  assert.equal(SA.needHelp.lines('espina').hands, false);
  const slots = [{ slot: 0, id: 'mano' }, { slot: 1, id: 'camara' }, { slot: 2, id: 'pinzas' }, { slot: 3, id: 'botella' }];
  const hint = (id, equipped) => JSON.parse(JSON.stringify(SA.needHelp.handsHint(id, { equipped, slots })));
  // AS-0549: the hint lights the ✋ slot (0: tap it to switch to the hand), not the held tool's slot
  assert.deepEqual(hint('susto', 'pinzas'), { hands: true, holding: true, pulseIcon: true, highlightSlot: 0 });
  assert.deepEqual(hint('susto', null), { hands: true, holding: false, pulseIcon: false, highlightSlot: null });
  assert.deepEqual(hint('espina', 'pinzas'), { hands: false, holding: false, pulseIcon: false, highlightSlot: null });
  // the hotbar's source: the focused need while faced, or ~2 s after a tool was tried
  assert.equal(SA.needHelp.handsSlot({ equipped: 'pinzas', slots }), null);
  SA.needHelp.setFocus('susto');
  assert.equal(SA.needHelp.handsSlot({ equipped: 'botella', slots }), 0);
  assert.equal(SA.needHelp.handsSlot({ equipped: null, slots }), null, 'with the hand already selected there is nothing to light');
  SA.needHelp.setFocus('espina');
  assert.equal(SA.needHelp.handsSlot({ equipped: 'botella', slots }), null, 'a tool task never lights the hands slot');
  assert.equal(SA.needHelp.pulseHands('espina'), false);
  assert.equal(SA.needHelp.pulseHands('susto', { now: () => 1000 }), true);
  assert.equal(SA.needHelp.handsSlot({ equipped: 'pinzas', slots, now: () => 1500 }), 0);
  assert.equal(SA.needHelp.handsSlot({ equipped: 'pinzas', slots, now: () => 3500 }), null, 'the pulse ends');
});

test('a tool tried on the scared animal pulses the held slot; no "wrong" text is added', () => {
  const SA = loadGame(FILES);
  SA.save.reset();
  const toasts = [];
  const care = SA.care.create({ rng: SA.clues.makeRng(7), level: 1, track: () => {} });
  const view = { showCare() {}, celebrate() {}, confetti() {}, toast: (t) => toasts.push(t) };
  const fx = { show() {}, scrub() {}, hide() {}, fly() {}, free() {} };
  const id = SA.data.all('animals').find((a) => !a.easterEgg && a.parts.some((p) => p.part === 'barriga')).id;
  const flow = SA.careFlow.create({ care: { ...care, maybeStart: (a) => care.maybeStart(a, true, 'acariciar') }, view, fx,
    audio: { say() {}, sfx() {} }, later: () => {}, react() {},
    helpLine: (a) => { const l = a === id ? SA.needHelp.line('susto') : null; if (l) l.need = SA.data.get('needs', 'susto'); return l; } });
  flow.offer(id);
  flow.onPick({ animalId: id, part: 'barriga', item: 'cepillo' });
  assert.deepEqual(toasts, ['✋ Acaríciale la barriga']);
  const slots = [{ slot: 0, id: 'mano' }, { slot: 4, id: 'cepillo' }];
  assert.equal(SA.needHelp.handsSlot({ equipped: 'cepillo', slots }), 0, 'AS-0549: the ✋ slot pulses');
});

test('render: the ✋ pulses (a bigger icon texture alternates) only while a tool is in hand near a hands task', () => {
  const SA = loadGame(FILES);
  const THREE = stubThree();
  const sizes = [];
  const ctx = new Proxy({ measureText: (t) => ({ width: t.length * 5 }) }, { get: (o, k) => (k in o ? o[k] : () => {}), set: () => true });
  SA.icons.draw = (c, icon, x, y, size) => { if (icon === '✋') sizes.push(size); return true; };
  const { scene, animals } = world(SA, THREE);
  const b = SA.render.createNeedHelpBubble(THREE, { scene, animals, doc: { createElement: () => ({ getContext: () => ctx }) } });
  const needs = [{ animalId: 'ardilla', instanceId: 'ardilla', icon: '😨', need: SA.data.get('needs', 'susto') }];
  const player = { x: 0, z: 0, heading: 0 };
  SA.inventory.equip && SA.inventory.unequip();
  for (let i = 0; i < 6; i++) b.update(0.3, player, needs);
  assert.deepEqual([...new Set(sizes)], [44], 'empty hands: the ✋ never pulses');
  SA.save.update({ inventory: { items: [{ id: 'pinzas', count: 1 }], equipped: 'pinzas' } });
  for (let i = 0; i < 6; i++) b.update(0.3, player, needs);
  assert.ok(sizes.includes(55), 'a tool in hand: the bigger ✋ is drawn');
  b.update(0.1, player, []);
  assert.equal(SA.needHelp.handsSlot(), null, 'focus is cleared when the animal is no longer faced');
});

// ---- render: a stub THREE; the bubble fades in for the faced animal and out when the need is met ----
function stubThree() {
  class Vec { constructor() { this.x = 0; this.y = 0; this.z = 0; } set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } }
  class Obj {
    constructor() { this.children = []; this.visible = true; this.position = new Vec(); this.scale = new Vec(); this.userData = {}; this.name = ''; }
    add(...o) { o.forEach((c) => this.children.push(c)); }
    getObjectByName(n) { return this.children.find((c) => c.name === n) || null; }
  }
  return { Group: Obj, Sprite: class extends Obj { constructor(m) { super(); this.material = m; } },
    SpriteMaterial: class { constructor(o) { Object.assign(this, o); } }, CanvasTexture: class {} };
}

function world(SA, THREE) {
  const scene = new THREE.Group(), animals = new THREE.Group();
  scene.add(animals);
  const g = new THREE.Group(); g.name = 'ardilla'; g.position.set(0, 0, 3);
  const body = new THREE.Group(); body.position.set(0, 0.5, 0); body.scale.set(1, 0.8, 1); g.children.push(body);
  animals.add(g);
  return { scene, animals };
}

test('render: one pooled bubble sprite fades in for the faced animal, fits its text, and fades out when the need is met', () => {
  const SA = loadGame(FILES);
  const THREE = stubThree();
  const drawn = [];
  const ctx = new Proxy({ measureText: (t) => ({ width: t.length * 20 }) }, { get: (o, k) => (k in o ? o[k] : (...a) => { drawn.push([k, ...a]); }), set: () => true });
  const doc = { createElement: () => ({ getContext: () => ctx }) };
  const { scene, animals } = world(SA, THREE);
  const b = SA.render.createNeedHelpBubble(THREE, { scene, animals, doc });
  const needs = [{ animalId: 'ardilla', instanceId: 'ardilla', icon: '😨', need: SA.data.get('needs', 'susto') }];
  const player = { x: 0, z: 0, heading: 0 };
  b.update(0.1, player, needs);
  const s = b.group.children[0];
  assert.equal(b.count(), 1);
  assert.ok(s.visible && s.material.opacity > 0 && s.material.opacity < 1, 'fading in');
  assert.ok(s.position.y > 1, 'above the animal');
  b.update(1, player, needs);
  assert.equal(s.material.opacity, 1);
  assert.ok(drawn.some((d) => d[0] === 'fillText' && d[1] === 'Tiene miedo'));
  assert.ok(drawn.some((d) => d[0] === 'fillText' && d[1] === 'Acaríciale la barriga'));
  assert.ok(drawn.every((d) => d[0] !== 'fillText' || d[1] !== 'It is scared'), 'English is off by default');
  assert.equal(b.group.children.length, 1, 'one pooled sprite');
  b.update(0.1, player, []);                      // the need was met
  assert.equal(b.count(), 0);
  assert.ok(s.material.opacity < 1, 'fading out');
  b.update(1, player, []);
  assert.equal(s.visible, false);
  b.update(0.1, null, needs);                      // no player: nothing
  assert.equal(b.count(), 0);
});

test('AS-0542 render: a multi-tap task draws NO dots in the bubble (the care card bar is the progress); the cheer replaces the help line', () => {
  const SA = loadGame(FILES);
  const THREE = stubThree();
  const drawn = [];
  const ctx = new Proxy({ measureText: (t) => ({ width: t.length * 20 }) }, { get: (o, k) => (k in o ? o[k] : (...a) => { drawn.push([k, ...a]); }), set: () => true });
  const doc = { createElement: () => ({ getContext: () => ctx }) };
  const { scene, animals } = world(SA, THREE);
  const b = SA.render.createNeedHelpBubble(THREE, { scene, animals, doc });
  const need = SA.data.get('needs', 'susto');                 // the scared animal's belly rub: 3 rubs
  const needs = [{ animalId: 'ardilla', instanceId: 'ardilla', icon: '😨', need }];
  const player = { x: 0, z: 0, heading: 0 };
  const task = { kind: 'acariciar', animalId: 'ardilla', rubs: 3 };
  SA.needHelp.progress.start(task);
  b.update(1, player, needs);
  const arcs = () => drawn.filter((d) => d[0] === 'arc').length;
  assert.equal(arcs(), 0, 'AS-0694: no dots in the bubble any more');
  assert.ok(drawn.some((d) => d[0] === 'fillText' && d[1] === 'Acaríciale la barriga'), 'the help line shows before the first success');
  assert.ok(drawn.every((d) => d[0] !== 'fillText' || !/^\d|\/|de \d/.test(String(d[1]))), 'no numbers or fractions');
  const s = b.group.children[0];
  assert.equal(Math.round(s.scale.y / s.scale.x * 384), 72 * 2 + 8, 'two rows only');
  SA.needHelp.progress.tap({ status: 'scrub', remaining: 2 });
  drawn.length = 0;
  b.update(0.1, player, needs);
  assert.ok(drawn.some((d) => d[0] === 'fillText' && d[1] === '¡Bien! ¡Otra vez!'), 'the cheer replaces the instruction');
  assert.ok(drawn.every((d) => d[0] !== 'fillText' || d[1] !== 'Acaríciale la barriga'), 'the help line is not repeated after a success');
  SA.needHelp.progress.tap({ status: 'scrub', remaining: 1 });
  drawn.length = 0;
  b.update(0.5, player, needs);
  assert.ok(drawn.some((d) => d[0] === 'fillText' && d[1] === '¡Casi!'));
  SA.needHelp.progress.end();
  drawn.length = 0;
  b.update(0.1, player, needs);
  assert.equal(arcs(), 0, 'no dots once the task is over');
});

test('render: without a canvas it quietly does nothing; the page and manifest load the new files in order', () => {
  const SA = loadGame(FILES);
  const THREE = stubThree();
  const { scene, animals } = world(SA, THREE);
  const b = SA.render.createNeedHelpBubble(THREE, { scene, animals, doc: { createElement: () => ({ getContext: () => null }) } });
  b.update(0.1, { x: 0, z: 0, heading: 0 }, [{ animalId: 'ardilla', need: SA.data.get('needs', 'susto') }]);
  assert.equal(b.count(), 0);
  for (const f of ['index.html', 'game/manifest.js']) {
    const src = fs.readFileSync(f, 'utf8');
    const at = (n) => src.indexOf(n);
    assert.ok(at('game/need-help.js') > at('game/data/needs.js') && at('game/need-help.js') < at('game/encounters.js'), f);
    assert.ok(at('game/render/need-help-bubble.js') > at('game/render/need-icons.js'), f);
  }
  assert.ok(!/THREE\.|document\./.test(fs.readFileSync('game/need-help.js', 'utf8')), 'pure module');
});
