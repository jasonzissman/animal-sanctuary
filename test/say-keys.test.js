// AS-0647 (slice 1/3 of AS-0645): every SA.audio.say() call in game/ speaks a vocab KEY, so one Piper re-render
// of the manifest covers every line the game says and nothing falls back to speechSynthesis in normal play.
// This test scans the game sources (no browser) for say() calls and classifies the first argument:
//   - a string literal / template without ${}: must be a vocab key registered by the data files;
//   - 'prefix:' + expr: the prefix must be a key group in KEY_PREFIXES;
//   - a call such as sayOf('give'): the helper must be in KEY_HELPERS (it returns a key);
//   - a plain identifier / member path: its last name must look like a key holder (key, keys, voice, ...);
//   - anything else must be listed in KEY_CARRIERS (carries a key inside another value) or PENDING (raw text).
// PENDING (raw text) is empty since AS-0649 and must stay so. A PENDING or
// KEY_CARRIERS entry that no longer matches any call fails the test, so the lists never go stale.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { loadGame } from './helpers/vm.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Key groups a dynamic 'group:' + id argument may build (each group's entries are registered in vocab).
const KEY_PREFIXES = new Set(['part', 'animal', 'item', 'found', 'thing', 'prop', 'food', 'number', 'adj', 'avatar',
  'color', 'size', 'movement', 'diet', 'biome', 'phrase']);
// Functions that return a vocab key (or an array of keys), so say(helper(...)) is fine.
const KEY_HELPERS = new Set(['sayOf', 'lineKey', 'keyFor', 'speakKey', 'phraseKey', 'adjKey']);
// Plain names / member paths that hold a vocab key (or a list of keys) by project convention.
const KEY_NAME = /(^|\.)(k|key|keys|voice|VOCAB)$|key$|Key$|_KEY$|(^|\.)say(\.|$)/;

// Sites that pass a non-key expression which still resolves to a key at run time (an object carrying .key, ...).
const KEY_CARRIERS = [
  { file: 'game/mission-friends.js', arg: 'a', reason: 'local say(animal, id) wrapper: speaks the mission data .say key for that friend' },
  { file: 'game/mission-nest.js', arg: 'cue', reason: 'nudge(cue): callers pass phrase keys' },
  { file: 'game/mission-trail.js', arg: 'cur.spec.say && cur.spec.say.start', reason: 'mission data .say.start is a key list' },
  { file: 'game/ui/scientist-cheer.js', arg: 'c', reason: 'c is a cheer line object; the wrapper speaks c.key (and c.point.key)' },
  { file: 'game/ui/scientist-view.js', arg: 'talk.lines[i++]', reason: 'a talk line object; the wrapper speaks line.key' },
  { file: 'game/ui/scientist-view.js', arg: "{ key: 'phrase:eligemision' }", reason: 'a line object carrying a vocab key' },
  { file: 'game/ui/care-flow.js', arg: "phrase ? res.say : 'phrase:muybien'", reason: 'care result .say is a vocab key, else phrase:muybien' },
  { file: 'game/mission-letter.js', arg: 'cur.spec.say && cur.spec.say.give', reason: 'mission data .say.give is a key' },
  { file: 'game/mission-letter.js', arg: 'cur.spec.say && cur.spec.say.photo', reason: 'mission data .say.photo is a key' },
  { file: 'game/mission-bananas.js', arg: "cur.spec.say || 'number:' + have", reason: 'mission data .say key, else number:<n>' },
  { file: 'game/mission-home.js', arg: "(layers().on.length ? [] : ['phrase:construir']).concat(LAYER_SAY[s.layer] || [])", reason: 'a list of vocab keys' },
  { file: 'game/mission-pantry.js', arg: "[].concat(sayOf('give') || [], sayOf('gift') || [])", reason: 'a list of vocab keys' },
  { file: 'game/mission-race.js', arg: "SA.raceReact ? SA.raceReact.RETRY_SAY : 'phrase:otravez'", reason: 'RETRY_SAY is a vocab key' },
  { file: 'game/mission-census.js', arg: "entry.trait + ':' + entry.value", reason: 'trait group + value is a color:/size:/movement: key' },
  { file: 'game/main.js', arg: "night ? 'phrase:buenasnoches' : 'phrase:buenosdias'", reason: 'two keys' },
  { file: 'game/main.js', arg: "night ? 'thing:luna' : 'thing:sol'", reason: 'two keys' },
  { file: 'game/ui/album-view.js', arg: 'p.speak', reason: 'album picture .speak is a vocab key' },
  // AS-0648: the ONE documented exception. A typed (✏️) pet name is a child's own text, so no clip can exist for it: SA.nameVoice.speak says the keyed
  // words around it ('¡Hola!', 'la rápida') as clips and hands only the typed name itself ({ text }) to the speech engine.
  { file: 'game/name-voice.js', arg: 'w.text', reason: 'a typed custom pet name (free text, never a key); everything around it is a key' },
];

// Raw Spanish text still handed to say(). AS-0649 emptied it: every say() site speaks a vocab key, so this list stays EMPTY. The one
// documented non-key exception (a typed pet name) lives in KEY_CARRIERS above. Do not add entries: add the vocab key instead.
const PENDING = [];

// ---- scanner ------------------------------------------------------------------------------------------------

function listJs(dir) {
  const out = [];
  for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const rel = dir + '/' + e.name;
    if (e.isDirectory()) { if (e.name !== 'vendor') out.push(...listJs(rel)); } else if (e.name.endsWith('.js')) out.push(rel);
  }
  return out;
}

/** Blanks comments (keeps newlines and string contents) so a say( in a comment is never scanned. */
function stripComments(src) {
  let out = '', i = 0, q = null;
  while (i < src.length) {
    const c = src[i], n = src[i + 1];
    if (q) {
      out += c;
      if (c === '\\') { out += n || ''; i += 2; continue; }
      if (c === q) q = null;
      i++;
    } else if (c === '/' && n === '*') {
      const end = src.indexOf('*/', i + 2);
      const stop = end < 0 ? src.length : end + 2;
      out += src.slice(i, stop).replace(/[^\n]/g, ' '); i = stop;
    } else if (c === '/' && n === '/' && src[i - 1] !== ':') {
      while (i < src.length && src[i] !== '\n') { out += ' '; i++; }
    } else {
      if (c === '"' || c === "'" || c === '`') q = c;
      out += c; i++;
    }
  }
  return out;
}

/** Text of the first argument starting at src[start] (just after the "("), balanced over brackets and strings. */
function firstArg(src, start) {
  let depth = 0, q = null, i = start;
  for (; i < src.length; i++) {
    const c = src[i];
    if (q) { if (c === '\\') i++; else if (c === q) q = null; continue; }
    if (c === '"' || c === "'" || c === '`') q = c;
    else if (c === '(' || c === '[' || c === '{') depth++;
    else if (c === ')' || c === ']' || c === '}') { if (!depth) break; depth--; } else if (c === ',' && !depth) break;
  }
  return src.slice(start, i).replace(/\s+/g, ' ').trim();
}

/** Every call to say( / x.say( in a file (declarations and property keys are skipped). */
export function findSayCalls(file, raw) {
  const src = stripComments(raw);
  const calls = [];
  const re = /(?:^|[^\w$.])((?:[\w$]+\.)*say)\s*\(/g;
  let m;
  while ((m = re.exec(src))) {
    const before = src.slice(0, m.index + m[0].indexOf(m[1])).trimEnd();
    if (/function$/.test(before)) continue;                       // function say(...) {
    const arg = firstArg(src, m.index + m[0].length);
    if (!arg) continue;
    const line = src.slice(0, m.index + 1).split('\n').length;
    calls.push({ file, line, callee: m[1], arg });
  }
  return calls;
}

/** Why a call's first argument is not a key ('' when fine). */
export function problemWith(arg, keys, site) {
  const lits = [...arg.matchAll(/'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"|`((?:[^`\\$]|\\.)*)`/g)].map((x) => x[1] ?? x[2] ?? x[3]);
  const isPureLiteral = /^(?:'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`[^`$]*`)$/.test(arg);
  if (isPureLiteral) return keys.has(lits[0]) ? '' : 'literal ' + JSON.stringify(lits[0]) + ' is not a registered vocab key';
  if (/^`.*\$\{/.test(arg)) return 'template literal with ${...}';
  const plus = arg.match(/^(?:'([a-z]+):'|"([a-z]+):")\s*\+/);
  if (plus) return KEY_PREFIXES.has(plus[1] || plus[2]) ? '' : 'unknown key prefix ' + (plus[1] || plus[2]) + ':';
  const call = arg.match(/^((?:[\w$]+\.)*([\w$]+))\(/);
  if (call && arg.endsWith(')') && KEY_HELPERS.has(call[2])) return '';
  const path = arg.replace(/\[[^\]]*\]/g, '');
  if (/^[\w$.]+$/.test(path) && KEY_NAME.test(path)) return '';
  return 'argument `' + arg + '` is not a key, a known key prefix or a key helper (site ' + site + ')';
}

function loadVocabKeys() {
  const m = {};
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'game/manifest.js'), 'utf8'), m);
  const files = m.SA_MANIFEST.scripts.filter((f) => !f.startsWith('game/vendor/') && !f.startsWith('game/render/') && f !== 'game/main.js');
  const SA = loadGame(files);
  return { keys: new Set(SA.data.all('vocab').map((v) => v.key)), SA };
}

const sameSite = (e, c) => e.file === c.file && e.arg === c.arg;

// ---- tests --------------------------------------------------------------------------------------------------

test('every say() call in game/ passes a vocab key, or is listed in KEY_CARRIERS / PENDING', () => {
  const { keys } = loadVocabKeys();
  const files = listJs('game').filter((f) => f !== 'game/speech.js');   // the engine itself takes keyOrText by design
  const bad = [];
  const hit = new Set();
  let calls = 0;
  for (const file of files) {
    for (const c of findSayCalls(file, fs.readFileSync(path.join(ROOT, file), 'utf8'))) {
      calls++;
      const why = problemWith(c.arg, keys, c.file + ':' + c.line);
      if (!why) continue;
      const entry = [...KEY_CARRIERS, ...PENDING].find((e) => sameSite(e, c));
      if (entry) hit.add(entry); else bad.push(c.file + ':' + c.line + '  say(' + c.arg + ')  -> ' + why);
    }
  }
  assert.ok(calls > 100, 'the scan finds the game\'s say() calls (' + calls + ')');
  assert.deepEqual(bad, [], 'say() must speak a vocab key; add the entry to game/data/vocab.js (or list the site in PENDING):\n' + bad.join('\n'));
  const stale = [...KEY_CARRIERS, ...PENDING].filter((e) => !hit.has(e)).map((e) => e.file + ' say(' + e.arg + ')');
  assert.deepEqual(stale, [], 'these allowlist entries match no say() call any more; delete them');
});

// Pre-existing raw-text `key:` sites found by the AS-0651 audit (the legacy rescue-mission prompt card, game/mission-card.js). Do not add entries:
// give the line a vocab key. A listed site that no longer matches fails the test.
const RAW_KEY_PENDING = [
  { file: 'game/mission-card.js', expr: 'm.clue.text' },
  { file: 'game/mission-card.js', expr: 'task.text' },
];

// AS-0651: line data carries a `key:` that the views hand to say(). Flag a key built from raw text (`key: x.es`) and a literal key
// that is not a registered vocab entry. (Dynamic keys, e.g. `key: st.key`, are covered by the run-time tests of each line builder.)
/** Why a `key: <expr>` in line data is wrong ('' when fine). */
export function keyProblem(expr, keys) {
  if (/(^|[\w$\]])\.(es|en|text|label|name)$/.test(expr)) return 'key is built from raw text `' + expr + '`: look up the vocab key instead';
  const lit = expr.match(/^'([^']*)'$|^"([^"]*)"$/);
  // Only literals shaped like a vocab key (group:id) are checked: other `key:` properties (a board id, a map key) are not voice keys.
  if (lit && /^[a-z]+:/.test(lit[1] ?? lit[2])) { const k = lit[1] ?? lit[2]; return keys.has(k) ? '' : 'literal key ' + JSON.stringify(k) + ' is not a registered vocab entry'; }
  return '';
}

test('line data `key:` values are registered vocab keys and never raw .es text (AS-0651)', () => {
  const { keys } = loadVocabKeys();
  const bad = [];
  const used = new Set();
  let seen = 0;
  for (const file of listJs('game').filter((f) => !f.startsWith('game/data/'))) {
    const src = stripComments(fs.readFileSync(path.join(ROOT, file), 'utf8'));
    for (const m of src.matchAll(/[{,]\s*key:\s*([^,}\n]+?)\s*(?=[,}\n])/g)) {
      const expr = m[1].trim();
      if (/^(?:'phrase:|"phrase:)/.test(expr) || !/^['"]/.test(expr)) seen++;
      const why = keyProblem(expr, keys);
      const pend = why && RAW_KEY_PENDING.find((e) => e.file === file && e.expr === expr);
      if (pend) { used.add(pend); continue; }
      if (why) bad.push(file + ':' + (src.slice(0, m.index).split('\n').length) + '  key: ' + expr + '  -> ' + why);
    }
  }
  assert.ok(seen > 20, 'the scan finds the game\'s line-data keys (' + seen + ')');
  assert.deepEqual(bad, [], bad.join('\n'));
  assert.deepEqual(RAW_KEY_PENDING.filter((e) => !used.has(e)), [], 'these RAW_KEY_PENDING entries match nothing any more; delete them');
});

test('keyProblem flags raw-text and unregistered keys (and passes registered ones)', () => {
  const keys = new Set(['phrase:busca']);
  assert.equal(keyProblem("'phrase:busca'", keys), '');
  assert.equal(keyProblem('st.key', keys), '');
  assert.equal(keyProblem('titleKey(act.mission.es)', keys), '');
  assert.notEqual(keyProblem('act.mission.es', keys), '');
  assert.notEqual(keyProblem('row.es', keys), '');
  assert.notEqual(keyProblem("'phrase:nope'", keys), '');
});

test('PENDING and KEY_CARRIERS entries each name a file, an argument and a reason', () => {
  for (const e of [...KEY_CARRIERS, ...PENDING]) {
    assert.ok(e.file && e.arg && e.reason, JSON.stringify(e));
    assert.ok(fs.existsSync(path.join(ROOT, e.file)), e.file + ' exists');
  }
});

test('the scanner flags raw text, unknown prefixes and unregistered literals (and passes keys)', () => {
  const keys = new Set(['phrase:acercate', 'part:cola']);
  const ok = (a) => assert.equal(problemWith(a, keys, 't'), '', a);
  const no = (a) => assert.notEqual(problemWith(a, keys, 't'), '', a);
  ok("'phrase:acercate'"); ok("'part:' + part"); ok('c.key'); ok('keys[i]'); ok("sayOf('give')"); ok('a.voice');
  no("'¿Cómo se llama?'"); no("'phrase:nope'"); no("'hola:' + x"); no('text'); no('r.say || r.name'); no('`part:${x}`');
  const calls = findSayCalls('x.js', "// say('a')\nfunction say(t) {}\nSA.audio.say('b'); au.say(x, done); /* say('c') */ obj.sayHi('d');");
  assert.deepEqual(calls.map((c) => c.arg), ["'b'", 'x']);
  assert.equal(calls[0].line, 3);
});
