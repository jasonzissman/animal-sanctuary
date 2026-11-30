import test from 'node:test';
import assert from 'node:assert/strict';
import { stripFree, clipSeconds } from '../scripts/voice-trim.js';

const box = (t, payload) => { const b = Buffer.alloc(8 + payload.length); b.writeUInt32BE(b.length, 0); b.write(t, 4, 'latin1'); payload.copy(b, 8); return b; };
const stco = (offsets) => { const p = Buffer.alloc(8 + offsets.length * 4); p.writeUInt32BE(offsets.length, 4); offsets.forEach((o, i) => p.writeUInt32BE(o, 8 + i * 4)); return box('stco', p); };
const mdhd = (scale, dur) => { const p = Buffer.alloc(24); p.writeUInt32BE(scale, 12); p.writeUInt32BE(dur, 16); return box('mdhd', p); };

/** ftyp + moov(trak>mdia>mdhd + minf>stbl>stco) + free + mdat, with stco pointing at the mdat payload. */
function fakeClip(freeSize) {
  const build = (off) => box('moov', box('trak', box('mdia', Buffer.concat([mdhd(22050, 11025), box('minf', box('stbl', stco([off, off + 3])))]))));
  const ftyp = box('ftyp', Buffer.from('M4A \0\0\0\0'));
  const free = freeSize ? box('free', Buffer.alloc(freeSize - 8)) : Buffer.alloc(0);
  const moovLen = build(0).length;
  const mdat = box('mdat', Buffer.from('abcdef'));
  return Buffer.concat([ftyp, build(ftyp.length + moovLen + free.length + 8), free, mdat]);
}

test('stripFree drops the padding box and keeps chunk offsets pointing at the audio', () => {
  const buf = fakeClip(1000);
  const out = stripFree(buf);
  assert.equal(out.length, buf.length - 1000);
  assert.equal(out.indexOf('free', 0, 'latin1'), -1);
  const at = out.indexOf('stco', 0, 'latin1');
  const first = out.readUInt32BE(at + 12);
  assert.equal(out.toString('latin1', first, first + 3), 'abc');
  assert.equal(out.readUInt32BE(at + 16), first + 3);
});

test('stripFree leaves clips without padding and unparsable data untouched', () => {
  const buf = fakeClip(0);
  assert.equal(stripFree(buf), buf);
  const junk = Buffer.from('AUDIO:la rana');
  assert.equal(stripFree(junk), junk);
  const noMoov = Buffer.concat([box('ftyp', Buffer.alloc(8)), box('free', Buffer.alloc(100))]);
  assert.equal(stripFree(noMoov), noMoov);
});

test('clipSeconds reads the mdhd duration', () => {
  assert.equal(clipSeconds(fakeClip(0)), 0.5);
  assert.equal(clipSeconds(Buffer.from('nothing')), 0);
});
