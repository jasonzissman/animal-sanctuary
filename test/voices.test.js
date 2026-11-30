import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { loadGame } from './helpers/vm.js';
import {
  clipName, parseVoices, pickVoice, renderClipsJs, loadManifest, generate, CLIPS_FILE, isCoreKey, MANIFEST_FILES, CENSUS_KEYS, NIGHT_KEYS,
  CENSUS_TICK_KEYS, AVATAR_KEYS, SIZE_BUDGET, renderClip
} from '../scripts/voices.js';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const VOICE_LIST = [
  'Alice               it_IT    # Salve, mi chiamo Alice.',
  'Eddy (Spanish (Mexico))  es_MX    # Hola, me llamo Eddy.',
  'Mónica              es_ES    # Hola, me llamo Mónica.',
  'Paulina             es_MX    # Hola, me llamo Paulina.',
  'Samantha            en_US    # Hello, my name is Samantha.'
].join('\n');

/** The clip path voice-clips.js lists for `key` (its own file or one shared with keys that say the same words, AS-0646), or null. */
const clipOf = (clipsJs, key) => clipsJs.match(new RegExp('"' + key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '": "(assets/voice/[^"]+\\.m4a)"'))?.[1] ?? null;

/** Fake `say`/`afconvert`: records calls and writes the output file like the real tools. */
function fakeExec({ voices = VOICE_LIST, failAac = false } = {}) {
  const calls = [];
  const exec = (cmd, args) => {
    calls.push([cmd, ...args]);
    if (cmd === 'say' && args[0] === '-v' && args[1] === '?') return voices;
    if (cmd === 'say') {
      if (failAac && args.includes('--data-format=aac')) throw new Error('unsupported format');
      fs.writeFileSync(args[args.indexOf('-o') + 1], 'AUDIO:' + args[args.length - 1]);
      return '';
    }
    if (cmd === 'afconvert') { fs.writeFileSync(args[args.length - 1], 'AAC'); return ''; }
    throw new Error('unexpected command ' + cmd);
  };
  return { exec, calls };
}

/** A temp project root with just the files the generator reads. */
function tempRoot() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sa-voices-test-'));
  for (const f of MANIFEST_FILES) {
    fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true });
    fs.copyFileSync(path.join(ROOT, f), path.join(root, f));
  }
  return root;
}

test('clipName makes ascii, collision-free file names', () => {
  assert.equal(clipName('part:orejas'), 'part-orejas');
  assert.equal(clipName('size:pequeño'), 'size-pequeno');
  assert.equal(clipName('movement:camina lento'), 'movement-camina_lento');
  const names = loadManifest(ROOT).map((e) => clipName(e.key));
  assert.equal(new Set(names).size, names.length);
  assert.ok(names.every((n) => /^[A-Za-z0-9_-]+$/.test(n)));
});

test('parseVoices / pickVoice prefer Paulina, then Mónica, then any Spanish voice', () => {
  const voices = parseVoices(VOICE_LIST);
  assert.equal(voices.length, 5);
  assert.deepEqual(voices[1], { name: 'Eddy (Spanish (Mexico))', locale: 'es_MX' });
  assert.equal(pickVoice(voices), 'Paulina');
  assert.equal(pickVoice(voices.filter((v) => v.name !== 'Paulina')), 'Mónica');
  assert.equal(pickVoice(voices.filter((v) => !['Paulina', 'Mónica'].includes(v.name))), 'Eddy (Spanish (Mexico))');
  assert.equal(pickVoice(voices.filter((v) => v.locale === 'es_ES' && v.name !== 'Mónica')), null);
  assert.equal(pickVoice(parseVoices('Monica   es_ES  # hi')), 'Monica');
});

test('generate renders every manifest entry with say and writes voice-clips.js', () => {
  const root = tempRoot();
  const { exec, calls } = fakeExec();
  const r = generate({ root, exec });
  const manifest = loadManifest(root);
  assert.equal(r.voice, 'Paulina');
  assert.equal(r.rendered, manifest.length);
  assert.equal(r.failed.length, 0);
  const sayCalls = calls.filter((c) => c[0] === 'say' && c[1] === '-v' && c[2] === 'Paulina');
  assert.equal(sayCalls.length, manifest.length);
  assert.ok(sayCalls.every((c) => c.includes('--data-format=aac')));
  const rana = sayCalls.find((c) => c[c.length - 1] === 'la rana');
  assert.ok(rana, 'speaks the Spanish text of the entry');
  assert.ok(fs.existsSync(path.join(root, 'assets/voice/animal-rana.m4a')));
  assert.ok(!fs.readdirSync(path.join(root, 'assets/voice')).some((f) => f.includes('.part')));

  // The generated file maps keys to paths and, when run in a game context, sets entry.clip.
  const js = fs.readFileSync(path.join(root, CLIPS_FILE), 'utf8');
  assert.equal(Object.keys(r.clips).length, manifest.length);
  assert.match(js, /"animal:rana": "assets\/voice\/animal-rana\.m4a"/);
  const SA = loadGame(['game/sa.js', 'game/data-registry.js', 'game/data/vocab.js']);
  const ctx = { SA, window: null, console };
  ctx.window = ctx;
  vm.runInNewContext(js, ctx);
  assert.equal(SA.vocab.get('animal:rana').clip, 'assets/voice/animal-rana.m4a');
  assert.equal(SA.vocab.get('size:pequeño').clip, 'assets/voice/size-pequeno.m4a');
});

test('generate is idempotent: skips existing clips unless --force', () => {
  const root = tempRoot();
  generate({ root, exec: fakeExec().exec });
  const first = fs.readFileSync(path.join(root, CLIPS_FILE), 'utf8');

  const again = fakeExec();
  const r = generate({ root, exec: again.exec });
  assert.equal(r.rendered, 0);
  assert.equal(r.skipped, loadManifest(root).length);
  assert.deepEqual(again.calls, [], 'no say/afconvert calls at all when nothing is missing');
  assert.equal(fs.readFileSync(path.join(root, CLIPS_FILE), 'utf8'), first);

  fs.rmSync(path.join(root, 'assets/voice/animal-rana.m4a'));
  const partial = fakeExec();
  const r2 = generate({ root, exec: partial.exec });
  assert.equal(r2.rendered, 1);
  assert.equal(partial.calls.filter((c) => c[0] === 'say' && c[1] === '-v' && c[2] !== '?').length, 1);

  const forced = fakeExec();
  const r3 = generate({ root, exec: forced.exec, force: true });
  assert.equal(r3.rendered, loadManifest(root).length);
  assert.equal(fs.readFileSync(path.join(root, CLIPS_FILE), 'utf8'), first);
});

test('every feed vocab key (number:un/una, phrase:y, foodsg:*, foodpl:*) is in the core voice key list', () => {
  const keys = loadManifest(ROOT).map((e) => e.key);
  const feed = keys.filter((k) => /^(foodsg|foodpl):/.test(k));
  assert.ok(feed.includes('foodsg:fresa') && feed.includes('foodpl:fresa'), 'food keys come from game/data/foods.js (fresa only)');
  const wanted = ['number:un', 'number:una', 'phrase:y', ...feed];
  const planned = generate({ root: ROOT, exec: () => { throw new Error('must not run'); }, listOnly: true, core: true });
  for (const k of wanted) {
    assert.ok(keys.includes(k), k + ' is in the manifest');
    assert.ok(isCoreKey(k), k + ' is a core key');
    assert.ok(planned.clips[k], k + ' is planned');
  }
  assert.ok(isCoreKey('number:3'), 'counts are spoken by clues, care asks and the census (AS-0646)');
});

test('day/night greeting keys are in the manifest, core and planned (AS-0370)', () => {
  const six = ['phrase:buenasnoches', 'phrase:buenosdias', 'thing:noche', 'thing:luna', 'thing:estrellas', 'thing:sol'];
  const keys = loadManifest(ROOT).map((e) => e.key);
  const never = () => { throw new Error('must not run'); };
  const planned = generate({ root: ROOT, exec: never, listOnly: true, core: true });
  const full = generate({ root: ROOT, exec: never, listOnly: true });
  for (const k of six) {
    assert.ok(NIGHT_KEYS.includes(k), k + ' is listed in NIGHT_KEYS');
    assert.ok(keys.includes(k), k + ' is in the manifest');
    assert.ok(isCoreKey(k), k + ' is a core key');
    assert.equal(planned.clips[k], 'assets/voice/' + clipName(k) + '.m4a', k + ' is planned in --core');
    assert.ok(full.clips[k], k + ' is planned in a full run');
  }
  assert.ok(isCoreKey('thing:huevo'), 'every thing: key is spoken by a mission step (AS-0646)');
});

test('item:, found: and phrase:yapuedevolar keys are in the manifest, core and planned', () => {
  const keys = loadManifest(ROOT).map((e) => e.key);
  assert.ok(MANIFEST_FILES.includes('game/data/items.js') && MANIFEST_FILES.includes('game/data/pickups.js'));
  assert.ok(isCoreKey('item:cepillo') && isCoreKey('found:fresa') && isCoreKey('phrase:yapuedevolar'));
  const items = keys.filter((k) => k.startsWith('item:'));
  const finds = keys.filter((k) => k.startsWith('found:'));
  assert.ok(items.includes('item:cepillo') && items.includes('item:pinzas') && items.includes('item:camara'));
  assert.ok(finds.includes('found:fresa'));
  assert.ok(keys.includes('phrase:yapuedevolar'));
  const planned = generate({ root: ROOT, exec: () => { throw new Error('must not run'); }, listOnly: true, core: true });
  for (const k of [...items, ...finds, 'phrase:yapuedevolar']) assert.ok(planned.clips[k], k + ' is planned in --core');
});

test('avatar option vocab keys are in the manifest, the generator key list, and --core', () => {
  assert.ok(MANIFEST_FILES.includes('game/data/avatar-options.js'));
  const manifest = loadManifest(ROOT);
  const keys = manifest.map((e) => e.key);
  assert.equal(new Set(keys).size, keys.length, 'no duplicate keys');
  // Independent load: every vocab key the avatar data file registers is in the manifest.
  const SA = loadGame(['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js',
    'game/data/vocab.js', 'game/data/props.js', 'game/data/clues.js', 'game/data/avatar-options.js']);
  const avatarKeys = SA.data.all('vocab').map((v) => v.key).filter((k) => k.startsWith('avatar:'));
  assert.ok(avatarKeys.length >= 40);
  for (const k of avatarKeys) assert.ok(keys.includes(k), k + ' is in the voice manifest');
  for (const k of ['avatar:boy', 'avatar:camisa', 'avatar:pelo', 'avatar:ropaarriba']) assert.ok(keys.includes(k), k);
  // Every colour adjective form the customizer speaks is a manifest key and core.
  const adjs = SA.data.all('avatar').flatMap((c) => c.options).flatMap((o) => o.forms || []).map((w) => 'adj:' + w);
  assert.ok(adjs.length > 0);
  for (const k of adjs) assert.ok(keys.includes(k) && isCoreKey(k), k + ' is core');
  const planned = generate({ root: ROOT, exec: () => { throw new Error('must not run'); }, listOnly: true, core: true });
  for (const k of avatarKeys) assert.ok(planned.clips[k], k + ' is planned in --core');
});

test('every avatar style phrase (pelo largo, una coleta, trenzas, falda, unas gafas...) is a planned core clip', () => {
  const SA = loadGame(['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js',
    'game/data/vocab.js', 'game/data/props.js', 'game/data/clues.js', 'game/data/avatar-options.js']);
  const wanted = new Map();   // vocab key -> Spanish phrase, for every option phrase, style noun and category label
  for (const c of SA.data.all('avatar')) {
    wanted.set(c.label.key, c.label.es);
    for (const o of c.options) {
      wanted.set(o.key, o.es);
      if (o.noun) wanted.set(o.noun.key, o.noun.es);
    }
  }
  for (const [k, es] of [['avatar:long', 'pelo largo'], ['avatar:curly', 'pelo rizado'], ['avatar:ponytail', 'una coleta'],
    ['avatar:braids', 'trenzas'], ['avatar:skirt', 'falda'], ['avatar:gafas', 'unas gafas']]) assert.equal(wanted.get(k), es, k);
  const noRun = () => { throw new Error('must not run'); };
  const core = generate({ root: ROOT, exec: noRun, listOnly: true, core: true });
  const full = generate({ root: ROOT, exec: noRun, listOnly: true });
  for (const [k, es] of wanted) {
    assert.ok(isCoreKey(k), k + ' is a core key');
    assert.ok(core.clips[k], k + ' (' + es + ') is planned in --core');
    assert.ok(full.clips[k], k + ' (' + es + ') is planned in the full run');
  }
});

test('manifest includes vocab keys from props.js, clues.js and clue-levels.js, without duplicates', () => {
  const manifest = loadManifest(ROOT);
  const keys = manifest.map((e) => e.key);
  assert.equal(new Set(keys).size, keys.length, 'no duplicate keys');
  const es = (k) => (manifest.find((e) => e.key === k) || {}).es;
  assert.equal(es('prop:arbol'), 'el árbol');
  assert.equal(es('prop:flores'), 'las flores');
  assert.equal(es('adj:largas'), 'largas');
  assert.equal(es('adj:cortos'), 'cortos');
  assert.equal(es('phrase:buscaanimalcon'), 'Busca el animal con');
  assert.equal(es('phrase:viveen'), 'vive en');
  assert.equal(es('phrase:tocaanimalcon'), 'Toca el animal con');
  // Independent load of the same data files: every prop:/adj: key the game registers is in the manifest.
  const SA = loadGame(['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js',
    'game/data/animals.js', 'game/data/vocab.js', 'game/data/props.js', 'game/data/clues.js']);
  const gameKeys = SA.data.all('vocab').map((v) => v.key).filter((k) => /^(prop|adj):/.test(k));
  assert.ok(gameKeys.length >= 5);
  for (const k of gameKeys) assert.ok(keys.includes(k), k + ' is in the voice manifest');
  assert.ok(isCoreKey('prop:arbol') && isCoreKey('adj:largas'), 'prop: and adj: keys are spoken at run time (AS-0646)');
});

test('generate falls back to aiff + afconvert when say cannot write AAC', () => {
  const root = tempRoot();
  const { exec, calls } = fakeExec({ failAac: true });
  const r = generate({ root, exec, core: true });
  assert.equal(r.failed.length, 0);
  assert.ok(calls.some((c) => c[0] === 'afconvert' && c.includes('m4af') && c.includes('aac')));
  assert.ok(fs.existsSync(path.join(root, 'assets/voice/part-cola.m4a')));
  assert.ok(!fs.readdirSync(os.tmpdir()).some((f) => f.startsWith('sa-voices-') && fs.existsSync(path.join(os.tmpdir(), f, 'part-cola.aiff'))));
});

test('generate --core only renders core groups; --voice and listOnly work', () => {
  const root = tempRoot();
  const { exec, calls } = fakeExec();
  const r = generate({ root, exec, core: true, voice: 'Mónica' });
  assert.equal(r.voice, 'Mónica');
  assert.ok(Object.keys(r.clips).length > 10);
  assert.ok(Object.keys(r.clips).every(isCoreKey));
  assert.ok(!calls.some((c) => c[1] === '?'), 'explicit voice skips the voice lookup');

  const planned = generate({ root: tempRoot(), exec: () => { throw new Error('must not run'); }, listOnly: true });
  assert.equal(Object.keys(planned.clips).length, loadManifest(root).length);
});

test('generate --core prunes non-core clips left by a full run', () => {
  const root = tempRoot();
  const { exec } = fakeExec();
  const full = generate({ root, exec });
  const nonCore = Object.keys(full.clips).filter((k) => !isCoreKey(k));
  assert.ok(nonCore.length > 0);
  const r = generate({ root, exec, core: true });
  assert.equal(r.rendered, 0);
  assert.ok(Object.keys(r.clips).every(isCoreKey));
  for (const k of nonCore) assert.ok(!fs.existsSync(path.join(root, full.clips[k])), k + ' pruned');
});

test('generate reports failed clips, and errors without a Spanish voice', () => {
  const root = tempRoot();
  const exec = (cmd, args) => {
    if (args[1] === '?') return VOICE_LIST;
    throw new Error('say crashed');
  };
  const r = generate({ root, exec, core: true });
  assert.equal(r.rendered, 0);
  assert.ok(r.failed.length > 10);
  assert.equal(Object.keys(r.clips).length, 0);
  assert.throws(() => generate({ root: tempRoot(), exec: () => 'Samantha en_US # hi' }), /no Spanish voice/);
});

test('renderClipsJs is deterministic and valid for an empty map', () => {
  assert.equal(renderClipsJs({}), renderClipsJs({}));
  assert.match(renderClipsJs({}), /applyClips\(\{\}\)/);
  assert.equal(fs.readFileSync(path.join(ROOT, CLIPS_FILE), 'utf8').startsWith('/* GENERATED by scripts/voices.js'), true);
});

test('committed voice-clips.js only names real vocab keys and existing clip files', () => {
  const SA = loadGame(['game/sa.js', 'game/data-registry.js', 'game/data/vocab.js']);
  let applied = null;
  const orig = SA.vocab.applyClips;
  SA.vocab.applyClips = (m) => { applied = m; return orig(m); };
  const ctx = { SA, console };
  ctx.window = ctx;
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, CLIPS_FILE), 'utf8'), ctx);
  // Only the vocab keys known at this point (vocab.js alone) are checked here; the full-order test below
  // covers item:* / found:* and everything other registrars add.
  const known = new Set(loadManifest(ROOT).map((e) => e.key));
  for (const [key, p] of Object.entries(applied)) {
    assert.ok(known.has(key), key + ' is not a manifest key');
    assert.ok(fs.existsSync(path.join(ROOT, p)), p);
  }
});

/** Loads every game script in game/manifest.js order, except THREE, render/ and main.js (no DOM/THREE in node:vm). */
function loadInManifestOrder() {
  const m = {};
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'game/manifest.js'), 'utf8'), m);
  const files = m.SA_MANIFEST.scripts.filter((f) => !f.startsWith('game/vendor/') && !f.startsWith('game/render/') && f !== 'game/main.js');
  return { files, SA: loadGame(files) };
}

test('voice-clips.js loads after every vocab registrar so applyClips attaches every committed clip (AS-0630)', () => {
  const { files, SA } = loadInManifestOrder();
  assert.ok(files.indexOf('game/data/voice-clips.js') > files.indexOf('game/data/items.js'));
  assert.ok(files.indexOf('game/data/voice-clips.js') > files.indexOf('game/data/pickups.js'));
  const src = fs.readFileSync(path.join(ROOT, CLIPS_FILE), 'utf8');
  const committed = [...src.matchAll(/^\s+"([^"]+)": "([^"]+)"/gm)];
  assert.ok(committed.length >= 70);
  for (const [, key, file] of committed) {
    const entry = SA.vocab.get(key);
    assert.ok(entry, key + ' is not a registered vocab key');
    assert.equal(entry.clip, file, key + ' clip is attached');
  }
  assert.equal(SA.vocab.get('item:camara').clip, 'assets/voice/' + clipName('item:camara') + '.m4a');
  assert.equal(SA.vocab.get('found:fresa').clip, 'assets/voice/' + clipName('found:fresa') + '.m4a');
});

test('SA.vocab.applyClips sets clips, ignores unknown keys, and say() then plays the clip', () => {
  const spoken = [];
  const played = [];
  const SA = loadGame(
    ['game/sa.js', 'game/save.js', 'game/data-registry.js', 'game/data/vocab.js', 'game/audio.js', 'game/speech.js'],
    {
      Audio: class { constructor(p) { played.push(p); } play() { return Promise.resolve(); } },
      speechSynthesis: { getVoices: () => [], speak: (u) => spoken.push(u.text), cancel() {} },
      SpeechSynthesisUtterance: class { constructor(t) { this.text = t; } }
    }
  );
  assert.equal(SA.vocab.applyClips({ 'animal:rana': 'assets/voice/animal-rana.m4a', 'nope:x': 'a.m4a', 'animal:pato': 3 }), 1);
  assert.equal(SA.vocab.applyClips(null), 0);
  assert.equal(SA.audio.say('animal:rana'), 'clip');
  assert.deepEqual(played, ['assets/voice/animal-rana.m4a']);
  assert.equal(SA.audio.say('animal:pato'), 'speech');
  assert.deepEqual(spoken, ['el pato']);
});

test('a clip that fails to load falls back to speech; blocked autoplay does not', async () => {
  const spoken = [];
  const mk = (rejectWith) => loadGame(
    ['game/sa.js', 'game/save.js', 'game/data-registry.js', 'game/data/vocab.js', 'game/audio.js', 'game/speech.js'],
    {
      Audio: class { play() { return Promise.reject(rejectWith); } },
      speechSynthesis: { getVoices: () => [], speak: (u) => spoken.push(u.text), cancel() {} },
      SpeechSynthesisUtterance: class { constructor(t) { this.text = t; } }
    }
  );
  const SA = mk(Object.assign(new Error('missing'), { name: 'NotSupportedError' }));
  SA.vocab.applyClips({ 'animal:rana': 'assets/voice/animal-rana.m4a' });
  assert.equal(SA.audio.say('animal:rana'), 'clip');
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(spoken, ['la rana']);

  const SA2 = mk(Object.assign(new Error('blocked'), { name: 'NotAllowedError' }));
  SA2.vocab.applyClips({ 'animal:rana': 'x.m4a' });
  SA2.audio.say('animal:rana');
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(spoken, ['la rana']);
});

test('every census vocab key (AS-0340) is in the generator manifest, core and planned', () => {
  const keys = loadManifest(ROOT).map((e) => e.key);
  const wanted = ['phrase:animal', 'phrase:animales', 'phrase:que', ...CENSUS_KEYS];
  assert.equal(CENSUS_KEYS.length, 7 + 16);
  const planned = generate({ root: ROOT, exec: () => { throw new Error('must not run'); }, listOnly: true, core: true });
  for (const k of wanted) {
    assert.ok(keys.includes(k), k + ' is in the manifest');
    assert.ok(isCoreKey(k), k + ' is a core key');
    assert.ok(planned.clips[k], k + ' is planned in --core');
  }
  // Nothing census-shaped in vocab.js is missing from the list: plural movement verbs and diet adjective forms.
  const found = keys.filter((k) => /^movement:(saltan|nadan|vuelan|trepan|caminan lento|corren|reptan)$|^adj:(herb|carn|omn|insect)ívor/.test(k));
  assert.equal(found.length, CENSUS_KEYS.length);
  for (const k of found) assert.ok(CENSUS_KEYS.includes(k), k + ' is a census key');
});

test('Mission 10 race phrases (AS-0361) are in the generator manifest, core and planned (full and --core)', () => {
  const wanted = ['phrase:ya', 'phrase:rapido', 'phrase:lento', 'phrase:ganaste'];
  const keys = loadManifest(ROOT).map((e) => e.key);
  const exec = () => { throw new Error('must not run'); };
  const full = generate({ root: ROOT, exec, listOnly: true });
  const core = generate({ root: ROOT, exec, listOnly: true, core: true });
  for (const k of wanted) {
    assert.ok(keys.includes(k), k + ' is in the manifest');
    assert.ok(isCoreKey(k), k + ' is a core key');
    assert.equal(full.clips[k], 'assets/voice/' + clipName(k) + '.m4a');
    assert.ok(core.clips[k], k + ' is planned in --core');
  }
});

test('census tick keys (AS-0503): every color: key and each singular movement: key are core and planned, derived from data', () => {
  const keys = loadManifest(ROOT).map((e) => e.key);
  const SA = loadGame(['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js']);
  const moves = new Set();
  for (const a of SA.data.all('animals')) [a.traits.movement, ...(a.traits.alsoMoves || [])].forEach((m) => m && moves.add(m));
  assert.equal(moves.size, 7);
  const colors = keys.filter((k) => k.startsWith('color:'));
  assert.equal(colors.length, 10);
  const sizes = keys.filter((k) => k.startsWith('size:'));
  const diets = keys.filter((k) => k.startsWith('diet:'));
  assert.equal(sizes.length, 3);
  assert.equal(diets.length, 4);
  const wanted = [...colors, ...sizes, ...diets, ...[...moves].map((m) => 'movement:' + m)];
  const planned = generate({ root: ROOT, exec: () => { throw new Error('must not run'); }, listOnly: true, core: true });
  for (const k of wanted) {
    assert.ok(keys.includes(k), k + ' is in the manifest');
    assert.ok(isCoreKey(k), k + ' is a core key');
    assert.ok(planned.clips[k], k + ' is planned in --core');
  }
  assert.deepEqual([...CENSUS_TICK_KEYS].sort(), wanted.sort());
  // Existing core keys are unchanged (AS-0589: size: and diet: tick keys are now core too).
  for (const k of CENSUS_KEYS) assert.ok(isCoreKey(k));
});

test('the census tick keys add only a small slice of the clip size budget (AS-0503)', () => {
  const dir = path.join(ROOT, 'assets/voice');
  const sizes = fs.readdirSync(dir).filter((f) => f.endsWith('.m4a')).map((f) => fs.statSync(path.join(dir, f)).size);
  assert.ok(sizes.length > 0);
  const worstClip = Math.max(...sizes);
  assert.equal(CENSUS_TICK_KEYS.length, 24);
  assert.ok(CENSUS_TICK_KEYS.length * worstClip <= SIZE_BUDGET / 4, 'the 24 tick clips must stay under a quarter of SIZE_BUDGET');
});

test('every mission intro line and the scientist board lines are planned core clips (AS-0496)', () => {
  const SA = loadGame(['game/sa.js', 'game/data-registry.js', 'game/data/vocab.js', 'game/data/missions.js', 'game/missions-dialogue.js']);
  const planned = generate({ root: ROOT, exec: () => { throw new Error('must not run'); }, listOnly: true, core: true });
  const es = new Map(loadManifest(ROOT).map((e) => [e.key, e.es]));
  const texts = [...SA.data.all('missions').map((m) => m.intro.es), SA.missionsDialogue.VAMOS, SA.missionsDialogue.BRAVO, SA.missionsDialogue.NUEVA];
  assert.ok(texts.length >= 15);
  for (const t of texts) {
    const k = SA.vocab.keyForText(t);
    assert.ok(k && planned.clips[k], 'no planned clip for: ' + t);
    assert.equal(es.get(k), t);
  }
});

test('the planned core clip set fits SIZE_BUDGET at the committed per-clip size (AS-0588)', () => {
  assert.equal(SIZE_BUDGET, 3 * 1024 * 1024, 'the budget is not raised to make the check pass');
  const planned = generate({ root: ROOT, exec: () => { throw new Error('must not run'); }, listOnly: true, core: true });
  const keys = Object.keys(planned.clips);
  const es = new Map(loadManifest(ROOT).map((e) => [e.key, e.es]));
  const dir = path.join(ROOT, 'assets/voice');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.m4a'));
  assert.ok(files.length >= 30);
  const bufs = files.map((f) => fs.readFileSync(path.join(dir, f)));
  // Literal check: the committed clips fit, and so would every planned clip at the committed average size. (It used to
  // assume every clip as large as the largest one, but a few long avatar phrases such as "zapatillas blancas" are 2x the average.)
  const committed = bufs.reduce((s, b) => s + b.length, 0);
  assert.ok(committed <= SIZE_BUDGET, `committed clips ${committed} B > ${SIZE_BUDGET}`);
  const avgClip = committed / bufs.length;
  assert.ok(keys.length * avgClip <= SIZE_BUDGET, `${keys.length} clips x ${Math.round(avgClip)} B > ${SIZE_BUDGET}`);
  // Length-aware check: least-squares fit bytes = base + k * chars over the committed clips (a worst-case rate is set by
  // short words such as "gris"/"nada" at ~700 B/char, which would charge every planned key that rate), plus a margin.
  const byPath = new Map(Object.entries(planned.clips).map(([k, p]) => [p, k]));
  // A digit run is spoken as a number word ("Misión 7" -> "Misión siete", AS-0623), so count it as ~6 characters.
  const spoken = (t) => t.replace(/\d+/g, 'xxxxxx').length;
  const pts = files.map((f, i) => [spoken(es.get(byPath.get('assets/voice/' + f))), bufs[i].length]);
  assert.ok(pts.length >= 30);
  const n = pts.length;
  const mx = pts.reduce((s, [x]) => s + x, 0) / n;
  const my = pts.reduce((s, [, y]) => s + y, 0) / n;
  const k = pts.reduce((s, [x, y]) => s + (x - mx) * (y - my), 0) / pts.reduce((s, [x]) => s + (x - mx) ** 2, 0);
  const base = my - k * mx;
  const MARGIN = 1.1;
  const fit = `fit bytes = ${Math.round(base)} + ${k.toFixed(1)} * chars over ${n} clips, +${Math.round((MARGIN - 1) * 100)}% margin`;
  assert.ok(k > 0 && base > 0, 'the fit has a positive base and slope: ' + fit);
  // Committed clips count at their real size; only the clips still to render use the fitted estimate.
  const sizeOf = new Map(files.map((f, i) => ['assets/voice/' + f, bufs[i].length]));
  // Keys that say the same words share one clip file (AS-0646), so each planned path counts once.
  const uniq = [...new Map(keys.map((key) => [planned.clips[key], key])).values()];
  const total = MARGIN * uniq.reduce((s, key) => s + (sizeOf.get(planned.clips[key]) ?? base + k * spoken(es.get(key))), 0);
  assert.ok(total <= SIZE_BUDGET, `estimated core set ${Math.round(total)} B > ${SIZE_BUDGET} (${fit})`);
});

test('committed clips are planned core clips without free padding (AS-0588)', () => {
  const dir = path.join(ROOT, 'assets/voice');
  const planned = generate({ root: ROOT, exec: () => { throw new Error('must not run'); }, listOnly: true, core: true });
  const paths = new Set(Object.values(planned.clips));
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.m4a'))) {
    assert.ok(paths.has('assets/voice/' + f), f + ' is not a planned core clip');
    assert.equal(fs.readFileSync(path.join(dir, f)).indexOf('free', 0, 'latin1'), -1, f + ' still has a free padding box');
  }
});

test('renderClip strips the free padding box say leaves in the AAC file (AS-0588)', () => {
  const root = tempRoot();
  const box = (t, p) => { const b = Buffer.alloc(8 + p.length); b.writeUInt32BE(b.length, 0); b.write(t, 4, 'latin1'); p.copy(b, 8); return b; };
  const clip = Buffer.concat([box('ftyp', Buffer.alloc(8)), box('moov', box('trak', Buffer.alloc(4))), box('free', Buffer.alloc(500)), box('mdat', Buffer.from('xy'))]);
  const exec = (cmd, args) => { if (cmd === 'say') { fs.writeFileSync(args[args.indexOf('-o') + 1], clip); } return ''; };
  const dest = path.join(root, 'out.m4a');
  renderClip({ exec, voice: 'Paulina', text: 'hola', dest, tmpDir: root });
  assert.equal(fs.readFileSync(dest).length, clip.length - 508);
  assert.equal(fs.existsSync(dest + '.part.m4a'), false);
});

test('--only renders just the matching keys (exact or prefix*) and leaves others alone', () => {
  const root = tempRoot();
  const { exec } = fakeExec();
  const r = generate({ root, exec, only: ['phrase:mision-numero-*', 'phrase:empezar'] });
  assert.equal(r.rendered, 16);
  const want = [...Array.from({ length: 15 }, (_, i) => 'phrase:mision-numero-' + (i + 1)), 'phrase:empezar'];
  assert.deepEqual(Object.keys(r.clips).sort(), want.sort());
});

test('Misión N, Empezar, Otra vez and Próximamente phrase keys have committed clips that applyClips attaches (AS-0623)', () => {
  const keys = [...Array.from({ length: 15 }, (_, i) => 'phrase:mision-numero-' + (i + 1)), 'phrase:empezar', 'phrase:otra-vez-mision', 'phrase:proximamente'];
  const SA = loadGame(['game/sa.js', 'game/data-registry.js', 'game/data/vocab.js', 'game/data/voice-clips.js']);
  for (const k of keys) {
    assert.ok(isCoreKey(k), k + ' is core');
    const file = 'assets/voice/' + clipName(k) + '.m4a';
    assert.ok(fs.existsSync(path.join(ROOT, file)), file + ' exists');
    const entry = SA.data.all('vocab').find((v) => v.key === k);
    assert.equal(entry.clip, file, k + ' has entry.clip');
  }
});

test('every avatar, census and night vocab key has a committed clip (AS-0631)', () => {
  const clips = fs.readFileSync(path.join(ROOT, CLIPS_FILE), 'utf8');
  const manifest = new Set(loadManifest(ROOT).map((e) => e.key));
  const groups = {
    avatar: [...[...manifest].filter((k) => k.startsWith('avatar:')), ...AVATAR_KEYS],
    census: [...CENSUS_KEYS, ...CENSUS_TICK_KEYS],
    night: NIGHT_KEYS
  };
  for (const [group, keys] of Object.entries(groups)) {
    assert.ok(keys.length >= 7, group + ' has keys');
    for (const k of keys) {
      assert.ok(manifest.has(k), k + ' is a manifest key');
      assert.ok(clipOf(clips, k), group + ': ' + k + ' is listed in voice-clips.js');
      assert.ok(fs.existsSync(path.join(ROOT, clipOf(clips, k) ?? 'missing')), group + ': ' + k + ' file');
    }
  }
});

test('every item: and found: vocab key has a committed clip (AS-0630)', () => {
  const clips = fs.readFileSync(path.join(ROOT, CLIPS_FILE), 'utf8');
  const keys = loadManifest(ROOT).map((e) => e.key).filter((k) => /^(item|found):/.test(k));
  assert.ok(keys.length >= 18);
  for (const k of keys) {
    assert.ok(clipOf(clips, k), k);
    assert.ok(fs.existsSync(path.join(ROOT, clipOf(clips, k) ?? 'missing')), k + ' file');
  }
});

test('every animal:, part:, number: and foodsg:/foodpl: core vocab key has a committed clip (AS-0633)', () => {
  const clips = fs.readFileSync(path.join(ROOT, CLIPS_FILE), 'utf8');
  const keys = loadManifest(ROOT).map((e) => e.key).filter((k) => /^(animal|part|foodsg|foodpl):/.test(k) || /^number:una?$/.test(k));
  assert.ok(keys.length >= 40);
  for (const k of keys) {
    assert.ok(isCoreKey(k), k + ' is core');
    assert.ok(clipOf(clips, k), k);
    assert.ok(fs.existsSync(path.join(ROOT, clipOf(clips, k) ?? 'missing')), k + ' file');
  }
});

test('every phrase:paso- core vocab key has a committed clip (AS-0634)', () => {
  const clips = fs.readFileSync(path.join(ROOT, CLIPS_FILE), 'utf8');
  const keys = loadManifest(ROOT).map((e) => e.key).filter((k) => k.startsWith('phrase:paso-'));
  assert.ok(keys.length >= 40);
  for (const k of keys) {
    assert.ok(isCoreKey(k), k + ' is core');
    assert.ok(clipOf(clips, k), k);
    assert.ok(fs.existsSync(path.join(ROOT, clipOf(clips, k) ?? 'missing')), k + ' file');
  }
});
