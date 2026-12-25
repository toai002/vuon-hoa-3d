// Procedural Web Audio API engine for Dua Vit 3D (countdown, duck quacks, upbeat music, applause/cheering, Vietnamese voice)

const AUDIO_PREFS_KEY = 'dua_vit_3d_audio_prefs_v1';

export const BG_TRACKS = [
  { id: 'river',     label: '🦆 Sông Xanh Nắng Mai' },
  { id: 'playtime',  label: '🎈 Giờ Chơi Vui Nhộn' },
  { id: 'carnival',  label: '🎪 Lễ Hội Đua Vịt' },
  { id: 'adventure', label: '🌟 Phiêu Lưu Cổ Tích' },
];

const TRACK_PATTERNS = {
  river: {
    tempoMs: 250,
    leadType: 'triangle',
    bassType: 'sine',
    lead: [
      523.25, 659.25, 783.99, 659.25, 880.0, 783.99, 659.25, 0,
      587.33, 659.25, 783.99, 880.0, 783.99, 659.25, 523.25, 0,
      659.25, 783.99, 1046.5, 880.0, 783.99, 659.25, 587.33, 659.25,
      783.99, 659.25, 587.33, 523.25, 523.25, 0, 0, 0,
    ],
    bass: [
      261.63, 0, 329.63, 0, 220.0, 0, 261.63, 0,
      293.66, 0, 392.0, 0, 261.63, 0, 196.0, 0,
    ],
    perc: [1, 0, 2, 0, 1, 0, 2, 2],
  },
  playtime: {
    tempoMs: 210,
    leadType: 'square',
    bassType: 'triangle',
    lead: [
      523.25, 0, 659.25, 783.99, 1046.5, 0, 783.99, 659.25,
      587.33, 659.25, 698.46, 587.33, 783.99, 0, 0, 0,
      880.0, 0, 783.99, 659.25, 698.46, 659.25, 587.33, 523.25,
      587.33, 783.99, 659.25, 523.25, 523.25, 0, 0, 0,
    ],
    bass: [
      261.63, 392.0, 261.63, 392.0, 293.66, 392.0, 293.66, 392.0,
      220.0, 329.63, 293.66, 349.23, 261.63, 392.0, 261.63, 0,
    ],
    perc: [1, 2, 1, 2, 1, 2, 1, 0],
  },
  carnival: {
    tempoMs: 185,
    leadType: 'triangle',
    bassType: 'triangle',
    lead: [
      783.99, 880.0, 1046.5, 880.0, 783.99, 659.25, 783.99, 0,
      698.46, 783.99, 880.0, 783.99, 698.46, 587.33, 659.25, 0,
      523.25, 659.25, 783.99, 1046.5, 987.77, 880.0, 783.99, 659.25,
      587.33, 659.25, 783.99, 523.25, 523.25, 0, 0, 0,
    ],
    bass: [
      261.63, 392.0, 329.63, 392.0, 174.61, 261.63, 196.0, 293.66,
    ],
    perc: [1, 2, 1, 2],
  },
  adventure: {
    tempoMs: 195,
    leadType: 'triangle',
    bassType: 'sawtooth',
    lead: [
      523.25, 523.25, 659.25, 783.99, 0, 659.25, 783.99, 1046.5,
      880.0, 783.99, 659.25, 587.33, 659.25, 0, 0, 0,
      698.46, 698.46, 880.0, 783.99, 659.25, 587.33, 523.25, 587.33,
      659.25, 783.99, 880.0, 987.77, 1046.5, 0, 0, 0,
    ],
    bass: [
      130.81, 0, 196.0, 0, 164.81, 0, 196.0, 0,
      174.61, 0, 220.0, 0, 196.0, 0, 130.81, 0,
    ],
    perc: [1, 0, 2, 1, 1, 0, 2, 2],
  },
};

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.sfxGain = null;
    this.musicGain = null;

    const saved = this.loadPrefs();
    this.soundEnabled = saved.soundEnabled;
    this.musicEnabled = saved.musicEnabled;
    this.sfxVolume = saved.sfxVolume;
    this.musicVolume = saved.musicVolume;
    this.trackId = saved.trackId;

    this.bgTimer = null;
    this.raceLoopTimer = null;
    this.bgStep = 0;
    this.raceStep = 0;
    this.viVoice = null;
    this.initSpeechVoices();
  }

  loadPrefs() {
    try {
      const raw = localStorage.getItem(AUDIO_PREFS_KEY);
      if (raw) {
        const p = JSON.parse(raw);
        return {
          soundEnabled: p.soundEnabled ?? true,
          musicEnabled: p.musicEnabled ?? false,
          sfxVolume: typeof p.sfxVolume === 'number' ? p.sfxVolume : 0.85,
          musicVolume: typeof p.musicVolume === 'number' ? p.musicVolume : 0.45,
          trackId: TRACK_PATTERNS[p.trackId] ? p.trackId : 'river',
        };
      }
    } catch {}
    return { soundEnabled: true, musicEnabled: false, sfxVolume: 0.85, musicVolume: 0.45, trackId: 'river' };
  }

  savePrefs() {
    try {
      localStorage.setItem(
        AUDIO_PREFS_KEY,
        JSON.stringify({
          soundEnabled: this.soundEnabled,
          musicEnabled: this.musicEnabled,
          sfxVolume: this.sfxVolume,
          musicVolume: this.musicVolume,
          trackId: this.trackId,
        })
      );
    } catch {}
  }

  initSpeechVoices() {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const pick = () => {
      const voices = window.speechSynthesis.getVoices() || [];
      this.viVoice =
        voices.find((v) => /vi/i.test(v.lang) && /HoaiMy|Natural|Google/i.test(v.name)) ||
        voices.find((v) => /^vi/i.test(v.lang)) ||
        voices.find((v) => /vietnam/i.test(v.name)) ||
        null;
    };
    pick();
    window.speechSynthesis.onvoiceschanged = pick;
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();
      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.soundEnabled ? this.sfxVolume : 0;
      this.sfxGain.connect(this.ctx.destination);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = this.musicEnabled ? this.musicVolume : 0;
      this.musicGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  }

  setSfxVolume(vol) {
    this.sfxVolume = Math.max(0, Math.min(1, vol));
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(this.soundEnabled ? this.sfxVolume : 0, this.ctx.currentTime, 0.03);
    }
    this.savePrefs();
  }

  setMusicVolume(vol) {
    this.musicVolume = Math.max(0, Math.min(1, vol));
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setTargetAtTime(this.musicEnabled ? this.musicVolume : 0, this.ctx.currentTime, 0.03);
    }
    this.savePrefs();
  }

  setTrack(trackId) {
    if (!TRACK_PATTERNS[trackId]) return;
    this.trackId = trackId;
    this.bgStep = 0;
    this.savePrefs();
    if (this.musicEnabled) this.startBgMusic();
  }

  setSoundEnabled(enabled) {
    this.soundEnabled = enabled;
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(enabled ? this.sfxVolume : 0, this.ctx.currentTime, 0.03);
    }
    if (!enabled) {
      this.stopRaceLoop();
      this.stopSpeaking();
    }
    this.savePrefs();
  }

  setMusicEnabled(enabled) {
    this.musicEnabled = enabled;
    if (enabled) {
      this.ensureContext();
      if (this.musicGain) this.musicGain.gain.setTargetAtTime(this.musicVolume, this.ctx.currentTime, 0.04);
      this.startBgMusic();
    } else {
      if (this.musicGain && this.ctx) this.musicGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
      this.stopBgMusic();
    }
    this.savePrefs();
  }

  playTone(freq, duration = 0.2, type = 'sine', volume = 0.14, delay = 0, bus = 'sfx') {
    if (bus === 'sfx' && !this.soundEnabled) return;
    if (bus === 'music' && !this.musicEnabled) return;
    const ctx = this.ensureContext();
    const dest = bus === 'music' ? this.musicGain : this.sfxGain;
    const now = ctx.currentTime + delay;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    if (type === 'square' || type === 'sawtooth') {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1600;
      osc.connect(filter);
      filter.connect(gain);
    } else {
      osc.connect(gain);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.001, volume), now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    gain.connect(dest);
    osc.start(now);
    osc.stop(now + duration + 0.03);
  }

  playPerc(kind) {
    if (!this.musicEnabled) return;
    const ctx = this.ensureContext();
    const now = ctx.currentTime;
    if (kind === 1) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(145, now);
      osc.frequency.exponentialRampToValueAtTime(52, now + 0.08);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.connect(gain);
      gain.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + 0.1);
    } else if (kind === 2) {
      this.playTone(920, 0.045, 'triangle', 0.045, 0, 'music');
    }
  }

  startBgMusic() {
    this.stopBgMusic();
    if (!this.musicEnabled) return;
    const track = TRACK_PATTERNS[this.trackId] || TRACK_PATTERNS.river;
    this.bgTimer = setInterval(() => {
      if (!this.musicEnabled || this.raceLoopTimer) return;
      const leadNote = track.lead[this.bgStep % track.lead.length];
      const bassNote = track.bass[this.bgStep % track.bass.length];
      const percHit = track.perc[this.bgStep % track.perc.length];
      if (leadNote > 0) {
        this.playTone(leadNote, (track.tempoMs / 1000) * 1.15, track.leadType, track.leadType === 'square' ? 0.065 : 0.11, 0, 'music');
      }
      if (bassNote > 0) {
        this.playTone(bassNote, (track.tempoMs / 1000) * 1.4, track.bassType, track.bassType === 'sawtooth' ? 0.045 : 0.08, 0, 'music');
      }
      if (percHit > 0) this.playPerc(percHit);
      this.bgStep++;
    }, track.tempoMs);
  }

  stopBgMusic() {
    if (this.bgTimer) {
      clearInterval(this.bgTimer);
      this.bgTimer = null;
    }
  }

  // Cute synthesized duck "Quack!"
  playQuack(delay = 0, pitchMul = 1.0) {
    if (!this.soundEnabled) return;
    const ctx = this.ensureContext();
    const now = ctx.currentTime + delay;

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(290 * pitchMul, now);
    osc.frequency.exponentialRampToValueAtTime(210 * pitchMul, now + 0.14);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1150 * pitchMul, now);
    filter.frequency.exponentialRampToValueAtTime(680 * pitchMul, now + 0.14);
    filter.Q.value = 3.2;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.18, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  playCountdownBeep(isGo = false) {
    if (!this.soundEnabled) return;
    if (isGo) {
      this.playTone(880, 0.35, 'triangle', 0.2, 0, 'sfx');
      this.playTone(1318.5, 0.45, 'triangle', 0.18, 0.04, 'sfx');
      this.playQuack(0.06, 1.15);
      this.playQuack(0.2, 0.95);
    } else {
      this.playTone(587.33, 0.16, 'triangle', 0.16, 0, 'sfx');
    }
  }

  // Upbeat energetic race gallop loop + occasional playful duck quacks!
  startRaceLoop() {
    this.stopRaceLoop();
    if (!this.soundEnabled) return;
    this.ensureContext();
    this.raceStep = 0;
    const notes = [523.25, 659.25, 783.99, 659.25, 587.33, 698.46, 880.0, 783.99];
    this.raceLoopTimer = setInterval(() => {
      if (!this.soundEnabled) return;
      const n = notes[this.raceStep % notes.length];
      this.playTone(n, 0.13, 'triangle', 0.1, 0, 'sfx');
      if (this.raceStep % 11 === 4) {
        this.playQuack(0, 0.9 + Math.random() * 0.3);
      }
      this.raceStep++;
    }, 155);
  }

  stopRaceLoop() {
    if (this.raceLoopTimer) {
      clearInterval(this.raceLoopTimer);
      this.raceLoopTimer = null;
    }
  }

  playApplauseAndCheer(delayStart = 0.15) {
    if (!this.soundEnabled) return;
    const ctx = this.ensureContext();
    const baseTime = ctx.currentTime + delayStart;

    for (let i = 0; i < 44; i++) {
      const tNorm = i / 44;
      const offset = tNorm * 2.1 + Math.random() * 0.18;
      const start = baseTime + offset;
      const clapDur = 0.045 + Math.random() * 0.035;
      const len = Math.floor(ctx.sampleRate * clapDur);
      const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let j = 0; j < len; j++) {
        data[j] = (Math.random() * 2 - 1) * Math.exp(-j / (len * 0.25));
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 950 + Math.random() * 1650;
      filter.Q.value = 0.9 + Math.random() * 1.1;

      const env = tNorm < 0.15 ? tNorm / 0.15 : tNorm > 0.75 ? (1 - tNorm) / 0.25 : 1;
      const gain = ctx.createGain();
      gain.gain.value = (0.08 + Math.random() * 0.065) * Math.max(0.25, env);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxGain);
      noise.start(start);
    }

    const cheerDur = 1.65;
    const cheerLen = Math.floor(ctx.sampleRate * cheerDur);
    const cheerBuf = ctx.createBuffer(1, cheerLen, ctx.sampleRate);
    const cData = cheerBuf.getChannelData(0);
    for (let j = 0; j < cheerLen; j++) cData[j] = Math.random() * 2 - 1;

    [720, 1480].forEach((freq, idx) => {
      const src = ctx.createBufferSource();
      src.buffer = cheerBuf;
      const formant = ctx.createBiquadFilter();
      formant.type = 'bandpass';
      formant.frequency.setValueAtTime(freq * 0.88, baseTime + 0.05);
      formant.frequency.exponentialRampToValueAtTime(freq * 1.18, baseTime + 0.55);
      formant.frequency.exponentialRampToValueAtTime(freq * 0.95, baseTime + cheerDur);
      formant.Q.value = 4.2;

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, baseTime + 0.05);
      g.gain.linearRampToValueAtTime(idx === 0 ? 0.12 : 0.08, baseTime + 0.35);
      g.gain.exponentialRampToValueAtTime(0.001, baseTime + cheerDur);

      src.connect(formant);
      formant.connect(g);
      g.connect(this.sfxGain);
      src.start(baseTime + 0.05);
    });

    [0.12, 0.42].forEach((off, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      const f0 = idx === 0 ? 520 : 640;
      osc.frequency.setValueAtTime(f0, baseTime + off);
      osc.frequency.exponentialRampToValueAtTime(f0 * 1.65, baseTime + off + 0.24);
      osc.frequency.exponentialRampToValueAtTime(f0 * 1.35, baseTime + off + 0.42);
      g.gain.setValueAtTime(0.001, baseTime + off);
      g.gain.linearRampToValueAtTime(0.065, baseTime + off + 0.08);
      g.gain.exponentialRampToValueAtTime(0.001, baseTime + off + 0.45);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(baseTime + off);
      osc.stop(baseTime + off + 0.48);
    });
  }

  playVictory() {
    if (!this.soundEnabled) return;
    this.stopRaceLoop();
    const fanfare = [
      { f: 523.25, t: 0.0,  d: 0.16 },
      { f: 659.25, t: 0.09, d: 0.16 },
      { f: 783.99, t: 0.18, d: 0.18 },
      { f: 1046.5, t: 0.28, d: 0.65 },
      { f: 1318.5, t: 0.32, d: 0.58 },
      { f: 1567.98, t: 0.38, d: 0.62 },
    ];
    fanfare.forEach((n) => this.playTone(n.f, n.d, 'triangle', 0.16, n.t, 'sfx'));
    this.playApplauseAndCheer(0.22);
  }

  speakInvite(studentNames) {
    if (!this.soundEnabled || this.sfxVolume <= 0.01) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const names = (Array.isArray(studentNames) ? studentNames : [studentNames])
      .map((n) => String(n || '').trim())
      .filter(Boolean);
    if (!names.length) return;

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
      utter.volume = Math.max(0.1, Math.min(1, this.sfxVolume));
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

  // Rocket Jetpack / Mini Airplane turbo boost sound!
  playBoost(kind = 'jetpack') {
    if (!this.soundEnabled) return;
    const ctx = this.ensureContext();
    const now = ctx.currentTime;

    if (kind === 'plane') {
      // Playful zooming airplane propeller sweep + bright chime
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(180, now);
      osc.frequency.exponentialRampToValueAtTime(520, now + 0.45);
      osc.frequency.exponentialRampToValueAtTime(280, now + 0.9);
      const flt = ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.value = 1100;
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.11, now + 0.12);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
      osc.connect(flt);
      flt.connect(g);
      g.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.98);

      this.playTone(783.99, 0.16, 'triangle', 0.13, 0, 'sfx');
      this.playTone(1046.5, 0.24, 'triangle', 0.14, 0.08, 'sfx');
    } else {
      // Rocket Jetpack ignition whoosh (filtered noise + rising synth)
      const dur = 0.85;
      const len = Math.floor(ctx.sampleRate * dur);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.sin((i / len) * Math.PI);
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buf;
      const flt = ctx.createBiquadFilter();
      flt.type = 'bandpass';
      flt.frequency.setValueAtTime(420, now);
      flt.frequency.exponentialRampToValueAtTime(1800, now + 0.45);
      flt.Q.value = 1.4;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.22, now + 0.1);
      g.gain.exponentialRampToValueAtTime(0.001, now + dur);
      noise.connect(flt);
      flt.connect(g);
      g.connect(this.sfxGain);
      noise.start(now);

      this.playTone(523.25, 0.12, 'triangle', 0.12, 0, 'sfx');
      this.playTone(880.0, 0.22, 'triangle', 0.14, 0.07, 'sfx');
    }
  }

  playToggle() {
    if (!this.soundEnabled) return;
    this.playTone(520, 0.09, 'sine', 0.09, 0, 'sfx');
  }
}

export const soundEngine = new SoundEngine();
