import test from 'node:test';
import strict from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

// Arrays made inside the vm context are another realm's: compare their JSON, everything else stays strict.
const assert = Object.assign(Object.create(strict), {
  deepEqual: (a, b, ...m) => strict.deepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)), ...m),
});

const FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js',
  'game/data/vocab.js', 'game/data/clues.js', 'game/clues.js', 'game/save.js', 'game/picking.js', 'game/camera.js',
  'game/round.js', 'game/data/foods.js', 'game/data/items.js', 'game/inventory.js', 'game/data/actions.js', 'game/data/care.js',
  'game/shine.js', 'game/care.js', 'game/ui/care-flow.js'];

test('shine: starts, stays full, fades over the last seconds, expires by play time and is not saved', () => {
  const SA = loadGame(['game/sa.js', 'game/shine.js']);
  const s = SA.shine;
  assert.equal(s.isShiny('conejo'), false);
  assert.equal(s.intensity('conejo'), 0);
  s.start('conejo');
  assert.equal(s.isShiny('conejo'), true);
  assert.equal(s.intensity('conejo'), 1);
  s.tick(s.DURATION - s.FADE - 1);
  assert.equal(s.intensity('conejo'), 1);
  s.tick(1 + s.FADE / 2);                       // halfway through the fade
  assert.ok(Math.abs(s.intensity('conejo') - 0.5) < 1e-9);
  s.tick(0); s.tick(-5); s.tick(NaN);           // bad frames never move the clock
  assert.ok(Math.abs(s.intensity('conejo') - 0.5) < 1e-9);
  s.tick(s.FADE / 2);
  assert.equal(s.isShiny('conejo'), false);
  assert.deepEqual(s.keys(), []);
  assert.ok(s.DURATION >= 120 && s.DURATION <= 600, 'a few minutes of play time');
  s.start('pato'); s.start(''); s.start(null);
  assert.deepEqual(s.keys(), ['pato']);
  s.tick(100); s.start('pato');                  // brushing again restarts the clock
  assert.equal(s.intensity('pato'), 1);
  s.tick(s.DURATION - 1);
  assert.equal(s.isShiny('pato'), true);
  s.clear();
  assert.deepEqual(s.keys(), []);
  assert.equal(JSON.stringify(s).includes('conejo'), false, 'nothing is persisted or keyed by animal in the module');
});

test('shine: the phrase follows the grammatical gender', () => {
  const SA = loadGame(FILES);
  assert.equal(SA.shine.phraseKey('m'), 'phrase:quebonito');
  assert.equal(SA.shine.phraseKey('f'), 'phrase:quebonita');
  assert.equal(SA.vocab.get('phrase:quebonito').es, '¡Qué bonito!');
  assert.equal(SA.vocab.get('phrase:quebonita').es, '¡Qué bonita!');
});

function brush(SA, animalId) {
  SA.save.reset();
  SA.shine.clear();
  const care = SA.care.create({ rng: SA.clues.makeRng(3), now: () => 1000, level: 1, track: () => {} });
  const task = care.maybeStart(animalId, true, 'cepillar');
  assert.ok(task, animalId + ' can be brushed');
  let res;
  for (let i = 0; i < task.rubs; i++) res = care.tap({ animalId, part: task.part, item: 'cepillo' });
  return res;
}

test('care: finishing a brushing makes the animal shiny and says ¡Qué bonito/a! by gender (never by animal id)', () => {
  const SA = loadGame(FILES);
  const brushable = SA.data.all('animals').filter((a) => !a.easterEgg && a.parts.some((p) => p.part === 'pelo'));
  const seen = new Set();
  for (const a of brushable) {
    const res = brush(SA, a.id);
    assert.equal(res.status, 'done');
    assert.equal(res.shiny, true);
    assert.equal(res.say, a.name.gender === 'm' ? 'phrase:quebonito' : 'phrase:quebonita', a.id);
    assert.equal(SA.shine.isShiny(a.id), true, a.id);
    seen.add(res.say);
  }
  assert.equal(seen.size, 2, 'both genders are exercised by the shipped animals');
});

test('care: other tasks never make an animal shiny; the flow speaks and shows the gendered phrase', () => {
  const SA = loadGame(FILES);
  SA.save.reset(); SA.shine.clear();
  const care = SA.care.create({ rng: SA.clues.makeRng(5), now: () => 1000, level: 1, track: () => {} });
  const feed = SA.data.all('animals').find((a) => !a.easterEgg && a.traits.diet === 'herbívoro');
  const t = care.maybeStart(feed.id, true, 'alimentar');
  assert.ok(t);
  let res;
  for (let i = 0; i < t.count; i++) res = care.feed(t.tray[0] === t.food ? t.food : t.items[0].food);
  assert.equal(res.status, 'done');
  assert.equal(res.shiny, false);
  assert.equal(SA.shine.keys().length, 0);

  const bunny = SA.data.all('animals').find((a) => !a.easterEgg && a.parts.some((p) => p.part === 'pelo'));
  const spoken = [], toasts = [], reacts = [];
  const care2 = SA.care.create({ rng: SA.clues.makeRng(3), now: () => 1000, level: 1, track: () => {} });
  const flow = SA.careFlow.create({ care: care2, later: () => {},
    view: { showCare() {}, celebrate() {}, confetti() {}, toast: (m) => toasts.push(m) },
    audio: { say: (k) => spoken.push(k), sfx() {} }, react: (id, name) => reacts.push(name) });
  assert.equal(flow.offer(bunny.id, true, 'cepillar', true), true);
  const task = care2.current();
  for (let i = 0; i < task.rubs; i++) flow.onPick({ animalId: bunny.id, part: task.part, item: 'cepillo' });
  const key = bunny.name.gender === 'm' ? 'phrase:quebonito' : 'phrase:quebonita';
  assert.deepEqual(spoken, [key]);
  assert.ok(toasts.some((m) => m.startsWith(SA.vocab.get(key).es)), toasts.join('|'));
  assert.ok(reacts.includes('wiggle'), 'the happy reaction still plays');
  assert.equal(SA.shine.isShiny(bunny.id), true);
});

// ---- render: a stub THREE with just enough colour and material behaviour ----
function stubWorld() {
  class Color {
    constructor(c) { this.r = 0; this.g = 0; this.b = 0; if (c !== undefined) this.set(c); }
    set(c) { this.r = ((c >> 16) & 255) / 255; this.g = ((c >> 8) & 255) / 255; this.b = (c & 255) / 255; return this; }
    copy(o) { this.r = o.r; this.g = o.g; this.b = o.b; return this; }
    multiplyScalar(k) { this.r *= k; this.g *= k; this.b *= k; return this; }
    setRGB(r, g, b) { this.r = r; this.g = g; this.b = b; return this; }
    getHSL(t) {
      const mx = Math.max(this.r, this.g, this.b), mn = Math.min(this.r, this.g, this.b), l = (mx + mn) / 2;
      let h = 0, s = 0;
      if (mx !== mn) {
        const d = mx - mn;
        s = l <= 0.5 ? d / (mx + mn) : d / (2 - mx - mn);
        h = mx === this.r ? (this.g - this.b) / d + (this.g < this.b ? 6 : 0) : mx === this.g ? (this.b - this.r) / d + 2 : (this.r - this.g) / d + 4;
        h /= 6;
      }
      t.h = h; t.s = s; t.l = l; return t;
    }
    setHSL(h, s, l) {
      const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
      const f = (tt) => { tt = (tt + 1) % 1; return tt < 1 / 6 ? p + (q - p) * 6 * tt : tt < 0.5 ? q : tt < 2 / 3 ? p + (q - p) * 6 * (2 / 3 - tt) : p; };
      this.r = s === 0 ? l : f(h + 1 / 3); this.g = s === 0 ? l : f(h); this.b = s === 0 ? l : f(h - 1 / 3);
      return this;
    }
  }
  class Mat {
    constructor(c) { this.color = new Color(c); this.emissive = new Color(0); this.specular = new Color(0); this.shininess = 30; this.disposed = false; }
    clone() { const m = new Mat(); m.color.copy(this.color); return m; }
    dispose() { this.disposed = true; }
  }
  return { Mat };
}

test('shine-fx: part materials are cloned lighter with a sheen, then restored exactly; decor and other animals are untouched', async () => {
  const { Mat } = stubWorld();
  const SA = loadGame(['game/sa.js', 'game/shine.js', 'game/render/instances.js', 'game/render/shine-fx.js']);
  const shared = new Mat(0x8a6a4a), eye = new Mat(0x111111), other = new Mat(0x8a6a4a);
  const mesh = (part, material, extra = {}) => ({ isMesh: true, material, userData: { part, ...extra } });
  const body = mesh('cuerpo', shared), ears = mesh('orejas', shared), pick = mesh('cuerpo', shared, { pick: true });
  const decor = mesh('cuerpo', eye, { decor: true }), spot = { isMesh: true, material: eye, userData: { spot: true } };
  const inst = { isMesh: true, isInstancedMesh: true, material: eye, userData: { part: 'cuerpo' } };
  const spotMat = new Mat(0x553322);
  const marks = { isMesh: true, isInstancedMesh: true, material: spotMat, userData: { decor: true, markings: 'spots' } };
  const rabbit = { name: 'conejo#1', userData: { animalId: 'conejo' }, children: [body, ears, pick, decor, spot, inst, marks], parent: {} };
  const rabbit2 = { name: 'conejo#2', userData: { animalId: 'conejo' }, children: [mesh('cuerpo', shared)], parent: {} };
  const duck = { name: 'pato#1', userData: { animalId: 'pato' }, children: [mesh('cuerpo', other)], parent: {} };
  const animals = { children: [rabbit, duck], getObjectByName: () => null };
  SA.render.instances.reset();
  const fx = SA.render.createShineFx({}, { animals });
  const before = shared.color.getHSL({});

  fx.update(0.016);                                 // nobody shiny: nothing changes
  assert.equal(body.material, shared);
  SA.shine.start('conejo');
  fx.update(0.016);
  assert.deepEqual(fx.active(), ['conejo']);
  assert.notEqual(body.material, shared, 'the shiny animal has its own clone');
  assert.equal(body.material, body.userData.baseMaterial, 'the pick glow restores from the shiny clone, not the shared material');
  assert.notEqual(ears.material, shared);
  const after = body.material.color.getHSL({});
  assert.ok(after.l > before.l + 0.03, 'lighter');
  assert.ok(after.s > before.s, 'more saturated');
  assert.ok(Math.abs(after.h - before.h) < 1e-6, 'same hue: never a different animal');
  assert.ok(body.material.emissive.r > 0 && body.material.specular.r > 0, 'a soft sheen');
  assert.equal(pick.material, shared, 'pick volumes are untouched');
  assert.equal(decor.material, eye); assert.equal(spot.material, eye); assert.equal(inst.material, eye);
  assert.equal(duck.children[0].material, other, 'other animals are untouched');
  assert.deepEqual(shared.color.getHSL({}), before, 'the shared material itself is never edited');
  assert.notEqual(marks.material, spotMat, 'markings get their own clone');
  const spotBefore = spotMat.color.getHSL({}), spotAfter = marks.material.color.getHSL({});
  assert.ok(spotAfter.l > spotBefore.l + 0.03 && Math.abs(spotAfter.h - spotBefore.h) < 1e-6, 'markings brighten like the body, same hue');
  assert.ok(marks.material.emissive.r > 0, 'and share its sheen');
  assert.deepEqual(spotMat.color.getHSL({}), spotBefore, 'the shared marking material is never edited');

  SA.shine.tick(SA.shine.DURATION - SA.shine.FADE / 2 - 0.016);   // halfway through the fade: the look is softer
  fx.update(0);
  const mid = body.material.color.getHSL({});
  assert.ok(mid.l < after.l && mid.l > before.l, 'easing out');

  const clone = body.material;
  SA.shine.tick(SA.shine.FADE);
  fx.update(0.016);
  assert.deepEqual(fx.active(), []);
  assert.equal(body.material, shared, 'restored exactly');
  assert.equal(ears.material, shared);
  assert.equal(body.userData.baseMaterial, shared);
  assert.equal(clone.disposed, true);
  assert.equal(shared.emissive.r, 0);
  assert.equal(marks.material, spotMat, 'marking colours restored exactly');
  assert.equal(spotMat.emissive.r, 0);
});

test('shine-fx: a shine for an animal that is not on screen waits quietly; a removed animal is released', () => {
  const { Mat } = stubWorld();
  const SA = loadGame(['game/sa.js', 'game/shine.js', 'game/render/instances.js', 'game/render/shine-fx.js']);
  const m = new Mat(0xffffff);
  const g = { name: 'pato#1', userData: { animalId: 'pato' }, children: [{ isMesh: true, material: m, userData: { part: 'cuerpo' } }], parent: {} };
  const animals = { children: [], getObjectByName: () => null };
  const fx = SA.render.createShineFx({}, { animals });
  SA.shine.start('pato');
  fx.update(0.1);
  assert.deepEqual(fx.active(), []);
  animals.children.push(g);
  fx.update(0.1);
  assert.deepEqual(fx.active(), ['pato']);
  assert.ok(g.children[0].material.color.r <= 1 && g.children[0].material.color.g <= 1, 'white stays valid');
  g.parent = null; animals.children.length = 0;     // the animal was removed from the world
  fx.update(0.1);
  assert.deepEqual(fx.active(), []);
  assert.equal(g.children[0].material, m);
});
