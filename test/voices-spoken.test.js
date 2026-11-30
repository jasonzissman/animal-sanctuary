// AS-0646 (slice 2/2 of AS-0643): scripts/voices.js plans a clip for every vocab key the game can speak, so one Piper re-render
// covers every line and nothing falls back to speechSynthesis in normal play. "Can speak" is derived from the game sources:
//   - literal keys: any quoted string in game/ (outside the registries) that is a registered vocab key ('phrase:acercate');
//   - runtime-built families: a `'group:' + expr` anywhere in game/ means the whole group can be spoken (adj: agreement forms,
//     number: counts, thing: mission nouns, prop: habitat props, ...), except the UNSPOKEN_KEYS the plan documents.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generate, loadManifest, missingClips, sharedClips, isCoreKey, UNSPOKEN_KEYS, CLIP_DIR, clipName } from '../scripts/voices.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REGISTRIES = new Set(['game/data/vocab.js', 'game/data/voice-clips.js']);

function listJs(dir) {
  const out = [];
  for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const rel = dir + '/' + e.name;
    if (e.isDirectory()) { if (e.name !== 'vendor') out.push(...listJs(rel)); } else if (e.name.endsWith('.js') && !REGISTRIES.has(rel)) out.push(rel);
  }
  return out;
}

function spokenKeys() {
  const manifest = loadManifest(ROOT).map((e) => e.key);
  const src = listJs('game').map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n');
  const literals = new Set([...src.matchAll(/(['"`])([a-z]+:[^'"`\s$]+)\1/g)].map((m) => m[2]));
  const groups = new Set([...src.matchAll(/['"]([a-z]+):['"]\s*\+/g)].map((m) => m[1]));
  const literal = manifest.filter((k) => literals.has(k));
  const family = manifest.filter((k) => groups.has(k.split(':')[0]) && !UNSPOKEN_KEYS.includes(k));
  return { manifest, literal, family, all: [...new Set([...literal, ...family])] };
}

test('the plan covers every spoken key: literal say() keys and runtime-built families (adj:, number:, thing:, prop:, food:)', () => {
  const { literal, family, all } = spokenKeys();
  const plan = generate({ root: ROOT, exec: () => { throw new Error('must not run'); }, listOnly: true, core: true });
  for (const g of ['adj', 'number', 'thing', 'prop', 'food']) {
    assert.ok(family.some((k) => k.startsWith(g + ':')), g + ': keys are built at run time, so the scan sees the family');
  }
  assert.ok(literal.length > 200 && all.length > 400, `the scan finds the spoken keys (${literal.length} literal, ${all.length} total)`);
  const missing = all.filter((k) => !plan.clips[k]);
  assert.deepEqual(missing, [], 'spoken keys missing from the voices.js plan (extend CORE_GROUPS / CORE_KEYS in scripts/voices.js):\n' + missing.join('\n'));
  for (const k of all) assert.ok(isCoreKey(k), k + ' is a core key');
});

test('UNSPOKEN_KEYS are registered, never named in game/, and the only spoken-group keys left out of the plan', () => {
  const { manifest, literal } = spokenKeys();
  for (const k of UNSPOKEN_KEYS) {
    assert.ok(manifest.includes(k), k + ' is a vocab key');
    assert.ok(!literal.includes(k), k + ' is named in game/, so it is spoken: plan it');
  }
  const plan = generate({ root: ROOT, exec: () => { throw new Error('must not run'); }, listOnly: true, core: true });
  const left = manifest.filter((k) => !plan.clips[k]);
  assert.deepEqual([...left].sort(), [...UNSPOKEN_KEYS].sort(),'only UNSPOKEN_KEYS are left out of the --core plan');
});

test('keys that say the same words share one clip file, and a key with its own clip keeps it', () => {
  const entries = [{ key: 'item:arbol', es: 'el árbol' }, { key: 'prop:arbol', es: 'El árbol' }, { key: 'thing:arbol', es: 'el árbol ' }, { key: 'item:flores', es: 'las flores' }];
  const own = new Set(['item:arbol']);
  assert.deepEqual([...sharedClips(entries, (e) => own.has(e.key))], [['prop:arbol', 'item:arbol'], ['thing:arbol', 'item:arbol']]);
  assert.deepEqual([...sharedClips(entries, () => false)], [['prop:arbol', 'item:arbol'], ['thing:arbol', 'item:arbol']]);
  own.clear(); own.add('prop:arbol');
  assert.deepEqual([...sharedClips(entries, (e) => own.has(e.key))], [['item:arbol', 'prop:arbol'], ['thing:arbol', 'prop:arbol']]);
  const plan = generate({ root: ROOT, exec: () => { throw new Error('must not run'); }, listOnly: true, core: true });
  assert.equal(plan.clips['prop:arbol'], plan.clips['item:arbol'], 'the committed plan shares "el árbol"');
});

test('missingClips lists planned keys without a clip file (and renders nothing)', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sa-missing-'));
  try {
    for (const f of ['game', 'scripts']) fs.cpSync(path.join(ROOT, f), path.join(root, f), { recursive: true });
    const all = missingClips({ root, core: true });
    const planned = Object.keys(generate({ root, exec: () => { throw new Error('x'); }, listOnly: true, core: true }).clips);
    assert.equal(all.length, planned.length, 'with no assets/voice every planned key is missing');
    assert.deepEqual(all[0], { key: all[0].key, path: `${CLIP_DIR}/${clipName(all[0].key)}.m4a` });
    fs.mkdirSync(path.join(root, CLIP_DIR), { recursive: true });
    fs.writeFileSync(path.join(root, CLIP_DIR, clipName('part:cola') + '.m4a'), 'x');
    const after = missingClips({ root, core: true });
    assert.equal(after.length, all.length - 1);
    assert.ok(!after.some((m) => m.key === 'part:cola'));
    assert.ok(fs.existsSync(path.join(ROOT, CLIP_DIR)) && !fs.existsSync(path.join(root, 'game/data/voice-clips.js.tmp')));
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('--list --missing lists only core-planned keys: never an UNSPOKEN_KEY, and it agrees with --core (AS-0653)', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sa-missing-agree-'));
  try {
    for (const f of ['game', 'scripts']) fs.cpSync(path.join(ROOT, f), path.join(root, f), { recursive: true });
    const listed = missingClips({ root });   // no assets/voice, so every planned key is missing
    const core = generate({ root, exec: () => { throw new Error('x'); }, listOnly: true, core: true });
    assert.deepEqual(listed.map((m) => m.key), Object.keys(core.clips), 'the listing is exactly the --core plan');
    for (const m of listed) assert.ok(isCoreKey(m.key), m.key + ' is core-planned');
    for (const k of UNSPOKEN_KEYS) assert.ok(!listed.some((m) => m.key === k), k + ' is not reported');
    assert.deepEqual(missingClips({ root, core: false }).map((m) => m.key), listed.map((m) => m.key), 'a stray core:false does not widen it');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('say engine refuses a piper-made clip set unless --allow-mixed; --list is unaffected (AS-0653)', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sa-onevoice-'));
  try {
    for (const f of ['game', 'scripts']) fs.cpSync(path.join(ROOT, f), path.join(root, f), { recursive: true });
    const clipsFile = path.join(root, 'game/data/voice-clips.js');
    assert.match(fs.readFileSync(clipsFile, 'utf8'), /\(piper /, 'the shipped set is piper-made');
    const calls = [];
    const exec = (cmd, args) => { calls.push(cmd); if (args.includes('-o')) fs.writeFileSync(args[args.indexOf('-o') + 1], 'x'); return 'Paulina es_MX  # hola'; };
    const before = fs.readFileSync(clipsFile, 'utf8');
    assert.throws(() => generate({ root, exec, core: true, only: ['part:cola'] }), /made by piper.*mix.*--allow-mixed/s);
    assert.throws(() => generate({ root, exec }), /clipless|speechSynthesis/);
    assert.deepEqual(calls, [], 'nothing was executed');
    assert.equal(fs.readFileSync(clipsFile, 'utf8'), before, 'voice-clips.js untouched');
    assert.ok(!fs.existsSync(path.join(root, CLIP_DIR)), 'no clip written');
    assert.doesNotThrow(() => generate({ root, exec, core: true, listOnly: true }), '--list never renders');
    const r = generate({ root, exec, core: true, only: ['part:cola'], allowMixed: true, voice: 'Paulina' });
    assert.equal(r.rendered, 1, 'the override renders');
    assert.match(fs.readFileSync(clipsFile, 'utf8'), /piper es_MX-claude-high \+ macOS say, mixed/, 'the header records the mix');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
