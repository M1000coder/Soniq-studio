/* Soniq Studio core — deterministic, dependency-free, MIT.
   Works in browser (window.Soniq) and Node (module.exports).
   Renamed from FlowForge Studio: window.FlowForge stays as a legacy alias,
   and old FlowForge project files / autosaves still load. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else { root.Soniq = api; root.FlowForge = api; /* legacy alias */ }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const APP_ID = 'soniq-studio';
  const LEGACY_APP_IDS = ['flowforge-studio']; // pre-rename project files
  const AUTOSAVE_KEY = 'soniq-autosave';
  const LEGACY_AUTOSAVE_KEY = 'flowforge-autosave';
  const isProjectApp = proj => !!proj && (proj.app === APP_ID || LEGACY_APP_IDS.includes(proj.app));

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const dbToGain = db => Math.pow(10, db / 20);
  const gainToDb = g => 20 * Math.log10(Math.max(1e-9, g));
  const midiToFreq = m => 440 * Math.pow(2, (m - 69) / 12);
  const NOTE_NAMES = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
  const noteName = m => NOTE_NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);

  function hashSeed(str) {
    let h = 2166136261;
    for (let i = 0; i < String(str).length; i++) { h ^= String(str).charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function rng(seed) {
    let a = (typeof seed === 'number' ? seed >>> 0 : hashSeed(seed || 'soniq')) || 1;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const pick = (r, arr) => arr[Math.floor(r() * arr.length)];

  /* ---------- Instrumental library (all procedural, original, licence-free) ---------- */
  const STYLES = [
    { id:'boom-bap', name:'Boom Bap Rap', family:'rap', bpm:90, swing:.12, root:45, mode:'minor', energy:.55,
      drums:{kick:[0,7,10],snare:[4,12],hat:[0,2,4,6,8,10,12,14],open:[14]}, bass:'root', chords:'jazz', melody:'sparse', wave:'triangle' },
    { id:'trap', name:'Trap', family:'rap', bpm:140, swing:0, root:43, mode:'minor', energy:.8,
      drums:{kick:[0,6,10],snare:[8],hat:[0,2,4,6,8,10,12,14],open:[15]}, bass:'808', chords:'dark', melody:'bell', wave:'sine' },
    { id:'drill', name:'Drill', family:'rap', bpm:142, swing:.04, root:42, mode:'minor', energy:.85,
      drums:{kick:[0,3,6,10,11],snare:[8],hat:[0,2,4,6,8,10,12,14],open:[]}, bass:'slide', chords:'dark', melody:'sparse', wave:'sawtooth' },
    { id:'phonk', name:'Phonk', family:'rap', bpm:132, swing:.08, root:44, mode:'minor', energy:.9,
      drums:{kick:[0,4,8,12],snare:[4,12],hat:[0,2,4,6,8,10,12,14],open:[6,14]}, bass:'cowbell', chords:'dark', melody:'cowbell', wave:'square' },
    { id:'techno', name:'Techno', family:'electronic', bpm:128, swing:0, root:41, mode:'minor', energy:.95,
      drums:{kick:[0,4,8,12],snare:[],hat:[2,6,10,14],open:[14]}, bass:'offbeat', chords:'stab', melody:'arp', wave:'sawtooth' },
    { id:'house', name:'House', family:'electronic', bpm:124, swing:.03, root:45, mode:'minor', energy:.8,
      drums:{kick:[0,4,8,12],snare:[4,12],hat:[2,6,10,14],open:[14]}, bass:'offbeat', chords:'house', melody:'arp', wave:'triangle' },
    { id:'edm', name:'EDM Festival', family:'electronic', bpm:128, swing:0, root:43, mode:'major', energy:1,
      drums:{kick:[0,4,8,12],snare:[4,12],hat:[0,2,4,6,8,10,12,14],open:[14]}, bass:'offbeat', chords:'big', melody:'lead', wave:'sawtooth' },
    { id:'pop', name:'Pop', family:'pop', bpm:112, swing:0, root:48, mode:'major', energy:.65,
      drums:{kick:[0,8],snare:[4,12],hat:[0,2,4,6,8,10,12,14],open:[]}, bass:'root', chords:'pop', melody:'lead', wave:'triangle' },
    { id:'lofi', name:'Lo-fi', family:'chill', bpm:76, swing:.18, root:46, mode:'minor', energy:.35,
      drums:{kick:[0,10],snare:[4,12],hat:[0,4,8,12],open:[]}, bass:'root', chords:'jazz', melody:'sparse', wave:'sine' },
    { id:'rock', name:'Rock', family:'rock', bpm:132, swing:0, root:45, mode:'minor', energy:.9,
      drums:{kick:[0,8,10],snare:[4,12],hat:[0,2,4,6,8,10,12,14],open:[14]}, bass:'eighths', chords:'power', melody:'lead', wave:'sawtooth' },
    { id:'cinematic', name:'Cinematic', family:'film', bpm:84, swing:0, root:43, mode:'minor', energy:.6,
      drums:{kick:[0,8],snare:[12],hat:[],open:[]}, bass:'root', chords:'big', melody:'sparse', wave:'triangle' },
    { id:'afrobeat', name:'Afrobeat', family:'world', bpm:104, swing:.06, root:47, mode:'major', energy:.75,
      drums:{kick:[0,6,8],snare:[4,12],hat:[0,2,4,6,8,10,12,14],open:[10]}, bass:'sync', chords:'pop', melody:'arp', wave:'triangle' }
  ];
  const styleById = id => STYLES.find(s => s.id === id) || STYLES[1];

  const PROGRESSIONS = {
    minor: [[0,3,7],[ -4,0,3],[-2,2,5],[ -5,-1,2]],
    major: [[0,4,7],[ -3,0,4],[ -5,-1,2],[ -7,-3,0]],
    dark:  [[0,3,7],[0,3,7],[-1,2,6],[-4,0,3]],
    jazz:  [[0,3,7,10],[-4,0,3,7],[-2,2,5,9],[-5,-1,2,5]],
    house: [[0,3,7],[ -2,2,5],[-4,0,3],[ -5,-1,2]],
    pop:   [[0,4,7],[ -3,0,4],[ -7,-3,0],[ -5,-1,2]],
    big:   [[0,7,12],[ -4,3,7],[-2,5,9],[ -5,2,7]],
    power: [[0,7,12],[0,7,12],[-4,3,7],[-2,5,9]],
    stab:  [[0,3,7],[0,3,7],[0,3,7],[-1,2,6]]
  };

  /* Generate a 4-bar (64-step) arrangement. Deterministic for a given seed. */
  function generateBeat(styleId, opts) {
    opts = opts || {};
    const st = styleById(styleId);
    const seed = opts.seed != null ? opts.seed : 1;
    const r = rng(st.id + ':' + seed);
    const bpm = opts.bpm || st.bpm;
    const root = opts.root != null ? opts.root : st.root;
    const intensity = clamp(opts.intensity != null ? opts.intensity : st.energy, 0, 1);
    const bars = opts.bars || 4;
    const stepsPerBar = 16, total = bars * stepsPerBar;
    const prog = PROGRESSIONS[st.chords] || PROGRESSIONS.minor;
    const events = [];
    const push = (step, type, midi, dur, vel) => events.push({ step, type, midi: midi || 0, dur: dur || 1, vel: clamp(vel == null ? .9 : vel, 0, 1) });

    for (let bar = 0; bar < bars; bar++) {
      const chord = prog[bar % prog.length].map(n => root + 12 + n);
      const bassRoot = root + (prog[bar % prog.length][0]);
      const fill = bar === bars - 1 && intensity > .45;
      for (let s = 0; s < stepsPerBar; s++) {
        const g = bar * stepsPerBar + s;
        if (st.drums.kick.includes(s) && r() < .25 + intensity * .75) push(g, 'kick', 0, 1, 1);
        if (st.drums.snare.includes(s)) push(g, 'snare', 0, 1, .95);
        if (st.drums.hat.includes(s) && r() < .35 + intensity * .65) push(g, 'hat', 0, .5, .45 + r() * .4);
        if (st.drums.open.includes(s) && intensity > .4) push(g, 'openhat', 0, 2, .6);
        if (fill && s >= 12 && s % 2 === 0) push(g, 'snare', 0, .5, .5 + (s - 12) * .12);
        // bass patterns
        if (st.bass === '808' && [0,6,10].includes(s)) push(g, 'bass', bassRoot, s === 10 ? 5 : 3, 1);
        else if (st.bass === 'slide' && [0,3,6,10,11].includes(s)) push(g, 'bass', bassRoot + (s === 11 ? 3 : 0), 2, .95);
        else if (st.bass === 'offbeat' && s % 4 === 2) push(g, 'bass', bassRoot, 2, .95);
        else if (st.bass === 'eighths' && s % 2 === 0) push(g, 'bass', bassRoot, 1, .8);
        else if (st.bass === 'sync' && [0,3,6,8,11,14].includes(s)) push(g, 'bass', bassRoot + (s === 14 ? 7 : 0), 1.5, .85);
        else if (st.bass === 'cowbell' && [0,4,8,12].includes(s)) push(g, 'bass', bassRoot, 3, .9);
        else if (st.bass === 'root' && [0,8].includes(s)) push(g, 'bass', bassRoot, 6, .85);
        // chords
        if (st.chords === 'stab' && [0,6,10].includes(s)) chord.forEach(n => push(g, 'chord', n, 1, .5));
        else if (s === 0) chord.forEach(n => push(g, 'chord', n, stepsPerBar, .42));
        else if (st.family === 'pop' && s === 8) chord.forEach(n => push(g, 'chord', n, 8, .35));
        // melody
        const scale = st.mode === 'major' ? [0,2,4,7,9,12,14] : [0,3,5,7,10,12,15];
        if (st.melody === 'arp' && s % 2 === 0 && r() < .4 + intensity * .6)
          push(g, 'melody', root + 24 + scale[(g / 2 + bar) % scale.length], 1, .5);
        else if (st.melody === 'lead' && [0,3,6,8,11,14].includes(s) && r() < .75)
          push(g, 'melody', root + 24 + pick(r, scale), 2, .65);
        else if (st.melody === 'bell' && [0,7,10].includes(s) && r() < .8)
          push(g, 'melody', root + 36 + pick(r, scale), 3, .45);
        else if (st.melody === 'cowbell' && [0,3,6,8,11].includes(s))
          push(g, 'melody', root + 24 + [0,3,7,10,12][s % 5], 1, .55);
        else if (st.melody === 'sparse' && [0,10].includes(s) && r() < .7)
          push(g, 'melody', root + 24 + pick(r, scale), 4, .5);
      }
    }
    events.sort((a, b) => a.step - b.step);
    return { style: st.id, name: st.name, bpm, root, key: noteName(root), mode: st.mode,
             swing: st.swing, wave: st.wave, bars, steps: total, seed, intensity, events,
             duration: total * (60 / bpm / 4) };
  }

  /* ---------- Clip editing model (pure, testable) ---------- */
  let clipSeq = 1;
  function makeClip(trackId, start, duration, offset, name) {
    return { id: 'c' + (clipSeq++), trackId, start: +start || 0, duration: Math.max(.01, +duration || 1),
             offset: Math.max(0, +offset || 0), name: name || 'Clip', gain: 1, fadeIn: 0, fadeOut: 0, rate: 1, pitch: 0 };
  }
  function splitClip(clip, at) {
    if (at <= clip.start + .01 || at >= clip.start + clip.duration - .01) return [clip];
    const left = Object.assign({}, clip, { duration: at - clip.start });
    const right = Object.assign({}, clip, { id: 'c' + (clipSeq++), start: at,
      offset: clip.offset + (at - clip.start) * clip.rate, duration: clip.start + clip.duration - at });
    return [left, right];
  }
  function trimClip(clip, edge, delta, sourceDuration) {
    const c = Object.assign({}, clip);
    if (edge === 'left') {
      const d = clamp(delta, -c.offset / c.rate, c.duration - .05);
      c.start += d; c.offset += d * c.rate; c.duration -= d;
    } else {
      const maxDur = sourceDuration ? (sourceDuration - c.offset) / c.rate : 3600;
      c.duration = clamp(c.duration + delta, .05, Math.max(.05, maxDur));
    }
    return c;
  }
  function duplicateClip(clip, gap) {
    return Object.assign({}, clip, { id: 'c' + (clipSeq++),
      start: clip.start + clip.duration + (gap || 0) });
  }
  /* Remove [from,to] from a clip list on one track, closing the gap (ripple). */
  function cutRange(clips, from, to) {
    const out = [];
    for (const c of clips) {
      const end = c.start + c.duration;
      if (end <= from) { out.push(c); continue; }
      if (c.start >= to) { out.push(Object.assign({}, c, { start: c.start - (to - from) })); continue; }
      if (c.start < from) out.push(Object.assign({}, c, { duration: from - c.start }));
      if (end > to) out.push(Object.assign({}, c, { id: 'c' + (clipSeq++), start: from,
        offset: c.offset + (to - c.start) * c.rate, duration: end - to }));
    }
    return out.sort((a, b) => a.start - b.start);
  }

  /* ---------- Sample analysis ---------- */
  function peak(samples) { let p = 0; for (let i = 0; i < samples.length; i++) p = Math.max(p, Math.abs(samples[i])); return p; }
  function rms(samples) { let s = 0; for (let i = 0; i < samples.length; i++) s += samples[i] * samples[i];
    return samples.length ? Math.sqrt(s / samples.length) : 0; }
  function normalizeGain(samples, targetDb) {
    const p = peak(samples); if (!p) return 1;
    return clamp(dbToGain(targetDb == null ? -1 : targetDb) / p, .01, 32);
  }
  /* Silence regions [start,end] seconds below threshold for at least minDur. */
  function silenceRegions(samples, sampleRate, threshold, minDur) {
    threshold = threshold == null ? .01 : threshold; minDur = minDur == null ? .25 : minDur;
    const win = Math.max(1, Math.floor(sampleRate * .02)), regions = [];
    let start = -1;
    for (let i = 0; i < samples.length; i += win) {
      let p = 0; for (let j = i; j < Math.min(samples.length, i + win); j++) p = Math.max(p, Math.abs(samples[j]));
      if (p < threshold && start < 0) start = i;
      if ((p >= threshold || i + win >= samples.length) && start >= 0) {
        const end = p >= threshold ? i : samples.length;
        if ((end - start) / sampleRate >= minDur) regions.push([start / sampleRate, end / sampleRate]);
        start = -1;
      }
    }
    return regions;
  }
  function fadeGainAt(t, duration, fadeIn, fadeOut) {
    let g = 1;
    if (fadeIn > 0 && t < fadeIn) g = Math.min(g, t / fadeIn);
    if (fadeOut > 0 && t > duration - fadeOut) g = Math.min(g, Math.max(0, (duration - t) / fadeOut));
    return g;
  }
  /* 16-bit PCM WAV from array of Float32Array channels. Returns Uint8Array. */
  function encodeWav(channels, sampleRate) {
    const nCh = channels.length, len = channels[0].length;
    const buf = new ArrayBuffer(44 + len * nCh * 2), v = new DataView(buf);
    const wstr = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    wstr(0, 'RIFF'); v.setUint32(4, 36 + len * nCh * 2, true); wstr(8, 'WAVEfmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, nCh, true);
    v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * nCh * 2, true);
    v.setUint16(32, nCh * 2, true); v.setUint16(34, 16, true); wstr(36, 'data');
    v.setUint32(40, len * nCh * 2, true);
    let o = 44;
    for (let i = 0; i < len; i++) for (let c = 0; c < nCh; c++) {
      v.setInt16(o, clamp(channels[c][i], -1, 1) * 32767, true); o += 2;
    }
    return new Uint8Array(buf);
  }

  /* ---------- Voice / mix presets ---------- */
  const PRESETS = {
    clean:  { label:'Clean voice', eq:{low:0,mid:0,high:2}, comp:-18, reverb:.08, delay:0, distortion:0, chorus:0, pitch:0 },
    rap:    { label:'Rap vocal', eq:{low:-3,mid:2,high:4}, comp:-24, reverb:.14, delay:.12, distortion:.05, chorus:0, pitch:0 },
    techno: { label:'Techno voice', eq:{low:2,mid:-2,high:5}, comp:-20, reverb:.3, delay:.28, distortion:.18, chorus:.2, pitch:0 },
    radio:  { label:'Radio', eq:{low:-6,mid:5,high:3}, comp:-30, reverb:.03, delay:0, distortion:.08, chorus:0, pitch:0 },
    robot:  { label:'Robot', eq:{low:-2,mid:3,high:6}, comp:-22, reverb:.12, delay:.18, distortion:.3, chorus:.7, pitch:-4 },
    deep:   { label:'Deep / phonk', eq:{low:5,mid:0,high:-2}, comp:-20, reverb:.18, delay:.1, distortion:.12, chorus:0, pitch:-5 },
    bright: { label:'Bright pop', eq:{low:-2,mid:1,high:7}, comp:-20, reverb:.22, delay:.16, distortion:0, chorus:.15, pitch:2 },
    cave:   { label:'Big cave', eq:{low:0,mid:-2,high:1}, comp:-16, reverb:.75, delay:.4, distortion:0, chorus:.1, pitch:0 }
  };

  /* ---------- Lyrics / flow helpers (local, original templates) ---------- */
  const RHYME_ENDINGS = {
    fr: ['lumière','horizon','courage','silence','victoire','mémoire','tempête','promesse'],
    en: ['fire','higher','thunder','wonder','golden','broken','rising','lightning']
  };
  function syllables(line) {
    return (String(line).toLowerCase().match(/[aeiouyàâéèêëîïôöùûü]+/g) || []).length;
  }
  function rhymeKey(word) {
    const w = String(word).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z]/g, '');
    let i = w.length - 1;
    while (i >= 0 && !'aeiouy'.includes(w[i])) i--;
    while (i > 0 && 'aeiouy'.includes(w[i - 1])) i--;
    return i >= 0 ? w.slice(i) : w.slice(-3);
  }
  function findRhymes(word, pool) {
    const k = rhymeKey(word);
    return (pool || []).filter(w => w !== word && rhymeKey(w) === k);
  }
  function generateLyrics(theme, lang, styleId) {
    const t = (theme || (lang === 'fr' ? 'mes rêves' : 'my dreams')).trim();
    const ends = RHYME_ENDINGS[lang === 'fr' ? 'fr' : 'en'];
    const r = rng(t + styleId);
    const e = i => ends[(Math.floor(r() * ends.length) + i) % ends.length];
    if (lang === 'fr') return {
      title: t, structure: ['Intro','Couplet 1','Refrain','Couplet 2','Refrain','Outro'],
      lines: [
        '[Intro]', 'On allume le micro, ' + t + ' dans la ' + e(0),
        '[Couplet 1]',
        'Je pars de zéro, je construis pas à pas,',
        'Chaque nuit je répète, je ne recule pas,',
        'Le doute fait du bruit mais je garde le cap,',
        'Mon histoire s’écrit, je tiens le stylo, je rappe.',
        '[Refrain]',
        t.charAt(0).toUpperCase() + t.slice(1) + ', je le crie jusqu’à l’' + e(1) + ',',
        'On avance ensemble, on transforme la ' + e(2) + ',',
        'Si le vent se lève, on reste debout,',
        'Le cœur en moteur, on ira jusqu’au bout.',
        '[Couplet 2]',
        'Pas de raccourci, juste du travail vrai,',
        'Des erreurs, des leçons, et je recommencerai,',
        'La scène est petite mais le rêve est immense,',
        'Je transforme chaque chute en nouvelle ' + e(3) + '.',
        '[Refrain]', t.charAt(0).toUpperCase() + t.slice(1) + ', je le crie jusqu’à l’' + e(1) + ',',
        'On avance ensemble, on transforme la ' + e(2) + '.',
        '[Outro]', 'Micro éteint, mais la flamme reste allumée.'
      ] };
    return { title: t, structure: ['Intro','Verse 1','Chorus','Verse 2','Chorus','Outro'],
      lines: [
        '[Intro]', 'Turn the mic on, ' + t + ' in the ' + e(0),
        '[Verse 1]',
        'Started from zero, building step by step,',
        'Every night I practice, no regret,',
        'Doubt makes noise but I hold my line,',
        'Writing my story, one bar at a time.',
        '[Chorus]',
        t.charAt(0).toUpperCase() + t.slice(1) + ', shout it to the ' + e(1) + ',',
        'We move together through the ' + e(2) + ',',
        'When the wind rises we stand our ground,',
        'Heart like an engine, hear the sound.',
        '[Verse 2]',
        'No shortcut, only honest work,',
        'Every fall is a lesson I learned,',
        'Small stage, but the dream is wide,',
        'Turn every scar into ' + e(3) + '.',
        '[Chorus]', t.charAt(0).toUpperCase() + t.slice(1) + ', shout it to the ' + e(1) + ',',
        'We move together through the ' + e(2) + '.',
        '[Outro]', 'Mic off, but the fire stays lit.'
      ] };
  }

  /* ---------- Conversational command parser (FR/EN, deterministic) ---------- */
  function parseTime(s) {
    if (!s) return null;
    let m = String(s).match(/(\d+)\s*[:m]\s*(\d{1,2})/);
    if (m) return +m[1] * 60 + +m[2];
    m = String(s).match(/(\d+(?:[.,]\d+)?)\s*(?:s|sec|secondes?|seconds?)?\b/);
    return m ? parseFloat(m[1].replace(',', '.')) : null;
  }
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  function parseCommand(text, ctx) {
    ctx = ctx || {};
    const raw = String(text || '').trim(), t = norm(raw);
    const out = [];
    const has = (...ws) => ws.some(w => t.includes(norm(w)));
    // style / beat
    for (const st of STYLES) {
      if (t.includes(st.id.replace('-', ' ')) || t.includes(st.id) || t.includes(norm(st.name))) {
        out.push({ type:'setStyle', style: st.id }); break;
      }
    }
    if (!out.length && has('mode techno','en techno','techno')) out.push({ type:'setStyle', style:'techno' });
    if (has('change instru','change l’instru',"change l'instru",'autre instru','new beat','change beat','autre beat'))
      out.push({ type:'newBeat', style: (out.find(o => o.type === 'setStyle') || {}).style || ctx.style || 'trap' });
    if (has('plus de basse','more bass','basse plus forte')) out.push({ type:'adjust', target:'bass', delta: .25 });
    if (has('moins de basse','less bass')) out.push({ type:'adjust', target:'bass', delta: -.25 });
    if (has('voix plus forte','louder voice','monte la voix','voice up')) out.push({ type:'adjust', target:'voice', delta: .25 });
    if (has('voix plus faible','quieter voice','baisse la voix','voice down')) out.push({ type:'adjust', target:'voice', delta: -.25 });
    if (has('instru plus fort','beat louder','monte l’instru',"monte l'instru")) out.push({ type:'adjust', target:'beat', delta: .25 });
    if (has('instru plus faible','beat quieter',"baisse l'instru")) out.push({ type:'adjust', target:'beat', delta: -.25 });
    if (has('reverb','réverb') && !has('moins de reverb','less reverb')) out.push({ type:'effect', name:'reverb', delta: .2 });
    if (has('moins de reverb','less reverb')) out.push({ type:'effect', name:'reverb', delta: -.2 });
    if (has('echo','delay','délai')) out.push({ type:'effect', name:'delay', delta: .2 });
    if (has('robot')) out.push({ type:'preset', preset:'robot' });
    if (has('voix radio','radio voice')) out.push({ type:'preset', preset:'radio' });
    if (has('voix rap','rap voice','preset rap')) out.push({ type:'preset', preset:'rap' });
    if (has('normalise','normalize','masterise','master')) out.push({ type:'normalize' });
    if (has('enlève les silences','enleve les silences','remove silence','coupe les silences','silences'))
      out.push({ type:'removeSilence' });
    if (has('accélère','accelere','faster','speed up')) out.push({ type:'tempo', delta: 6 });
    if (has('ralentis','slower','slow down')) out.push({ type:'tempo', delta: -6 });
    const bpmM = t.match(/(\d{2,3})\s*bpm/);
    if (bpmM) out.push({ type:'tempo', bpm: clamp(+bpmM[1], 40, 220) });
    if (has('boucle le refrain','loop chorus','loop the chorus','boucle')) out.push({ type:'loopChorus' });
    if (has('métronome','metronome','click track')) out.push({ type:'metronome' });
    if (has('duplique','duplicate','copie le clip')) out.push({ type:'duplicate' });
    if (has('supprime','delete','efface le clip')) out.push({ type:'delete' });
    if (has('fondu','fade')) out.push({ type:'fade', seconds: parseTime(t) || 1 });
    // cut / split at time or here
    const cutM = t.match(/(?:coupe|cut|split|divise)(?:\s+(?:a|at|ici|here))?\s*(\d+\s*[:m]\s*\d{1,2}|\d+(?:[.,]\d+)?\s*(?:s|sec)?)?/);
    if (cutM && has('coupe','cut','split','divise')) {
      const at = cutM[1] ? parseTime(cutM[1]) : (ctx.playhead || 0);
      out.push({ type: has('enlève','enleve','remove') ? 'cutRange' : 'split', at });
    }
    const rangeM = t.match(/(?:de|from)\s*(\d+\s*[:m]\s*\d{1,2}|\d+)\s*(?:a|à|to)\s*(\d+\s*[:m]\s*\d{1,2}|\d+)/);
    if (rangeM && has('coupe','enlève','enleve','remove','cut'))
      out.push({ type:'cutRange', from: parseTime(rangeM[1]), to: parseTime(rangeM[2]) });
    // create rap / song
    if (has('crée un rap','cree un rap','create a rap','fais un rap','make a rap','crée une chanson','create a song','make a song')) {
      const themeM = raw.match(/(?:sur|about|theme|thème)\s+(.+)$/i);
      out.push({ type:'createSong', theme: themeM ? themeM[1].trim() : '',
                 lang: has('rap','chanson','crée','cree','fais') ? 'fr' : 'en',
                 style: (out.find(o => o.type === 'setStyle') || {}).style || 'trap' });
    }
    if (has('paroles','lyrics','écris un texte','ecris un texte','write lyrics')) {
      const themeM = raw.match(/(?:sur|about)\s+(.+)$/i);
      out.push({ type:'lyrics', theme: themeM ? themeM[1].trim() : '', lang: has('paroles','écris','ecris') ? 'fr' : 'en' });
    }
    if (has('rime','rhyme')) {
      const w = raw.trim().split(/\s+/).pop();
      out.push({ type:'rhyme', word: w });
    }
    if (has('exporte','export','télécharge','telecharge','download wav')) out.push({ type:'exportWav' });
    if (has('joue','play','lecture','écoute','ecoute')) out.push({ type:'play' });
    if (has('stop','arrête','arrete','pause')) out.push({ type:'stop' });
    if (has('annule','undo')) out.push({ type:'undo' });
    if (has('refais','redo')) out.push({ type:'redo' });
    // v2 commands
    if (has('analyse','analyze','analyse le son','bpm de','tonalité','tonalite')) out.push({ type:'analyze' });
    if (has('auto-mix','automix','mix automatique','mixe automatiquement','auto mix')) out.push({ type:'autoMix' });
    if (has('mastering','masterise le morceau','master le morceau')) out.push({ type:'master' });
    if (has('ducking','baisse le beat quand je parle','sidechain')) out.push({ type:'ducking' });
    if (has('quantize','quantifie','cale sur la grille','cale les clips','snap to grid')) out.push({ type:'quantize' });
    if (has('marqueur','marker','ajoute un repère','ajoute un repere')) {
      const lab = raw.match(/(?:marqueur|marker|repère|repere)\s+(.+)$/i);
      out.push({ type:'marker', label: lab ? lab[1].trim() : 'Marker' });
    }
    if (has('harmonie','harmonies','harmony','doublage','double ma voix')) out.push({ type:'harmony' });
    if (has('gate','noise gate','enlève le bruit','enleve le bruit','réduction de bruit','reduction de bruit','denoise')) out.push({ type:'gate' });
    if (has('de-esser','deesser','enlève les s','sifflantes')) out.push({ type:'deesser' });
    if (has('exporte les stems','export stems','stems','pistes séparées','pistes separees')) out.push({ type:'exportStems' });
    const changers = [['monstre','monster'],['monster','monster'],['enfant','child'],['child voice','child'],
      ['chipmunk','chipmunk'],['écureuil','chipmunk'],['ecureuil','chipmunk'],['alien','alien'],
      ['extraterrestre','alien'],['téléphone','phone'],['telephone','phone'],['phone voice','phone'],
      ['narrateur','narrator'],['narrator','narrator'],['chuchote','whisper'],['whisper','whisper'],
      ['chorale','choir'],['choir','choir'],['voix grave','narrator'],['voix aiguë','child'],['voix aigue','child']];
    for (const [word, id] of changers) if (has(word)) { out.push({ type:'voiceChanger', preset:id }); break; }
    const panM = t.match(/(?:pan|balance)\s+(gauche|droite|left|right|centre|center)/);
    if (panM) out.push({ type:'pan', value: /gauche|left/.test(panM[1]) ? -.7 : /droite|right/.test(panM[1]) ? .7 : 0 });
    return out;
  }


  /* ---------- v2: analysis (FFT, key, BPM, loudness, sections) ---------- */
  function fft(re, im) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const ang = -2 * Math.PI / len;
      for (let i = 0; i < n; i += len) {
        for (let k = 0; k < len / 2; k++) {
          const wr = Math.cos(ang * k), wi = Math.sin(ang * k);
          const ur = re[i + k], ui = im[i + k];
          const vr = re[i + k + len / 2] * wr - im[i + k + len / 2] * wi;
          const vi = re[i + k + len / 2] * wi + im[i + k + len / 2] * wr;
          re[i + k] = ur + vr; im[i + k] = ui + vi;
          re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi;
        }
      }
    }
  }
  function spectrum(samples, sampleRate, size) {
    size = size || 4096;
    const re = new Float64Array(size), im = new Float64Array(size);
    const start = Math.max(0, Math.floor(samples.length / 2 - size / 2));
    for (let i = 0; i < size; i++) {
      const w = .5 - .5 * Math.cos(2 * Math.PI * i / (size - 1)); // Hann
      re[i] = (samples[start + i] || 0) * w;
    }
    fft(re, im);
    const mags = new Float64Array(size / 2);
    for (let i = 0; i < size / 2; i++) mags[i] = Math.hypot(re[i], im[i]);
    return { mags, binHz: sampleRate / size };
  }
  const MAJOR_PROFILE = [6.35,2.23,3.48,2.33,4.38,4.09,2.52,5.19,2.39,3.66,2.29,2.88];
  const MINOR_PROFILE = [6.33,2.68,3.52,5.38,2.60,3.53,2.54,4.75,3.98,2.69,3.34,3.17];
  function estimateKey(samples, sampleRate) {
    // average chroma over several windows
    const chroma = new Array(12).fill(0), size = 4096, windows = 8;
    for (let w = 0; w < windows; w++) {
      const off = Math.floor(samples.length * w / windows);
      const seg = samples.subarray ? samples.subarray(off, off + size * 4) : samples.slice(off, off + size * 4);
      if (seg.length < 512) continue;
      const { mags, binHz } = spectrum(seg, sampleRate, size);
      for (let i = 2; i < mags.length; i++) {
        const f = i * binHz;
        if (f < 55 || f > 4000) continue;
        const midi = Math.round(69 + 12 * Math.log2(f / 440));
        chroma[((midi % 12) + 12) % 12] += mags[i];
      }
    }
    const total = chroma.reduce((a, b) => a + b, 0);
    if (!total) return { key: 'C', mode: 'major', root: 60, confidence: 0 };
    let best = { score: -1e9, rootPc: 0, mode: 'major' };
    for (let shift = 0; shift < 12; shift++) {
      for (const [mode, profile] of [['major', MAJOR_PROFILE], ['minor', MINOR_PROFILE]]) {
        let s = 0;
        for (let i = 0; i < 12; i++) s += chroma[(i + shift) % 12] / total * profile[i];
        if (s > best.score) best = { score: s, rootPc: shift, mode };
      }
    }
    return { key: NOTE_NAMES[best.rootPc], mode: best.mode,
             root: 48 + best.rootPc, confidence: clamp(best.score / 6.35, 0, 1) };
  }
  function onsetEnvelope(samples, sampleRate) {
    const hop = Math.floor(sampleRate * .01), env = [];
    let prev = 0;
    for (let i = 0; i + hop <= samples.length; i += hop) {
      let e = 0;
      for (let j = i; j < i + hop; j++) e += samples[j] * samples[j];
      e = Math.sqrt(e / hop);
      env.push(Math.max(0, e - prev)); prev = e;
    }
    return { env, hopSec: hop / sampleRate };
  }
  function estimateBpm(samples, sampleRate) {
    const { env, hopSec } = onsetEnvelope(samples, sampleRate);
    if (env.length < 100) return { bpm: 0, confidence: 0 };
    let best = { score: -1, bpm: 0 };
    for (let bpm = 60; bpm <= 180; bpm++) {
      const lag = Math.round(60 / bpm / hopSec);
      let s = 0, n = 0;
      for (let i = 0; i + lag < env.length; i++) { s += env[i] * env[i + lag]; n++; }
      s /= Math.max(1, n);
      // gentle preference for common tempos, avoid pure octave doubles
      s *= 1 - Math.abs(bpm - 120) / 600;
      if (s > best.score) best = { score: s, bpm };
    }
    const mean = env.reduce((a, b) => a + b, 0) / env.length;
    return { bpm: best.bpm, confidence: clamp(mean ? best.score / (mean * mean + 1e-12) / 8 : 0, 0, 1) };
  }
  function loudnessDb(samples) {
    // Integrated loudness approximation (ungated RMS in dBFS, labelled as approx).
    const r = rms(samples);
    return r > 0 ? 20 * Math.log10(r) : -Infinity;
  }
  function analyzeAudio(samples, sampleRate) {
    const p = peak(samples), r = rms(samples);
    let dc = 0, clip = 0, zc = 0;
    for (let i = 0; i < samples.length; i++) {
      dc += samples[i];
      if (Math.abs(samples[i]) >= .999) clip++;
      if (i && (samples[i] >= 0) !== (samples[i - 1] >= 0)) zc++;
    }
    dc /= Math.max(1, samples.length);
    const { mags, binHz } = spectrum(samples, sampleRate, 4096);
    let num = 0, den = 0, domBin = 1;
    for (let i = 1; i < mags.length; i++) {
      num += i * binHz * mags[i]; den += mags[i];
      if (mags[i] > mags[domBin]) domBin = i;
    }
    const silences = silenceRegions(samples, sampleRate, .012, .3);
    // sections: 2-second energy windows, label low/mid/high, merge neighbours
    const winSec = 2, win = Math.floor(sampleRate * winSec), energies = [];
    for (let i = 0; i < samples.length; i += win) {
      let e = 0; const end = Math.min(samples.length, i + win);
      for (let j = i; j < end; j++) e += samples[j] * samples[j];
      energies.push(Math.sqrt(e / Math.max(1, end - i)));
    }
    const maxE = Math.max(...energies, 1e-9), sections = [];
    energies.forEach((e, i) => {
      const level = e / maxE < .25 ? 'quiet' : e / maxE < .65 ? 'mid' : 'loud';
      const last = sections[sections.length - 1];
      if (last && last.level === level) last.end = (i + 1) * winSec;
      else sections.push({ start: i * winSec, end: (i + 1) * winSec, level });
    });
    const key = estimateKey(samples, sampleRate);
    const tempo = estimateBpm(samples, sampleRate);
    return {
      duration: samples.length / sampleRate, peak: p, peakDb: gainToDb(p),
      rms: r, loudnessDb: loudnessDb(samples), crestDb: gainToDb(p / Math.max(r, 1e-9)),
      dcOffset: dc, clippedSamples: clip,
      zeroCrossingRate: samples.length ? zc / samples.length : 0,
      spectralCentroidHz: den ? num / den : 0, dominantHz: domBin * binHz,
      bpm: tempo.bpm, bpmConfidence: tempo.confidence,
      key: key.key, mode: key.mode, keyRoot: key.root, keyConfidence: key.confidence,
      silences, sections
    };
  }
  /* Auto-mix / master plan from analyses. Pure numbers the app applies. */
  function autoMixPlan(voice, beatA) {
    const plan = { voiceGain: 1, beatGain: .9, bassGain: 1, duckDb: -4,
                   eq: { low: -2, mid: 1, high: 3 }, comp: -20, deesser: .4,
                   gate: .3, masterTargetDb: -14, notes: [] };
    if (voice) {
      if (voice.loudnessDb < -24) { plan.voiceGain = 1.5; plan.notes.push('voice was quiet → boosted'); }
      if (voice.loudnessDb > -12) { plan.voiceGain = .75; plan.notes.push('voice was hot → pulled back'); }
      if (voice.spectralCentroidHz > 4500) { plan.eq.high = 0; plan.deesser = .7; plan.notes.push('bright/harsh voice → de-esser up'); }
      if (voice.spectralCentroidHz && voice.spectralCentroidHz < 900) { plan.eq.low = -6; plan.eq.high = 5; plan.notes.push('muddy voice → low cut, presence up'); }
      if (voice.clippedSamples > 10) plan.notes.push('clipping detected in the recording — re-record quieter if possible');
      if (Math.abs(voice.dcOffset) > .01) plan.notes.push('DC offset detected — high-pass engaged');
    }
    if (beatA && voice) {
      const diff = beatA.loudnessDb - voice.loudnessDb;
      if (diff > 3) { plan.beatGain = .65; plan.duckDb = -6; plan.notes.push('beat louder than voice → beat down + stronger ducking'); }
      else if (diff < -6) { plan.beatGain = 1.05; plan.notes.push('beat under voice → beat up a little'); }
    }
    return plan;
  }
  function masterGain(samples, targetDb) {
    const cur = loudnessDb(samples);
    if (!isFinite(cur)) return 1;
    const g = dbToGain((targetDb == null ? -14 : targetDb) - cur);
    const p = peak(samples);
    return clamp(Math.min(g, p > 0 ? dbToGain(-1) / p : g), .05, 16);
  }

  /* ---------- Automation, markers, quantize, multi-select ---------- */
  function automationValueAt(points, t, fallback) {
    if (!points || !points.length) return fallback;
    const pts = [...points].sort((a, b) => a.time - b.time);
    if (t <= pts[0].time) return pts[0].value;
    if (t >= pts[pts.length - 1].time) return pts[pts.length - 1].value;
    for (let i = 1; i < pts.length; i++) {
      if (t <= pts[i].time) {
        const a = pts[i - 1], b = pts[i];
        const f = (t - a.time) / Math.max(1e-9, b.time - a.time);
        return a.value + (b.value - a.value) * f;
      }
    }
    return fallback;
  }
  function addAutomationPoint(points, time, value) {
    const pts = (points || []).filter(p => Math.abs(p.time - time) > .01);
    pts.push({ time: Math.max(0, time), value });
    return pts.sort((a, b) => a.time - b.time);
  }
  /* Ducking: gain multiplier for the beat at time t given voice-active intervals. */
  function duckingGainAt(intervals, t, duckDb, attack, release) {
    attack = attack == null ? .03 : attack; release = release == null ? .25 : release;
    const floor = dbToGain(duckDb == null ? -4 : duckDb);
    let g = 1;
    for (const [a, b] of intervals || []) {
      if (t >= a - attack && t <= b + release) {
        let f = 1;
        if (t < a) f = (t - (a - attack)) / attack;
        else if (t > b) f = 1 - (t - b) / release;
        g = Math.min(g, 1 - (1 - floor) * clamp(f, 0, 1));
      }
    }
    return g;
  }
  function quantizeTime(t, bpm, division) {
    const grid = 60 / (bpm || 120) / (division || 4); // division 4 = 16ths
    return Math.max(0, Math.round(t / grid) * grid);
  }
  function quantizeClips(clips, bpm, division, strength) {
    strength = strength == null ? 1 : clamp(strength, 0, 1);
    return clips.map(c => Object.assign({}, c,
      { start: c.start + (quantizeTime(c.start, bpm, division) - c.start) * strength }));
  }
  function moveClips(clips, ids, dt, dTrack) {
    const set = new Set(ids);
    return clips.map(c => set.has(c.id)
      ? Object.assign({}, c, { start: Math.max(0, c.start + dt) }) : c);
  }
  function makeMarker(time, label) { return { id: 'm' + Math.round(time * 1000) + '-' + hashSeed(label || ''), time, label: label || 'Marker' }; }
  function sectionAt(markers, t) {
    const ms = [...(markers || [])].sort((a, b) => a.time - b.time);
    let cur = null;
    for (const m of ms) if (m.time <= t) cur = m;
    return cur;
  }
  /* Independent speed/pitch approximation: playbackRate sets duration,
     detune compensates so pitch shift is independent (artefacts at extremes). */
  function stretchPitchParams(rate, pitchSemis) {
    rate = clamp(rate || 1, .25, 4);
    return { playbackRate: rate,
             detuneCents: (pitchSemis || 0) * 100 - 1200 * Math.log2(rate) };
  }

  /* ---------- Voice changer presets (character, never identity cloning) ---------- */
  const VOICE_CHANGERS = {
    natural: { label:'Natural', pitch:0, formant:0, eq:{low:0,mid:0,high:2}, comp:-18, reverb:.08, delay:0, distortion:0, chorus:0, ringmod:0, bandpass:0, harmony:0, double:0, gate:.2, deesser:.3 },
    monster: { label:'Monster 👹', pitch:-7, formant:-4, eq:{low:6,mid:-2,high:-4}, comp:-22, reverb:.35, delay:.15, distortion:.35, chorus:.1, ringmod:.15, bandpass:0, harmony:-12, double:.3, gate:.3, deesser:0 },
    child:   { label:'Child 🧒', pitch:6, formant:4, eq:{low:-5,mid:2,high:6}, comp:-20, reverb:.12, delay:0, distortion:0, chorus:.05, ringmod:0, bandpass:0, harmony:0, double:.15, gate:.3, deesser:.5 },
    chipmunk:{ label:'Chipmunk 🐿', pitch:10, formant:6, eq:{low:-8,mid:1,high:8}, comp:-18, reverb:.1, delay:0, distortion:0, chorus:0, ringmod:0, bandpass:0, harmony:0, double:0, gate:.2, deesser:.6 },
    alien:   { label:'Alien 👽', pitch:3, formant:2, eq:{low:-2,mid:4,high:5}, comp:-20, reverb:.45, delay:.3, distortion:.1, chorus:.8, ringmod:.55, bandpass:0, harmony:7, double:.4, gate:.2, deesser:.3 },
    robot2:  { label:'Robot 🤖', pitch:-2, formant:0, eq:{low:-2,mid:4,high:6}, comp:-24, reverb:.15, delay:.2, distortion:.3, chorus:.6, ringmod:.8, bandpass:0, harmony:0, double:.2, gate:.4, deesser:.2 },
    phone:   { label:'Phone 📞', pitch:0, formant:0, eq:{low:-12,mid:6,high:-10}, comp:-28, reverb:0, delay:0, distortion:.15, chorus:0, ringmod:0, bandpass:1400, harmony:0, double:0, gate:.5, deesser:0 },
    radio2:  { label:'Radio 📻', pitch:0, formant:1, eq:{low:-8,mid:5,high:4}, comp:-30, reverb:.04, delay:0, distortion:.12, chorus:0, ringmod:0, bandpass:0, harmony:0, double:.1, gate:.4, deesser:.3 },
    narrator:{ label:'Deep narrator 🎙', pitch:-4, formant:-2, eq:{low:4,mid:2,high:1}, comp:-24, reverb:.2, delay:0, distortion:.03, chorus:0, ringmod:0, bandpass:0, harmony:0, double:.25, gate:.35, deesser:.4 },
    whisper: { label:'Whisper 🤫', pitch:2, formant:2, eq:{low:-8,mid:0,high:8}, comp:-34, reverb:.3, delay:.12, distortion:0, chorus:.1, ringmod:0, bandpass:0, harmony:0, double:.2, gate:.15, deesser:.7 },
    choir:   { label:'Choir harmonies 🎶', pitch:0, formant:0, eq:{low:-2,mid:1,high:4}, comp:-20, reverb:.55, delay:.2, distortion:0, chorus:.5, ringmod:0, bandpass:0, harmony:4, double:.6, gate:.2, deesser:.4 }
  };

  /* ---------- Step sequencer + piano roll (editable patterns) ---------- */
  const SEQ_ROWS = ['kick','snare','hat','openhat','bass','chord','melody'];
  function patternFromBeat(beatObj) {
    const pattern = {};
    for (const row of SEQ_ROWS) pattern[row] = new Array(16).fill(false);
    for (const ev of beatObj.events) {
      if (ev.step < 16 && pattern[ev.type]) pattern[ev.type][ev.step] = true;
    }
    return pattern;
  }
  function toggleStep(pattern, row, step) {
    const p = JSON.parse(JSON.stringify(pattern));
    if (!p[row]) p[row] = new Array(16).fill(false);
    p[row][step] = !p[row][step];
    return p;
  }
  function patternToEvents(pattern, beatObj, bars) {
    bars = bars || beatObj.bars || 4;
    const events = [];
    const chordRoot = beatObj.root + 12;
    for (let bar = 0; bar < bars; bar++) {
      for (const row of SEQ_ROWS) {
        (pattern[row] || []).forEach((on, step) => {
          if (!on) return;
          const g = bar * 16 + step;
          if (row === 'bass') events.push({ step:g, type:'bass', midi:beatObj.root, dur:2, vel:.95 });
          else if (row === 'chord') [0,3,7].forEach(n =>
            events.push({ step:g, type:'chord', midi:chordRoot + n, dur:4, vel:.45 }));
          else if (row === 'melody') events.push({ step:g, type:'melody', midi:beatObj.root + 24, dur:2, vel:.6 });
          else events.push({ step:g, type:row, midi:0, dur:1, vel:.95 });
        });
      }
    }
    return events.sort((a, b) => a.step - b.step);
  }
  /* Piano roll: notes = [{step, midi, dur}] on a 16-step bar, repeated. */
  function toggleNote(notes, step, midi) {
    const exists = notes.some(n => n.step === step && n.midi === midi);
    return exists ? notes.filter(n => !(n.step === step && n.midi === midi))
                  : [...notes, { step, midi, dur: 2 }].sort((a, b) => a.step - b.step || b.midi - a.midi);
  }
  function pianoToEvents(notes, bars) {
    const events = [];
    for (let bar = 0; bar < (bars || 4); bar++)
      for (const n of notes || [])
        events.push({ step: bar * 16 + n.step, type:'melody', midi:n.midi, dur:n.dur || 2, vel:.65 });
    return events.sort((a, b) => a.step - b.step);
  }
  function customBeat(beatObj, pattern, pianoNotes) {
    let events = pattern ? patternToEvents(pattern, beatObj, beatObj.bars) : beatObj.events;
    if (pianoNotes && pianoNotes.length)
      events = events.filter(e => e.type !== 'melody').concat(pianoToEvents(pianoNotes, beatObj.bars));
    return Object.assign({}, beatObj, { events: events.sort((a, b) => a.step - b.step), custom: true });
  }

  /* ---------- Multi-step conversational planner ---------- */
  function parsePlan(text, ctx) {
    const parts = String(text || '')
      .split(/\s*(?:;|\bpuis\b|\bensuite\b|\bthen\b|\band then\b|\bet après\b|\bet ensuite\b)\s*/i)
      .map(s => s.trim()).filter(Boolean);
    const steps = [];
    for (const part of parts.length ? parts : [text]) {
      // also split simple "X et Y" when both halves contain a known verb
      const cmds = parseCommand(part, ctx);
      if (cmds.length) steps.push({ text: part, commands: cmds });
      else if (parts.length > 1) steps.push({ text: part, commands: [], unknown: true });
    }
    if (!steps.length) {
      const cmds = parseCommand(text, ctx);
      if (cmds.length) steps.push({ text, commands: cmds });
    }
    return steps;
  }
  const COMMAND_WHITELIST = ['setStyle','newBeat','adjust','effect','preset','voiceChanger',
    'normalize','removeSilence','tempo','split','cutRange','duplicate','delete','fade',
    'loopChorus','metronome','createSong','lyrics','rhyme','exportWav','exportStems',
    'play','stop','undo','redo','analyze','autoMix','master','ducking','quantize',
    'marker','harmony','gate','deesser','pan','automation'];
  function validateAiPlan(plan) {
    if (!Array.isArray(plan)) return [];
    return plan.filter(c => c && COMMAND_WHITELIST.includes(c.type))
      .map(c => {
        const out = { type: c.type };
        if (typeof c.style === 'string' && STYLES.some(s => s.id === c.style)) out.style = c.style;
        if (typeof c.preset === 'string' && (PRESETS[c.preset] || VOICE_CHANGERS[c.preset])) out.preset = c.preset;
        if (typeof c.bpm === 'number') out.bpm = clamp(c.bpm, 40, 220);
        if (typeof c.at === 'number') out.at = clamp(c.at, 0, 3600);
        if (typeof c.from === 'number' && typeof c.to === 'number') { out.from = c.from; out.to = c.to; }
        if (typeof c.theme === 'string') out.theme = c.theme.slice(0, 80);
        if (typeof c.target === 'string') out.target = c.target;
        if (typeof c.delta === 'number') out.delta = clamp(c.delta, -1, 1);
        if (typeof c.name === 'string') out.name = c.name;
        if (typeof c.label === 'string') out.label = c.label.slice(0, 40);
        if (typeof c.lang === 'string') out.lang = c.lang === 'en' ? 'en' : 'fr';
        return out;
      }).slice(0, 12);
  }

  return { APP_ID, LEGACY_APP_IDS, AUTOSAVE_KEY, LEGACY_AUTOSAVE_KEY, isProjectApp,
           clamp, dbToGain, gainToDb, midiToFreq, noteName, hashSeed, rng, STYLES, styleById,
           generateBeat, makeClip, splitClip, trimClip, duplicateClip, cutRange,
           peak, rms, normalizeGain, silenceRegions, fadeGainAt, encodeWav,
           PRESETS, syllables, rhymeKey, findRhymes, RHYME_ENDINGS, generateLyrics,
           parseTime, parseCommand, fft, spectrum, estimateKey, estimateBpm, loudnessDb,
           analyzeAudio, autoMixPlan, masterGain, automationValueAt, addAutomationPoint,
           duckingGainAt, quantizeTime, quantizeClips, moveClips, makeMarker, sectionAt,
           stretchPitchParams, VOICE_CHANGERS, SEQ_ROWS, patternFromBeat, toggleStep,
           patternToEvents, toggleNote, pianoToEvents, customBeat, parsePlan,
           COMMAND_WHITELIST, validateAiPlan };
});
