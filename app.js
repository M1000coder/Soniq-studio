/* Soniq Studio app — Web Audio editor. No dependencies, MIT. */
'use strict';
const F = window.Soniq;
const $ = id => document.getElementById(id);
const clamp = F.clamp;

const state = {
  bpm: 140, style: 'trap', seed: 1, root: 43, intensity: .8, bars: 4,
  beatVol: .9, bassVol: 1, voiceVol: 1,
  fx: { low:0, mid:0, high:0, comp:-18, reverb:.1, delay:0, distortion:0, chorus:0, pitch:0, rate:1,
        formant:0, ringmod:0, gate:.2, deesser:.3, harmony:0, double:0, pan:0, bandpass:0,
        peqFreq:3000, peqGain:0, peqQ:1 },
  selectedIds: [], markers: [], automation: { volume:[], pan:[], reverb:[] },
  ducking: false, pattern: null, piano: [], analysis: null, masterGainVal: 1,
  tracks: [
    { id:'voice', name:'🎤 Voice', kind:'voice', vol:1, mute:false },
    { id:'beat', name:'🥁 Beat clips', kind:'beat', vol:1, mute:false },
    { id:'fx', name:'✨ Effects', kind:'fx', vol:1, mute:false }
  ],
  clips: [], selected: null, playhead: 0, zoom: 70, lyrics: '', theme: '', lang: 'fr'
};
const buffers = new Map();      // clipId -> AudioBuffer (session only)
const bufferData = new Map();   // clipId -> dataURL for project export (small files)
let beat = F.generateBeat(state.style, state);
let actx = null, master = null, playing = null, raf = 0;
let undoStack = [], redoStack = [];

function status(s) { $('status').textContent = s; }
function fmt(t) { const m = Math.floor(t / 60), s = t - m * 60;
  return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1); }
function projectDuration() {
  return Math.max(beat.duration * 2, ...state.clips.map(c => c.start + c.duration), 8);
}
function snapshot() {
  return JSON.stringify({ bpm:state.bpm, style:state.style, seed:state.seed, root:state.root,
    intensity:state.intensity, bars:state.bars, beatVol:state.beatVol, bassVol:state.bassVol,
    voiceVol:state.voiceVol, fx:state.fx, tracks:state.tracks, clips:state.clips,
    lyrics:state.lyrics, theme:state.theme, lang:state.lang, selectedIds:state.selectedIds,
    markers:state.markers, automation:state.automation, ducking:state.ducking,
    pattern:state.pattern, piano:state.piano, masterGainVal:state.masterGainVal });
}
function restore(json) {
  const s = JSON.parse(json); Object.assign(state, s);
  beat = F.generateBeat(state.style, state);
  syncControls(); renderAll();
}
function commit(label) {
  undoStack.push(snapshot()); if (undoStack.length > 60) undoStack.shift();
  redoStack = []; autosave(); if (label) status(label);
}
function undo() { if (!undoStack.length) return say('Nothing to undo. / Rien à annuler.');
  redoStack.push(snapshot()); restore(undoStack.pop()); status('Undo'); }
function redo() { if (!redoStack.length) return say('Nothing to redo. / Rien à refaire.');
  undoStack.push(snapshot()); restore(redoStack.pop()); status('Redo'); }
function autosave() {
  try { localStorage.setItem(F.AUTOSAVE_KEY, snapshot()); } catch (e) { /* private mode */ }
}

/* ---------- Audio graph ---------- */
function ensureCtx() {
  if (!actx) {
    actx = new (window.AudioContext || window.webkitAudioContext)();
    master = actx.createGain(); master.gain.value = .9;
    const comp = actx.createDynamicsCompressor();
    comp.threshold.value = -8; comp.ratio.value = 8;
    master.connect(comp); comp.connect(actx.destination);
  }
  if (actx.state === 'suspended') actx.resume();
  return actx;
}
function impulse(ctx, seconds, decay) {
  const rate = ctx.sampleRate, len = rate * seconds;
  const buf = ctx.createBuffer(2, len, rate);
  for (let c = 0; c < 2; c++) { const d = buf.getChannelData(c);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay); }
  return buf;
}
function fxChain(ctx, dest, fx) {
  const input = ctx.createGain();
  const refs = {};
  // noise reduction approx: gentle high-pass + soft gate waveshaper
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 70;
  const gate = ctx.createWaveShaper();
  const gk = (fx.gate || 0) * .12, gcurve = new Float32Array(256);
  for (let i = 0; i < 256; i++) { const x = i / 128 - 1;
    gcurve[i] = Math.abs(x) < gk ? x * .15 : x; }
  gate.curve = gcurve;
  input.connect(hp); hp.connect(gate);
  let head = gate;
  if (fx.bandpass) { // phone voice
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass';
    bp.frequency.value = fx.bandpass; bp.Q.value = .8;
    head.connect(bp); head = bp;
  }
  if (fx.ringmod > 0) { // robot/alien ring modulation
    const ring = ctx.createGain(); ring.gain.value = 1 - fx.ringmod * .5;
    const osc = ctx.createOscillator(); osc.frequency.value = 42;
    const og = ctx.createGain(); og.gain.value = fx.ringmod * .9;
    osc.connect(og); og.connect(ring.gain); osc.start();
    head.connect(ring); head = ring;
  }
  const low = ctx.createBiquadFilter(); low.type = 'lowshelf'; low.frequency.value = 180; low.gain.value = fx.low;
  const mid = ctx.createBiquadFilter(); mid.type = 'peaking'; mid.frequency.value = 1000; mid.gain.value = fx.mid;
  const high = ctx.createBiquadFilter(); high.type = 'highshelf'; high.frequency.value = 6000; high.gain.value = fx.high;
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = fx.comp; comp.ratio.value = 6;
  const shaper = ctx.createWaveShaper();
  const k = fx.distortion * 80, curve = new Float32Array(256);
  for (let i = 0; i < 256; i++) { const x = i / 128 - 1; curve[i] = (1 + k) * x / (1 + k * Math.abs(x)); }
  shaper.curve = curve;
  head.connect(low);
  mid.frequency.value = 1000 * Math.pow(2, (fx.formant || 0) / 6); // formant-ish shift
  low.connect(mid); mid.connect(high);
  const peq = ctx.createBiquadFilter(); peq.type = 'peaking';
  peq.frequency.value = fx.peqFreq || 3000; peq.gain.value = fx.peqGain || 0; peq.Q.value = fx.peqQ || 1;
  const deess = ctx.createBiquadFilter(); deess.type = 'peaking';
  deess.frequency.value = 6500; deess.Q.value = 2.2; deess.gain.value = -(fx.deesser || 0) * 9;
  high.connect(peq); peq.connect(deess); deess.connect(comp); comp.connect(shaper);
  const panNode = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain();
  if (panNode.pan) panNode.pan.value = clamp(fx.pan || 0, -1, 1);
  panNode.connect(dest); refs.panNode = panNode;
  const dry = ctx.createGain(); dry.gain.value = 1; shaper.connect(dry); dry.connect(panNode);
  if (fx.reverb > 0) {
    const conv = ctx.createConvolver(); conv.buffer = impulse(ctx, 2.2, 2.4);
    const g = ctx.createGain(); g.gain.value = fx.reverb;
    shaper.connect(conv); conv.connect(g); g.connect(panNode); refs.reverbGain = g;
  }
  if (fx.delay > 0) {
    const d = ctx.createDelay(2); d.delayTime.value = 60 / state.bpm * .75;
    const fb = ctx.createGain(); fb.gain.value = .38;
    const g = ctx.createGain(); g.gain.value = fx.delay * .8;
    shaper.connect(d); d.connect(fb); fb.connect(d); d.connect(g); g.connect(panNode);
  }
  if (fx.chorus > 0) {
    const d = ctx.createDelay(.05); d.delayTime.value = .018;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 2.4;
    const lg = ctx.createGain(); lg.gain.value = .006 * fx.chorus;
    lfo.connect(lg); lg.connect(d.delayTime);
    const g = ctx.createGain(); g.gain.value = fx.chorus * .7;
    shaper.connect(d); d.connect(g); g.connect(panNode); lfo.start();
  }
  input._refs = refs;
  return input;
}

/* ---------- Beat synthesis (original procedural sounds) ---------- */
function noiseBuffer(ctx) {
  if (ctx._noise) return ctx._noise;
  const b = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return (ctx._noise = b);
}
function scheduleBeat(ctx, dest, startAt, fromTime, duration, beatObj, vols) {
  const spb = 60 / beatObj.bpm / 4; // seconds per 16th
  const totalDur = beatObj.steps * spb;
  const loops = Math.ceil((fromTime + duration) / totalDur) + 1;
  for (let loop = 0; loop < loops; loop++) {
    for (const ev of beatObj.events) {
      let t = loop * totalDur + ev.step * spb;
      if (ev.step % 2 === 1) t += spb * beatObj.swing; // swing off-16ths
      if (t < fromTime || t > fromTime + duration) continue;
      const when = startAt + (t - fromTime);
      const vel = ev.vel * (ev.type === 'bass' ? vols.bass : 1) * vols.beat;
      if (vel <= 0) continue;
      if (ev.type === 'kick') {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.setValueAtTime(150, when);
        o.frequency.exponentialRampToValueAtTime(42, when + .12);
        g.gain.setValueAtTime(vel, when);
        g.gain.exponentialRampToValueAtTime(.001, when + .24);
        o.connect(g); g.connect(dest); o.start(when); o.stop(when + .26);
      } else if (ev.type === 'snare' || ev.type === 'hat' || ev.type === 'openhat') {
        const src = ctx.createBufferSource(); src.buffer = noiseBuffer(ctx);
        const f = ctx.createBiquadFilter(); f.type = ev.type === 'snare' ? 'bandpass' : 'highpass';
        f.frequency.value = ev.type === 'snare' ? 1800 : 7500;
        const g = ctx.createGain(), dur = ev.type === 'openhat' ? .35 : ev.type === 'snare' ? .16 : .05;
        g.gain.setValueAtTime(vel * (ev.type === 'snare' ? .7 : .35), when);
        g.gain.exponentialRampToValueAtTime(.001, when + dur);
        src.connect(f); f.connect(g); g.connect(dest); src.start(when); src.stop(when + dur + .02);
        if (ev.type === 'snare') {
          const o = ctx.createOscillator(), og = ctx.createGain();
          o.frequency.value = 190; og.gain.setValueAtTime(vel * .4, when);
          og.gain.exponentialRampToValueAtTime(.001, when + .09);
          o.connect(og); og.connect(dest); o.start(when); o.stop(when + .1);
        }
      } else {
        const o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
        o.type = ev.type === 'bass' ? 'sine' : beatObj.wave;
        o.frequency.value = F.midiToFreq(ev.midi);
        f.type = 'lowpass';
        f.frequency.value = ev.type === 'bass' ? 320 : ev.type === 'chord' ? 1400 : 5200;
        const dur = Math.max(.08, ev.dur * spb * .95);
        const amp = vel * (ev.type === 'bass' ? .75 : ev.type === 'chord' ? .16 : .3);
        g.gain.setValueAtTime(0, when);
        g.gain.linearRampToValueAtTime(amp, when + .012);
        g.gain.setTargetAtTime(amp * .55, when + .03, dur / 3);
        g.gain.setTargetAtTime(0, when + dur, .03);
        o.connect(f); f.connect(g); g.connect(dest);
        o.start(when); o.stop(when + dur + .25);
      }
    }
  }
}
function effectiveBeat() {
  return (state.pattern || (state.piano && state.piano.length))
    ? F.customBeat(beat, state.pattern, state.piano) : beat;
}
function voiceIntervals() {
  return state.clips.filter(c => c.trackId === 'voice' && !c.beat)
    .map(c => [c.start, c.start + c.duration]);
}
function scheduleDuckingAndAutomation(ctx, beatGain, voiceIn, startAt, from, dur) {
  if (state.ducking && beatGain) {
    const intervals = voiceIntervals();
    beatGain.gain.setValueAtTime(1, startAt);
    for (let t = 0; t <= dur; t += .05)
      beatGain.gain.linearRampToValueAtTime(F.duckingGainAt(intervals, from + t, -5), startAt + t);
  }
  const volPts = state.automation && state.automation.volume;
  if (volPts && volPts.length && beatGain) {
    // volume automation rides the beat+voice bus gain passed in as beatGain's parent chain:
    for (let t = 0; t <= dur; t += .1) {
      const v = F.automationValueAt(volPts, from + t, 1);
      beatGain.gain.setTargetAtTime(Math.max(0, v) *
        (state.ducking ? F.duckingGainAt(voiceIntervals(), from + t, -5) : 1), startAt + t, .03);
    }
  }
  const refs = voiceIn && voiceIn._refs;
  if (refs && refs.panNode && refs.panNode.pan && state.automation.pan.length) {
    for (let t = 0; t <= dur; t += .1)
      refs.panNode.pan.setTargetAtTime(
        clamp(F.automationValueAt(state.automation.pan, from + t, state.fx.pan || 0), -1, 1),
        startAt + t, .03);
  }
  if (refs && refs.reverbGain && state.automation.reverb.length) {
    for (let t = 0; t <= dur; t += .1)
      refs.reverbGain.gain.setTargetAtTime(
        clamp(F.automationValueAt(state.automation.reverb, from + t, state.fx.reverb), 0, 1),
        startAt + t, .03);
  }
}
function scheduleClips(ctx, destForTrack, startAt, fromTime, duration) {
  const sources = [];
  for (const clip of state.clips) {
    const track = state.tracks.find(t => t.id === clip.trackId);
    if (!track || track.mute) continue;
    const buf = buffers.get(clip.id);
    const clipEnd = clip.start + clip.duration;
    if (clipEnd < fromTime || clip.start > fromTime + duration) continue;
    const dest = destForTrack(track);
    if (clip.beat) { // generated beat clip: render its own style/seed
      const b = F.generateBeat(clip.beat.style, clip.beat);
      const localFrom = Math.max(0, fromTime - clip.start);
      scheduleBeat(ctx, dest, startAt + Math.max(0, clip.start - fromTime),
        localFrom, Math.min(clip.duration - localFrom, duration), b,
        { beat: state.beatVol * track.vol, bass: state.bassVol });
      continue;
    }
    if (!buf) continue;
    const mkSrc = (extraPitch, delaySec, gainScale) => {
      const s = ctx.createBufferSource(); s.buffer = buf;
      const prm = F.stretchPitchParams(clip.rate * state.fx.rate,
        clip.pitch + state.fx.pitch + (extraPitch || 0));
      s.playbackRate.value = prm.playbackRate;
      if (s.detune) s.detune.value = prm.detuneCents;
      const gg = ctx.createGain(); gg.gain.value = gainScale;
      s.connect(gg); gg.connect(g);
      s.start(when + (delaySec || 0), clip.offset + skip * clip.rate,
        (clip.duration - skip) * clip.rate + .1);
      sources.push(s);
    };
    const src = { connect() {}, start() {} }; // placeholder, real sources via mkSrc below
    const g = ctx.createGain();
    const when = startAt + Math.max(0, clip.start - fromTime);
    const skip = Math.max(0, fromTime - clip.start);
    const vol = clip.gain * track.vol * (track.kind === 'voice' ? state.voiceVol : 1);
    g.gain.setValueAtTime(vol * F.fadeGainAt(skip, clip.duration, clip.fadeIn, clip.fadeOut), when);
    if (clip.fadeIn > skip) g.gain.linearRampToValueAtTime(vol, when + clip.fadeIn - skip);
    const fadeOutAt = clip.duration - clip.fadeOut;
    if (clip.fadeOut > 0 && fadeOutAt > skip)
      g.gain.setValueAtTime(vol, when + fadeOutAt - skip),
      g.gain.linearRampToValueAtTime(0, when + clip.duration - skip);
    g.connect(dest);
    mkSrc(0, 0, 1);
    if (track.kind === 'voice' && state.fx.harmony > 0) {
      mkSrc(4, 0, state.fx.harmony * .55);   // major-third harmony
      mkSrc(7, 0, state.fx.harmony * .45);   // fifth harmony
      mkSrc(-12, 0, state.fx.harmony * .35); // octave below
    }
    if (track.kind === 'voice' && state.fx.double > 0)
      mkSrc(0, .013, state.fx.double * .6);  // 13 ms doubling
  }
  return sources;
}
function play() {
  stop();
  const ctx = ensureCtx();
  const from = state.playhead >= projectDuration() - .05 ? 0 : state.playhead;
  const dur = projectDuration() - from;
  const startAt = ctx.currentTime + .06;
  master.gain.value = .9 * (state.masterGainVal || 1);
  const voiceIn = fxChain(ctx, master, state.fx);
  const beatBus = ctx.createGain(); beatBus.connect(master);
  const plain = ctx.createGain(); plain.connect(beatBus);
  const destFor = track => track.kind === 'voice' ? voiceIn : plain;
  scheduleDuckingAndAutomation(ctx, beatBus, voiceIn, startAt, from, dur);
  const hasBeatClip = state.clips.some(c => c.beat);
  if (!hasBeatClip) scheduleBeat(ctx, plain, startAt, from, dur, effectiveBeat(),
    { beat: state.beatVol, bass: state.bassVol });
  scheduleClips(ctx, destFor, startAt, from, dur);
  if ($('metro').checked) {
    const spb = 60 / state.bpm;
    for (let t = Math.ceil(from / spb) * spb; t < from + dur; t += spb) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = Math.round(t / spb) % 4 === 0 ? 1560 : 1040;
      g.gain.setValueAtTime(.18, startAt + t - from);
      g.gain.exponentialRampToValueAtTime(.001, startAt + t - from + .05);
      o.connect(g); g.connect(master); o.start(startAt + t - from); o.stop(startAt + t - from + .06);
    }
  }
  playing = { startAt, from, dur };
  $('playBtn').textContent = '⏸ Playing…';
  const tick = () => {
    if (!playing) return;
    const t = playing.from + (ctx.currentTime - playing.startAt);
    if (t >= playing.from + playing.dur) {
      state.playhead = 0; stop();
      if ($('loop').checked) play(); else renderTimeline();
      return;
    }
    state.playhead = t; movePlayhead();
    raf = requestAnimationFrame(tick);
  };
  tick();
}
function stop() {
  if (playing && actx) { // suspend/resume is the reliable way to kill scheduled nodes
    const keep = state.playhead;
    actx.suspend().then(() => actx.resume());
    state.playhead = keep;
  }
  playing = null; cancelAnimationFrame(raf);
  $('playBtn').textContent = '▶ Play';
}

/* ---------- Rendering UI ---------- */
function renderStyles() {
  $('styles').innerHTML = F.STYLES.map(s =>
    `<button class="style ${s.id === state.style ? 'on' : ''}" data-style="${s.id}">
       <b>${s.name}</b><small>${s.bpm} BPM · ${F.noteName(s.root)} ${s.mode}</small></button>`).join('');
  document.querySelectorAll('[data-style]').forEach(b => b.onclick = () => {
    commit(); setStyle(b.dataset.style); say(`Beat: ${F.styleById(state.style).name} — ${state.bpm} BPM.`);
  });
  $('beatInfo').textContent = `${beat.name} · ${beat.bpm} BPM · key ${beat.key} ${beat.mode} · ` +
    `${beat.events.length} notes · ${beat.duration.toFixed(1)}s loop · seed ${beat.seed}`;
}
function setStyle(id) {
  state.style = id;
  const st = F.styleById(id);
  state.bpm = st.bpm; state.root = st.root; state.intensity = st.energy;
  beat = F.generateBeat(id, state);
  syncControls(); renderStyles(); renderTimeline(); autosave();
}
function renderPresets() {
  $('presets').innerHTML = Object.entries(F.PRESETS).map(([id, p]) =>
    `<button data-preset="${id}">${p.label}</button>`).join('');
  document.querySelectorAll('[data-preset]').forEach(b => b.onclick = () => applyPreset(b.dataset.preset));
}
function applyPreset(id) {
  commit(); Object.assign(state.fx, JSON.parse(JSON.stringify(F.PRESETS[id])));
  delete state.fx.label; syncFx(); autosave();
  say(`Preset: ${F.PRESETS[id].label}. Press Play to hear it.`);
}
function syncFx() {
  document.querySelectorAll('[data-fx]').forEach(inp => {
    const k = inp.dataset.fx;
    inp.value = ['reverb','delay','distortion','chorus','ringmod','gate','deesser','harmony','double'].includes(k)
      ? (state.fx[k] || 0) * 100
      : k === 'rate' ? state.fx.rate * 100
      : k === 'pan' ? (state.fx.pan || 0) * 100
      : k === 'peqQ' ? (state.fx.peqQ || 1) * 10
      : state.fx[k] || 0;
  });
}
function syncControls() {
  $('bpm').value = state.bpm; $('root').value = state.root;
  $('intensity').value = state.intensity * 100; $('bars').value = state.bars;
  $('seed').value = state.seed; $('beatVol').value = state.beatVol * 100;
  $('bassVol').value = state.bassVol * 100; $('voiceVol').value = state.voiceVol * 100;
  $('lyrics').value = state.lyrics || ''; $('theme').value = state.theme || '';
  $('lang').value = state.lang || 'fr'; syncFx();
}
function waveform(canvas, clip) {
  const ctx = canvas.getContext('2d');
  canvas.width = Math.max(40, clip.duration * state.zoom); canvas.height = 46;
  ctx.fillStyle = 'rgba(255,255,255,.85)';
  const buf = buffers.get(clip.id);
  if (clip.beat) { // draw step pattern
    const b = F.generateBeat(clip.beat.style, clip.beat);
    b.events.forEach(ev => {
      const x = ev.step / b.steps * canvas.width;
      const h = ev.type === 'kick' ? 40 : ev.type === 'bass' ? 30 : 16;
      ctx.fillRect(x, 46 - h, 2, h);
    });
    return;
  }
  if (!buf) { ctx.fillRect(0, 22, canvas.width, 2); return; }
  const data = buf.getChannelData(0), sr = buf.sampleRate;
  const start = Math.floor(clip.offset * sr), len = Math.floor(clip.duration * clip.rate * sr);
  const per = Math.max(1, Math.floor(len / canvas.width));
  for (let x = 0; x < canvas.width; x++) {
    let p = 0;
    for (let i = 0; i < per; i += Math.max(1, per >> 4))
      p = Math.max(p, Math.abs(data[start + x * per + i] || 0));
    const h = Math.max(2, p * 44);
    ctx.fillRect(x, (46 - h) / 2, 1, h);
  }
}
function renderTimeline() {
  const dur = projectDuration(), px = state.zoom;
  $('timeTotal').textContent = fmt(dur);
  $('ruler').innerHTML = '';
  for (let s = 0; s <= dur; s += dur > 60 ? 10 : 2) {
    const el = document.createElement('span');
    el.style.left = (130 + s * px) + 'px'; el.textContent = fmt(s);
    $('ruler').appendChild(el);
  }
  const ph = document.createElement('div'); ph.id = 'playhead';
  $('tracks').innerHTML = '';
  for (const track of state.tracks) {
    const row = document.createElement('div'); row.className = 'track';
    row.innerHTML = `<div class="track-head"><b>${track.name}</b>
      <small>${track.kind}</small>
      <label>Vol <input type="range" min="0" max="150" value="${track.vol * 100}" data-trackvol="${track.id}"></label>
      <label><input type="checkbox" data-trackmute="${track.id}" ${track.mute ? 'checked' : ''}> mute</label></div>
      <div class="lane" data-lane="${track.id}" style="min-width:${dur * px}px"></div>`;
    const lane = row.querySelector('.lane');
    for (const clip of state.clips.filter(c => c.trackId === track.id)) {
      const el = document.createElement('div');
      el.className = 'clip ' + track.kind + ((clip.id === state.selected || (state.selectedIds || []).includes(clip.id)) ? ' sel' : '');
      el.style.left = clip.start * px + 'px';
      el.style.width = Math.max(26, clip.duration * px) + 'px';
      el.innerHTML = `<span class="name">${clip.name}</span><canvas></canvas><span class="edge"></span>`;
      el.title = `${clip.name} · ${fmt(clip.start)} → ${fmt(clip.start + clip.duration)}`;
      lane.appendChild(el);
      waveform(el.querySelector('canvas'), clip);
      el.addEventListener('pointerdown', e => startDrag(e, clip, el));
    }
    $('tracks').appendChild(row);
  }
  document.querySelectorAll('[data-trackvol]').forEach(inp => inp.oninput = () => {
    state.tracks.find(t => t.id === inp.dataset.trackvol).vol = inp.value / 100; autosave();
  });
  document.querySelectorAll('[data-trackmute]').forEach(inp => inp.onchange = () => {
    state.tracks.find(t => t.id === inp.dataset.trackmute).mute = inp.checked; autosave();
  });
  movePlayhead();
}
function movePlayhead() {
  document.querySelectorAll('.lane').forEach(lane => {
    let ph = lane.querySelector('.ph');
    if (!ph) { ph = document.createElement('div'); ph.className = 'ph';
      ph.style.cssText = 'position:absolute;top:0;bottom:0;width:2px;background:#ffcf3f;z-index:5;pointer-events:none';
      lane.appendChild(ph); }
    ph.style.left = state.playhead * state.zoom + 'px';
  });
  $('timeNow').textContent = fmt(state.playhead);
}
function startDrag(e, clip, el) {
  if (e.shiftKey) {
    state.selectedIds = state.selectedIds || [];
    state.selectedIds = state.selectedIds.includes(clip.id)
      ? state.selectedIds.filter(id => id !== clip.id) : [...state.selectedIds, clip.id];
    state.selected = clip.id; renderTimeline();
    say(state.selectedIds.length + ' clip(s) selected — drag moves them together.');
    return;
  }
  if (!(state.selectedIds || []).includes(clip.id)) state.selectedIds = [clip.id];
  state.selected = clip.id; renderTimeline();
  const trimming = e.target.classList.contains('edge');
  const x0 = e.clientX, start0 = clip.start, dur0 = clip.duration;
  const starts = new Map(state.clips.filter(c => state.selectedIds.includes(c.id))
    .map(c => [c.id, c.start]));
  commit();
  const move = ev => {
    const dt = (ev.clientX - x0) / state.zoom;
    if (trimming) {
      const buf = buffers.get(clip.id);
      Object.assign(clip, F.trimClip(Object.assign({}, clip, { duration: dur0 }), 'right', dt, buf ? buf.duration : null));
    } else {
      for (const c of state.clips) if (starts.has(c.id))
        c.start = Math.max(0, starts.get(c.id) + dt);
    }
    renderTimeline();
  };
  const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); autosave(); };
  addEventListener('pointermove', move); addEventListener('pointerup', up);
}
function renderChangers() {
  $('changers').innerHTML = Object.entries(F.VOICE_CHANGERS).map(([id, p]) =>
    `<button data-changer="${id}">${p.label}</button>`).join('');
  document.querySelectorAll('[data-changer]').forEach(b =>
    b.onclick = () => applyChanger(b.dataset.changer));
}
function applyChanger(id) {
  commit();
  const p = JSON.parse(JSON.stringify(F.VOICE_CHANGERS[id]));
  const keepRate = state.fx.rate;
  Object.assign(state.fx, p); delete state.fx.label; state.fx.rate = keepRate;
  syncFx(); autosave();
  say(`🎭 Voice: ${F.VOICE_CHANGERS[id].label}. Press Play — character effect, not a clone of anyone.`);
}
function renderMarkers() {
  const box = $('markers'); if (!box) return;
  box.innerHTML = (state.markers || []).map(m =>
    `<button data-marker="${m.id}">⚑ ${m.label} · ${fmt(m.time)}</button>`).join('');
  box.querySelectorAll('[data-marker]').forEach(b => b.onclick = () => {
    const m = state.markers.find(x => x.id === b.dataset.marker);
    if (m) { state.playhead = m.time; renderTimeline(); }
  });
}
function renderSequencer() {
  const grid = $('seqGrid'); if (!grid) return;
  const pattern = state.pattern || F.patternFromBeat(beat);
  grid.innerHTML = F.SEQ_ROWS.map(row =>
    `<div class="srow"><span class="slabel">${row}</span>` +
    pattern[row].map((on, s) =>
      `<button class="step ${on ? 'on' : ''} ${s % 4 === 0 ? 'beat4' : ''}"
        data-seq="${row}:${s}" aria-label="${row} step ${s + 1}"></button>`).join('') +
    '</div>').join('');
  grid.querySelectorAll('[data-seq]').forEach(b => b.onclick = () => {
    commit();
    const [row, s] = b.dataset.seq.split(':');
    state.pattern = F.toggleStep(state.pattern || F.patternFromBeat(beat), row, +s);
    renderSequencer(); autosave();
    say(`🥁 ${row} step ${+s + 1} ${state.pattern[row][+s] ? 'on' : 'off'} — your pattern now plays.`);
  });
  const piano = $('pianoGrid'); if (!piano) return;
  const rows = [];
  for (let i = 11; i >= 0; i--) rows.push(beat.root + 24 + i);
  piano.innerHTML = rows.map(midi =>
    `<div class="srow"><span class="slabel">${F.noteName(midi)}</span>` +
    Array.from({ length: 16 }, (_, s) => {
      const on = (state.piano || []).some(n => n.step === s && n.midi === midi);
      return `<button class="step ${on ? 'on' : ''} ${s % 4 === 0 ? 'beat4' : ''}"
        data-piano="${s}:${midi}" aria-label="note ${F.noteName(midi)} step ${s + 1}"></button>`;
    }).join('') + '</div>').join('');
  piano.querySelectorAll('[data-piano]').forEach(b => b.onclick = () => {
    commit();
    const [s, midi] = b.dataset.piano.split(':').map(Number);
    state.piano = F.toggleNote(state.piano || [], s, midi);
    renderSequencer(); autosave();
    say(`🎹 ${F.noteName(midi)} at step ${s + 1} — piano roll melody active.`);
  });
}
function renderAutoInfo() {
  const el = $('autoInfo'); if (!el) return;
  const n = Object.values(state.automation || {}).reduce((a, p) => a + p.length, 0);
  el.textContent = n ? n + ' automation point(s)' : 'no automation yet';
}
function renderAll() { renderStyles(); renderPresets(); renderChangers();
  renderTimeline(); renderMarkers(); renderSequencer(); renderAutoInfo(); }

/* ---------- Editing operations ---------- */
const selClip = () => state.clips.find(c => c.id === state.selected);
function addClip(clip, buffer, dataUrl) {
  state.clips.push(clip);
  if (buffer) buffers.set(clip.id, buffer);
  if (dataUrl) bufferData.set(clip.id, dataUrl);
  state.selected = clip.id;
  renderTimeline();
}
function editOp(op) {
  const clip = selClip();
  commit();
  if (op === 'split') {
    const target = clip || state.clips.find(c => state.playhead > c.start && state.playhead < c.start + c.duration);
    if (!target) return say('Put the playhead inside a clip first. / Mets la tête de lecture dans un clip.');
    const parts = F.splitClip(target, state.playhead);
    if (parts.length < 2) return say('Too close to the edge to split.');
    state.clips = state.clips.flatMap(c => c.id === target.id ? parts : [c]);
    const buf = buffers.get(target.id), data = bufferData.get(target.id);
    parts.forEach(p => { if (buf) buffers.set(p.id, buf); if (data) bufferData.set(p.id, data); });
    state.selected = parts[1].id;
    say(`✂ Split at ${fmt(state.playhead)}.`);
  } else if (op === 'duplicate') {
    const ids = (state.selectedIds && state.selectedIds.length) ? state.selectedIds
      : clip ? [clip.id] : [];
    if (!ids.length) return say('Select a clip first.');
    for (const id of ids) {
      const src = state.clips.find(c => c.id === id); if (!src) continue;
      addClip(F.duplicateClip(src), buffers.get(src.id), bufferData.get(src.id));
    }
    say('Duplicated ' + ids.length + ' clip(s).');
  } else if (op === 'delete') {
    const ids = (state.selectedIds && state.selectedIds.length) ? state.selectedIds
      : clip ? [clip.id] : [];
    if (!ids.length) return say('Select a clip first.');
    state.clips = state.clips.filter(c => !ids.includes(c.id));
    state.selected = null; state.selectedIds = [];
    say('Deleted ' + ids.length + ' clip(s).');
  } else if (op === 'quantize') {
    if (!state.clips.length) return say('No clips to quantize yet.');
    state.clips = F.quantizeClips(state.clips, state.bpm, 4, 1);
    say(`🧲 Clips snapped to the ${state.bpm} BPM 16th-note grid.`);
  } else if (op === 'fade') {
    if (!clip) return say('Select a clip first.');
    clip.fadeIn = 1; clip.fadeOut = 1; say('Fade in/out: 1s.');
  } else if (op === 'normalize') {
    let n = 0;
    for (const c of state.clips) {
      const buf = buffers.get(c.id); if (!buf) continue;
      c.gain = F.normalizeGain(buf.getChannelData(0), -1); n++;
    }
    state.beatVol = .95;
    say(n ? `Normalized ${n} clip(s) to -1 dB peak.` : 'Master level set. Import audio to normalize clips.');
  } else if (op === 'silence') {
    let removed = 0;
    for (const track of state.tracks) {
      for (const c of [...state.clips.filter(x => x.trackId === track.id)]) {
        const buf = buffers.get(c.id); if (!buf) continue;
        const data = buf.getChannelData(0);
        const from = Math.floor(c.offset * buf.sampleRate);
        const slice = data.subarray(from, from + Math.floor(c.duration * c.rate * buf.sampleRate));
        const regions = F.silenceRegions(slice, buf.sampleRate, .012, .3)
          .map(([a, b]) => [c.start + a / c.rate + .05, c.start + b / c.rate - .05])
          .filter(([a, b]) => b > a + .05)
          .sort((x, y) => y[0] - x[0]); // cut from the end so times stay valid
        for (const [a, b] of regions) {
          const before = state.clips.filter(x => x.trackId === track.id);
          const after = F.cutRange(before, a, b);
          after.forEach(nc => { if (!buffers.has(nc.id)) { buffers.set(nc.id, buf);
            if (bufferData.has(c.id)) bufferData.set(nc.id, bufferData.get(c.id)); } });
          state.clips = state.clips.filter(x => x.trackId !== track.id).concat(after);
          removed += b - a;
        }
      }
    }
    say(removed ? `Removed ${removed.toFixed(1)}s of silence.` :
      'No long silence found (import/record voice first). / Aucun long silence trouvé.');
  }
  renderTimeline(); autosave();
}

/* ---------- Import / record ---------- */
async function importFiles(files) {
  const ctx = ensureCtx();
  for (const file of files) {
    try {
      const arr = await file.arrayBuffer();
      const buf = await ctx.decodeAudioData(arr.slice(0));
      commit();
      const clip = F.makeClip('voice', state.playhead, buf.duration, 0, file.name.replace(/\.[^.]+$/, ''));
      let dataUrl = null;
      if (file.size < 4_000_000) dataUrl = await new Promise(res => {
        const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(file);
      });
      addClip(clip, buf, dataUrl);
      say(`Imported “${file.name}” (${buf.duration.toFixed(1)}s) on the Voice track.`);
    } catch (e) { say(`Could not decode ${file.name}. Try WAV/MP3/M4A.`); }
  }
  autosave();
}
let recorder = null;
async function toggleRecord() {
  if (recorder) { recorder.stop(); return; }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const chunks = [];
    recorder = new MediaRecorder(stream);
    recorder.ondataavailable = e => chunks.push(e.data);
    recorder.onstop = async () => {
      stream.getTracks().forEach(t => t.stop());
      $('recordBtn').classList.remove('on'); $('recordBtn').textContent = '● Record voice';
      const blob = new Blob(chunks, { type: recorder.mimeType });
      recorder = null;
      await importFiles([new File([blob], 'voice-take.webm', { type: blob.type })]);
    };
    recorder.start();
    $('recordBtn').classList.add('on'); $('recordBtn').textContent = '■ Stop recording';
    status('Recording… sing/rap now');
  } catch (e) { say('Microphone refused or unavailable. / Micro refusé ou indisponible.'); }
}

/* ---------- Export ---------- */
async function exportWav() {
  say('Rendering WAV…');
  const dur = projectDuration(), rate = 44100;
  const ctx = new OfflineAudioContext(2, Math.ceil(dur * rate), rate);
  const masterOff = ctx.createGain();
  masterOff.gain.value = .95 * (state.masterGainVal || 1); masterOff.connect(ctx.destination);
  const voiceIn = fxChain(ctx, masterOff, state.fx);
  const beatBus = ctx.createGain(); beatBus.connect(masterOff);
  const plain = ctx.createGain(); plain.connect(beatBus);
  scheduleDuckingAndAutomation(ctx, beatBus, voiceIn, 0, 0, dur);
  if (!state.clips.some(c => c.beat))
    scheduleBeat(ctx, plain, 0, 0, dur, effectiveBeat(), { beat: state.beatVol, bass: state.bassVol });
  scheduleClips(ctx, t => t.kind === 'voice' ? voiceIn : plain, 0, 0, dur);
  const rendered = await ctx.startRendering();
  const wav = F.encodeWav([rendered.getChannelData(0), rendered.getChannelData(1)], rate);
  download(new Blob([wav], { type: 'audio/wav' }), 'soniq-song.wav');
  say(`⬇ WAV exported (${dur.toFixed(1)}s, stereo 44.1 kHz).`);
}
async function exportStems() {
  say('Rendering stems (one WAV per track)…');
  const dur = projectDuration(), rate = 44100;
  for (const track of state.tracks) {
    const ctx = new OfflineAudioContext(2, Math.ceil(dur * rate), rate);
    const out = ctx.createGain(); out.gain.value = .95; out.connect(ctx.destination);
    const voiceIn = fxChain(ctx, out, state.fx);
    const plain = ctx.createGain(); plain.connect(out);
    if (track.kind === 'beat' && !state.clips.some(c => c.beat))
      scheduleBeat(ctx, plain, 0, 0, dur, effectiveBeat(), { beat: state.beatVol, bass: state.bassVol });
    const saved = state.clips;
    state.clips = saved.filter(c => c.trackId === track.id);
    scheduleClips(ctx, t => t.kind === 'voice' ? voiceIn : plain, 0, 0, dur);
    state.clips = saved;
    const rendered = await ctx.startRendering();
    download(new Blob([F.encodeWav(
      [rendered.getChannelData(0), rendered.getChannelData(1)], rate)],
      { type: 'audio/wav' }), 'soniq-stem-' + track.id + '.wav');
    await new Promise(r => setTimeout(r, 350));
  }
  say('⬇ Stems exported: voice / beat / effects WAV files.');
}
function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function exportProject() {
  const proj = JSON.parse(snapshot());
  proj.app = F.APP_ID; proj.version = 1;
  proj.audio = {};
  for (const c of state.clips) if (bufferData.has(c.id)) proj.audio[c.id] = bufferData.get(c.id);
  download(new Blob([JSON.stringify(proj)], { type: 'application/json' }), 'soniq-project.json');
  say('Project JSON exported (audio under 4 MB per file is embedded).');
}
async function importProject(file) {
  try {
    const proj = JSON.parse(await file.text());
    if (!F.isProjectApp(proj)) throw new Error('not a Soniq project'); // legacy FlowForge projects accepted
    commit(); restore(JSON.stringify(proj));
    const ctx = ensureCtx();
    for (const [id, dataUrl] of Object.entries(proj.audio || {})) {
      const arr = await (await fetch(dataUrl)).arrayBuffer();
      buffers.set(id, await ctx.decodeAudioData(arr));
      bufferData.set(id, dataUrl);
    }
    renderTimeline(); say('Project imported.');
  } catch (e) { say('Import failed: ' + e.message); }
}

/* ---------- Analysis / auto-mix / master ---------- */
function selectedBuffer() {
  const clip = selClip() || state.clips.find(c => buffers.has(c.id));
  return clip ? { clip, buf: buffers.get(clip.id) } : null;
}
function analyzeSelected(silent) {
  const found = selectedBuffer();
  if (!found || !found.buf) {
    if (!silent) say('Import or record audio first, then Analyze. / Importe ou enregistre un son d’abord.');
    return null;
  }
  const { clip, buf } = found;
  const from = Math.floor(clip.offset * buf.sampleRate);
  const data = buf.getChannelData(0).subarray(from,
    from + Math.floor(clip.duration * clip.rate * buf.sampleRate));
  const an = F.analyzeAudio(data, buf.sampleRate);
  state.analysis = an;
  $('analysisOut').textContent =
`Clip: ${clip.name} · ${an.duration.toFixed(1)}s
BPM ≈ ${an.bpm || '?'} (confidence ${Math.round(an.bpmConfidence * 100)}%) · Key ≈ ${an.key} ${an.mode} (${Math.round(an.keyConfidence * 100)}%)
Loudness ≈ ${an.loudnessDb.toFixed(1)} dBFS RMS · Peak ${an.peakDb.toFixed(1)} dB · Crest ${an.crestDb.toFixed(1)} dB
Brightness (centroid) ${Math.round(an.spectralCentroidHz)} Hz · Dominant ${Math.round(an.dominantHz)} Hz
Silences: ${an.silences.length} region(s)${an.silences.slice(0, 4).map(s => ' ' + fmt(s[0]) + '–' + fmt(s[1])).join('')}
Sections: ${an.sections.map(s => fmt(s.start) + ' ' + s.level).join(' · ')}
${an.clippedSamples > 10 ? '⚠ Clipping detected — re-record quieter if possible.\n' : ''}Estimates from local DSP — trust your ears for the final call.`;
  if (!silent) say(`🔎 ${clip.name}: ≈${an.bpm} BPM, ${an.key} ${an.mode}, ` +
    `${an.loudnessDb.toFixed(1)} dB loudness, ${an.silences.length} silence(s).`);
  return an;
}
function autoMix() {
  commit();
  const voice = analyzeSelected(true);
  const plan = F.autoMixPlan(voice, null);
  state.voiceVol = clamp(plan.voiceGain, 0, 2);
  state.beatVol = clamp(plan.beatGain, 0, 1.5);
  state.bassVol = clamp(plan.bassGain, 0, 2);
  Object.assign(state.fx, { low: plan.eq.low, mid: plan.eq.mid, high: plan.eq.high,
    comp: plan.comp, deesser: plan.deesser, gate: plan.gate });
  state.ducking = true; $('ducking').checked = true;
  syncControls(); autosave();
  say('✨ Auto-mix applied: voice/beat levels, EQ, compression, de-esser, gate, ' +
      'ducking on. ' + (plan.notes.length ? plan.notes.join(' · ') : 'Levels already balanced.'));
}
function masterTrack() {
  commit();
  const found = selectedBuffer();
  if (found && found.buf) {
    state.masterGainVal = F.masterGain(found.buf.getChannelData(0), -14);
  } else state.masterGainVal = 1.15;
  autosave();
  say(`🎚 Master gain ×${state.masterGainVal.toFixed(2)} toward −14 dB loudness ` +
      '(peak-safe). Applied to playback and WAV export.');
}
function addMarkerHere(label) {
  commit();
  state.markers = [...(state.markers || []),
    F.makeMarker(state.playhead, label || 'Marker')].sort((x, y) => x.time - y.time);
  renderMarkers(); autosave();
  say(`⚑ Marker “${label || 'Marker'}” at ${fmt(state.playhead)}.`);
}

/* ---------- Assistant ---------- */
function say(text, me) {
  const d = document.createElement('p');
  d.className = 'msg ' + (me ? 'me' : 'bot'); d.textContent = text;
  $('chat').appendChild(d); $('chat').scrollTop = 1e9;
}
function applyCommands(cmds, original) {
  if (!cmds.length) {
    say('I did not catch that. Try: “mets en mode techno”, “coupe à 0:12”, “plus de basse”, ' +
        '“enlève les silences”, “crée un rap sur mes rêves”, “change l’instru”.');
    return;
  }
  commit();
  const done = [];
  for (const c of cmds) {
    if (c.type === 'setStyle') { setStyle(c.style); done.push('style → ' + F.styleById(c.style).name); }
    else if (c.type === 'newBeat') {
      if (c.style && c.style !== state.style) setStyle(c.style);
      state.seed = Math.floor(Math.random() * 1e6);
      beat = F.generateBeat(state.style, state);
      done.push('new beat variation (seed ' + state.seed + ')');
    }
    else if (c.type === 'adjust') {
      if (c.target === 'bass') state.bassVol = clamp(state.bassVol + c.delta, 0, 2);
      if (c.target === 'voice') state.voiceVol = clamp(state.voiceVol + c.delta, 0, 2);
      if (c.target === 'beat') state.beatVol = clamp(state.beatVol + c.delta, 0, 1.5);
      done.push(c.target + ' ' + (c.delta > 0 ? 'louder' : 'quieter'));
    }
    else if (c.type === 'effect') {
      state.fx[c.name] = clamp(state.fx[c.name] + c.delta, 0, 1);
      done.push(c.name + ' → ' + Math.round(state.fx[c.name] * 100) + '%');
    }
    else if (c.type === 'preset') { applyPreset(c.preset); done.push('preset ' + c.preset); }
    else if (c.type === 'normalize') { editOp('normalize'); done.push('normalized'); }
    else if (c.type === 'removeSilence') { editOp('silence'); done.push('silences removed'); }
    else if (c.type === 'tempo') {
      state.bpm = clamp(c.bpm || state.bpm + c.delta, 40, 220);
      beat = F.generateBeat(state.style, state); done.push('tempo → ' + state.bpm + ' BPM');
    }
    else if (c.type === 'split') { state.playhead = c.at; editOp('split'); done.push('split at ' + fmt(c.at)); }
    else if (c.type === 'cutRange' && c.from != null) {
      for (const track of state.tracks) {
        const before = state.clips.filter(x => x.trackId === track.id);
        state.clips = state.clips.filter(x => x.trackId !== track.id)
          .concat(F.cutRange(before, c.from, c.to));
      }
      done.push(`cut ${fmt(c.from)} → ${fmt(c.to)}`);
    }
    else if (c.type === 'duplicate') { editOp('duplicate'); done.push('duplicated'); }
    else if (c.type === 'delete') { editOp('delete'); done.push('deleted'); }
    else if (c.type === 'fade') { const cl = selClip(); if (cl) { cl.fadeIn = cl.fadeOut = c.seconds; } done.push('fade ' + c.seconds + 's'); }
    else if (c.type === 'loopChorus') {
      const cl = selClip() || state.clips.find(x => x.trackId === 'voice');
      if (cl) { const copy = F.duplicateClip(cl);
        addClip(copy, buffers.get(cl.id), bufferData.get(cl.id)); }
      $('loop').checked = true; done.push('chorus looped (clip duplicated + loop on)');
    }
    else if (c.type === 'metronome') { $('metro').checked = !$('metro').checked;
      done.push('metronome ' + ($('metro').checked ? 'on' : 'off')); }
    else if (c.type === 'createSong' || c.type === 'lyrics') {
      if (c.style) setStyle(c.style);
      state.theme = c.theme || state.theme || 'mes rêves'; state.lang = c.lang || 'fr';
      const song = F.generateLyrics(state.theme, state.lang, state.style);
      state.lyrics = song.lines.join('\n');
      done.push('song structure: ' + song.structure.join(' → ') + ' (lyrics written below)');
    }
    else if (c.type === 'rhyme') {
      const pool = [...F.RHYME_ENDINGS.fr, ...F.RHYME_ENDINGS.en,
        ...(state.lyrics.match(/[A-Za-zÀ-ÿ']+/g) || [])];
      const r = F.findRhymes(c.word, pool);
      done.push('rhymes for “' + c.word + '”: ' + (r.length ? r.join(', ') : 'try another ending'));
    }
    else if (c.type === 'voiceChanger') { applyChanger(c.preset); done.push('voice → ' + c.preset); }
    else if (c.type === 'analyze') { analyzeSelected(); done.push('analysis done'); }
    else if (c.type === 'autoMix') { autoMix(); done.push('auto-mix'); }
    else if (c.type === 'master') { masterTrack(); done.push('mastered'); }
    else if (c.type === 'ducking') { state.ducking = true; $('ducking').checked = true;
      done.push('ducking on'); }
    else if (c.type === 'quantize') { editOp('quantize'); done.push('quantized'); }
    else if (c.type === 'marker') { addMarkerHere(c.label); done.push('marker added'); }
    else if (c.type === 'harmony') { state.fx.harmony = clamp((state.fx.harmony || 0) + .35, 0, 1);
      state.fx.double = clamp((state.fx.double || 0) + .3, 0, 1); done.push('harmonies + doubling up'); }
    else if (c.type === 'gate') { state.fx.gate = clamp((state.fx.gate || 0) + .3, 0, 1);
      done.push('noise gate up'); }
    else if (c.type === 'deesser') { state.fx.deesser = clamp((state.fx.deesser || 0) + .3, 0, 1);
      done.push('de-esser up'); }
    else if (c.type === 'pan') { state.fx.pan = c.value; done.push('pan → ' + c.value); }
    else if (c.type === 'exportStems') { exportStems(); done.push('exporting stems'); }
    else if (c.type === 'exportWav') { exportWav(); done.push('exporting WAV'); }
    else if (c.type === 'play') { play(); done.push('playing'); }
    else if (c.type === 'stop') { stop(); done.push('stopped'); }
    else if (c.type === 'undo') { undo(); done.push('undo'); }
    else if (c.type === 'redo') { redo(); done.push('redo'); }
  }
  syncControls(); renderAll(); autosave();
  say('✅ ' + done.join(' · '));
}
async function askAI(text) {
  const provider = $('aiProvider').value;
  if (provider === 'local') return null;
  const model = $('aiModel').value.trim() || 'openrouter/free';
  let url, headers = { 'Content-Type': 'application/json' };
  if (provider === 'openrouter') {
    if (!(model.endsWith(':free') || model === 'openrouter/free'))
      throw new Error('Only free OpenRouter models (:free) are accepted.');
    url = 'https://openrouter.ai/api/v1/chat/completions';
    headers.Authorization = 'Bearer ' + $('aiKey').value;
  } else if (provider === 'ollama') {
    url = 'http://localhost:11434/v1/chat/completions';
  } else {
    url = 'http://localhost:3001/v1/chat/completions';
    if ($('aiKey').value) headers.Authorization = 'Bearer ' + $('aiKey').value;
  }
  const res = await fetch(url, { method: 'POST', headers, body: JSON.stringify({
    model: provider === 'ollama' ? (model === 'openrouter/free' ? 'llama3.2' : model) : model,
    messages: [
      { role: 'system', content: 'You plan music edits. Reply ONLY with a JSON array of steps, ' +
        'each {"type": "..."} using types: setStyle(style), newBeat, adjust(target,delta), ' +
        'effect(name,delta), preset, voiceChanger(preset), normalize, removeSilence, tempo(bpm), ' +
        'split(at), cutRange(from,to), duplicate, delete, fade, loopChorus, createSong(theme,lang), ' +
        'analyze, autoMix, master, ducking, quantize, marker(label), harmony, gate, deesser, ' +
        'exportWav, exportStems. Max 8 steps. No explanation, no markdown.' },
      { role: 'user', content: text }
    ] }) });
  if (!res.ok) throw new Error(provider + ' HTTP ' + res.status);
  const data = await res.json();
  return data.choices && data.choices[0] && data.choices[0].message.content;
}
async function handleChat(text) {
  if (!text.trim()) return;
  say(text, true);
  const ctx = { playhead: state.playhead, style: state.style };
  const plan = F.parsePlan(text, ctx);
  const local = plan.flatMap(s => s.commands);
  if (local.length || $('aiProvider').value === 'local') {
    if (plan.length > 1) say('🧭 Plan: ' + plan.map((s, i) => (i + 1) + '. ' + s.text).join(' → '));
    applyCommands(local, text); return;
  }
  say('Asking the free AI…');
  try {
    const reply = await askAI(text);
    if (!reply) { applyCommands([], text); return; }
    say('AI suggests: ' + reply);
    let cmds = [];
    try { cmds = F.validateAiPlan(JSON.parse(reply)); } catch (e) { /* plain text */ }
    if (!cmds.length)
      cmds = F.parsePlan(reply, { playhead: state.playhead, style: state.style })
        .flatMap(s => s.commands);
    if (cmds.length) applyCommands(cmds, reply);
    else { state.lyrics = reply; syncControls(); autosave(); }
  } catch (e) {
    say('AI unavailable (' + e.message + '). Local engine still works — try a direct command.');
  }
}

/* ---------- Demo ---------- */
function demo() {
  commit();
  setStyle('trap');
  state.lyrics = F.generateLyrics('mes rêves', 'fr', 'trap').lines.join('\n');
  state.theme = 'mes rêves'; state.lang = 'fr';
  const clip = F.makeClip('beat', 0, beat.duration * 2, 0, 'Trap beat ×2');
  clip.beat = { style: state.style, seed: state.seed, bpm: state.bpm, root: state.root,
                intensity: state.intensity, bars: state.bars };
  addClip(clip);
  state.markers = [F.makeMarker(0, 'Intro'),
    F.makeMarker(beat.duration / 2, 'Verse'), F.makeMarker(beat.duration, 'Chorus')];
  syncControls(); renderAll(); autosave();
  say('🎧 Demo ready: trap beat on the timeline + French rap lyrics below. ' +
      'Press Play, record your voice over it, then say “mets en mode techno” to transform it.');
}

/* ---------- Wiring ---------- */
function init() {
  try {
    const saved = localStorage.getItem(F.AUTOSAVE_KEY) ||
      localStorage.getItem(F.LEGACY_AUTOSAVE_KEY); // pre-rename autosave
    if (saved) restore(saved);
  } catch (e) { /* fresh start */ }
  renderAll(); syncControls();
  $('playBtn').onclick = () => playing ? stop() : play();
  $('stopBtn').onclick = () => { stop(); state.playhead = 0; renderTimeline(); };
  $('recordBtn').onclick = toggleRecord;
  $('importAudio').onchange = e => importFiles([...e.target.files]);
  $('importProj').onchange = e => e.target.files[0] && importProject(e.target.files[0]);
  $('exportWavBtn').onclick = exportWav;
  $('exportProjBtn').onclick = exportProject;
  $('undoBtn').onclick = undo; $('redoBtn').onclick = redo;
  $('demoBtn').onclick = demo;
  $('bpm').onchange = () => { commit(); state.bpm = clamp(+$('bpm').value || 120, 40, 220);
    beat = F.generateBeat(state.style, state); renderAll(); autosave(); };
  $('zoom').oninput = () => { state.zoom = +$('zoom').value; renderTimeline(); };
  $('root').onchange = () => { state.root = clamp(+$('root').value || 43, 36, 60);
    beat = F.generateBeat(state.style, state); renderAll(); autosave(); };
  $('intensity').oninput = () => { state.intensity = $('intensity').value / 100;
    beat = F.generateBeat(state.style, state); renderStyles(); autosave(); };
  $('bars').onchange = () => { state.bars = clamp(+$('bars').value || 4, 1, 16);
    beat = F.generateBeat(state.style, state); renderAll(); autosave(); };
  $('seed').onchange = () => { state.seed = +$('seed').value || 1;
    beat = F.generateBeat(state.style, state); renderAll(); autosave(); };
  $('newBeatBtn').onclick = () => { commit(); state.seed = Math.floor(Math.random() * 1e6);
    beat = F.generateBeat(state.style, state); syncControls(); renderAll(); autosave();
    say('🎲 New ' + beat.name + ' variation, seed ' + state.seed + '.'); };
  $('beatToTrackBtn').onclick = () => {
    commit();
    const clip = F.makeClip('beat', state.playhead, beat.duration, 0, beat.name + ' beat');
    clip.beat = { style: state.style, seed: state.seed, bpm: state.bpm, root: state.root,
                  intensity: state.intensity, bars: state.bars };
    addClip(clip); autosave(); say('Beat placed on the timeline at ' + fmt(clip.start) + '.');
  };
  $('beatVol').oninput = () => { state.beatVol = $('beatVol').value / 100; autosave(); };
  $('bassVol').oninput = () => { state.bassVol = $('bassVol').value / 100; autosave(); };
  $('voiceVol').oninput = () => { state.voiceVol = $('voiceVol').value / 100; autosave(); };
  document.querySelectorAll('[data-fx]').forEach(inp => inp.oninput = () => {
    const k = inp.dataset.fx;
    state.fx[k] = ['reverb','delay','distortion','chorus','rate','ringmod','gate',
      'deesser','harmony','double','pan'].includes(k) ? inp.value / 100
      : k === 'peqQ' ? inp.value / 10 : +inp.value;
    autosave();
  });
  document.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => editOp(b.dataset.edit));
  $('ruler').onclick = e => {
    const rect = $('ruler').getBoundingClientRect();
    state.playhead = clamp((e.clientX - rect.left - 130) / state.zoom, 0, projectDuration());
    renderTimeline();
  };
  $('analyzeBtn').onclick = () => analyzeSelected();
  $('automixBtn').onclick = autoMix;
  $('masterBtn').onclick = masterTrack;
  $('stemsBtn').onclick = exportStems;
  $('ducking').onchange = () => { state.ducking = $('ducking').checked; autosave();
    say('Ducking ' + (state.ducking ? 'on — beat dips under your voice.' : 'off.')); };
  $('markerBtn').onclick = () => addMarkerHere(
    ['Intro','Verse','Chorus','Bridge','Outro'][(state.markers || []).length % 5]);
  $('seqClearBtn').onclick = () => { commit(); state.pattern = null;
    renderSequencer(); autosave(); say('Pattern reset to the generated beat.'); };
  $('pianoClearBtn').onclick = () => { commit(); state.piano = [];
    renderSequencer(); autosave(); say('Piano roll cleared — generated melody is back.'); };
  $('autoAddBtn').onclick = () => {
    commit();
    const param = $('autoParam').value;
    const value = param === 'volume' ? state.beatVol
      : param === 'pan' ? (state.fx.pan || 0) : state.fx.reverb;
    state.automation[param] = F.addAutomationPoint(
      state.automation[param], state.playhead, value);
    renderAutoInfo(); autosave();
    say(`📈 Automation: ${param} = ${(+value).toFixed(2)} at ${fmt(state.playhead)}.`);
  };
  $('autoClearBtn').onclick = () => { commit();
    state.automation = { volume:[], pan:[], reverb:[] };
    renderAutoInfo(); autosave(); say('Automation cleared.'); };
  if (state.ducking) $('ducking').checked = true;
  $('chatSend').onclick = () => { handleChat($('chatInput').value); $('chatInput').value = ''; };
  $('chatInput').addEventListener('keydown', e => { if (e.key === 'Enter') $('chatSend').click(); });
  document.querySelectorAll('[data-say]').forEach(b => b.onclick = () => handleChat(b.dataset.say));
  $('lyricsBtn').onclick = () => {
    commit();
    state.theme = $('theme').value || 'mes rêves'; state.lang = $('lang').value;
    state.lyrics = F.generateLyrics(state.theme, state.lang, state.style).lines.join('\n');
    syncControls(); flowInfo(); autosave();
  };
  $('lyrics').oninput = () => { state.lyrics = $('lyrics').value; flowInfo(); autosave(); };
  $('rhymeBtn').onclick = () => {
    const words = state.lyrics.trim().split(/\s+/);
    handleChat('rime ' + (words[words.length - 1] || 'lumière'));
  };
  addEventListener('keydown', e => {
    if (e.target.matches('input,textarea,select')) return;
    if (e.code === 'Space') { e.preventDefault(); playing ? stop() : play(); }
    if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); undo(); }
    if ((e.ctrlKey || e.metaKey) && e.key === 'y') { e.preventDefault(); redo(); }
  });
  say('Salut ! Importe un son ou appuie sur Demo song, puis dis-moi quoi changer : ' +
      '“mets en mode techno”, “coupe à 0:12”, “plus de basse”, “crée un rap sur mes rêves”.');
  flowInfo();
}
function flowInfo() {
  const lines = state.lyrics.split('\n').filter(l => l.trim() && !l.startsWith('['));
  if (!lines.length) { $('flowInfo').textContent = ''; return; }
  const syl = lines.map(F.syllables);
  const avg = (syl.reduce((a, b) => a + b, 0) / syl.length).toFixed(1);
  $('flowInfo').textContent = `${lines.length} lines · ~${avg} syllables/line · ` +
    `at ${state.bpm} BPM ≈ ${(60 / state.bpm * 4).toFixed(1)}s per bar`;
}
document.addEventListener('DOMContentLoaded', init);
