// Synthesized tabletop SFX, plus looping background music tracks for lobby, gameplay and events
const SoundFX = (() => {
  let ctx = null;
  let noiseBuf = null;
  let sfxMuted = false;
  let musicMuted = false;
  let musicActive = false;
  let currentTheme = 'classic';
  let currentScreen = 'lobby';
  let wantedTrack = null;
  let playing = null;
  const trackCache = new Map();

  const MUSIC_TRACKS = {
    lobby: 'music/lobby.mp3',
    gameplay: 'music/gameplay.mp3',
    xmas: 'music/christmas.mp3',
    diwali: 'music/diwali.mp3',
    halloween: 'music/halloween.mp3',
    galaxy: 'music/galaxy.mp3',
    royal: 'music/royal.mp3'
  };
  const LOBBY_VOLUME = 0.35;
  const GAME_VOLUME = 0.25;
  const FADE_SECONDS = 0.6;

  function ensureContext() {
    if (sfxMuted && musicMuted) return null;
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) ctx = new AudioCtx();
    }
    if (ctx && ctx.state !== 'running' && !document.hidden) {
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

  function tone(freq, duration, type = 'triangle', volume = 0.12, delay = 0, endFreq = null) {
    if (sfxMuted) return;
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
    gain.gain.linearRampToValueAtTime(volume, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(now);
    osc.stop(now + duration + 0.04);
  }

  function noiseBurst(duration, freq, q = 2.0, volume = 0.12, delay = 0, filterType = 'bandpass') {
    if (sfxMuted) return;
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

  // Background music: an event's own track in the lobby, the gameplay track during a match
  function pickTrack() {
    if (!musicActive || musicMuted) return null;
    if (currentScreen === 'game') return 'gameplay';
    return MUSIC_TRACKS[currentTheme] ? currentTheme : 'lobby';
  }

  function loadTrack(c, key) {
    let pending = trackCache.get(key);
    if (!pending) {
      pending = fetch(MUSIC_TRACKS[key])
        .then((res) => {
          if (!res.ok) throw new Error(`Music ${res.status}`);
          return res.arrayBuffer();
        })
        .then((data) => new Promise((resolve, reject) => c.decodeAudioData(data, resolve, reject)));
      pending.catch(() => trackCache.delete(key));
    }
    // Keep only the two most recent decoded tracks to save memory on phones
    trackCache.delete(key);
    trackCache.set(key, pending);
    if (trackCache.size > 2) trackCache.delete(trackCache.keys().next().value);
    return pending;
  }

  // Skip the silence at both ends so the loop restarts without a dead gap
  function loopBounds(buffer) {
    const data = buffer.getChannelData(0);
    let first = 0;
    let last = data.length - 1;
    while (first < last && Math.abs(data[first]) < 0.01) first++;
    while (last > first && Math.abs(data[last]) < 0.01) last--;
    return { start: first / buffer.sampleRate, end: (last + 1) / buffer.sampleRate };
  }

  function fadeOutTrack() {
    if (!playing) return;
    const { src, gain } = playing;
    playing = null;
    const now = ctx.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(gain.gain.value, now);
    gain.gain.linearRampToValueAtTime(0, now + FADE_SECONDS);
    src.stop(now + FADE_SECONDS + 0.05);
  }

  function startTrack(c, key, buffer) {
    fadeOutTrack();
    const src = c.createBufferSource();
    const gain = c.createGain();
    const bounds = loopBounds(buffer);
    src.buffer = buffer;
    src.loop = true;
    src.loopStart = bounds.start;
    src.loopEnd = bounds.end;
    const volume = key === 'gameplay' ? GAME_VOLUME : LOBBY_VOLUME;
    gain.gain.setValueAtTime(0, c.currentTime);
    gain.gain.linearRampToValueAtTime(volume, c.currentTime + FADE_SECONDS);
    src.connect(gain);
    gain.connect(c.destination);
    src.start(0, bounds.start);
    playing = { key, src, gain };
  }

  function refreshMusic() {
    const key = pickTrack();
    if (!key) {
      wantedTrack = null;
      fadeOutTrack();
      return;
    }
    const c = ensureContext();
    if (!c) return;
    if (key === wantedTrack) return;
    wantedTrack = key;
    if (playing && playing.key === key) return;
    loadTrack(c, key)
      .then((buffer) => {
        // The screen or event may have changed while the file was loading
        if (wantedTrack === key && !(playing && playing.key === key)) startTrack(c, key, buffer);
      })
      .catch(() => {
        if (wantedTrack === key) wantedTrack = null;
      });
  }

  // Silence everything while the app is in the background
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) ctx.suspend().catch(() => {});
    else ctx.resume().catch(() => {});
  });

  // Phones only allow audio to start on finger lift / click, not on touch down
  ['pointerup', 'click', 'keydown'].forEach((type) => {
    document.addEventListener(type, () => {
      if (musicActive && !musicMuted) refreshMusic();
    }, { capture: true, passive: true });
  });

  return {
    isMuted: () => sfxMuted,
    isMusicMuted: () => musicMuted,
    toggleMute: () => {
      sfxMuted = !sfxMuted;
      return sfxMuted;
    },
    toggleMusic: () => {
      musicMuted = !musicMuted;
      refreshMusic();
      return musicMuted;
    },
    setEventMusic: (theme) => {
      currentTheme = theme;
      if (musicActive) refreshMusic();
    },
    setMusicScreen: (screen) => {
      currentScreen = screen;
      if (musicActive) refreshMusic();
    },
    stopMusic: () => {
      musicActive = false;
      refreshMusic();
    },
    unlockMusic: () => {
      musicActive = true;
      if (musicMuted && sfxMuted) return;
      ensureContext();
      refreshMusic();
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
