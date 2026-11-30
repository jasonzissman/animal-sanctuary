# Rendering the voice clips (developer, one time, macOS)

Every spoken line is a vocab key (`game/data/vocab.js`) with a clip under `assets/voice/<file>.m4a`, listed in the
generated `game/data/voice-clips.js` and base64-inlined into `dist/santuario.html` by `scripts/bundle.js`.
`scripts/voices.js` renders them. Two engines, same output files (same names, same `voice-clips.js` format), so the
runtime and the bundler never change:

- **`say` (default)**: the macOS `say` voice (Paulina, then Mónica).
- **`piper` (AS-0644)**: [Piper](https://github.com/rhasspy/piper), free local offline neural TTS: a more natural,
  gentle voice. Text goes to Piper on stdin, it writes a WAV (`-f`), then the built-in `afconvert` makes a mono AAC
  `.m4a` (`-f m4af -d aac -c 1 -b 28000`), and `stripFree` slims it like any other clip.

## One-time Piper render

Agents cannot download models, so this is run by hand on the Mac.

1. Install Piper (piper-tts 1.8.0) in a venv and download the voice (female es-MX, 22.05 kHz):
   - executable: `~/.cache/piper-tts/venv/bin/piper`
   - voice: `~/.cache/piper-tts/models/es_MX-claude-high.onnx` (with its `.onnx.json` next to it)
2. From the repo root, re-render the whole game set (`--force` replaces the existing `say` clips):

   ```sh
   node scripts/voices.js --engine piper --core --force \
     --piper ~/.cache/piper-tts/venv/bin/piper \
     --model ~/.cache/piper-tts/models/es_MX-claude-high.onnx
   ```

   Optional: `--length-scale 1.1` (speaking speed, >1 is slower; default 1.1, a touch slow for kids) and
   `--sentence-silence 0.15` (seconds of pause after a sentence; default 0.15). Try a few keys first with
   `--only phrase:empezar,animal:*`.
3. The summary prints the voice (`piper es_MX-claude-high`), the clip count and the total size. Keep the set under
   `SIZE_BUDGET` (3 MB, `scripts/voices.js`); the single HTML must stay under about 12 MB.
4. `npm run bundle`, commit `assets/voice/`, `game/data/voice-clips.js` and `dist/santuario.html`.

## One voice only (AS-0653)

The shipped set is all Piper (`game/data/voice-clips.js` says `piper es_MX-claude-high`). Agents cannot run Piper, so
**a ticket that adds a vocab key must not render it with `say`**: that would mix the robotic voice back in. The default
`say` engine therefore refuses to add or overwrite clips once `voice-clips.js` says piper made them, unless you pass
`--engine say --allow-mixed` (it then marks the header "mixed"). New keys stay clipless, so `SA.audio.say` falls back to
`speechSynthesis`, until the next hand Piper render. `node scripts/voices.js --list --missing` lists them (it is always
the `--core` plan: only keys the game speaks; `UNSPOKEN_KEYS` such as `number:0` and `adj:mojada` are not reported).

`--list --missing` shows planned keys that still have no clip. Without `--piper` and `--model`, `--engine piper` stops
with a clear error before rendering anything. Tests use a fake exec, so CI never needs Piper or `afconvert`.
Leading/trailing silence is not trimmed separately; `--sentence-silence` keeps the tail short.
