// Synthesized tabletop & festive event sound effects using Web Audio API (no external files required)
const SoundFX = (() => {
  let ctx = null;
  let muted = false;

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
    osc.stop(now + duration + 0.02);
  }

  return {
    isMuted: () => muted,
    toggleMute: () => {
      muted = !muted;
      return muted;
    },
    click() {
      // Crisp, subtle UI menu click pop
      tone(660, 0.04, 'sine', 0.065, 0, 520);
    },
    buy() {
      // Rewarding purchase / equip chime
      tone(587.33, 0.12, 'triangle', 0.1, 0);
      tone(880, 0.16, 'sine', 0.11, 0.07);
      tone(1174.66, 0.24, 'triangle', 0.1, 0.14);
    },
    rollStart() {
      // Soft wooden whoosh + clatter of 5 tokens being thrown
      for (let i = 0; i < 5; i++) {
        const f = 540 + Math.random() * 260;
        tone(f, 0.05, 'triangle', 0.075, i * 0.06, f * 0.68);
      }
    },
    tokenLand(delay = 0) {
      // Crisp wooden bounce click when a token lands on the board
      const f = 410 + Math.random() * 140;
      tone(f, 0.045, 'triangle', 0.065, delay, 190);
    },
    sleigh() {
      // Festive sleigh bell jingle when Santa's sleigh flies across the board
      const notes = [1046.5, 1318.5, 1568, 1318.5, 1760];
      notes.forEach((n, i) => {
        tone(n, 0.14, 'sine', 0.055, i * 0.09);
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
      // Woody tabletop coin hop that rises subtly in pitch with each step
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
