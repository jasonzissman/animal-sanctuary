// Lossless m4a slimming for the voice generator (pure Buffer logic, zero dependencies).
// macOS `say --data-format=aac` writes a ~31 KB `free` padding box between `moov` and `mdat`, which is ~90% of a
// short clip (a 0.6 s word is ~2 KB of audio). Dropping top-level `free` boxes and shifting the chunk offsets
// (`stco`/`co64`) that point past them keeps the audio bit-identical and makes the core clip set fit SIZE_BUDGET.

const CONTAINERS = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl']);
const type = (b, p) => b.toString('latin1', p + 4, p + 8);

/** Top-level boxes as [{ type, start, size }]; null when the buffer is not a well-formed box sequence. */
function topBoxes(buf) {
  const out = [];
  let p = 0;
  while (p < buf.length) {
    if (p + 8 > buf.length) return null;
    const size = buf.readUInt32BE(p);
    if (size < 8 || p + size > buf.length) return null; // 0 (to-EOF) and 64-bit sizes are not produced by say
    out.push({ type: type(buf, p), start: p, size });
    p += size;
  }
  return out;
}

/** Subtracts `shift` from every chunk offset >= `from` inside a (copied) moov box, in place. */
function shiftOffsets(buf, start, end, from, shift) {
  let p = start + 8;
  while (p < end) {
    if (p + 8 > end) break;
    const size = buf.readUInt32BE(p);
    if (size < 8) break; // malformed child: stop rather than loop
    const t = type(buf, p);
    if (CONTAINERS.has(t)) shiftOffsets(buf, p, p + size, from, shift);
    else if (t === 'stco' || t === 'co64') {
      const wide = t === 'co64';
      const n = buf.readUInt32BE(p + 12);
      for (let i = 0; i < n; i++) {
        const at = p + 16 + i * (wide ? 8 : 4);
        if (wide) {
          const v = buf.readBigUInt64BE(at);
          if (v >= BigInt(from)) buf.writeBigUInt64BE(v - BigInt(shift), at);
        } else {
          const v = buf.readUInt32BE(at);
          if (v >= from) buf.writeUInt32BE(v - shift, at);
        }
      }
    }
    p += size;
  }
}

/** Returns the clip without its top-level `free` boxes (same buffer when there is nothing to drop or it is unparsable). */
export function stripFree(buf) {
  const boxes = topBoxes(buf);
  if (!boxes || !boxes.some((b) => b.type === 'free') || !boxes.some((b) => b.type === 'moov')) return buf;
  // Chunk offsets in moov point into mdat; every free box ahead of mdat moves it (and them) toward the start.
  const mdat = boxes.find((b) => b.type === 'mdat');
  const freeBeforeMdat = mdat ? boxes.filter((b) => b.type === 'free' && b.start < mdat.start).reduce((s, b) => s + b.size, 0) : 0;
  const kept = [];
  for (const b of boxes) {
    if (b.type === 'free') continue;
    const copy = Buffer.from(buf.subarray(b.start, b.start + b.size));
    if (b.type === 'moov' && freeBeforeMdat) shiftOffsets(copy, 0, copy.length, mdat.start, freeBeforeMdat);
    kept.push(copy);
  }
  return Buffer.concat(kept);
}

/** Duration in seconds from the `mdhd` box, or 0 when absent. */
export function clipSeconds(buf) {
  const i = buf.indexOf('mdhd', 0, 'latin1');
  if (i < 0) return 0;
  const v = buf[i + 4];
  const scale = buf.readUInt32BE(i + (v ? 24 : 16));
  const dur = v ? Number(buf.readBigUInt64BE(i + 28)) : buf.readUInt32BE(i + 20);
  return scale ? dur / scale : 0;
}
