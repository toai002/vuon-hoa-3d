// Procedural Web Audio API sound & music engine (zero external files required)

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.soundEnabled = true;
    this.musicEnabled = false;
    this.bgTimer = null;
    this.suspenseTimer = null;
    this.bgStep = 0;
    this.suspenseStep = 0;
    this.viVoice = null;
    this.initSpeechVoices();
  }

  initSpeechVoices() {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const pickVietnameseVoice = () => {
      const voices = window.speechSynthesis.getVoices() || [];
      // Prefer natural Vietnamese voices (Edge HoaiMy/NamMinh, Google Tiếng Việt, or any vi-VN voice)
      this.viVoice =
        voices.find((v) => /vi/i.test(v.lang) && /HoaiMy|Natural|Google/i.test(v.name)) ||
        voices.find((v) => /^vi/i.test(v.lang)) ||
        voices.find((v) => /vietnam/i.test(v.name)) ||
        null;
    };
    pickVietnameseVoice();
    window.speechSynthesis.onvoiceschanged = pickVietnameseVoice;
  }

  speakInvite(studentNames) {
    if (!this.soundEnabled) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const names = (Array.isArray(studentNames) ? studentNames : [studentNames])
      .map((n) => String(n || '').trim())
      .filter(Boolean);
    if (names.length === 0) return;

    const text =
      names.length === 1
        ? `Mời bạn ${names[0]}`
        : `Mời các bạn ${names.slice(0, -1).join(', ')} và ${names[names.length - 1]}`;

    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'vi-VN';
      if (this.viVoice) utter.voice = this.viVoice;
      utter.rate = 0.96;
      utter.pitch = 1.05;
      utter.volume = 1.0;
      window.speechSynthesis.speak(utter);
    } catch (err) {
      console.warn('Speech synthesis unavailable:', err);
    }
  }

  stopSpeaking() {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    return this.ctx;
  }

  setSoundEnabled(enabled) {
    this.soundEnabled = enabled;
    if (!enabled) {
      this.stopSuspenseLoop();
      this.stopSpeaking();
    }
  }

  setMusicEnabled(enabled) {
    this.musicEnabled = enabled;
    if (enabled) {
      this.ensureContext();
      this.startBgMusic();
    } else {
      this.stopBgMusic();
    }
  }

  playTone(freq, duration = 0.2, type = 'sine', volume = 0.14, delay = 0) {
    if (!this.soundEnabled && !this.musicEnabled) return;
    const ctx = this.ensureContext();
    const now = ctx.currentTime + delay;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  // Gentle pentatonic garden music-box loop
  startBgMusic() {
    this.stopBgMusic();
    if (!this.musicEnabled) return;
    const notes = [523.25, 587.33, 659.25, 783.99, 880.0, 783.99, 659.25, 587.33];
    const bass = [261.63, 293.66, 329.63, 261.63];
    this.bgTimer = setInterval(() => {
      if (!this.musicEnabled || this.suspenseTimer) return;
      const note = notes[this.bgStep % notes.length];
      this.playTone(note, 0.55, 'sine', 0.045);
      if (this.bgStep % 2 === 0) {
        const b = bass[(this.bgStep / 2) % bass.length];
        this.playTone(b, 0.8, 'triangle', 0.03);
      }
      this.bgStep++;
    }, 520);
  }

  stopBgMusic() {
    if (this.bgTimer) {
      clearInterval(this.bgTimer);
      this.bgTimer = null;
    }
  }

  // Upbeat suspenseful arpeggio while butterflies fly
  startSuspenseLoop() {
    this.stopSuspenseLoop();
    if (!this.soundEnabled) return;
    this.ensureContext();
    this.suspenseStep = 0;
    const pattern = [392.0, 440.0, 493.88, 523.25, 587.33, 659.25, 587.33, 523.25];
    this.suspenseTimer = setInterval(() => {
      if (!this.soundEnabled) return;
      const base = pattern[this.suspenseStep % pattern.length];
      const pitchLift = 1 + Math.min(this.suspenseStep * 0.008, 0.25);
      this.playTone(base * pitchLift, 0.14, 'triangle', 0.09);
      this.suspenseStep++;
    }, 165);
  }

  stopSuspenseLoop() {
    if (this.suspenseTimer) {
      clearInterval(this.suspenseTimer);
      this.suspenseTimer = null;
    }
  }

  playLaunch() {
    if (!this.soundEnabled) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => this.playTone(n, 0.2, 'sine', 0.11, i * 0.055));
  }

  // Playful "tease / fake-out" whoosh when butterfly swoops near a decoy flower
  playTease() {
    if (!this.soundEnabled) return;
    const ctx = this.ensureContext();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(360, now);
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.11);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.24);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.13, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.28);
  }

  playSpecialSpawn() {
    if (!this.soundEnabled) return;
    const sparkle = [659.25, 783.99, 987.77, 1318.5, 1567.98];
    sparkle.forEach((n, i) => this.playTone(n, 0.35, 'sine', 0.12, i * 0.06));
  }

  // Victory fanfare + sparkle + synthesized applause burst
  playVictory() {
    if (!this.soundEnabled) return;
    this.stopSuspenseLoop();
    const ctx = this.ensureContext();

    // Cheerful fanfare
    const fanfare = [
      { f: 523.25, t: 0.0, d: 0.18 },
      { f: 659.25, t: 0.1, d: 0.18 },
      { f: 783.99, t: 0.2, d: 0.2 },
      { f: 1046.5, t: 0.32, d: 0.65 },
      { f: 1318.5, t: 0.36, d: 0.55 },
      { f: 1567.98, t: 0.42, d: 0.6 },
    ];
    fanfare.forEach((n) => this.playTone(n.f, n.d, 'triangle', 0.14, n.t));

    // Synthesized short applause bursts (filtered noise claps)
    for (let i = 0; i < 16; i++) {
      const start = ctx.currentTime + 0.25 + Math.random() * 0.9;
      const len = Math.floor(ctx.sampleRate * 0.06);
      const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let j = 0; j < len; j++) {
        data[j] = (Math.random() * 2 - 1) * Math.exp(-j / (len * 0.28));
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1100 + Math.random() * 900;
      filter.Q.value = 1.2;

      const gain = ctx.createGain();
      gain.gain.value = 0.06 + Math.random() * 0.04;

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      noise.start(start);
    }
  }

  playStar() {
    if (!this.soundEnabled) return;
    this.playTone(880, 0.14, 'sine', 0.13, 0);
    this.playTone(1318.5, 0.28, 'sine', 0.14, 0.09);
  }

  playToggle() {
    if (!this.soundEnabled) return;
    this.playTone(520, 0.09, 'sine', 0.08, 0);
  }
}

export const soundEngine = new SoundEngine();
