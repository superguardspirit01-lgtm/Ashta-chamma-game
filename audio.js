// Synthesized tabletop SFX, realistic token throw physics audio, and per-event music loops (Web Audio API)
const SoundFX = (() => {
  let ctx = null;
  let noiseBuf = null;
  let muted = false;
  let musicTimer = null;
  let currentTheme = 'classic';
  let musicStep = 0;

  function ensureContext() {
    if (muted) return null;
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
    const len = Math.floor(c.sampleRate * 0.4);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    noiseBuf = buf;
    return buf;
  }

  function tone(freq, duration, type = 'triangle', volume = 0.12, delay = 0, endFreq = null) {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime + delay;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(now);
    osc.stop(now + duration + 0.025);
  }

  function noiseBurst(duration, freq, q = 2.0, volume = 0.12, delay = 0, filterType = 'bandpass') {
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
    src.stop(now + duration + 0.02);
  }

  // Gentle, charming looping melodies per event theme (soft volume so SFX shine)
  const EVENT_MELODIES = {
    xmas: {
      tempo: 360,
      type: 'sine',
      vol: 0.032,
      // Jingle Bells inspired motif
      notes: [659.25, 659.25, 659.25, 0, 659.25, 659.25, 659.25, 0, 659.25, 783.99, 523.25, 587.33, 659.25, 0, 0, 0]
    },
    diwali: {
      tempo: 380,
      type: 'triangle',
      vol: 0.028,
      // Warm festive Indian pentatonic chime
      notes: [523.25, 587.33, 659.25, 783.99, 659.25, 587.33, 523.25, 0, 440, 523.25, 587.33, 659.25, 587.33, 523.25, 0, 0]
    },
    halloween: {
      tempo: 420,
      type: 'triangle',
      vol: 0.026,
      // Playful spooky minor-key celesta
      notes: [440, 0, 523.25, 493.88, 440, 0, 392, 415.3, 440, 0, 659.25, 622.25, 587.33, 523.25, 493.88, 0]
    },
    galaxy: {
      tempo: 520,
      type: 'sine',
      vol: 0.028,
      // Dreamy cosmic arpeggio
      notes: [329.63, 493.88, 659.25, 783.99, 659.25, 493.88, 293.66, 440, 587.33, 698.46, 587.33, 440, 0, 0, 0, 0]
    },
    royal: {
      tempo: 460,
      type: 'triangle',
      vol: 0.026,
      // Regal palace harp motif
      notes: [392, 493.88, 587.33, 783.99, 739.99, 587.33, 493.88, 0, 329.63, 493.88, 659.25, 587.33, 493.88, 392, 0, 0]
    },
    classic: {
      tempo: 580,
      type: 'sine',
      vol: 0.02,
      // Soft calm tabletop pulse
      notes: [392, 0, 493.88, 0, 523.25, 0, 493.88, 0, 440, 0, 392, 0, 329.63, 0, 0, 0]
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
    if (muted) return;
    const cfg = EVENT_MELODIES[currentTheme] || EVENT_MELODIES.classic;
    musicTimer = setInterval(() => {
      if (muted || !ctx || ctx.state !== 'running') return;
      const n = cfg.notes[musicStep % cfg.notes.length];
      musicStep += 1;
      if (n > 0) {
        tone(n, (cfg.tempo / 1000) * 1.45, cfg.type, cfg.vol, 0);
      }
    }, cfg.tempo);
  }

  return {
    isMuted: () => muted,
    toggleMute: () => {
      muted = !muted;
      if (muted) {
        stopMusicLoop();
      } else {
        ensureContext();
        startMusicLoop();
      }
      return muted;
    },
    setEventMusic: (theme) => {
      const next = EVENT_MELODIES[theme] ? theme : 'classic';
      if (next === currentTheme && musicTimer) return;
      currentTheme = next;
      musicStep = 0;
      if (!muted && ctx) {
        startMusicLoop();
      }
    },
    unlockMusic: () => {
      if (muted) return;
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
      // Realistic hand shake + airy whoosh + multi-shell wooden rattle!
      noiseBurst(0.18, 950, 0.85, 0.09, 0, 'bandpass'); // soft hand toss whoosh
      for (let i = 0; i < 6; i++) {
        const d = 0.03 + i * 0.048 + Math.random() * 0.015;
        const clickFreq = 1650 + Math.random() * 900;
        noiseBurst(0.022, clickFreq, 4.2, 0.085, d, 'bandpass'); // shell/token tap
        tone(380 + Math.random() * 240, 0.028, 'triangle', 0.045, d, 210);
      }
    },
    tokenLand(delay = 0) {
      // Crisp realistic tabletop thud + tiny double-bounce clack!
      const thudFreq = 190 + Math.random() * 70;
      tone(thudFreq, 0.055, 'triangle', 0.09, delay, 85); // wooden board thump
      noiseBurst(0.025, 1900 + Math.random() * 800, 3.8, 0.075, delay, 'bandpass'); // hard shell clack
      // Smaller secondary bounce ~65ms later
      const d2 = delay + 0.065;
      tone(thudFreq * 1.15, 0.032, 'triangle', 0.042, d2, 110);
      noiseBurst(0.016, 2300 + Math.random() * 600, 4.5, 0.038, d2, 'bandpass');
    },
    sleigh() {
      // Festive sleigh bell jingle when Santa's sleigh flies across the board
      const notes = [1046.5, 1318.5, 1568, 1318.5, 1760];
      notes.forEach((n, i) => {
        tone(n, 0.16, 'sine', 0.06, i * 0.1);
        noiseBurst(0.035, 5200, 6.0, 0.035, i * 0.1, 'highpass'); // subtle bell shimmer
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
