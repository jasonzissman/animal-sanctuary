import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const DATA = ['game/sa.js', 'game/data-registry.js', 'game/data/vocab.js', 'game/data/avatar-options.js', 'game/avatar.js'];
const plain = (o) => JSON.parse(JSON.stringify(o));
const KEY = 'santuario_save_v1';

function fakeStorage(initial = {}) {
  const m = new Map(Object.entries(initial));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), _m: m };
}
const saveWith = (storage) => loadGame(['game/sa.js', 'game/data-registry.js', 'game/data/vocab.js', 'game/data/avatar-options.js', 'game/avatar.js', 'game/save.js'],
  storage === null ? {} : { localStorage: storage || fakeStorage() }).save;

test('the options data covers every category with the required counts', () => {
  const SA = loadGame(DATA);
  const n = (id) => SA.data.get('avatar', id).options.length;
  const ids = (c) => plain(SA.data.get('avatar', c).options.map((o) => o.id));
  assert.deepEqual(plain(SA.avatar.categories()), ['gender', 'skin', 'hairStyle', 'hairColor', 'topStyle', 'topColor', 'bottomStyle', 'bottomColor', 'shoes', 'accessory']);
  assert.deepEqual(ids('gender'), ['boy', 'girl']);
  assert.ok(n('skin') >= 6 && n('hairStyle') >= 6 && n('hairColor') >= 4 && n('topColor') >= 4 && n('bottomColor') >= 4);
  assert.deepEqual(ids('hairStyle'), ['short', 'long', 'curly', 'ponytail', 'braids', 'buzz']);
  assert.deepEqual(ids('bottomStyle'), ['shorts', 'trousers', 'skirt']);
  assert.deepEqual(ids('accessory'), ['nada', 'sombrero', 'gafas']);
  assert.ok(n('shoes') >= 2);
});

test('skin tones run from light to dark', () => {
  const SA = loadGame(DATA);
  const lum = (h) => ((h >> 16) & 255) * 0.3 + ((h >> 8) & 255) * 0.59 + (h & 255) * 0.11;
  const tones = plain(SA.data.get('avatar', 'skin').options.map((o) => lum(o.hex)));
  assert.deepEqual([...tones].sort((a, b) => b - a), tones, 'darker every step');
});

test('every option has a vocab entry whose text is its phrase, and colours have all agreeing forms', () => {
  const SA = loadGame(DATA);
  for (const c of SA.data.all('avatar')) {
    assert.ok(SA.vocab.get(c.label.key), c.label.key);
    for (const o of c.options) {
      assert.equal(SA.vocab.get(o.key)?.es, o.es, o.key);
      if (o.noun) assert.ok(SA.vocab.get(o.noun.key), o.noun.key);
      (o.forms || []).forEach((w) => assert.ok(SA.vocab.get('adj:' + w), 'adj:' + w));
    }
  }
});

test('Spanish agrees in gender and number: camisa roja, pantalones rojos, falda roja, trenzas negras, pelo largo', () => {
  const SA = loadGame(DATA);
  let a = SA.avatar.apply(SA.avatar.defaults(), 'topColor', 'toprojo');
  assert.equal(SA.avatar.phrase(a, 'topColor').es, 'camisa roja');
  assert.deepEqual(plain(SA.avatar.phrase(a, 'topColor').keys), ['avatar:camisa', 'adj:roja']);
  a = SA.avatar.apply(a, 'bottomColor', 'bottomrojo');
  assert.equal(SA.avatar.phrase(a, 'bottomColor').es, 'pantalones cortos rojos');
  a = SA.avatar.apply(a, 'bottomStyle', 'skirt');
  assert.equal(SA.avatar.phrase(a, 'bottomColor').es, 'falda roja');
  a = SA.avatar.apply(SA.avatar.apply(a, 'hairStyle', 'braids'), 'hairColor', 'hairnegro');
  assert.equal(SA.avatar.phrase(a, 'hairColor').es, 'trenzas negras');
  a = SA.avatar.apply(SA.avatar.apply(a, 'hairStyle', 'ponytail'), 'hairColor', 'hairrubio');
  assert.equal(SA.avatar.phrase(a, 'hairColor').es, 'coleta rubia');
  a = SA.avatar.apply(a, 'hairStyle', 'long');
  assert.equal(SA.avatar.phrase(a, 'hairStyle').es, 'pelo largo');
  assert.equal(SA.avatar.phrase(SA.avatar.apply(a, 'hairStyle', 'short'), 'hairStyle').es, 'pelo corto');
  assert.equal(SA.avatar.phrase(a, 'shoes').es, 'zapatillas blancas');
  assert.equal(SA.avatar.phrase(a, 'nope'), null);
});

test('data validation rejects bad categories and options with a clear error', () => {
  // Grab the validator the data file declares, then feed it good and bad categories directly.
  let validate;
  const SA = loadGame(['game/sa.js', 'game/data-registry.js', 'game/data/vocab.js',
    (S) => { const d = S.data.defineKind; S.data.defineKind = (k, v) => { if (k === 'avatar') validate = v; return d(k, v); }; },
    'game/data/avatar-options.js', 'game/avatar.js']);
  const copy = (o) => JSON.parse(JSON.stringify(o));
  const cat = (id) => copy(SA.data.get('avatar', id));
  const msg = (c) => { try { validate(c); return 'ok'; } catch (e) { return e.saField + ': ' + e.message; } };
  for (const id of SA.avatar.categories()) assert.equal(msg(cat(id)), 'ok', id);
  let c = cat('accessory'); c.options = [];
  assert.match(msg(c), /options: needs at least 3 options/);
  c = cat('accessory'); c.options[0].key = 'avatar:other';
  assert.match(msg(c), /options\.nada\.key: must be "avatar:nada"/);
  c = cat('accessory'); c['default'] = 'nope';
  assert.match(msg(c), /default: must be the id/);
  c = cat('gender'); c.id = 'wings';
  assert.match(msg(c), /id: must be one of/);
  c = cat('hairColor'); c.options[0].forms = ['a'];
  assert.match(msg(c), /forms: a colour needs 4 agreeing forms/);
  c = cat('skin'); c.options[0].hex = -1;
  assert.match(msg(c), /hex: must be a whole number/);
  c = cat('skin'); c.options[0].g = 'x';
  assert.match(msg(c), /\.g: must be "m" or "f"/);
  c = cat('hairStyle'); delete c.options[0].noun;
  assert.match(msg(c), /noun/);
  c = cat('skin'); c.options.pop();
  assert.match(msg(c), /needs at least 6 options/, 'at least 6 skin tones');
  c = cat('hairStyle'); c.options.pop();
  assert.match(msg(c), /needs at least 6 options/, 'at least 6 hair styles');
  c = cat('topStyle'); delete c.options[0].icon;
  assert.match(msg(c), /icon: needs an emoji icon/);
  c = cat('shoes'); c.options[3].shape = 'wheel';
  assert.match(msg(c), /shape: shoes need a shape/);
});

test('style(): maps an avatar to the model parts to show (AS-0432); bad input gives the default look', () => {
  const SA = loadGame(DATA);
  assert.deepEqual(plain(SA.avatar.style(null)), { gender: 'boy', hair: 'short', top: 'camisa', bottom: 'shorts', shoes: 'sneaker', accessory: 'nada' });
  let a = SA.avatar.defaults();
  for (const [cat, id] of [['gender', 'girl'], ['hairStyle', 'braids'], ['topStyle', 'sudadera'], ['bottomStyle', 'skirt'], ['shoes', 'botasnegras'], ['accessory', 'gafas']]) a = SA.avatar.apply(a, cat, id);
  assert.deepEqual(plain(SA.avatar.style(a)), { gender: 'girl', hair: 'braids', top: 'sudadera', bottom: 'skirt', shoes: 'boot', accessory: 'gafas' });
  assert.equal(SA.avatar.style({ shoes: 'nope', hairStyle: 'nope' }).hair, 'short');
  for (const id of ['hairStyle', 'topStyle', 'bottomStyle', 'shoes', 'accessory']) assert.ok(SA.avatar.options(id).every((o) => o.icon), id + ' options have icons');
});

test('defaults() is the classic look and is valid; every call is a fresh object', () => {
  const SA = loadGame(DATA);
  const d = SA.avatar.defaults();
  assert.deepEqual(plain(SA.avatar.colors(d)), { skin: 0xf2c9a0, hair: 0x5a3a22, top: 0xe8553d, bottom: 0x3a5fa8, shoes: 0xf5f0e6 });
  assert.equal(d.v, 1);
  assert.notEqual(SA.avatar.defaults(), d);
  assert.deepEqual(plain(SA.avatar.normalize(d)), plain(d));
});

test('apply() returns a new valid avatar and never mutates; bad category or value changes nothing', () => {
  const SA = loadGame(DATA);
  const d = SA.avatar.defaults();
  const before = plain(d);
  const a = SA.avatar.apply(d, 'skin', 'piel6');
  assert.equal(a.skin, 'piel6');
  assert.deepEqual(plain(d), before);
  assert.notEqual(a, d);
  assert.equal(SA.avatar.colors(a).skin, 0x5a3422);
  assert.deepEqual(plain(SA.avatar.apply(a, 'skin', 'piel99')), plain(a));
  assert.deepEqual(plain(SA.avatar.apply(a, 'wings', 'big')), plain(a));
  assert.deepEqual(plain(SA.avatar.apply(a, '__proto__', 'x')), plain(a));
  assert.deepEqual(plain(SA.avatar.apply(a, 'hairStyle', 'piel1')), plain(a), 'an option of another category is refused');
  assert.equal(SA.avatar.apply(a, 'gender', 'girl').gender, 'girl');
  assert.deepEqual(plain(SA.avatar.apply(null, 'accessory', 'gafas')), plain({ ...d, accessory: 'gafas' }));
});

test('normalize() fills defaults for old, partial and junk data, and keeps valid choices', () => {
  const SA = loadGame(DATA);
  const d = plain(SA.avatar.defaults());
  for (const junk of [undefined, null, 5, 'x', [], [1, 2], true]) assert.deepEqual(plain(SA.avatar.normalize(junk)), d);
  assert.deepEqual(plain(SA.avatar.normalize({})), d);
  const n = plain(SA.avatar.normalize({ skin: 'piel3', hairStyle: 'wings', topColor: 7, gender: 'girl', extra: 1, v: 0 }));
  assert.deepEqual(n, { ...d, skin: 'piel3', gender: 'girl' });
  assert.equal('extra' in n, false);
});

test('a save with no avatar loads with the default look; saved choices survive a reload', () => {
  const old = fakeStorage({ [KEY]: JSON.stringify({ version: 7, stars: 4 }) });
  const s = saveWith(old);
  const loaded = plain(s.load());
  assert.equal(loaded.stars, 4);
  const SA = loadGame(DATA);
  assert.deepEqual(loaded.avatar, plain(SA.avatar.defaults()));
  s.update({ avatar: { skin: 'piel5', hairStyle: 'curly' } });
  s.flush();
  const again = saveWith(old).load();
  assert.equal(again.avatar.skin, 'piel5');
  assert.equal(again.avatar.hairStyle, 'curly');
  assert.equal(again.avatar.topColor, 'toprojo', 'the rest stays default');
  assert.equal(again.stars, 4);
});

test('an old v1 save and a first run get the default avatar; fresh defaults carry it too', () => {
  const SA = loadGame(DATA);
  const d = plain(SA.avatar.defaults());
  assert.deepEqual(plain(saveWith(fakeStorage({ [KEY]: JSON.stringify({ version: 1, stars: 2 }) })).load().avatar), d);
  assert.deepEqual(plain(saveWith().load().avatar), d);
  assert.deepEqual(plain(saveWith().defaults().avatar), d);
});

test('a bad avatar in the save is repaired without wiping anything else or backing the save up as corrupt', () => {
  const storage = fakeStorage({ [KEY]: JSON.stringify({ version: 7, stars: 9, avatar: { skin: 'nope', hairStyle: 'braids', hairColor: [1] } }) });
  const s = saveWith(storage);
  const loaded = plain(s.load());
  assert.equal(loaded.stars, 9);
  assert.equal(loaded.avatar.hairStyle, 'braids');
  assert.equal(loaded.avatar.skin, 'piel2');
  assert.equal(storage.getItem('santuario_save_v1_corrupt'), null);
  assert.equal(plain(s.update({ avatar: 'junk' }).avatar.hairStyle), 'short', 'junk in an update falls back to defaults');
  assert.equal(s.get().stars, 9);
});

test('the avatar works with the in-memory fallback (no localStorage)', () => {
  const s = saveWith(null);
  assert.equal(s.load().avatar.skin, 'piel2');
  s.update({ avatar: { skin: 'piel4' } });
  assert.equal(s.get().avatar.skin, 'piel4');
  assert.equal(s.isPersistent(), false);
});

test('the save still works when the avatar module is not loaded (no avatar field)', () => {
  const s = loadGame(['game/sa.js', 'game/save.js'], { localStorage: fakeStorage() }).save;
  assert.equal('avatar' in s.load(), false);
});
