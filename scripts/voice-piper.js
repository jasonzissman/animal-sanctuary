// Piper engine for scripts/voices.js (AS-0644): local, offline neural TTS (https://github.com/rhasspy/piper, piper-tts 1.8 CLI).
// One clip = `piper -m model.onnx -f out.wav` (text on stdin) then macOS `afconvert` to a mono AAC .m4a. The caller
// (renderClip) then runs stripFree on the result, so the clip is interchangeable with a `say` clip: same file name, same
// voice-clips.js format, no bundler change. Zero dependencies; every external program goes through the injected `exec`.
import fs from 'node:fs';
import path from 'node:path';

export const DEFAULT_LENGTH_SCALE = 1.1;       // Piper speaking speed: >1 is slower; kids need it a touch slow
export const DEFAULT_SENTENCE_SILENCE = 0.15;  // seconds of silence Piper adds after each sentence (keeps clips short)
export const AAC_BITRATE = '28000';            // mono speech at 22.05 kHz: keeps the full 580-clip set inside SIZE_BUDGET

/** Validates the piper options; throws a clear Error (never a crash deeper in) when --piper/--model are missing. */
export function checkPiper(opts = {}) {
  if (!opts.piper) throw new Error('voices: --engine piper needs --piper <path to the piper executable>');
  if (!opts.model) throw new Error('voices: --engine piper needs --model <path to the .onnx voice>');
  return { piper: opts.piper, model: opts.model,
    lengthScale: opts.lengthScale == null ? DEFAULT_LENGTH_SCALE : Number(opts.lengthScale),
    sentenceSilence: opts.sentenceSilence == null ? DEFAULT_SENTENCE_SILENCE : Number(opts.sentenceSilence) };
}

/** Label for the generated header and the run summary: 'piper es_MX-claude-high'. */
export const piperLabel = (model) => 'piper ' + path.basename(String(model), '.onnx');

/** Renders `text` to the AAC file `part` via piper + afconvert. `exec(cmd, args, { input })` runs a program. */
export function renderPiper({ exec, text, part, tmpDir, piper, model, lengthScale, sentenceSilence }) {
  const wav = path.join(tmpDir, path.basename(part, '.m4a') + '.wav');
  try {
    exec(piper, ['-m', model, '-f', wav, '--length-scale', String(lengthScale), '--sentence-silence', String(sentenceSilence)],
      { input: String(text).replace(/\s+/g, ' ').trim() + '\n' });
    if (!fs.existsSync(wav) || fs.statSync(wav).size === 0) throw new Error('piper wrote no audio');
    exec('afconvert', ['-f', 'm4af', '-d', 'aac', '-c', '1', '-b', AAC_BITRATE, wav, part]);
  } finally {
    fs.rmSync(wav, { force: true });
  }
}
