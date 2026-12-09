// OVERHEAT Sample-Driven Audio Engine
// - Real 192kbps MP3 Heavy Metal / Arcade Synth BGM Loops (public/audio/bgm_*.mp3)
//   with seamless looping, smooth crossfades, and M-key mute.
// - Real CC0 Studio SFX Samples (public/audio/sfx/*.wav & *.ogg) decoded into
//   zero-latency polyphonic Web Audio AudioBuffers with dynamic pitch variation & sub-drop layering.

const BGM_TRACKS = {
  title: '/audio/bgm_title.mp3',
  loadout: '/audio/bgm_loadout.mp3',
  stage: '/audio/bgm_stage.mp3',
  midboss: '/audio/bgm_midboss.mp3',
  boss: '/audio/bgm_boss.mp3',
};

const SFX_FILES = {
  gatling1: '/audio/sfx/gatling.wav',
  gatling2: '/audio/sfx/gatling_2.wav',
  gatling3: '/audio/sfx/gatling_3.wav',
  scattergun1: '/audio/sfx/scattergun.wav',
  scattergun2: '/audio/sfx/scattergun_2.wav',
  scattergun3: '/audio/sfx/scattergun_3.wav',
  plasma: '/audio/sfx/plasma.ogg',
  missile: '/audio/sfx/missile.ogg',
  railgun: '/audio/sfx/railgun.wav',
  explosionSm: '/audio/sfx/explosion_sm.ogg',
  explosionLg: '/audio/sfx/explosion_lg.ogg',
  explosion3: '/audio/sfx/explosion_3.ogg',
  hit1: '/audio/sfx/hit.wav',
  hit2: '/audio/sfx/hit_2.wav',
  hit3: '/audio/sfx/hit_3.wav',
  armorBreak: '/audio/sfx/armor_break.wav',
  boost: '/audio/sfx/boost.ogg',
  graze: '/audio/sfx/graze.ogg',
  pickupHealth: '/audio/sfx/pickup_health.ogg',
  pickupPower: '/audio/sfx/pickup_power.ogg',
  uiSelect: '/audio/sfx/ui_select.ogg',
  uiConfirm: '/audio/sfx/ui_confirm.ogg',
  warning: '/audio/sfx/warning.ogg',
};

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuffer = null;

    this.buffers = {};
    this.loadingStarted = false;

    this.muted = false;
    this.bgmMuted = false;
    this.bgmPaused = false;
    this.bgmVolume = 0.85;

    this.tracks = {};
    this.tracksUnlocked = false;
    this.activeMode = null;
    this.fadeInterval = null;

    this.lastGatlingTime = 0;
    this.lastGrazeTime = 0;
    this.lastHitTime = 0;
  }

  _resolveUrl(url) {
    const base = import.meta.env.BASE_URL || './';
    return url.startsWith('/') ? `${base}${url.slice(1)}` : url;
  }

  _ensureTracks() {
    if (Object.keys(this.tracks).length > 0) return;
    for (const [mode, url] of Object.entries(BGM_TRACKS)) {
      const el = new Audio(this._resolveUrl(url));
      el.loop = true;
      el.preload = 'auto';
      el.volume = 0;
      this.tracks[mode] = el;
    }
  }

  _getTargetVolume(mode) {
    if (this.bgmMuted || this.muted) return 0;
    const base = mode === 'boss' || mode === 'midboss' ? Math.min(1, this.bgmVolume + 0.08) : this.bgmVolume;
    return this.bgmPaused ? base * 0.32 : base;
  }

  setPaused(paused) {
    this.bgmPaused = Boolean(paused);
    if (this.activeMode && this.tracks[this.activeMode]) {
      this.tracks[this.activeMode].volume = this._getTargetVolume(this.activeMode);
    }
  }

  _unlockTracks() {
    if (this.tracksUnlocked) return;
    this.tracksUnlocked = true;
    for (const [mode, el] of Object.entries(this.tracks)) {
      if (mode === this.activeMode) continue;
      el.muted = true;
      const p = el.play();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          if (this.activeMode !== mode) {
            el.pause();
            el.currentTime = 0;
          }
          el.muted = false;
        }).catch(() => {
          el.muted = false;
          this.tracksUnlocked = false;
        });
      } else {
        if (this.activeMode !== mode) {
          el.pause();
          el.currentTime = 0;
        }
        el.muted = false;
      }
    }
  }

  init() {
    this._ensureTracks();
    this._unlockTracks();

    // If the active BGM track was previously blocked by autoplay policy, resume on this user gesture
    if (this.activeMode && !this.bgmMuted && !this.muted) {
      const cur = this.tracks[this.activeMode];
      if (cur && cur.paused) {
        cur.muted = false;
        cur.volume = this._getTargetVolume(this.activeMode);
        cur.play().catch(() => {});
      }
    }

    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();

    // Punchy master compressor so layered gunfire + explosions never clip
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -8;
    comp.knee.value = 6;
    comp.ratio.value = 8;
    comp.attack.value = 0.002;
    comp.release.value = 0.1;
    comp.connect(this.ctx.destination);

    this.master = this.ctx.createGain();
    this.master.gain.value = 1.0;
    this.master.connect(comp);

    // Small noise buffer for Manual Vent steam hiss
    const sr = this.ctx.sampleRate;
    const nBuf = this.ctx.createBuffer(1, Math.floor(sr * 0.5), sr);
    const nData = nBuf.getChannelData(0);
    for (let i = 0; i < nData.length; i++) {
      nData[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = nBuf;

    this._preloadSfx();
  }

  _preloadSfx() {
    if (this.loadingStarted || !this.ctx) return;
    this.loadingStarted = true;
    for (const [key, url] of Object.entries(SFX_FILES)) {
      fetch(this._resolveUrl(url))
        .then((res) => (res.ok ? res.arrayBuffer() : null))
        .then((ab) => (ab && this.ctx ? this.ctx.decodeAudioData(ab) : null))
        .then((decoded) => {
          if (decoded) this.buffers[key] = decoded;
        })
        .catch(() => {});
    }
  }

  // =========================================================
  // REAL MP3 BGM PLAYER WITH SMOOTH CROSSFADES
  // =========================================================

  setMusicMode(mode) {
    this._ensureTracks();
    if (!this.tracks[mode]) return;
    if (this.activeMode === mode) {
      const cur = this.tracks[mode];
      if (!this.bgmMuted && !this.muted && cur.paused) {
        cur.muted = false;
        cur.volume = this._getTargetVolume(mode);
        cur.play().catch(() => {});
      }
      return;
    }

    const prevMode = this.activeMode;
    this.activeMode = mode;

    const nextEl = this.tracks[mode];
    const prevEl = prevMode ? this.tracks[prevMode] : null;

    // Immediately stop any stale tracks from earlier interrupted fades
    for (const [k, el] of Object.entries(this.tracks)) {
      if (k !== mode && k !== prevMode) {
        el.volume = 0;
        el.pause();
      }
    }

    if (mode === 'boss' || mode === 'midboss' || mode === 'stage' || mode === 'loadout') {
      nextEl.currentTime = 0;
    }

    nextEl.muted = false;
    if (!this.bgmMuted && !this.muted) {
      nextEl.play().catch(() => {});
    }

    if (this.fadeInterval !== null) {
      clearInterval(this.fadeInterval);
    }

    const targetVol = this._getTargetVolume(mode);
    const isBossTransition = mode === 'boss' || mode === 'midboss';
    const step = isBossTransition ? 0.11 : 0.05;

    this.fadeInterval = window.setInterval(() => {
      let done = true;
      if (nextEl.volume < targetVol) {
        nextEl.volume = Math.min(targetVol, nextEl.volume + step);
        done = false;
      } else if (nextEl.volume > targetVol) {
        nextEl.volume = Math.max(targetVol, nextEl.volume - step);
        done = false;
      }

      if (prevEl && prevEl !== nextEl) {
        if (prevEl.volume > 0.01) {
          prevEl.volume = Math.max(0, prevEl.volume - step * 1.4);
          done = false;
        } else {
          prevEl.volume = 0;
          prevEl.pause();
        }
      }

      if (done) {
        clearInterval(this.fadeInterval);
        this.fadeInterval = null;
      }
    }, 30);
  }

  toggleMusic() {
    this.bgmMuted = !this.bgmMuted;
    const targetVol = this._getTargetVolume(this.activeMode);
    for (const [mode, el] of Object.entries(this.tracks)) {
      if (mode === this.activeMode) {
        el.muted = false;
        el.volume = targetVol;
        if (!this.bgmMuted && !this.muted && el.paused) {
          el.play().catch(() => {});
        } else if (this.bgmMuted) {
          el.pause();
        }
      } else {
        el.volume = 0;
        el.pause();
      }
    }
    return !this.bgmMuted;
  }

  // =========================================================
  // ZERO-LATENCY POLYPHONIC SAMPLE PLAYBACK
  // =========================================================

  _ready() {
    return !this.muted && this.ctx && this.ctx.state === 'running';
  }

  _playSample(key, volume = 0.8, rate = 1.0, jitter = 0.0, delay = 0) {
    if (!this._ready()) return;
    const buf = this.buffers[key];
    if (!buf) return;

    const now = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const pitch = jitter > 0 ? rate * (1 + (Math.random() - 0.5) * 2 * jitter) : rate;
    src.playbackRate.setValueAtTime(Math.max(0.4, Math.min(2.5, pitch)), now);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(volume, now);
    src.connect(g);
    g.connect(this.master);
    src.start(now);
  }

  _subDrop(fStart, fEnd, dur, vol) {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(fStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(18, fEnd), now + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  _pick(keys) {
    return keys[Math.floor(Math.random() * keys.length)];
  }

  playGatling(redZone = false) {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    if (now - this.lastGatlingTime < 0.048) return;
    this.lastGatlingTime = now;
    const key = this._pick(['gatling1', 'gatling2', 'gatling3']);
    this._playSample(key, redZone ? 0.56 : 0.46, redZone ? 1.16 : 1.0, 0.08);
  }

  playScattergun(redZone = false) {
    const key = this._pick(['scattergun1', 'scattergun2', 'scattergun3']);
    this._playSample(key, 0.92, redZone ? 1.1 : 0.96, 0.06);
  }

  playPlasma(redZone = false) {
    this._playSample('plasma', 0.78, redZone ? 1.15 : 0.95, 0.05);
  }

  playMissileLaunch() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;

    // 1. Sharp, crisp initial pod-hatch snap & high-pressure ignition transient (0ms & 55ms)
    if (this.noiseBuffer) {
      for (let i = 0; i < 2; i++) {
        const t = now + i * 0.055;
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const hp = this.ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.setValueAtTime(2800 + i * 600, t);
        const peak = this.ctx.createBiquadFilter();
        peak.type = 'peaking';
        peak.frequency.setValueAtTime(4200, t);
        peak.Q.value = 1.6;
        peak.gain.value = 8;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.85, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
        src.connect(hp);
        hp.connect(peak);
        peak.connect(g);
        g.connect(this.master);
        src.start(t);
        src.stop(t + 0.085);
      }
    }

    // Crisp metallic tube-ejection transient pop
    this._playSample('hit1', 0.65, 1.85, 0.03, 0);
    this._playSample('hit2', 0.55, 2.05, 0.03, 0.055);

    // 2. Loud staggered multi-tube rocket salvo + heavy ignition sub-thump
    this._playSample('missile', 1.45, 0.96, 0.04, 0.01);
    this._playSample('missile', 1.25, 1.08, 0.05, 0.07);
    this._subDrop(185, 30, 0.34, 0.78);
  }

  playRailgun() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;

    // 1. Sharp electromagnetic capacitor discharge crack (totally distinct from missile roar!)
    this._playSample('railgun', 1.15, 1.28, 0.02);
    this._subDrop(240, 26, 0.36, 0.82);

    // 2. Iconic Quake-style spiraling electromagnetic rail-coil whine (2.2kHz -> 320Hz resonant sweep)
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1850, now);
    osc.frequency.exponentialRampToValueAtTime(280, now + 0.48);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2300, now);
    bp.frequency.exponentialRampToValueAtTime(340, now + 0.48);
    bp.Q.value = 7.5;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.68, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
    osc.connect(bp);
    bp.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.52);

    // 3. Crisp high-voltage electric arc snap
    const arc = this.ctx.createOscillator();
    arc.type = 'sine';
    arc.frequency.setValueAtTime(3400, now);
    arc.frequency.exponentialRampToValueAtTime(900, now + 0.14);
    const ag = this.ctx.createGain();
    ag.gain.setValueAtTime(0.45, now);
    ag.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    arc.connect(ag);
    ag.connect(this.master);
    arc.start(now);
    arc.stop(now + 0.16);
  }

  playBoost() {
    this._playSample('boost', 0.72, 1.15, 0.05);
  }

  playVentTick() {
    if (!this._ready() || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const flt = this.ctx.createBiquadFilter();
    flt.type = 'highpass';
    flt.frequency.setValueAtTime(3400, now);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    src.connect(flt);
    flt.connect(g);
    g.connect(this.master);
    src.start(now);
    src.stop(now + 0.09);
  }

  playGraze() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    if (now - this.lastGrazeTime < 0.04) return;
    this.lastGrazeTime = now;
    this._playSample('graze', 0.52, 1.35, 0.08);
  }

  playChainKill(chain = 1) {
    const rate = 0.9 + Math.min(8, chain) * 0.08;
    this._playSample('uiSelect', 0.36, rate, 0.02);
  }

  playHit() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    if (now - this.lastHitTime < 0.035) return;
    this.lastHitTime = now;
    const key = this._pick(['hit1', 'hit2', 'hit3']);
    this._playSample(key, 0.36, 1.08, 0.12);
  }

  playPickup(type = 'power') {
    if (type === 'health') {
      this._playSample('pickupHealth', 0.78, 1.15, 0.04);
    } else {
      this._playSample('pickupPower', 0.85, 1.05, 0.04);
    }
  }

  playExplosion(heavy = false) {
    if (heavy) {
      const key = this._pick(['explosionLg', 'explosion3']);
      this._playSample(key, 1.0, 0.9, 0.08);
      this._subDrop(130, 22, 0.45, 0.62);
    } else {
      const key = this._pick(['explosionSm', 'explosion3', 'explosionLg']);
      this._playSample(key, 0.74, 1.08, 0.12);
    }
  }

  playArmorBreak() {
    this._playSample('armorBreak', 0.95, 0.95, 0.04);
    this._playSample('explosionLg', 0.85, 0.85, 0.03, 0.04);
    this._subDrop(145, 22, 0.55, 0.7);
  }

  playThermalVent() {
    this._playSample('explosionLg', 1.0, 0.72, 0.0);
    this._playSample('boost', 0.85, 0.65, 0.0);
    this._subDrop(160, 18, 0.95, 0.95);
  }

  playPlayerHit() {
    // Loud brutal metallic hull crunch + heavy sub-slam + cockpit warning chime
    this._playSample('armorBreak', 1.25, 0.78, 0.04);
    this._playSample('explosionSm', 0.85, 0.75, 0.04, 0.01);
    this._playSample('warning', 0.65, 1.35, 0.0, 0.03);
    this._subDrop(175, 24, 0.38, 0.88);
  }

  playWarning() {
    this._playSample('warning', 0.85, 1.0, 0.0);
    this._playSample('warning', 0.85, 1.0, 0.0, 0.38);
  }

  playSelect() {
    this._playSample('uiSelect', 0.48, 1.05, 0.03);
  }

  playConfirm() {
    this._playSample('uiConfirm', 0.62, 1.0, 0.0);
  }
}

export const audio = new SoundEngine();
