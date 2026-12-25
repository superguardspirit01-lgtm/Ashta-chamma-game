// Synthesized tabletop SFX, realistic token throw physics audio, and atmospheric per-event music loops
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
    const len = Math.floor(c.sampleRate * 0.45);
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
    gain.gain.linearRampToValueAtTime(volume, now + (isMusic ? 0.025 : 0.008));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(now);
    osc.stop(now + duration + 0.03);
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
    src.stop(now + duration + 0.025);
  }

  // Distinct, deeply atmospheric music loops for each mode/event!
  const EVENT_MELODIES = {
    // Classic: Warm, relaxed everyday acoustic/lo-fi groove (NOT event-special)
    classic: {
      tempo: 480,
      vol: 0.026,
      type: 'sine',
      lead: [261.63, 0, 329.63, 392.00, 329.63, 0, 293.66, 0, 220.00, 0, 261.63, 329.63, 293.66, 0, 246.94, 0],
      bass: [130.81, 0, 0, 0, 146.83, 0, 0, 0, 110.00, 0, 0, 0, 123.47, 0, 0, 0],
      bassType: 'triangle',
      bassVol: 0.022
    },
    // Christmas: Joyful Jingle Bells chime with warm bass & subtle sleigh shimmer
    xmas: {
      tempo: 330,
      vol: 0.032,
      type: 'sine',
      lead: [659.25, 659.25, 659.25, 0, 659.25, 659.25, 659.25, 0, 659.25, 783.99, 523.25, 587.33, 659.25, 0, 0, 0,
             698.46, 698.46, 698.46, 698.46, 698.46, 659.25, 659.25, 659.25, 659.25, 587.33, 587.33, 659.25, 587.33, 0, 783.99, 0],
      bass: [261.63, 0, 0, 0, 261.63, 0, 0, 0, 261.63, 0, 196.00, 0, 261.63, 0, 0, 0,
             220.00, 0, 0, 0, 261.63, 0, 0, 0, 196.00, 0, 0, 0, 196.00, 0, 196.00, 0],
      bassType: 'triangle',
      bassVol: 0.024,
      shimmer: true
    },
    // Diwali: Celebratory warm Indian festive melody (Bilawal/Bhupali feel) with soft tanpura drone
    diwali: {
      tempo: 360,
      vol: 0.032,
      type: 'triangle',
      lead: [523.25, 587.33, 659.25, 783.99, 880.00, 783.99, 659.25, 0, 659.25, 783.99, 659.25, 587.33, 523.25, 587.33, 523.25, 0],
      bass: [130.81, 0, 196.00, 0, 130.81, 0, 196.00, 0, 130.81, 0, 196.00, 0, 130.81, 0, 0, 0],
      bassType: 'sine',
      bassVol: 0.028
    },
    // Halloween: Genuine eerie/scary suspense! Low ominous tritone drone + creeping organ notes
    halloween: {
      tempo: 520,
      vol: 0.032,
      type: 'sawtooth',
      lead: [440.00, 0, 415.30, 0, 311.13, 0, 293.66, 0, 466.16, 440.00, 0, 277.18, 261.63, 0, 246.94, 0],
      bass: [73.42, 0, 0, 77.78, 73.42, 0, 0, 0, 69.30, 0, 0, 73.42, 65.41, 0, 0, 0],
      bassType: 'sawtooth',
      bassVol: 0.02,
      spooky: true
    },
    // Galaxy Neon: Ethereal cosmic floating synth arpeggio + deep sub pulse
    galaxy: {
      tempo: 420,
      vol: 0.026,
      type: 'sine',
      lead: [329.63, 493.88, 659.25, 783.99, 987.77, 783.99, 659.25, 493.88, 293.66, 440.00, 587.33, 739.99, 880.00, 739.99, 587.33, 440.00],
      bass: [82.41, 0, 0, 0, 82.41, 0, 0, 0, 73.42, 0, 0, 0, 73.42, 0, 0, 0],
      bassType: 'sine',
      bassVol: 0.034
    },
    // Royal Palace: Regal baroque harp chords
    royal: {
      tempo: 430,
      vol: 0.028,
      type: 'triangle',
      lead: [392.00, 493.88, 587.33, 783.99, 739.99, 587.33, 493.88, 587.33, 329.63, 493.88, 659.25, 587.33, 493.88, 392.00, 369.99, 0],
      bass: [196.00, 0, 0, 0, 146.83, 0, 0, 0, 164.81, 0, 0, 0, 196.00, 0, 0, 0],
      bassType: 'triangle',
      bassVol: 0.024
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
    const cfg = EVENT_MELODIES[currentTheme] || EVENT_MELODIES.classic;
    musicTimer = setInterval(() => {
      if (musicMuted || !ctx || ctx.state !== 'running') return;
      const idx = musicStep % cfg.lead.length;
      const n = cfg.lead[idx];
      const b = cfg.bass[idx % cfg.bass.length];
      musicStep += 1;

      if (n > 0) {
        if (cfg.spooky) {
          // Creepy slight pitch bend downwards for eerie Halloween organ!
          tone(n, (cfg.tempo / 1000) * 1.9, cfg.type, cfg.vol * 0.55, 0, n * 0.96, true);
        } else {
          tone(n, (cfg.tempo / 1000) * 1.5, cfg.type, cfg.vol, 0, null, true);
        }
      }
      if (b > 0) {
        tone(b, (cfg.tempo / 1000) * 2.4, cfg.bassType || 'sine', cfg.bassVol || 0.022, 0, null, true);
      }
      if (cfg.shimmer && idx % 4 === 0) {
        noiseBurst(0.032, 6200, 7.0, 0.012, 0, 'highpass', true);
      }
      if (cfg.spooky && idx % 8 === 0) {
        noiseBurst(0.42, 340, 1.5, 0.018, 0, 'bandpass', true); // ghostly wind breath
      }
    }, cfg.tempo);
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
      const next = EVENT_MELODIES[theme] ? theme : 'classic';
      if (next === currentTheme && musicTimer) return;
      currentTheme = next;
      musicStep = 0;
      if (!musicMuted && ctx) {
        startMusicLoop();
      }
    },
    unlockMusic: () => {
      if (musicMuted) return;
      ensureContext();
      if (!musicTimer) startMusicLoop();
    },
    click() {
      tone(660, 0.04, 'sine', 0.06, 0, 520);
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
