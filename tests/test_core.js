'use strict';
const assert = require('assert');
const F = require('../core.js');
let n = 0; const ok = (cond, msg) => { assert(cond, msg); n++; console.log('ok -', msg); };

// Library breadth
ok(F.STYLES.length >= 12, 'at least 12 instrumental styles');
for (const id of ['boom-bap','trap','drill','phonk','techno','house','edm','pop','lofi','rock','cinematic'])
  ok(F.styleById(id).id === id, 'style exists: ' + id);

// Beat generation deterministic + musical
const a = F.generateBeat('trap', { seed: 7 });
const b = F.generateBeat('trap', { seed: 7 });
ok(JSON.stringify(a.events) === JSON.stringify(b.events), 'same seed = same beat');
const c = F.generateBeat('trap', { seed: 8 });
ok(JSON.stringify(a.events) !== JSON.stringify(c.events), 'new seed = new variation');
ok(a.events.some(e => e.type === 'kick') && a.events.some(e => e.type === 'bass'), 'kick + bass present');
ok(Math.abs(a.duration - 64 * 60 / 140 / 4) < 1e-9, 'duration maths');
const techno = F.generateBeat('techno', { seed: 1 });
ok(techno.events.filter(e => e.type === 'kick').length >= 16, 'techno four-on-the-floor');
ok(F.generateBeat('lofi', { seed: 2, bpm: 80 }).bpm === 80, 'custom bpm');
ok(F.midiToFreq(69) === 440 && F.noteName(60) === 'C4', 'midi maths');

// Clip editing
const clip = F.makeClip('voice', 2, 8, 0, 'take');
const [l, r] = F.splitClip(clip, 5);
ok(l.duration === 3 && r.start === 5 && r.offset === 3 && r.duration === 5, 'split clip');
ok(F.splitClip(clip, 2).length === 1, 'split at edge refused');
const trimmed = F.trimClip(clip, 'right', -2, 20);
ok(trimmed.duration === 6, 'trim right');
const dup = F.duplicateClip(clip);
ok(dup.start === 10 && dup.id !== clip.id, 'duplicate after clip');
const cut = F.cutRange([F.makeClip('voice', 0, 10, 0)], 3, 5);
ok(cut.length === 2 && cut[1].start === 3 && cut[1].offset === 5 && cut[1].duration === 5, 'cut range ripples');

// Audio maths
ok(F.peak(new Float32Array([.1, -.5, .2])) === .5, 'peak');
ok(Math.abs(F.rms(new Float32Array([1, 1])) - 1) < 1e-9, 'rms');
ok(Math.abs(F.normalizeGain(new Float32Array([.5]), 0) - 2) < 1e-9, 'normalize gain');
const sr = 1000, samples = new Float32Array(3000).fill(.5);
samples.fill(0, 1000, 2000);
const regions = F.silenceRegions(samples, sr, .01, .25);
ok(regions.length === 1 && Math.abs(regions[0][0] - 1) < .05 && Math.abs(regions[0][1] - 2) < .05, 'silence detection');
ok(F.fadeGainAt(0, 10, 2, 2) === 0 && F.fadeGainAt(5, 10, 2, 2) === 1 && F.fadeGainAt(10, 10, 2, 2) === 0, 'fade curve');
const wav = F.encodeWav([new Float32Array([0, .5, -1]), new Float32Array([0, .5, -1])], 44100);
ok(String.fromCharCode(...wav.slice(0, 4)) === 'RIFF' && wav.length === 44 + 3 * 2 * 2, 'WAV header + size');

// Presets
for (const id of ['rap','techno','radio','robot']) ok(F.PRESETS[id], 'preset ' + id);

// Lyrics / flow
const song = F.generateLyrics('mes rêves', 'fr', 'trap');
ok(song.lines.join('\n').includes('Refrain') && song.lines.join('\n').includes('mes rêves'), 'French rap structure');
ok(F.generateLyrics('my city', 'en', 'pop').lines.join('\n').includes('Chorus'), 'English song structure');
ok(F.syllables('bonjour le monde') >= 3, 'syllable count');
ok(F.findRhymes('lumière', ['rivière', 'soleil']).includes('rivière'), 'rhyme finder');

// Conversational commands FR/EN
const types = t => F.parseCommand(t, { playhead: 4, style: 'trap' }).map(c => c.type);
ok(types('mets en mode techno').includes('setStyle'), 'FR techno mode');
ok(F.parseCommand('mets en mode techno')[0].style === 'techno', 'techno style id');
ok(types("change l'instru").includes('newBeat'), 'change beat');
ok(types('plus de basse et voix plus forte').filter(t => t === 'adjust').length === 2, 'bass + voice adjust');
ok(types('enlève les silences').includes('removeSilence'), 'remove silence FR');
ok(types('remove the silences').includes('removeSilence'), 'remove silence EN');
const split = F.parseCommand('coupe à 0:12');
ok(split.some(c => c.type === 'split' && c.at === 12), 'cut at 0:12');
const here = F.parseCommand('coupe ici', { playhead: 7 });
ok(here.some(c => c.type === 'split' && c.at === 7), 'cut here uses playhead');
const range = F.parseCommand('coupe de 0:03 à 0:05');
ok(range.some(c => c.type === 'cutRange' && c.from === 3 && c.to === 5), 'cut range');
ok(types('accélère').includes('tempo') && types('128 bpm').includes('tempo'), 'tempo commands');
ok(types('boucle le refrain').includes('loopChorus'), 'loop chorus');
ok(types('ajoute de la reverb').includes('effect'), 'reverb command');
const rap = F.parseCommand('crée un rap sur mes rêves');
ok(rap.some(c => c.type === 'createSong' && c.theme.includes('rêves')), 'create rap with theme');
ok(types('exporte en wav').includes('exportWav'), 'export command');
ok(F.parseTime('1:30') === 90 && F.parseTime('12s') === 12, 'time parsing');

console.log(`\n${n}/${n} tests passed`);

/* ---------- v2 tests ---------- */
const sr2 = 44100;
// analysis: 220 Hz (A3) pulsing at 120 BPM (beat every 0.5 s)
const sig = new Float32Array(sr2 * 6);
for (let i = 0; i < sig.length; i++) {
  const t = i / sr2;
  sig[i] = .5 * Math.sin(2 * Math.PI * 220 * t) * (t % .5 < .12 ? 1 : .15);
}
const an = F.analyzeAudio(sig, sr2);
ok(Math.abs(an.bpm - 120) <= 4, 'v2 BPM estimate ~120, got ' + an.bpm);
ok(an.key === 'A' && an.mode === 'minor', 'v2 key estimate A minor, got ' + an.key + ' ' + an.mode);
ok(an.loudnessDb < -6 && an.loudnessDb > -30, 'v2 loudness sane');
ok(an.peakDb > -7 && an.peakDb < -5, 'v2 peak dB');
ok(an.sections.length >= 1, 'v2 sections');
const quiet = F.analyzeAudio(new Float32Array(sr2).fill(.001), sr2);
ok(quiet.loudnessDb < -50, 'v2 quiet loudness');
const plan = F.autoMixPlan({ loudnessDb: -30, spectralCentroidHz: 600, clippedSamples: 0, dcOffset: 0 }, null);
ok(plan.voiceGain > 1 && plan.eq.low < 0, 'v2 auto-mix boosts quiet muddy voice');
ok(F.masterGain(sig, -14) > 0, 'v2 master gain positive');
// automation + ducking + quantize
ok(F.automationValueAt([{ time: 0, value: 0 }, { time: 10, value: 1 }], 5, 9) === .5, 'v2 automation interp');
ok(F.addAutomationPoint([{ time: 1, value: .5 }], 1, .9).length === 1, 'v2 automation replace near point');
ok(F.duckingGainAt([[2, 4]], 3, -6) < .6 && F.duckingGainAt([[2, 4]], 6, -6) === 1, 'v2 ducking curve');
ok(F.quantizeTime(1.03, 120, 4) === 1, 'v2 quantize 16th at 120bpm');
const q = F.quantizeClips([F.makeClip('voice', 1.03, 2, 0)], 120, 4, 1);
ok(q[0].start === 1, 'v2 quantize clips');
const moved = F.moveClips([F.makeClip('voice', 1, 2, 0), F.makeClip('voice', 5, 2, 0)],
  [F.makeClip('x', 0, 1, 0).id], 2);
ok(moved[0].start === 1, 'v2 moveClips only selected');
ok(F.sectionAt([F.makeMarker(0, 'Intro'), F.makeMarker(10, 'Chorus')], 12).label === 'Chorus', 'v2 sectionAt');
const prm = F.stretchPitchParams(2, 0);
ok(prm.playbackRate === 2 && Math.abs(prm.detuneCents + 1200) < 1e-9, 'v2 stretch/pitch independent');
ok(Math.abs(F.stretchPitchParams(1, 12).detuneCents - 1200) < 1e-9, 'v2 pitch +12');
// voice changers
for (const id of ['monster','child','phone','alien','narrator','choir'])
  ok(F.VOICE_CHANGERS[id] && typeof F.VOICE_CHANGERS[id].pitch === 'number', 'v2 changer ' + id);
// sequencer + piano roll
const beatObj = F.generateBeat('techno', { seed: 3 });
const pat = F.patternFromBeat(beatObj);
ok(pat.kick[0] === true, 'v2 pattern from beat');
const pat2 = F.toggleStep(pat, 'kick', 1);
ok(pat2.kick[1] === true && pat.kick[1] === false, 'v2 toggle step immutable');
ok(F.patternToEvents(pat2, beatObj, 4).length > 40, 'v2 pattern events');
let notes = F.toggleNote([], 0, 69);
notes = F.toggleNote(notes, 4, 72);
ok(notes.length === 2 && F.toggleNote(notes, 0, 69).length === 1, 'v2 piano toggle');
const custom = F.customBeat(beatObj, pat2, notes);
ok(custom.custom && custom.events.some(e => e.type === 'melody' && e.midi === 69), 'v2 custom beat piano melody');
// planner + AI validation + new commands
const steps = F.parsePlan('mets en mode techno puis coupe à 0:12 puis voix monstre puis auto-mix');
ok(steps.length === 4 && steps[2].commands[0].type === 'voiceChanger', 'v2 multi-step plan FR');
ok(types('analyse le son').includes('analyze'), 'v2 analyze command');
ok(types('auto-mix').includes('autoMix'), 'v2 automix command');
ok(types('voix enfant').includes('voiceChanger'), 'v2 child voice command');
ok(types('cale les clips sur la grille').includes('quantize'), 'v2 quantize command');
ok(types('exporte les stems').includes('exportStems'), 'v2 stems command');
ok(types('ajoute des harmonies').includes('harmony'), 'v2 harmony command');
const valid = F.validateAiPlan([{ type: 'voiceChanger', preset: 'monster' },
  { type: 'rmRf' }, { type: 'tempo', bpm: 9999 }, 'junk']);
ok(valid.length === 2 && valid[1].bpm === 220, 'v2 AI plan whitelist + clamp');
// Soniq rename + legacy FlowForge compatibility
ok(F.APP_ID === 'soniq-studio', 'soniq app id');
ok(F.isProjectApp({ app: 'soniq-studio' }), 'soniq project accepted');
ok(F.isProjectApp({ app: 'flowforge-studio' }), 'legacy flowforge project accepted');
ok(!F.isProjectApp({ app: 'other' }) && !F.isProjectApp(null), 'foreign project refused');
ok(F.AUTOSAVE_KEY === 'soniq-autosave' && F.LEGACY_AUTOSAVE_KEY === 'flowforge-autosave',
   'autosave keys new + legacy');
console.log(`\n${n}/${n} tests passed (Soniq, ex-FlowForge)`);
