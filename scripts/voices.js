#!/usr/bin/env node
// Voice clip generator (developer tool, macOS only, zero dependencies). Renders every vocab manifest entry
// (game/data/vocab.js) with the macOS `say` command to assets/voice/<file>.m4a and writes the clip paths into
// the generated game/data/voice-clips.js, which SA.vocab.applyClips() turns into entry.clip so SA.audio.say plays
// the clip (keys without a clip keep falling back to speechSynthesis).
//   node scripts/voices.js [--engine say|piper --piper <exe> --model <.onnx> [--length-scale 1.1] [--sentence-silence 0.15]] [--force] [--core] [--voice Paulina] [--allow-mixed] [--list [--missing]] [--only key,key,...]
//   --list --missing  print each planned key (with its clip path) that has no clip file on disk, then a count; renders nothing
//   --force  re-render clips that already exist      --core  only parts, animals, biomes, phrases, foods, items and finds (plus a few
//            single keys: number:un/una and the census plural verbs, diet adjectives, colours and singular movement verbs)
//   --voice  use this voice instead of auto-picking  --list  print the planned clips and exit
//   --allow-mixed  let `--engine say` add/overwrite clips in a set voice-clips.js says piper made (mixes two voices; off by default)
//   --only   render just these vocab keys (comma-separated; a trailing * matches a prefix, e.g. phrase:mision-numero-*)
//   --engine piper  render with Piper (local neural TTS) + afconvert instead of `say` (docs/VOICES.md has the one-time steps);
//            needs --piper and --model; clip names and the voice-clips.js format are identical, so nothing else changes
// Voice preference: Paulina (es-MX), then Mónica (es-ES), then any other es_* voice.
// Clips are written as AAC with `say --data-format=aac`; if that fails, as AIFF converted with `afconvert`.
// Idempotent: existing clips are skipped, and game/data/voice-clips.js lists every clip present on disk.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { stripFree } from './voice-trim.js';
import { checkPiper, piperLabel, renderPiper } from './voice-piper.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const CLIP_DIR = 'assets/voice';
export const CLIPS_FILE = 'game/data/voice-clips.js';
// Every vocab group the game speaks (AS-0646). Besides the groups say() names literally, the runtime builds keys in these
// families: adj: agreement forms (clues, census, avatar), number: counts, thing: mission nouns, prop: habitat props and
// food: care foods. The shipped manifest has no group the game never speaks, so --core plans every key; the size budget
// below is met by the trimmed clips, not by leaving a spoken key to the speechSynthesis fallback.
export const CORE_GROUPS = ['part', 'partbare', 'animal', 'animalbare', 'biome', 'phrase', 'foodsg', 'foodpl', 'food', 'item', 'found', 'avatar',
  'thing', 'number', 'adj', 'prop', 'size', 'color', 'movement', 'diet'];
// Single keys of otherwise non-core groups that feed prompts speak ("una zanahoria"); other numbers stay full-run only.
// Census keys (AS-0340/0343): the plural movement verbs and the four agreeing forms of each diet adjective are spoken
// in the census mission list ("dos que nadan"); phrase:animal/animales/que are already core through the phrase group.
export const CENSUS_KEYS = [
  ...['saltan', 'nadan', 'vuelan', 'trepan', 'caminan lento', 'corren', 'reptan'].map((v) => 'movement:' + v),
  ...['herbívor', 'carnívor', 'omnívor', 'insectívor'].flatMap((s) => ['o', 'os', 'a', 'as'].map((e) => 'adj:' + s + e))
];
// Census tick keys (AS-0503): when a photo ticks a census entry, mission-census speaks `trait:value` ('color:gris',
// 'movement:nada'). Derived from game/data so new colours or animal movements are picked up automatically: every
// color:, size: and diet: key in vocab.js (AS-0589), and the singular form of each movement an animal has (traits.movement and alsoMoves).
export function censusTickKeys(root = ROOT) {
  const ctx = vm.createContext({ console });
  ctx.window = ctx;
  for (const f of ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js', 'game/data/animals.js', 'game/data/vocab.js']) {
    vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
  }
  const data = ctx.window.SA.data;
  const moves = new Set();
  for (const a of data.all('animals')) {
    const t = a.traits || {};
    if (t.movement) moves.add(t.movement);
    for (const m of t.alsoMoves || []) moves.add(m);
  }
  const colors = data.all('vocab').map((v) => v.key).filter((k) => /^(color|size|diet):/.test(k));
  return [...colors, ...[...moves].sort().map((m) => 'movement:' + m)];
}
export const CENSUS_TICK_KEYS = censusTickKeys();
// Day/night keys (AS-0370): the greeting main.js speaks on load (phrase:buenasnoches/buenosdias, then thing:luna|sol and
// thing:estrellas), the bed's thing:noche/thing:sol, and thing:cielo from Mission 12's sky say-map. The phrase: ones are
// already core through the phrase group; the thing: ones must be listed because the thing group is full-run only.
export const NIGHT_KEYS = ['phrase:buenasnoches', 'phrase:buenosdias', ...['noche', 'luna', 'estrellas', 'sol', 'cielo'].map((t) => 'thing:' + t)];
// Avatar keys (AS-0430/0433): the avatar: group (options, nouns, category labels) is core; the colour adjectives the
// customizer speaks beside those nouns ("camisa roja", "pelo marrón") live in the adj group, so their forms are listed.
export const AVATAR_KEYS = [
  ...['roj', 'amarill', 'blanc', 'negr', 'rubi', 'pelirroj'].flatMap((s) => ['o', 'os', 'a', 'as'].map((e) => 'adj:' + s + e)),
  ...['azul', 'verde', 'rosa', 'naranja', 'gris'].flatMap((w) => ['adj:' + w, 'adj:' + w + (/[ae]$/.test(w) ? 's' : 'es')]),
  'adj:marrón', 'adj:marrones'
];
// Keys in a spoken group that the game provably never says (a test checks that no game/ source names them), so they stay out of the
// plan: the puppy is only ever called "mojado" then "seco" (mission-log), never the other wet/dry forms, and counts start at 1.
export const UNSPOKEN_KEYS = ['number:0', ...['mojada', 'mojados', 'mojadas', 'seca', 'secos', 'secas'].map((w) => 'adj:' + w)];
export const CORE_KEYS = ['number:un', 'number:una', ...CENSUS_KEYS, ...CENSUS_TICK_KEYS, ...NIGHT_KEYS, ...AVATAR_KEYS];
/** True when a vocab key belongs in the core (classroom) clip set. */
export const isCoreKey = (key) => !UNSPOKEN_KEYS.includes(key) && (CORE_GROUPS.includes(key.split(':')[0]) || CORE_KEYS.includes(key));
// Unchanged (AS-0588): the core set fits it by trimming padding from each clip (scripts/voice-trim.js), not by raising it.
export const SIZE_BUDGET = 3 * 1024 * 1024;
const PREFERRED = ['paulina', 'monica'];

// foods.js registers the foodsg:/foodpl: keys; it needs animals (diets), which need parts and biomes.
// props.js registers prop:*, clues.js the adj:* and phrase:buscaanimal* keys, clue-levels.js the multi-trait phrases
// (it needs the clueTemplates kind from clues.js). Keys already in vocab.js are skipped by those files, so no duplicates.
// items.js registers item:* (tools, food, habitat items; needs props/foods), pickups.js the found:* exclamations (it
// validates biomes through SA.map, so game/map.js loads first; it is pure and standalone).
export const MANIFEST_FILES = ['game/sa.js', 'game/data-registry.js', 'game/data/parts.js', 'game/data/biomes.js',
  'game/data/animals.js', 'game/data/vocab.js', 'game/data/foods.js', 'game/data/props.js', 'game/data/clues.js',
  'game/data/clue-levels.js', 'game/data/items.js', 'game/map.js', 'game/data/pickups.js',
  'game/data/avatar-options.js'];

/** Loads the vocab manifest in a vm context: [{ key, es }]. */
export function loadManifest(root = ROOT) {
  const ctx = vm.createContext({ console });
  ctx.window = ctx;
  for (const f of MANIFEST_FILES) {
    vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
  }
  return ctx.window.SA.data.all('vocab').map((v) => ({ key: v.key, es: v.es }));
}

/** ASCII-safe, collision-free file base name for a vocab key: 'size:pequeño' -> 'size-pequeno'. */
export function clipName(key) {
  return key.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/:/g, '-').replace(/[^A-Za-z0-9_-]+/g, '_');
}

/** Parses `say -v '?'` output into [{ name, locale }]. */
export function parseVoices(text) {
  const out = [];
  for (const line of String(text).split('\n')) {
    const m = /^(.+?)\s{2,}([a-z]{2}[_-][A-Za-z]{2})\b/.exec(line);
    if (m) out.push({ name: m[1].trim(), locale: m[2].replace('-', '_') });
  }
  return out;
}

const plain = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Best Spanish voice name: Paulina, then Mónica, then any es_* voice (es_MX first); null when none. */
export function pickVoice(voices) {
  const es = voices.filter((v) => v.locale.startsWith('es_'));
  for (const want of PREFERRED) {
    const hit = es.find((v) => plain(v.name) === want);
    if (hit) return hit.name;
  }
  const other = es.find((v) => v.locale === 'es_MX') || es[0];
  return other ? other.name : null;
}

/** Engine label in the generated voice-clips.js header ('piper es_MX-claude-high', 'macOS `say`'); null when absent. */
export function clipsEngine(root = ROOT) {
  try {
    const m = /^\/\* GENERATED by scripts\/voices\.js \(([^)]*)\)/.exec(fs.readFileSync(path.join(root, CLIPS_FILE), 'utf8'));
    return m ? m[1] : null;
  } catch { return null; }
}

/** Contents of game/data/voice-clips.js for a { key: path } map (deterministic). */
export function renderClipsJs(map, engine = 'macOS `say`') {
  const lines = Object.keys(map).map((k) => `    ${JSON.stringify(k)}: ${JSON.stringify(map[k])}`);
  return [
    `/* GENERATED by scripts/voices.js (${engine}). Do not edit by hand: run \`node scripts/voices.js\`.`,
    ' * Maps vocab keys to voice clips under assets/voice/. Loaded after every vocab registrar (just before main.js); keys without a clip',
    ' * (or clips that fail to play) fall back to speechSynthesis in SA.audio.say. */',
    '(function (root) {',
    "  'use strict';",
    '  if (root.SA && root.SA.vocab && root.SA.vocab.applyClips) {',
    '    root.SA.vocab.applyClips({' + (lines.length ? '\n' + lines.join(',\n') + '\n  ' : '') + '});',
    '  }',
    "})(typeof window !== 'undefined' ? window : globalThis);",
    ''
  ].join('\n');
}

/** Renders one clip to `dest` (AAC via say, else AIFF + afconvert). `exec(cmd, args)` runs a program. */
export function renderClip({ exec, voice, text, dest, tmpDir, piper = null }) {
  const part = dest + '.part.m4a';
  if (piper) {   // Piper engine (AS-0644): piper -> wav -> afconvert mono AAC; a failure propagates to generate()'s per-key FAILED log
    try { renderPiper({ exec, text, part, tmpDir, ...piper }); } catch (e) { fs.rmSync(part, { force: true }); throw e; }
  } else try {
    exec('say', ['-v', voice, '-o', part, '--data-format=aac', text]);
    if (!fs.existsSync(part) || fs.statSync(part).size === 0) throw new Error('say wrote no AAC data');
  } catch (e) {
    fs.rmSync(part, { force: true });
    const aiff = path.join(tmpDir, path.basename(dest, '.m4a') + '.aiff');
    try {
      exec('say', ['-v', voice, '-o', aiff, text]);
      exec('afconvert', ['-f', 'm4af', '-d', 'aac', aiff, part]);
    } finally {
      fs.rmSync(aiff, { force: true });
    }
  }
  // Drop say's ~31 KB `free` padding box (AS-0588): it is ~90% of a short clip and the audio stays bit-identical.
  fs.writeFileSync(dest, stripFree(fs.readFileSync(part)));
  fs.rmSync(part, { force: true });
}

/**
 * Keys that say the same words share one clip (AS-0646): "el árbol" is item:arbol, prop:arbol and thing:arbol. Returns a Map of
 * aliased key -> the key whose clip it reuses. A key that already has its own clip keeps it; otherwise the first key of a text owns it.
 */
export function sharedClips(entries, hasClip) {
  const text = (e) => e.es.trim().toLowerCase();
  const owner = new Map(), alias = new Map();
  for (const e of entries) if (!owner.has(text(e)) || (hasClip(e) && !hasClip(owner.get(text(e))))) owner.set(text(e), e);
  for (const e of entries) { const o = owner.get(text(e)); if (o !== e && !hasClip(e)) alias.set(e.key, o.key); }
  return alias;
}

/**
 * Generates missing clips and rewrites game/data/voice-clips.js.
 * Options: root, force, core, voice, only, listOnly, exec (default child_process.execFileSync), log.
 * Returns { voice, rendered, skipped, failed, bytes, clips }.
 */
export function generate({ root = ROOT, force = false, core = false, voice = null, only = null, listOnly = false,
  exec = (cmd, args, o = {}) => execFileSync(cmd, args, { encoding: 'utf8', ...o }), log = () => {},
  engine = 'say', allowMixed = false, piper = null, model = null, lengthScale = null, sentenceSilence = null } = {}) {
  if (engine !== 'say' && engine !== 'piper') throw new Error(`voices: unknown --engine ${engine} (use say or piper)`);
  const made = clipsEngine(root);   // AS-0653: one voice only; say never touches a piper-made set unless explicitly allowed
  const piperMade = /^piper\b/i.test(made || '');
  if (engine === 'say' && !listOnly && piperMade && !allowMixed) {
    throw new Error(`voices: the clips were made by ${made}; rendering with macOS say would mix the robotic voice back in. ` +
      'New vocab keys stay clipless (speechSynthesis fallback) until the next hand Piper render (docs/VOICES.md). ' +
      'Override with --engine say --allow-mixed.');
  }
  const pc = engine === 'piper' ? checkPiper({ piper, model, lengthScale, sentenceSilence }) : null;
  let entries = loadManifest(root);
  if (core) entries = entries.filter((e) => isCoreKey(e.key));
  const names = new Map();
  for (const e of entries) {
    const n = clipName(e.key);
    if (names.has(n)) throw new Error(`voices: clip name collision: ${e.key} / ${names.get(n)}`);
    names.set(n, e.key);
  }
  const outDir = path.join(root, CLIP_DIR);
  const result = { voice: null, rendered: 0, skipped: 0, failed: [], bytes: 0, clips: {} };
  const exists = (e) => fs.existsSync(path.join(outDir, clipName(e.key) + '.m4a'));
  const alias = core ? sharedClips(entries, exists) : new Map();
  if (listOnly) {
    entries.forEach((e) => { result.clips[e.key] = `${CLIP_DIR}/${clipName(alias.get(e.key) || e.key)}.m4a`; });
    return result;
  }
  entries = entries.filter((e) => !alias.has(e.key));   // an aliased key reuses its twin's clip: nothing to render
  const wanted = (k) => !only || only.some((p) => (p.endsWith("*") ? k.startsWith(p.slice(0, -1)) : k === p));
  const todo = entries.filter((e) => wanted(e.key) && (force || !exists(e)));
  if (todo.length) {
    result.voice = pc ? piperLabel(pc.model) : voice || pickVoice(parseVoices(exec('say', ['-v', '?'])));
    if (!result.voice) throw new Error('voices: no Spanish voice installed (try System Settings > Accessibility > Spoken Content)');
    fs.mkdirSync(outDir, { recursive: true });
  }
  const tmpDir = todo.length ? fs.mkdtempSync(path.join(os.tmpdir(), 'sa-voices-')) : null;
  try {
    for (const e of todo) {
      const dest = path.join(outDir, clipName(e.key) + '.m4a');
      try {
        renderClip({ exec, voice: result.voice, text: e.es, dest, tmpDir, piper: pc });
        result.rendered++;
        log(`rendered ${e.key}`);
      } catch (err) {
        result.failed.push(e.key);
        log(`FAILED ${e.key}: ${err.message}`);
      }
    }
  } finally {
    if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
  }
  result.skipped = entries.length - todo.length;
  if (core) { // --core also drops non-core clips left over from a full run, so the repo stays small
    const keep = new Set(entries.map((e) => e.key));
    for (const e of loadManifest(root)) {
      if (!keep.has(e.key)) fs.rmSync(path.join(outDir, clipName(e.key) + '.m4a'), { force: true });
    }
  }
  // The generated file lists every clip that exists on disk (not just the ones rendered this run).
  for (const e of loadManifest(root)) {
    const file = path.join(outDir, clipName(alias.get(e.key) || e.key) + '.m4a');
    if (fs.existsSync(file)) {
      const raw = fs.readFileSync(file);
      const slim = stripFree(raw); // clips rendered before AS-0588 still carry the padding box
      if (slim !== raw) fs.writeFileSync(file, slim);
      result.clips[e.key] = `${CLIP_DIR}/${clipName(alias.get(e.key) || e.key)}.m4a`;
      if (!alias.has(e.key)) result.bytes += fs.statSync(file).size;
    }
  }
  fs.writeFileSync(path.join(root, CLIPS_FILE), renderClipsJs(result.clips, pc ? piperLabel(pc.model) : piperMade ? `${made} + macOS say, mixed` : undefined));
  return result;
}

/**
 * Planned keys whose clip file is not on disk: [{ key, path }] (the "still to render" list, e.g. before a re-render).
 * Always the --core plan (AS-0653): it is the set the game speaks and the next hand render produces, so the listing never
 * reports an unspoken key (UNSPOKEN_KEYS) or a twin that shares another key's clip.
 */
export function missingClips(opts = {}) {
  const root = opts.root || ROOT;
  const plan = generate({ ...opts, core: true, root, listOnly: true, exec: () => { throw new Error('voices: --missing never renders'); } });
  return Object.entries(plan.clips).filter(([, p]) => !fs.existsSync(path.join(root, p))).map(([key, p]) => ({ key, path: p }));
}

function main(argv) {
  const opts = { force: argv.includes('--force'), core: argv.includes('--core'), allowMixed: argv.includes('--allow-mixed'), listOnly: argv.includes('--list'), log: console.log };
  if (opts.listOnly && argv.includes('--missing')) {   // node scripts/voices.js --list --missing: planned (core) keys with no clip file
    const missing = missingClips();
    missing.forEach((m) => console.log(m.key + '\t' + m.path));
    console.log(missing.length + ' planned keys have no clip');
    return 0;
  }
  const oi = argv.indexOf('--only');
  if (oi >= 0) opts.only = String(argv[oi + 1] || '').split(',').filter(Boolean);
  const vi = argv.indexOf('--voice');
  if (vi >= 0) opts.voice = argv[vi + 1];
  const arg = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
  const engine = arg('--engine');
  if (engine) Object.assign(opts, { engine, piper: arg('--piper'), model: arg('--model'), lengthScale: arg('--length-scale'), sentenceSilence: arg('--sentence-silence') });
  const r = generate(opts);
  if (opts.listOnly) { console.log(Object.keys(r.clips).length + ' clips planned'); return 0; }
  console.log(`voice ${r.voice || '(none needed)'}: ${r.rendered} rendered, ${r.skipped} skipped, ${r.failed.length} failed; ` +
    `${Object.keys(r.clips).length} clips, ${(r.bytes / 1024).toFixed(0)} KB total`);
  if (r.bytes > SIZE_BUDGET) console.log('Clips exceed ~3 MB: re-run with --core (it removes the non-core clips).');
  return r.failed.length ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.exitCode = main(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exitCode = 1; }
}
