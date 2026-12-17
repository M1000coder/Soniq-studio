# Optional free AI

The local assistant already understands the commands in [COMMANDS.md](COMMANDS.md)
and works offline. AI is only a bonus interpreter for free-form requests and
lyrics. It is **never an obligation** and off by default.

## OpenRouter (free models only)
1. Create your own OpenRouter key.
2. In the assistant panel, choose **OpenRouter free model**.
3. Keep the model as `openrouter/free` or any ID ending in `:free`
   (the app refuses paid IDs), paste the key, press Apply.
4. Limits at last check: about 20 requests/minute and 50/day on free models
   without purchased credits. Recheck the day you use it.

## Ollama (your computer)
1. Install Ollama and pull a small model (check that model's own licence).
2. Choose **Ollama on this computer**, set the model name you pulled.
3. Requests go to `http://localhost:11434` only. Browsers may block localhost
   from an HTTPS page; if so, open the editor from a local server instead.

## FreeLLMAPI (your computer)
1. Run your own FreeLLMAPI router with your own free-tier provider keys.
2. Choose **FreeLLMAPI on this computer**; endpoint `http://localhost:3001`.
3. The router is MIT and free; the optional Premium catalogue is not used.
   The provider it routes to receives your typed request under its own terms.

## Privacy
- Keys are kept in page memory only — never saved, never exported in projects.
- Only the sentence you type is sent, only when you press Apply with a provider on.
- Audio files and recordings are never uploaded by this app.

## How the AI is used (v2 planner)
With a provider enabled, the model must reply with a **JSON array of edit
steps** (setStyle, split, voiceChanger, autoMix, quantize, …). The app
**whitelist-validates** every step (unknown types dropped, numbers clamped,
max 12 steps) before applying anything. The local engine parses the same
commands deterministically, including multi-step plans with *puis/then* —
AI is an optional interpreter, never an obligation, and audio never leaves
the device.

## Other services checked (2026-12-17) — documented, not integrated
- **ElevenLabs** — free tier ≈10k credits/month, **non-commercial** on free,
  keys must stay server-side: not a direct browser integration.
- **Suno** — free songs are personal/non-commercial, no regular downloads,
  no verified public self-serve API: external workflow only.
- **Hugging Face Inference** — free accounts currently get **no included
  inference credits**: not documented as free.
- Never embed a shared API key in the repo; each user brings their own.
