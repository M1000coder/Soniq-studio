# Research — audio tools, APIs, licences (checked 2026-12-17)

Coverage: 9 web searches (v1) + a v2 API/licence verification pass on official repos/docs and pricing/licence pages.
No video was watched in full; no third-party code, samples, or model weights are
bundled. The editor is original code on the browser's Web Audio API.

## Used directly

| Tool | What it is | Licence / cost | How Soniq uses it |
|---|---|---|---|
| Web Audio API | Browser-native audio graph (oscillators, filters, convolver, OfflineAudioContext) | Built into browsers, free | Everything: synthesis, effects, recording playback, WAV render |
| MediaRecorder / getUserMedia | Browser microphone capture | Built in, free, permission-gated | Voice recording |
| Tone.js | Web Audio framework | MIT | Studied as reference; **not bundled** — vanilla Web Audio keeps the repo dependency-free |

## Optional, user-supplied, free routes only

| Service | Free route | Limits to recheck on the day |
|---|---|---|
| OpenRouter | Models ending `:free` / `openrouter/free` router | ~20 requests/min, ~50/day without purchased credits; the app refuses paid model IDs; your key, memory only |
| Ollama | Local models on your computer (MIT runner) | Each model has its own licence; hardware is the limit; localhost only |
| FreeLLMAPI | Local MIT router over your own free-tier keys | Personal experimentation, variable quotas, Premium catalogue excluded; chosen provider receives the prompt |

These only *interpret* a request or draft lyrics. Audio editing always happens
locally and deterministically.

## Studied and deliberately not bundled

| Tool | Why not bundled |
|---|---|
| Meta AudioCraft / MusicGen | Code MIT but **weights CC-BY-NC 4.0** (non-commercial), needs a GPU; not compatible with a free-for-everyone MIT repo |
| Suno | Free plan is personal/non-commercial with restricted downloads; commercial rights are paid — excluded by the free-only rule |
| Demucs | Code MIT, but pretrained weights licence is unclear/CC-BY-NC for some models and it needs a local Python/GPU install; no stem separation in the browser build |
| Spotify Basic Pitch | Apache-2.0 audio-to-MIDI; useful future option, heavy model download for a Pages app — documented, not bundled |
| FFmpeg | LGPL-2.1+ (GPL parts optional); great local converter, unnecessary in-browser since WAV export is native |

## Copyright stance

- All instrumentals are **procedurally synthesized** from seeds — no samples,
  no loops packs, no artist imitation.
- Lyrics templates are original and generic; treat output as a draft.
- Imported audio stays on the device; the user is responsible for rights.
- No voice cloning, no stem ripping of commercial tracks, no quota circumvention.

## v2 verification additions (2026-12-17)
| Tool | Verdict |
|---|---|
| Meyda | MIT feature extraction — studied; v2 analysis is original FFT/chroma/onset code, no dependency |
| Basic Pitch (Spotify) | Apache-2.0 audio-to-MIDI, browser-feasible — future option, not bundled (model size) |
| SoundTouchJS | LGPL-2.1 (old) / MPL-2.0 (new @soundtouchjs) — not MIT; v2 stretch/pitch is Web Audio rate+detune instead |
| Essentia.js | AGPL-3.0 (+ some model weights CC BY-NC-SA) — excluded from MIT core |
| aubio / Rubber Band | GPL (commercial licence available) — excluded from MIT core |
| ElevenLabs | Free ≈10k credits/mo, non-commercial on free, backend keys — documented only |
| Hugging Face Inference | No included free inference credits currently — not a free route |
| OpenRouter :free | 20 req/min, 50/day without purchased credits; per-model/provider terms apply |
| FreeLLMAPI | MIT router, personal experimentation, upstream quotas variable — optional local only |
