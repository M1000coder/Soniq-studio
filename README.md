![Soniq Studio](assets/hero.svg)

# Soniq Studio — talk to your music editor

**Problem.** Music editors make you hunt through menus. AI song tools give you a
finished file you cannot really edit, often behind credits and unclear rights.

**Result.** Soniq is a free, real multi-track editor in your browser. Import or
record a voice, generate an original instrumental, then *say what to change* —
the assistant applies it to the actual audio:

> « mets en mode techno » · « coupe à 0:12 » · « enlève les silences » ·
> « plus de basse et voix plus forte » · « change l'instru » · « crée un rap sur mes rêves »

**Try it in 10 seconds.** Open `index.html` (or the GitHub Pages site), press
**▶ Demo song**, then **▶ Play**. Type `mets en mode techno` in the assistant and
press **Apply**. Record your voice over the beat. **⬇ Export WAV** when it sounds right.

## What you can do

- **Edit for real** — waveform timeline, 3 tracks (voice / beat clips / effects),
  split, cut a range, trim by dragging, duplicate, delete, fades, remove silences,
  normalize, undo/redo, zoom, metronome, loop.
- **Instrumental library, generated locally** — Boom Bap, Trap, Drill, Phonk,
  Techno, House, EDM, Pop, Lo-fi, Rock, Cinematic, Afrobeat. Drums, 808/sub bass,
  chords and melody are synthesized from a seed: infinite variations, BPM, key root,
  intensity and bars are yours to change. Every beat is original and licence-free.
- **Mix** — EQ (low/mid/high), compression, reverb, tempo-synced delay, distortion,
  chorus, pitch and speed. One-click presets: Clean, Rap vocal, Techno, Radio,
  Robot, Deep/Phonk, Bright pop, Big cave.
- **Assistant (French + English)** — deterministic local engine, works offline:
  style changes, new beat, cuts at a time or at the playhead, silence removal,
  bass/voice/beat levels, reverb/echo, tempo, loop the chorus, create a rap/song
  structure with lyrics, rhyme help, export. It edits; it does not just describe.
- **Lyrics & flow** — intro/verse/chorus/outro generator from a theme, syllable
  count per line, bar length at your BPM, rhyme finder.
- **Optional free AI** — bring your own key: OpenRouter `:free` models only,
  Ollama or FreeLLMAPI on your own computer. Keys live in memory only, nothing is
  sent until you press Apply, and the local engine never needs it.
- **Export** — stereo WAV (44.1 kHz) rendered offline with all effects, plus a
  project JSON you can re-import. Autosave in your browser.


## Version 2 — analysis, voice changer, sequencer, multi-step AI plans

- **Analyze** a clip locally: BPM and key estimates (onset autocorrelation +
  chroma/Krumhansl), loudness (dBFS RMS approximation), peak/crest, brightness,
  silence regions and energy sections. Estimates, labelled as such.
- **Auto-mix & master** — one click sets voice/beat levels, EQ, compression,
  de-esser, noise gate and ducking from the analysis; **Master −14 dB** rides a
  peak-safe gain toward streaming loudness. **Ducking** dips the beat under your
  voice; **quantize** snaps clips to the BPM grid; **markers/sections** label
  Intro/Verse/Chorus and jump on click; **Shift+click** multi-selects clips.
- **Voice changer** — Monster, Child, Chipmunk, Alien, Robot, Phone, Radio,
  Deep narrator, Whisper, Choir harmonies: pitch + formant-ish EQ shift,
  ring-mod, band-pass, harmonies (+4/+7/−12) and 13 ms doubling. Character
  effects only — **no identity cloning**, ever.
- **Pro mix tools** — parametric EQ band (freq/gain/Q), de-esser, noise gate +
  high-pass noise reduction approximation, stereo pan, and **automation**
  points for volume/pan/reverb that playback and export follow. Speed and
  pitch are independent (playback-rate + compensating detune; extremes artefact,
  honestly).
- **Step sequencer + piano roll** — click 16 steps × kick/snare/hat/open/bass/
  chord/melody, place melody notes on the piano roll; your pattern replaces the
  generated beat everywhere, including export.
- **Multi-step assistant** — « mets en mode techno **puis** coupe à 0:12 **puis**
  voix monstre **puis** auto-mix » runs as one plan. Optional free AI returns a
  JSON plan that is **whitelist-validated** before anything is applied.
- **Export stems** — voice / beat / effects as separate WAV files, plus the
  full mix WAV and project JSON.

## How to use, step by step

1. **Start** — Demo song, or Import audio, or ● Record voice (microphone permission).
2. **Pick a beat** — click a style card, adjust BPM/key/intensity, 🎲 for a new variation.
3. **Place clips** — drag to move, drag the right edge to trim, click the ruler for the playhead.
4. **Talk to it** — type a command, or tap a suggestion chip. Every command is undoable.
5. **Mix** — try the Rap vocal preset, then nudge EQ/reverb sliders while it plays.
6. **Write** — theme + language → lyrics with structure; record take after take on the Voice track.
7. **Analyze → Auto-mix** — check BPM/key/loudness, let auto-mix balance it, try a voice changer.
8. **Make it yours** — edit the step sequencer / piano roll, add markers and automation.
9. **Export** — WAV mix, stems, or Project JSON to keep editing later.

## Run it

No installation, no dependencies, no account.

```bash
# just open index.html, or serve it:
python3 -m http.server 8000   # then http://localhost:8000
node tests/test_core.js       # 89 tests: beats, editing, analysis, sequencer, commands
```

GitHub Pages: `Settings → Pages → main / root`, then the editor is online.

## Honest limits

- Beats are **procedural synthesis**, not sampled studio productions or a trained
  text-to-music model; they are original and free to use, and quality depends on
  your mix. See [docs/RESEARCH.md](docs/RESEARCH.md) for why MusicGen/Suno are not bundled.
- There is **no stem separation** in the browser build (Demucs needs a local
  install and its weights licence needs care); edit the tracks you record/import.
- Pitch/speed are independent via playback-rate + compensating detune (no
  phase-vocoder): extreme values artefact — that is also how Robot/Monster get
  their character. Formant shift is an EQ approximation, not true formant
  preservation. Gate/de-esser/noise reduction are musical approximations,
  not studio restoration. BPM/key/loudness are local DSP estimates.
- Only edit and publish audio you have the right to use. AI lyrics are a starting
  draft; make them yours.
- Optional AI providers have their own quotas and terms; check them the day you use them.

## Docs

- [Start here](START_HERE.md) — first song in 5 minutes
- [Research: tools, APIs, licences](docs/RESEARCH.md)
- [Optional free AI setup](docs/AI.md)
- [Assistant commands](docs/COMMANDS.md)

MIT licensed. Free forever.

> **Name note.** Soniq Studio was briefly called FlowForge Studio during
> development. Old FlowForge project JSON files and browser autosaves still
> load; new exports are named `soniq-*`.
