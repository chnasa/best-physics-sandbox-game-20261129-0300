// Tumbleworks sounds — a tiny WebAudio synth, no audio files. Thuds on hard hits,
// pops on spawns, a boom for explosions and clicks for the UI. Created lazily on the
// first user gesture (browsers block audio before one) and safe when audio is off.
export function createSound() {
  let ctx = null;
  let muted = false;

  function ensure() {
    if (ctx) return ctx;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    } catch {
      return null;
    }
    return ctx;
  }

  function tone(freqFrom, freqTo, duration, type, gain) {
    const ac = ensure();
    if (!ac || muted || ac.state === 'suspended') return;
    try {
      const osc = ac.createOscillator();
      const g = ac.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freqFrom, ac.currentTime);
      osc.frequency.exponentialRampToValueAtTime(Math.max(1, freqTo), ac.currentTime + duration);
      g.gain.setValueAtTime(gain, ac.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + duration);
      osc.connect(g).connect(ac.destination);
      osc.start();
      osc.stop(ac.currentTime + duration + 0.02);
    } catch {
      // Audio is a garnish: never let it break the game.
    }
  }

  function noise(duration, gain, lowpass) {
    const ac = ensure();
    if (!ac || muted || ac.state === 'suspended') return;
    try {
      const len = Math.floor(ac.sampleRate * duration);
      const buffer = ac.createBuffer(1, len, ac.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = ac.createBufferSource();
      src.buffer = buffer;
      const filter = ac.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = lowpass;
      const g = ac.createGain();
      g.gain.value = gain;
      src.connect(filter).connect(g).connect(ac.destination);
      src.start();
    } catch {
      // As above.
    }
  }

  return {
    play(name) {
      if (muted) return;
      if (name === 'pop') tone(520, 880, 0.08, 'sine', 0.12);
      else if (name === 'click') tone(700, 700, 0.05, 'square', 0.05);
      else if (name === 'grab') tone(300, 420, 0.06, 'sine', 0.08);
      else if (name === 'boom') {
        noise(0.5, 0.5, 900);
        tone(120, 35, 0.5, 'sine', 0.4);
      } else if (name === 'thud') {
        tone(140, 60, 0.09, 'sine', 0.12);
      }
    },
    setMuted(value) {
      muted = value;
    },
    get muted() {
      return muted;
    },
  };
}
