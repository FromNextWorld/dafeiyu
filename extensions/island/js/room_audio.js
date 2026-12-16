// Sea Salt Cottage x Dafeiyu — Warm Cozy WebAudio Music, Ocean Surf & Foley Engine
// 100% Original Zero-Copyright Pure WebAudio (0 external links, 0 paid API, $0.00 cost)
// Architecture:
//   - Warm Cottage Convolver Reverb + Stereo Tape Delay + Master Warmth EQ & Limiter
//   - Multi-part "Sea Salt Afternoon" 24-bar original composition:
//       * Celesta / Music Box lead (sine + soft 2nd/3rd tine harmonics)
//       * Warm Rhodes Electric Piano rich 7th/9th chords
//       * Soft Upright Bass pluck
//   - Stereo Pink-Noise Dual-LFO Ocean Surf breathing outside the panoramic window
//   - Smooth TV Console Arcade crossfade (playful marimba motif while playing Gomoku/Hockey)
//   - Full Foley & Game SFX suite (rice bowl, chimes, wooden gomoku clack, hockey velocity strike, paper)
(function () {
  'use strict';

  const LS_MODE_KEY = 'seasalt_audio_mode_v1';
  const MODES = ['all', 'ocean', 'mute']; // 🎵 八音盒+海浪 -> 🌊 仅海浪 -> 🔇 静音

  const state = {
    mode: (() => {
      try {
        const v = localStorage.getItem(LS_MODE_KEY);
        return MODES.includes(v) ? v : 'all';
      } catch { return 'all'; }
    })(),
    unlocked: false,
    arcadeMode: false,
    dancePlaying: false,
    sfxCount: 0,
    lastSfx: '',
    stepIdx: 0,
  };

  let ctx = null;
  let masterGain = null;
  let musicBus = null;
  let surfBus = null;
  let sfxBus = null;
  let danceBus = null;
  let reverbSend = null;
  let delaySend = null;
  let schedulerTimer = null;
  let nextStepTime = 0;

  // Gwiyomi dance music lazy buffer + playback state
  let danceRawPromise = null;
  let danceBuffer = null;
  let danceDecodePromise = null;
  let activeDanceSource = null;
  let activeDanceGain = null;
  let danceSessionToken = 0;

  // MIDI note number -> frequency (Hz)
  function mtof(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  // Synthesize a silky 2.1s wooden-cottage stereo impulse response for ConvolverNode
  function createCottageImpulse(audioCtx) {
    const sr = audioCtx.sampleRate;
    const dur = 2.1;
    const len = Math.floor(sr * dur);
    const buf = audioCtx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / len;
        const env = Math.pow(1 - t, 2.8) * (i < 400 ? i / 400 : 1);
        const raw = (Math.random() * 2 - 1);
        lp += (raw - lp) * (0.14 - t * 0.08);
        data[i] = lp * env * 0.45;
      }
    }
    return buf;
  }

  // Synthesize seamless 10s stereo Paul Kellet Pink Noise buffer for natural Ocean Surf
  function createPinkNoiseBuffer(audioCtx) {
    const sr = audioCtx.sampleRate;
    const len = sr * 10;
    const buf = audioCtx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.045;
        b6 = white * 0.115926;
        data[i] = pink;
      }
      // Smooth 0.25s crossfade at loop seam so zero click ever occurs
      const xf = Math.floor(sr * 0.25);
      for (let i = 0; i < xf; i++) {
        const w = i / xf;
        data[i] = data[i] * w + data[len - xf + i] * (1 - w);
      }
    }
    return buf;
  }

  function initGraph() {
    if (ctx) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    ctx = new AudioCtx();

    // Master chain: warm low-pass shelf + soft dynamics compressor -> destination
    masterGain = ctx.createGain();
    masterGain.gain.value = 0.0001;

    const warmShelf = ctx.createBiquadFilter();
    warmShelf.type = 'highshelf';
    warmShelf.frequency.value = 5200;
    warmShelf.gain.value = -3.8;

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 18;
    comp.ratio.value = 3;
    comp.attack.value = 0.012;
    comp.release.value = 0.18;

    masterGain.connect(warmShelf);
    warmShelf.connect(comp);
    comp.connect(ctx.destination);

    // Buses
    musicBus = ctx.createGain();
    musicBus.gain.value = 0.65;
    musicBus.connect(masterGain);

    surfBus = ctx.createGain();
    surfBus.gain.value = 0.55;
    surfBus.connect(masterGain);

    sfxBus = ctx.createGain();
    sfxBus.gain.value = 0.85;
    sfxBus.connect(masterGain);

    danceBus = ctx.createGain();
    danceBus.gain.value = 0.34;
    danceBus.connect(masterGain);

    // Cottage Reverb Bus
    reverbSend = ctx.createGain();
    reverbSend.gain.value = 0.34;
    const convolver = ctx.createConvolver();
    convolver.buffer = createCottageImpulse(ctx);
    const revLP = ctx.createBiquadFilter();
    revLP.type = 'lowpass';
    revLP.frequency.value = 3200;
    reverbSend.connect(convolver);
    convolver.connect(revLP);
    revLP.connect(musicBus);

    // Gentle Stereo Delay Bus (gives celesta/Rhodes dreamy seaside shimmer)
    delaySend = ctx.createGain();
    delaySend.gain.value = 0.22;
    const delayL = ctx.createDelay(1.0);
    delayL.delayTime.value = 0.32;
    const delayR = ctx.createDelay(1.0);
    delayR.delayTime.value = 0.48;
    const fb = ctx.createGain();
    fb.gain.value = 0.26;
    const dLP = ctx.createBiquadFilter();
    dLP.type = 'lowpass';
    dLP.frequency.value = 2200;
    delaySend.connect(dLP);
    dLP.connect(delayL);
    delayL.connect(delayR);
    delayR.connect(fb);
    fb.connect(dLP);
    delayL.connect(musicBus);
    delayR.connect(musicBus);

    // Continuous Dual-LFO Ocean Surf & Breeze outside the window
    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = createPinkNoiseBuffer(ctx);
    noiseSrc.loop = true;

    const surfFilter = ctx.createBiquadFilter();
    surfFilter.type = 'lowpass';
    surfFilter.frequency.value = 360;
    surfFilter.Q.value = 0.85;

    const surfHP = ctx.createBiquadFilter();
    surfHP.type = 'highpass';
    surfHP.frequency.value = 65;

    const surfEnvGain = ctx.createGain();
    surfEnvGain.gain.value = 0.24;

    // Wave breath LFO 1 (~9.2s swell) + LFO 2 (~14.5s ocean tide modulation)
    const lfoFreq = ctx.createOscillator();
    lfoFreq.type = 'sine';
    lfoFreq.frequency.value = 0.108;
    const lfoFreqDepth = ctx.createGain();
    lfoFreqDepth.gain.value = 230;
    lfoFreq.connect(lfoFreqDepth);
    lfoFreqDepth.connect(surfFilter.frequency);

    const lfoAmp = ctx.createOscillator();
    lfoAmp.type = 'sine';
    lfoAmp.frequency.value = 0.072;
    const lfoAmpDepth = ctx.createGain();
    lfoAmpDepth.gain.value = 0.095;
    lfoAmp.connect(lfoAmpDepth);
    lfoAmpDepth.connect(surfEnvGain.gain);

    noiseSrc.connect(surfHP);
    surfHP.connect(surfFilter);
    surfFilter.connect(surfEnvGain);
    surfEnvGain.connect(surfBus);

    noiseSrc.start();
    lfoFreq.start();
    lfoAmp.start();
  }

  // ---- WARM ACOUSTIC INSTRUMENTS ----
  // 1) Wooden Celesta / Music Box (pure sine + delicate 2nd/3rd tine overtone, zero harshness!)
  function playCelesta(midi, time, dur = 1.35, vel = 0.22, panVal = 0) {
    if (!ctx || !musicBus) return;
    const freq = mtof(midi);
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, time);
    out.gain.linearRampToValueAtTime(vel, time + 0.012);
    out.gain.exponentialRampToValueAtTime(vel * 0.35, time + dur * 0.35);
    out.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(Math.min(4600, freq * 5.2), time);
    lp.frequency.exponentialRampToValueAtTime(Math.max(900, freq * 1.9), time + dur * 0.7);

    // Fundamental
    const o1 = ctx.createOscillator();
    o1.type = 'sine';
    o1.frequency.setValueAtTime(freq, time);
    o1.connect(lp);

    // Gentle 2nd harmonic warmth
    const o2 = ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.setValueAtTime(freq * 2, time);
    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.16, time);
    g2.gain.exponentialRampToValueAtTime(0.001, time + dur * 0.42);
    o2.connect(g2);
    g2.connect(lp);

    // Delicate music-box tine shimmer (3rd harmonic, ultra-short 75ms bell ping)
    const o3 = ctx.createOscillator();
    o3.type = 'sine';
    o3.frequency.setValueAtTime(freq * 3, time);
    const g3 = ctx.createGain();
    g3.gain.setValueAtTime(0.055, time);
    g3.gain.exponentialRampToValueAtTime(0.0001, time + 0.09);
    o3.connect(g3);
    g3.connect(lp);

    lp.connect(out);
    if (ctx.createStereoPanner) {
      const pan = ctx.createStereoPanner();
      pan.pan.setValueAtTime(panVal, time);
      out.connect(pan);
      pan.connect(musicBus);
      pan.connect(reverbSend);
      pan.connect(delaySend);
    } else {
      out.connect(musicBus);
      out.connect(reverbSend);
      out.connect(delaySend);
    }

    o1.start(time); o2.start(time); o3.start(time);
    o1.stop(time + dur + 0.05); o2.stop(time + dur + 0.05); o3.stop(time + 0.12);
  }

  // 2) Warm Rhodes Electric Piano Chord (velvety 7th/9th pad)
  function playRhodesChord(midis, time, dur = 2.6, vel = 0.075) {
    if (!ctx || !musicBus) return;
    const chordGain = ctx.createGain();
    chordGain.gain.setValueAtTime(0.0001, time);
    chordGain.gain.linearRampToValueAtTime(vel, time + 0.045);
    chordGain.gain.exponentialRampToValueAtTime(vel * 0.52, time + dur * 0.55);
    chordGain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1450, time);
    lp.frequency.exponentialRampToValueAtTime(680, time + dur);

    chordGain.connect(lp);
    lp.connect(musicBus);
    lp.connect(reverbSend);

    midis.forEach((m, idx) => {
      const f = mtof(m);
      const tStart = time + idx * 0.022; // gentle human harp-like arpeggiated roll
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, tStart);
      osc.detune.setValueAtTime((idx % 2 === 0 ? -3 : 3), tStart);

      const sub = ctx.createOscillator();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(f, tStart);

      const gTri = ctx.createGain();
      gTri.gain.value = 0.32;
      osc.connect(gTri);
      gTri.connect(chordGain);
      sub.connect(chordGain);

      osc.start(tStart); sub.start(tStart);
      osc.stop(time + dur + 0.06); sub.stop(time + dur + 0.06);
    });
  }

  // 3) Soft Warm Acoustic Bass Pluck
  function playWarmBass(midi, time, dur = 1.2, vel = 0.13) {
    if (!ctx || !musicBus) return;
    const freq = mtof(midi);
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, time);

    const tri = ctx.createOscillator();
    tri.type = 'triangle';
    tri.frequency.setValueAtTime(freq, time);
    const triG = ctx.createGain();
    triG.gain.value = 0.25;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(420, time);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(vel, time + 0.018);
    env.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc.connect(lp);
    tri.connect(triG);
    triG.connect(lp);
    lp.connect(env);
    env.connect(musicBus);

    osc.start(time); tri.start(time);
    osc.stop(time + dur + 0.05); tri.stop(time + dur + 0.05);
  }

  // 4) Cozy Marimba (used in light TV Console casual arcade motif)
  function playMarimba(midi, time, dur = 0.36, vel = 0.16, panVal = 0) {
    if (!ctx || !musicBus) return;
    const freq = mtof(midi);
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, time);

    const o4 = ctx.createOscillator();
    o4.type = 'sine';
    o4.frequency.setValueAtTime(freq * 4, time);
    const g4 = ctx.createGain();
    g4.gain.setValueAtTime(0.11, time);
    g4.gain.exponentialRampToValueAtTime(0.0001, time + 0.045);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(vel, time + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc.connect(env);
    o4.connect(g4);
    g4.connect(env);

    if (ctx.createStereoPanner) {
      const pan = ctx.createStereoPanner();
      pan.pan.setValueAtTime(panVal, time);
      env.connect(pan);
      pan.connect(musicBus);
      pan.connect(reverbSend);
    } else {
      env.connect(musicBus);
      env.connect(reverbSend);
    }
    osc.start(time); o4.start(time);
    osc.stop(time + dur + 0.03); o4.stop(time + 0.06);
  }

  // ---- ORIGINAL 16-BAR "SEA SALT AFTERNOON" SCORE (Key of C Major / Warm 7th Jazz-Pop, 8th-note grid = 128 steps) ----
  // 16 bars × 8 eighth-notes per bar = 128 steps (~49s seamless loop at 78 BPM)
  const COTTAGE_CHORDS = [
    // Bars 1-4 (A1): Fmaj7 -> Em7 -> Dm9 -> Cmaj7
    { bass: 41, chord: [57, 60, 64, 67] }, // Fmaj9
    { bass: 40, chord: [55, 59, 62, 64] }, // Em7
    { bass: 38, chord: [53, 57, 60, 64] }, // Dm9
    { bass: 36, chord: [55, 59, 62, 64] }, // Cmaj9
    // Bars 5-8 (A2): Fmaj7 -> G6/F -> Em7 -> Am9
    { bass: 41, chord: [57, 60, 64, 69] }, // Fmaj7
    { bass: 43, chord: [59, 62, 64, 67] }, // G6
    { bass: 40, chord: [55, 59, 62, 67] }, // Em7
    { bass: 45, chord: [55, 59, 60, 64] }, // Am9
    // Bars 9-12 (B1 - Seaside Breeze Lift): Dm9 -> G13 -> Cmaj9 -> Am7
    { bass: 38, chord: [53, 57, 60, 64] }, // Dm9
    { bass: 43, chord: [53, 59, 64, 67] }, // G13
    { bass: 36, chord: [52, 55, 59, 62] }, // Cmaj9
    { bass: 45, chord: [52, 55, 60, 64] }, // Am7
    // Bars 13-16 (B2 - Warm Turnaround): Fmaj7 -> Fm6 (nostalgic!) -> Dm9 -> G9sus4
    { bass: 41, chord: [57, 60, 64, 67] }, // Fmaj9
    { bass: 41, chord: [56, 60, 62, 65] }, // Fm6 (Ghibli nostalgia!)
    { bass: 38, chord: [53, 57, 60, 64] }, // Dm9
    { bass: 43, chord: [53, 57, 60, 62] }, // G9sus4 -> resolves smoothly to Fmaj9!
  ];

  // Expressive Celesta Melody (16 bars × 8 eighth-notes = 128 slots; null = rest)
  const COTTAGE_MELODY = [
    // Bar 1 (Fmaj9)
    76, null, 79, null, 81, null, 79, 76,
    // Bar 2 (Em7)
    74, null, 71, null, 74, null, null, null,
    // Bar 3 (Dm9)
    72, null, 76, null, 79, null, 76, 74,
    // Bar 4 (Cmaj9)
    72, null, null, 71, 72, null, 74, null,
    // Bar 5 (Fmaj7)
    76, null, 79, null, 84, null, 81, 79,
    // Bar 6 (G6)
    79, null, 76, null, 74, null, 76, null,
    // Bar 7 (Em7)
    74, null, 71, 72, 74, null, 79, null,
    // Bar 8 (Am9)
    76, null, null, null, 72, null, 74, null,
    // Bar 9 (Dm9 - B section lifts warmly!)
    81, null, 81, 83, 84, null, 81, null,
    // Bar 10 (G13)
    79, null, 76, 79, 81, null, 79, null,
    // Bar 11 (Cmaj9)
    76, null, 74, 72, 74, null, 76, null,
    // Bar 12 (Am7)
    72, null, null, null, 76, null, 79, null,
    // Bar 13 (Fmaj9)
    81, null, 84, null, 83, null, 79, null,
    // Bar 14 (Fm6 - sweet nostalgic lift)
    80, null, 79, 77, 76, null, 74, null,
    // Bar 15 (Dm9)
    72, null, 74, null, 76, null, 79, 76,
    // Bar 16 (G9sus4 turnaround)
    74, null, null, null, null, null, 72, null,
  ];

  // Playful Cozy TV Arcade Loop (8 bars × 8 eighth-notes = 64 steps, bouncy Animal-Crossing marimba!)
  const ARCADE_CHORDS = [
    { bass: 36, chord: [52, 55, 59] }, // Cmaj7
    { bass: 45, chord: [52, 55, 60] }, // Am7
    { bass: 41, chord: [53, 57, 60] }, // Fmaj7
    { bass: 43, chord: [55, 59, 62] }, // G6
    { bass: 40, chord: [55, 59, 64] }, // Em7
    { bass: 45, chord: [55, 60, 64] }, // Am7
    { bass: 38, chord: [53, 57, 62] }, // Dm7
    { bass: 43, chord: [53, 59, 62] }, // G7
  ];

  const ARCADE_MELODY = [
    72, null, 76, 79, null, 76, 74, null,
    72, null, 69, 72, null, 76, null, null,
    77, null, 76, 72, null, 74, 76, null,
    74, null, 79, null, 74, null, null, null,
    76, null, 79, 81, null, 79, 76, null,
    72, null, 74, 76, null, 72, null, null,
    74, null, 76, 77, null, 76, 74, 72,
    74, null, 71, null, 72, null, null, null,
  ];

  function scheduleStep(step, t) {
    if (state.mode !== 'all' || state.dancePlaying) return;

    if (state.arcadeMode) {
      const idx = step % 64;
      const bar = Math.floor(idx / 8);
      const beat = idx % 8;
      const c = ARCADE_CHORDS[bar];
      if (beat === 0) {
        playWarmBass(c.bass, t, 0.55, 0.11);
        playRhodesChord(c.chord, t, 1.15, 0.045);
      } else if (beat === 4) {
        playWarmBass(c.bass + 7, t, 0.45, 0.085);
      }
      const note = ARCADE_MELODY[idx];
      if (note) {
        playMarimba(note, t, 0.34, 0.14, ((idx % 4) - 1.5) * 0.18);
      }
    } else {
      const idx = step % 128;
      const bar = Math.floor(idx / 8);
      const beat = idx % 8;
      const c = COTTAGE_CHORDS[bar];
      if (beat === 0) {
        playRhodesChord(c.chord, t, 2.95, 0.068);
        playWarmBass(c.bass, t, 1.45, 0.125);
      } else if (beat === 4) {
        playWarmBass(c.bass + 7, t, 1.15, 0.08);
        // Subtle soft chord shimmer on beat 3
        playCelesta(c.chord[c.chord.length - 1] + 12, t, 1.1, 0.065, 0.35);
      }
      const note = COTTAGE_MELODY[idx];
      if (note) {
        const pan = Math.sin(idx * 0.35) * 0.28;
        playCelesta(note, t, 1.55, 0.19, pan);
      }
    }
  }

  function startScheduler() {
    if (schedulerTimer || !ctx) return;
    nextStepTime = ctx.currentTime + 0.08;
    schedulerTimer = setInterval(() => {
      if (!ctx || ctx.state !== 'running') return;
      const bpm = state.arcadeMode ? 104 : 78;
      const eighthSec = 60 / bpm / 2;
      while (nextStepTime < ctx.currentTime + 0.22) {
        scheduleStep(state.stepIdx, nextStepTime);
        state.stepIdx++;
        nextStepTime += eighthSec;
      }
    }, 60);
  }

  function isAnyModalOpen() {
    return Boolean(
      document.body.classList.contains('sh-modal-open') ||
      document.querySelector('#shModalOverlay.open, #shModalBackdrop.open')
    );
  }

  function applyGainMix(fadeSec = 0.5) {
    if (!ctx || !masterGain) return;
    const now = ctx.currentTime;
    const muted = state.mode === 'mute';
    const duckForDance = !!state.dancePlaying;
    const targetMaster = muted ? 0.0001 : 0.92;
    const targetMusic = (muted || duckForDance)
      ? 0.0001
      : (state.mode === 'all' ? (state.arcadeMode ? 0.52 : 0.68) : 0.0001);
    const targetSurf = muted
      ? 0.0001
      : (duckForDance ? 0.18 : (state.arcadeMode ? 0.22 : (state.mode === 'ocean' ? 0.78 : 0.52)));
    const targetSfx = muted ? 0.0001 : 0.88;
    const targetDance = muted ? 0.0001 : 0.34;

    const tau = Math.max(0.04, fadeSec * 0.35);

    masterGain.gain.cancelScheduledValues(now);
    masterGain.gain.setTargetAtTime(targetMaster, now, tau);

    musicBus.gain.cancelScheduledValues(now);
    musicBus.gain.setTargetAtTime(targetMusic, now, duckForDance ? 0.06 : tau);

    surfBus.gain.cancelScheduledValues(now);
    surfBus.gain.setTargetAtTime(targetSurf, now, duckForDance ? 0.06 : tau);

    sfxBus.gain.cancelScheduledValues(now);
    sfxBus.gain.setTargetAtTime(targetSfx, now, 0.04);

    if (danceBus) {
      danceBus.gain.cancelScheduledValues(now);
      danceBus.gain.setTargetAtTime(targetDance, now, 0.05);
    }
  }

  // Local instrumental cue. Oscillators only, no sampled music.
  function fetchDanceRaw() { return Promise.resolve(null); }
  function preloadDanceMusic() {
    if (!ctx || danceBuffer) return Promise.resolve(danceBuffer);
    const rate=ctx.sampleRate;
    const result=ctx.createBuffer(1,rate*32,rate);
    const track=result.getChannelData(0);
    const line=[0,7,12,14,16,12,9,7,4,9,12,16,19,16,14,9];
    const bass=[0,-3,5,7];
    for (let i=0; i<track.length; i++) {
      const t=i/rate, beat=Math.floor(t*4), k=t%.25, b=t%.5;
      const f=261.63*2**(line[beat%line.length]/12);
      const low=130.81*2**(bass[Math.floor(t/2)%4]/12);
      const gate=Math.min(1,k*120,(.25-k)*90);
      const chime=Math.sin(2*Math.PI*f*k)+.23*Math.sin(4*Math.PI*f*k);
      const kick=Math.sin(2*Math.PI*b*(92-44*b));
      track[i]=gate*(.20*chime*Math.exp(-12*k)+.18*Math.sin(2*Math.PI*low*b)*Math.exp(-5*b)+.24*kick*Math.exp(-24*b));
    }
    danceBuffer=result;
    return Promise.resolve(result);
  }

  function detachDanceSource(fadeSec = 0.22) {
    const src = activeDanceSource;
    const g = activeDanceGain;
    activeDanceSource = null;
    activeDanceGain = null;
    if (!src) return;
    src.onended = null;
    if (ctx && g) {
      const now = ctx.currentTime;
      try {
        g.gain.cancelScheduledValues(now);
        g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), now);
        g.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(0.03, fadeSec));
        src.stop(now + Math.max(0.04, fadeSec) + 0.03);
      } catch {
        try { src.stop(); } catch {}
      }
    } else {
      try { src.stop(); } catch {}
    }
  }

  function stopDanceMusic(fadeSec = 0.22) {
    danceSessionToken++;
    const wasPlaying = state.dancePlaying || !!activeDanceSource;
    state.dancePlaying = false;
    detachDanceSource(fadeSec);
    if (wasPlaying && ctx) {
      applyGainMix(0.45);
    }
  }

  function startDanceMusic({ fromUser = false, getAnimTime = null } = {}) {
    if (state.mode === 'mute') return false;
    if (!fromUser) {
      if (state.mode !== 'all' || state.arcadeMode || isAnyModalOpen()) return false;
      if (!state.unlocked || !ctx || ctx.state !== 'running') return false;
    }

    if (!ctx) initGraph();
    if (!ctx) return false;

    const token = ++danceSessionToken;
    detachDanceSource(0.06);
    state.dancePlaying = true;

    if (!state.unlocked) {
      state.unlocked = true;
      startScheduler();
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    // Duck music box BGM (0.18s) & surf immediately on dance beat 0
    applyGainMix(0.18);

    const launchWithBuffer = (buf) => {
      if (!buf || token !== danceSessionToken || !state.dancePlaying || state.mode === 'mute') {
        if (token === danceSessionToken && !buf) {
          state.dancePlaying = false;
          if (ctx) applyGainMix(0.45);
        }
        return;
      }
      if (!fromUser && (state.mode !== 'all' || state.arcadeMode || isAnyModalOpen())) {
        state.dancePlaying = false;
        if (ctx) applyGainMix(0.45);
        return;
      }
      let offset = 0;
      if (typeof getAnimTime === 'function') {
        try {
          const t = Number(getAnimTime());
          if (Number.isFinite(t) && t >= 0) offset = t;
        } catch {}
      }
      if (offset >= buf.duration - 0.08) {
        stopDanceMusic(0.15);
        return;
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const g = ctx.createGain();
      const now = ctx.currentTime;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(1.0, now + 0.02);
      src.connect(g);
      g.connect(danceBus);
      src.onended = () => {
        if (activeDanceSource === src) {
          activeDanceSource = null;
          activeDanceGain = null;
          state.dancePlaying = false;
          applyGainMix(0.45);
        }
      };
      activeDanceSource = src;
      activeDanceGain = g;
      try {
        src.start(0, offset);
      } catch {
        activeDanceSource = null;
        activeDanceGain = null;
        state.dancePlaying = false;
        applyGainMix(0.45);
      }
    };

    if (danceBuffer) {
      launchWithBuffer(danceBuffer);
    } else {
      preloadDanceMusic().then((buf) => {
        if (ctx && ctx.state === 'suspended') {
          ctx.resume().then(() => launchWithBuffer(buf)).catch(() => launchWithBuffer(buf));
        } else {
          launchWithBuffer(buf);
        }
      });
    }
    return true;
  }

  function unlockAndFadeIn() {
    if (!ctx) initGraph();
    if (!ctx) return;
    const doStart = () => {
      if (!state.unlocked) {
        state.unlocked = true;
        startScheduler();
        // Smooth 1.2-second gentle fade-in so it never startles the player!
        applyGainMix(1.2);
      } else {
        applyGainMix(0.35);
      }
      updateToggleUI();
    };
    if (ctx.state === 'suspended') {
      ctx.resume().then(doStart).catch(() => {});
    } else {
      doStart();
    }
  }

  function setMode(nextMode) {
    if (!MODES.includes(nextMode)) return;
    state.mode = nextMode;
    try { localStorage.setItem(LS_MODE_KEY, nextMode); } catch {}
    if (nextMode !== 'mute') {
      unlockAndFadeIn();
    } else {
      if (state.dancePlaying) stopDanceMusic(0.22);
      if (ctx) applyGainMix(0.22);
    }
    updateToggleUI();
  }

  function cycleMode() {
    const idx = MODES.indexOf(state.mode);
    const next = MODES[(idx + 1) % MODES.length];
    setMode(next);
    const labels = {
      all: '🎵 已开启：海盐八音盒 + 窗外海浪',
      ocean: '🌊 已切换：仅听窗外海浪白噪音',
      mute: '🔇 已静音（随时点击右上角恢复）',
    };
    const toast = document.getElementById('toast');
    if (toast) {
      toast.textContent = labels[next];
      toast.classList.remove('hide');
      clearTimeout(cycleMode._t);
      cycleMode._t = setTimeout(() => toast.classList.add('hide'), 2400);
    }
    return next;
  }

  function setArcadeMode(on) {
    const want = !!on;
    if (want && state.dancePlaying) {
      stopDanceMusic(0.22);
    }
    if (state.arcadeMode === want) return;
    state.arcadeMode = want;
    if (ctx && state.unlocked) {
      applyGainMix(0.55);
    }
  }

  // =========================================================================
  // COZY FOLEY & GAME SFX SUITE (100% Pure WebAudio — Zero harsh square waves)
  // =========================================================================
  function canPlaySfx(tag) {
    state.sfxCount++;
    state.lastSfx = tag;
    if (state.mode === 'mute') return false;
    if (!ctx) initGraph();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    if (!state.unlocked) {
      state.unlocked = true;
      startScheduler();
      applyGainMix(1.2);
    }
    return true;
  }

  function playToneSfx(freq, startOffset, dur, vel, type = 'sine', slideTo = null) {
    const t = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vel, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc.connect(g);
    g.connect(sfxBus);
    osc.start(t);
    osc.stop(t + dur + 0.03);
  }

  function playFilteredClick(freq, q, dur, vel, startOffset = 0) {
    const t = ctx.currentTime + startOffset;
    const len = Math.max(64, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(freq, t);
    bp.Q.value = q;

    const g = ctx.createGain();
    g.gain.setValueAtTime(vel, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    src.connect(bp);
    bp.connect(g);
    g.connect(sfxBus);
    src.start(t);
  }

  const sfx = {
    // 🍚 Ceramic rice bowl clink + warm rising cheerful bubble chime
    riceFeed() {
      if (!canPlaySfx('riceFeed')) return;
      // Ceramic bowl tap
      playToneSfx(1420, 0.0, 0.14, 0.16, 'sine');
      playToneSfx(2680, 0.0, 0.09, 0.07, 'sine');
      // Soft scoop rustle
      playFilteredClick(1600, 1.8, 0.09, 0.14, 0.04);
      // Cute happy 3-note bubble arpeggio
      playToneSfx(523.25, 0.09, 0.18, 0.18, 'sine', 560);
      playToneSfx(659.25, 0.17, 0.18, 0.18, 'sine', 690);
      playToneSfx(783.99, 0.25, 0.28, 0.22, 'sine', 810);
    },

    // 💬 Wind-chime sparkle for teasing Xiaofeiyu
    tease() {
      if (!canPlaySfx('tease')) return;
      [784, 988, 1175, 1568].forEach((f, i) => {
        playToneSfx(f, i * 0.045, 0.32, 0.12, 'sine');
      });
    },

    // 💃 Joyful harp dance flourish
    dance() {
      if (!canPlaySfx('dance')) return;
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
        playToneSfx(f, i * 0.055, 0.36, 0.13, 'triangle');
      });
    },

    // 😊 Cute bouncy water-droplet pop for faceplate swap
    face() {
      if (!canPlaySfx('face')) return;
      playToneSfx(460, 0.0, 0.11, 0.22, 'sine', 880);
      playToneSfx(920, 0.05, 0.12, 0.10, 'sine', 1120);
    },

    // 🍚/🐳 Authentic wooden Goban stone clack ("嗒" — crisp maple for Player, warm walnut for Xiaofeiyu)
    gomokuStone(player = 1) {
      if (!canPlaySfx('gomokuStone')) return;
      const isPlayer = player === 1;
      // Short transient wood impact
      playFilteredClick(isPlayer ? 1950 : 1480, 2.2, 0.032, 0.38, 0);
      // Warm wooden board cavity resonance
      playToneSfx(isPlayer ? 740 : 570, 0.0, 0.055, 0.22, 'triangle', isPlayer ? 520 : 410);
      playToneSfx(isPlayer ? 240 : 195, 0.0, 0.07, 0.18, 'sine');
    },

    // 🎉 Gomoku Win celebratory chime
    gomokuWin() {
      if (!canPlaySfx('gomokuWin')) return;
      [523.25, 659.25, 783.99, 987.77, 1046.5].forEach((f, i) => {
        playToneSfx(f, i * 0.075, 0.45, 0.17, 'sine');
      });
    },

    // 🥺 Gomoku Loss gentle comforting descending fifth
    gomokuLose() {
      if (!canPlaySfx('gomokuLose')) return;
      playToneSfx(659.25, 0.0, 0.28, 0.14, 'sine');
      playToneSfx(587.33, 0.14, 0.28, 0.13, 'sine');
      playToneSfx(440.0, 0.28, 0.45, 0.15, 'sine');
    },

    // 🏒 Air Hockey paddle strike (volume & brightness scale with collision speed!)
    hockeyHit(relSpeed = 5.0) {
      if (!canPlaySfx('hockeyHit')) return;
      const norm = Math.max(0.25, Math.min(1.0, relSpeed / 10.5));
      playFilteredClick(1500 + norm * 1400, 2.6, 0.038, 0.20 + norm * 0.28, 0);
      playToneSfx(360 + norm * 240, 0.0, 0.065, 0.14 + norm * 0.18, 'triangle', 220);
    },

    // 🏒 Air Hockey elastic corner bumper / wall knock
    hockeyBumper(relSpeed = 4.0) {
      if (!canPlaySfx('hockeyBumper')) return;
      const norm = Math.max(0.2, Math.min(1.0, relSpeed / 10.0));
      playToneSfx(280 + norm * 160, 0.0, 0.075, 0.10 + norm * 0.14, 'sine', 420);
      playFilteredClick(1100, 3.0, 0.025, 0.14 * norm, 0);
    },

    // 🥅 Air Hockey goal fanfare
    hockeyGoal(playerScored = true) {
      if (!canPlaySfx('hockeyGoal')) return;
      if (playerScored) {
        [587.33, 739.99, 880, 1174.66].forEach((f, i) => playToneSfx(f, i * 0.065, 0.38, 0.18, 'sine'));
      } else {
        playToneSfx(523.25, 0.0, 0.18, 0.15, 'sine', 440);
        playToneSfx(440.0, 0.13, 0.28, 0.15, 'sine', 392);
      }
    },

    // 📌 Soft paper brush + pin tap (guestbook / suggestion)
    uiPaper() {
      if (!canPlaySfx('uiPaper')) return;
      playFilteredClick(2400, 1.2, 0.075, 0.16, 0);
      playToneSfx(698.46, 0.04, 0.16, 0.13, 'sine', 880);
    },

    // 🪵 Soft marimba UI click
    uiClick() {
      if (!canPlaySfx('uiClick')) return;
      playToneSfx(660, 0.0, 0.075, 0.12, 'sine', 740);
    },
  };

  // ---- TOP-BAR COMPACT AUDIO PILL UI ----
  function updateToggleUI() {
    const btn = document.getElementById('shAudioBtn');
    if (!btn) return;
    const isMob = document.body.classList.contains('mobile-mode') || window.innerWidth <= 520;
    const labels = isMob
      ? { all: '🎵', ocean: '🌊', mute: '🔇' }
      : { all: '🎵 八音盒', ocean: '🌊 海浪', mute: '🔇 静音' };
    btn.textContent = labels[state.mode] || '🎵';
    btn.dataset.mode = state.mode;
    btn.title = state.mode === 'all'
      ? '音乐：海盐八音盒 + 海浪（点击切换）'
      : (state.mode === 'ocean' ? '音乐：仅窗外海浪（点击切换）' : '音乐：已静音（点击开启）');
    btn.setAttribute('aria-label', btn.title);
    btn.classList.toggle('muted', state.mode === 'mute');
  }

  function mountAudioButton() {
    const dock = document.getElementById('shQuickDock');
    if (!dock || document.getElementById('shAudioBtn')) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'shAudioBtn';
    btn.className = 'sh-dock-btn sh-audio-btn';
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      cycleMode();
    });
    dock.insertBefore(btn, dock.firstChild);
    updateToggleUI();
    window.addEventListener('resize', updateToggleUI);
  }

  // First user interaction unlocks WebAudio & fades in gently over 1.2s
  function bindFirstGestureUnlock() {
    const onGesture = () => {
      if (!document.body.classList.contains('in-house')) return;
      for (const evt of ['pointerdown', 'touchstart', 'keydown']) {
        window.removeEventListener(evt, onGesture, { capture: true });
      }
      if (state.mode !== 'mute') {
        unlockAndFadeIn();
      }
    };
    for (const evt of ['pointerdown', 'touchstart', 'keydown']) {
      window.addEventListener(evt, onGesture, { capture: true, passive: true });
    }
  }

  function scheduleLazyDancePreload() {
    let tries = 0;
    const timer = setInterval(() => {
      tries++;
      if (window.__ROAM_READY === true) {
        clearInterval(timer);
        setTimeout(() => {
          fetchDanceRaw();
        }, 1500);
      } else if (tries > 120) {
        clearInterval(timer);
      }
    }, 300);
  }

  function boot() {
    bindFirstGestureUnlock();
    scheduleLazyDancePreload();
    // Mount button right after sticker_hub mounts #shQuickDock (or wait a tick)
    if (document.getElementById('shQuickDock')) mountAudioButton();
    else setTimeout(mountAudioButton, 60);
    document.addEventListener('DOMContentLoaded', () => setTimeout(mountAudioButton, 30));
  }

  window.__ROOM_AUDIO = {
    sfx,
    setMode,
    cycleMode,
    setArcadeMode,
    unlock: unlockAndFadeIn,
    preloadDanceMusic,
    startDanceMusic,
    stopDanceMusic,
    mountAudioButton,
    getState: () => ({
      mode: state.mode,
      unlocked: state.unlocked,
      arcadeMode: state.arcadeMode,
      dancePlaying: state.dancePlaying,
      danceBuffered: !!danceBuffer,
      musicBusGain: musicBus ? Number(musicBus.gain.value.toFixed(4)) : 0,
      surfBusGain: surfBus ? Number(surfBus.gain.value.toFixed(4)) : 0,
      danceBusGain: danceBus ? Number(danceBus.gain.value.toFixed(4)) : 0,
      ctxState: ctx ? ctx.state : 'uninitialized',
      sfxCount: state.sfxCount,
      lastSfx: state.lastSfx,
    }),
  };

  boot();
})();
