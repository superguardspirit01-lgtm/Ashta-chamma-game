// Synthesized tabletop SFX, realistic token throw physics audio, and warm multi-voice event music
const SoundFX = (() => {
  let ctx = null;
  let noiseBuf = null;
  let sfxMuted = false;
  let musicMuted = false;
  let musicTimer = null;
  let currentTheme = 'classic';
  let musicStep = 0;

  function ensureContext() {
    if (sfxMuted && musicMuted) return null;
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) ctx = new AudioCtx();
    }
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function getNoiseBuffer(c) {
    if (noiseBuf && noiseBuf.sampleRate === c.sampleRate) return noiseBuf;
    const len = Math.floor(c.sampleRate * 0.5);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    noiseBuf = buf;
    return buf;
  }

  function tone(freq, duration, type = 'triangle', volume = 0.12, delay = 0, endFreq = null, isMusic = false) {
    if (isMusic ? musicMuted : sfxMuted) return;
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime + delay;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + (isMusic ? 0.03 : 0.004));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(now);
    osc.stop(now + duration + 0.04);
  }

  // Warm low-pass filtered voice for lush musical pads/organs (no harsh buzz!)
  function warmNote(freq, duration, volume = 0.04, type = 'triangle', cutoff = 900, delay = 0, detune = 0) {
    if (musicMuted) return;
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime + delay;
    const osc = c.createOscillator();
    const filter = c.createBiquadFilter();
    const gain = c.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (detune) osc.detune.setValueAtTime(detune, now);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, now);
    filter.Q.setValueAtTime(0.8, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + Math.min(0.18, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(c.destination);
    osc.start(now);
    osc.stop(now + duration + 0.05);
  }

  function noiseBurst(duration, freq, q = 2.0, volume = 0.12, delay = 0, filterType = 'bandpass', isMusic = false) {
    if (isMusic ? musicMuted : sfxMuted) return;
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime + delay;
    const src = c.createBufferSource();
    src.buffer = getNoiseBuffer(c);

    const filter = c.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, now);
    filter.Q.setValueAtTime(q, now);

    const gain = c.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(c.destination);
    src.start(now);
    src.stop(now + duration + 0.03);
  }

  // Soft warm multi-voice ambient music loops tailored to each theme
  const EVENT_SCORES = {
    // Classic: mellow lo-fi electric piano chord groove
    classic: {
      stepMs: 650,
      chords: [
        [261.63, 329.63, 392.00, 493.88], // Cmaj7
        [220.00, 261.63, 329.63, 392.00], // Am7
        [174.61, 220.00, 261.63, 329.63], // Fmaj7
        [196.00, 246.94, 293.66, 392.00]  // G6
      ],
      lead: [523.25, 0, 392.00, 0, 440.00, 0, 329.63, 0, 349.23, 0, 392.00, 0, 293.66, 0, 0, 0],
      leadType: 'sine',
      leadCut: 1400,
      leadVol: 0.022,
      padVol: 0.011,
      padCut: 620
    },
    // Christmas: warm music-box celesta bells over cozy major pads
    xmas: {
      stepMs: 360,
      chords: [
        [261.63, 329.63, 392.00], // C
        [261.63, 329.63, 392.00], // C
        [220.00, 261.63, 349.23], // F
        [196.00, 246.94, 293.66]  // G
      ],
      lead: [659.25, 659.25, 659.25, 0, 659.25, 659.25, 659.25, 0, 659.25, 783.99, 523.25, 587.33, 659.25, 0, 0, 0],
      leadType: 'sine',
      leadCut: 2200,
      leadVol: 0.028,
      padVol: 0.012,
      padCut: 750,
      bells: true
    },
    // Diwali: warm celebratory Indian pentatonic chimes + gentle fifth tanpura drone
    diwali: {
      stepMs: 400,
      chords: [
        [130.81, 196.00, 261.63], // C fifth drone
        [130.81, 196.00, 261.63],
        [130.81, 196.00, 261.63],
        [130.81, 196.00, 261.63]
      ],
      lead: [523.25, 587.33, 659.25, 783.99, 880.00, 783.99, 659.25, 0, 659.25, 783.99, 659.25, 587.33, 523.25, 0, 392.00, 0],
      leadType: 'triangle',
      leadCut: 1650,
      leadVol: 0.026,
      padVol: 0.013,
      padCut: 480
    },
    // Halloween: deep haunting church-organ minor drone + eerie music-box tritone motif
    halloween: {
      stepMs: 560,
      chords: [
        [110.00, 155.56, 220.00], // A dim/tritone
        [110.00, 130.81, 164.81], // Am
        [103.83, 146.83, 207.65], // G# dim
        [98.00,  146.83, 196.00]  // G minor-ish tension
      ],
      lead: [440.00, 0, 415.30, 0, 311.13, 0, 0, 0, 392.00, 369.99, 0, 277.18, 261.63, 0, 0, 0],
      leadType: 'sine',
      leadCut: 950,
      leadVol: 0.028,
      padVol: 0.015,
      padCut: 360,
      spooky: true
    },
    // Galaxy: dreamy ambient space pads with shimmering high notes
    galaxy: {
      stepMs: 520,
      chords: [
        [164.81, 246.94, 329.63], // Em
        [146.83, 220.00, 293.66], // D
        [130.81, 196.00, 246.94], // Cmaj7
        [123.47, 185.00, 246.94]  // Bm
      ],
      lead: [659.25, 0, 987.77, 0, 783.99, 0, 587.33, 0, 739.99, 0, 659.25, 0, 493.88, 0, 0, 0],
      leadType: 'sine',
      leadCut: 1900,
      leadVol: 0.02,
      padVol: 0.014,
      padCut: 600
    },
    // Royal Palace: noble warm harp & strings
    royal: {
      stepMs: 460,
      chords: [
        [196.00, 246.94, 293.66], // G
        [164.81, 196.00, 246.94], // Em
        [130.81, 164.81, 196.00], // C
        [146.83, 185.00, 220.00]  // D
      ],
      lead: [392.00, 493.88, 587.33, 783.99, 739.99, 587.33, 493.88, 0, 523.25, 659.25, 587.33, 493.88, 392.00, 0, 0, 0],
      leadType: 'triangle',
      leadCut: 1500,
      leadVol: 0.024,
      padVol: 0.012,
      padCut: 700
    }
  };

  function stopMusicLoop() {
    if (musicTimer) {
      clearInterval(musicTimer);
      musicTimer = null;
    }
  }

  function startMusicLoop() {
    stopMusicLoop();
    if (musicMuted) return;
    const score = EVENT_SCORES[currentTheme] || EVENT_SCORES.classic;
    musicTimer = setInterval(() => {
      if (musicMuted || !ctx || ctx.state !== 'running') return;
      const step = musicStep % score.lead.length;
      const chordIdx = Math.floor(step / 4) % score.chords.length;

      // Soft sustained chord pad on each bar change
      if (step % 4 === 0) {
        const chord = score.chords[chordIdx];
        const padDur = (score.stepMs / 1000) * 4.4;
        chord.forEach((f, idx) => {
          warmNote(f, padDur, score.padVol, 'triangle', score.padCut, 0, idx === 1 ? 4 : -4);
        });
      }

      // Gentle filtered melody voice
      const n = score.lead[step];
      if (n > 0) {
        const dur = (score.stepMs / 1000) * (score.spooky ? 2.6 : 1.75);
        warmNote(n, dur, score.leadVol, score.leadType, score.leadCut, 0, score.spooky ? -7 : 0);
        if (score.bells) {
          warmNote(n * 2, dur * 0.65, score.leadVol * 0.35, 'sine', 3000, 0);
        }
      }

      // Subtle eerie wind breath for Halloween
      if (score.spooky && step % 8 === 0) {
        noiseBurst(0.55, 290, 1.4, 0.018, 0, 'bandpass', true);
      }

      musicStep += 1;
    }, score.stepMs);
  }

  return {
    isMuted: () => sfxMuted,
    isMusicMuted: () => musicMuted,
    toggleMute: () => {
      sfxMuted = !sfxMuted;
      return sfxMuted;
    },
    toggleMusic: () => {
      musicMuted = !musicMuted;
      if (musicMuted) {
        stopMusicLoop();
      } else {
        ensureContext();
        startMusicLoop();
      }
      return musicMuted;
    },
    setEventMusic: (theme) => {
      const next = EVENT_SCORES[theme] ? theme : 'classic';
      if (next === currentTheme && musicTimer) return;
      currentTheme = next;
      musicStep = 0;
      if (!musicMuted) {
        ensureContext();
        startMusicLoop();
      }
    },
    stopMusic: () => {
      stopMusicLoop();
    },
    unlockMusic: () => {
      if (musicMuted && sfxMuted) return;
      ensureContext();
      if (!musicMuted && !musicTimer) startMusicLoop();
    },
    click() {
      // Zero-latency crisp UI tap (played on pointerdown!)
      tone(720, 0.032, 'sine', 0.06, 0, 500);
    },
    buy() {
      tone(587.33, 0.12, 'triangle', 0.1, 0);
      tone(880, 0.16, 'sine', 0.11, 0.07);
      tone(1174.66, 0.24, 'triangle', 0.1, 0.14);
    },
    rollStart() {
      noiseBurst(0.18, 950, 0.85, 0.09, 0, 'bandpass');
      for (let i = 0; i < 6; i++) {
        const d = 0.03 + i * 0.048 + Math.random() * 0.015;
        const clickFreq = 1650 + Math.random() * 900;
        noiseBurst(0.022, clickFreq, 4.2, 0.085, d, 'bandpass');
        tone(380 + Math.random() * 240, 0.028, 'triangle', 0.045, d, 210);
      }
    },
    tokenLand(delay = 0) {
      const thudFreq = 190 + Math.random() * 70;
      tone(thudFreq, 0.055, 'triangle', 0.09, delay, 85);
      noiseBurst(0.025, 1900 + Math.random() * 800, 3.8, 0.075, delay, 'bandpass');
      const d2 = delay + 0.065;
      tone(thudFreq * 1.15, 0.032, 'triangle', 0.042, d2, 110);
      noiseBurst(0.016, 2300 + Math.random() * 600, 4.5, 0.038, d2, 'bandpass');
    },
    sleigh() {
      const notes = [1046.5, 1318.5, 1568, 1318.5, 1760];
      notes.forEach((n, i) => {
        tone(n, 0.16, 'sine', 0.06, i * 0.1);
        noiseBurst(0.035, 5200, 6.0, 0.035, i * 0.1, 'highpass');
      });
    },
    rollResult(isSpecial) {
      if (isSpecial) {
        tone(523.25, 0.18, 'triangle', 0.12, 0);
        tone(659.25, 0.18, 'triangle', 0.12, 0.08);
        tone(783.99, 0.28, 'sine', 0.13, 0.16);
      } else {
        tone(420, 0.09, 'sine', 0.09, 0, 320);
      }
    },
    step(stepIndex = 0) {
      const base = 310 + Math.min(stepIndex, 8) * 28;
      tone(base, 0.065, 'triangle', 0.095, 0, base * 0.62);
    },
    capture() {
      tone(240, 0.12, 'sawtooth', 0.1, 0, 95);
      tone(160, 0.18, 'triangle', 0.12, 0.05, 65);
    },
    finishPiece() {
      tone(587.33, 0.14, 'sine', 0.11, 0);
      tone(880, 0.24, 'triangle', 0.12, 0.09);
    },
    open() {
      tone(440, 0.1, 'triangle', 0.1, 0);
      tone(554.37, 0.12, 'triangle', 0.1, 0.06);
      tone(659.25, 0.2, 'triangle', 0.11, 0.12);
    },
    win() {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((n, i) => tone(n, 0.34, 'triangle', 0.14, i * 0.11));
    }
  };
})();
