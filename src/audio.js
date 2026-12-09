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
  plasma: '/audio/sfx/plasma.m4a',
  missile: '/audio/sfx/missile.m4a',
  railgun: '/audio/sfx/railgun.wav',
  explosionSm: '/audio/sfx/explosion_sm.m4a',
  explosionLg: '/audio/sfx/explosion_lg.m4a',
  explosion3: '/audio/sfx/explosion_3.m4a',
  hit1: '/audio/sfx/hit.wav',
  hit2: '/audio/sfx/hit_2.wav',
  hit3: '/audio/sfx/hit_3.wav',
  armorBreak: '/audio/sfx/armor_break.wav',
  boost: '/audio/sfx/boost.m4a',
  graze: '/audio/sfx/graze.m4a',
  pickupHealth: '/audio/sfx/pickup_health.m4a',
  pickupPower: '/audio/sfx/pickup_power.m4a',
  uiSelect: '/audio/sfx/ui_select.m4a',
  uiConfirm: '/audio/sfx/ui_confirm.m4a',
  warning: '/audio/sfx/warning.m4a',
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

    this.bgmEl = null;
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

  _ensureBgmEl() {
    if (this.bgmEl) return this.bgmEl;
    const el = new Audio();
    el.loop = true;
    el.preload = 'auto';
    el.playsInline = true;
    el.setAttribute('playsinline', '');
    this.bgmEl = el;
    return el;
  }

  _getTargetVolume(mode) {
    if (this.bgmMuted || this.muted) return 0;
    const base = mode === 'boss' || mode === 'midboss' ? Math.min(1, this.bgmVolume + 0.08) : this.bgmVolume;
    return this.bgmPaused ? base * 0.32 : base;
  }

  setPaused(paused) {
    this.bgmPaused = Boolean(paused);
    if (this.bgmEl && this.activeMode) {
      this.bgmEl.volume = this._getTargetVolume(this.activeMode);
    }
  }

  init() {
    // Tell iOS 17+ Safari to route Web Audio SFX through the Playback channel (matches BGM even on Silent!)
    if (typeof navigator !== 'undefined' && navigator.audioSession) {
      try {
        navigator.audioSession.type = 'playback';
      } catch {
        // Ignore if unsupported
      }
    }

    const bgm = this._ensureBgmEl();

    // Resume BGM immediately inside this user gesture (essential for iOS Safari & Android Chrome!)
    if (this.activeMode && !this.bgmMuted && !this.muted && bgm.paused) {
      bgm.muted = false;
      try {
        bgm.volume = this._getTargetVolume(this.activeMode);
      } catch {
        // Ignore read-only volume on iOS
      }
      bgm.play().catch(() => {});
    }

    if (this.ctx) {
      // Handle BOTH 'suspended' AND iOS Safari's 'interrupted' state!
      if (this.ctx.state !== 'running') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    if (this.ctx.state !== 'running') {
      this.ctx.resume().catch(() => {});
    }

    // Play a 1-sample silent buffer to permanently unlock Web Audio on iOS Safari
    try {
      const silent = this.ctx.createBuffer(1, 1, this.ctx.sampleRate);
      const sSrc = this.ctx.createBufferSource();
      sSrc.buffer = silent;
      sSrc.connect(this.ctx.destination);
      sSrc.start(0);
    } catch {
      // Ignore
    }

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
  // SINGLE-ELEMENT MP3 BGM PLAYER (100% iOS SAFARI + DESKTOP SAFE)
  // =========================================================

  setMusicMode(mode) {
    const url = BGM_TRACKS[mode];
    if (!url) return;
    const bgm = this._ensureBgmEl();

    if (this.activeMode === mode) {
      if (!this.bgmMuted && !this.muted && bgm.paused) {
        bgm.muted = false;
        bgm.volume = this._getTargetVolume(mode);
        bgm.play().catch(() => {});
      }
      return;
    }

    this.activeMode = mode;
    if (this.fadeInterval !== null) {
      clearInterval(this.fadeInterval);
      this.fadeInterval = null;
    }

    const targetVol = this._getTargetVolume(mode);
    bgm.src = this._resolveUrl(url);
    bgm.muted = false;
    bgm.load();

    if (this.bgmMuted || this.muted) {
      bgm.volume = 0;
      return;
    }

    // Start low on desktop for a smooth fade-in (iOS Safari ignores .volume and plays cleanly at full volume)
    try {
      bgm.volume = Math.min(targetVol, 0.25);
    } catch {
      // Ignore read-only volume on iOS
    }
    bgm.play().catch(() => {});

    const step = mode === 'boss' || mode === 'midboss' ? 0.14 : 0.08;
    this.fadeInterval = window.setInterval(() => {
      if (!this.bgmEl || this.bgmMuted || this.muted) {
        clearInterval(this.fadeInterval);
        this.fadeInterval = null;
        return;
      }
      const goal = this._getTargetVolume(this.activeMode);
      if (this.bgmEl.volume < goal - 0.02) {
        this.bgmEl.volume = Math.min(goal, this.bgmEl.volume + step);
      } else {
        this.bgmEl.volume = goal;
        clearInterval(this.fadeInterval);
        this.fadeInterval = null;
      }
    }, 35);
  }

  toggleMusic() {
    this.bgmMuted = !this.bgmMuted;
    const bgm = this._ensureBgmEl();
    if (this.bgmMuted || this.muted) {
      bgm.pause();
    } else if (this.activeMode) {
      bgm.muted = false;
      bgm.volume = this._getTargetVolume(this.activeMode);
      bgm.play().catch(() => {});
    }
    return !this.bgmMuted;
  }

  // =========================================================
  // ZERO-LATENCY POLYPHONIC SAMPLE PLAYBACK
  // =========================================================

  _ready() {
    if (this.muted || !this.ctx) return false;
    if (this.ctx.state !== 'running') {
      this.ctx.resume().catch(() => {});
      return false;
    }
    return true;
  }

  _playSample(key, volume = 0.8, rate = 1.0, jitter = 0.0, delay = 0, offset = 0) {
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
    src.start(now, Math.min(offset, Math.max(0, buf.duration - 0.02)));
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

    // 1. SHARP INITIAL FIRE CRACK (0ms–70ms: razor-crisp electromagnetic trigger snap!)
    this._playSample('railgun', 1.55, 1.08, 0.02, 0, 0.14);
    if (this.noiseBuffer) {
      const snap = this.ctx.createBufferSource();
      snap.buffer = this.noiseBuffer;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(2200, now);
      const sg = this.ctx.createGain();
      sg.gain.setValueAtTime(1.15, now);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
      snap.connect(hp);
      hp.connect(sg);
      sg.connect(this.master);
      snap.start(now);
      snap.stop(now + 0.075);
    }

    // 2. MASSIVE BASSY SHOCKWAVE TAIL (blooms 25ms right after the sharp crack!)
    const tBoom = now + 0.025;
    this._playSample('explosionLg', 1.65, 0.56, 0.02, 0.025, 0.0);
    this._playSample('scattergun1', 1.45, 0.48, 0.02, 0.025, 0.08);
    this._playSample('armorBreak', 1.3, 0.52, 0.02, 0.02, 0.04);

    // Dual chest-rattling sub-bass cannon drop (135Hz -> 24Hz)
    this._subDrop(135, 24, 0.68, 1.85);
    this._subDrop(88, 22, 0.72, 1.5);

    // Deep low-passed shockwave rumble tail
    if (this.noiseBuffer) {
      const nSrc = this.ctx.createBufferSource();
      nSrc.buffer = this.noiseBuffer;
      const lpNoise = this.ctx.createBiquadFilter();
      lpNoise.type = 'lowpass';
      lpNoise.frequency.setValueAtTime(420, tBoom);
      lpNoise.frequency.exponentialRampToValueAtTime(75, tBoom + 0.55);
      lpNoise.Q.value = 1.8;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(1.6, tBoom);
      ng.gain.exponentialRampToValueAtTime(0.001, tBoom + 0.58);
      nSrc.connect(lpNoise);
      lpNoise.connect(ng);
      ng.connect(this.master);
      nSrc.start(tBoom);
      nSrc.stop(tBoom + 0.6);
    }

    // Overdriven sub-bass electromagnetic growl tail (220Hz / 112Hz -> 48Hz / 24Hz)
    const shaper = this.ctx.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      const x = (i * 2) / 256 - 1;
      curve[i] = Math.tanh(x * 4.5);
    }
    shaper.curve = curve;

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(540, tBoom);
    lp.frequency.exponentialRampToValueAtTime(95, tBoom + 0.64);
    lp.Q.value = 3.2;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(1.25, tBoom);
    g.gain.exponentialRampToValueAtTime(0.001, tBoom + 0.66);
    shaper.connect(lp);
    lp.connect(g);
    g.connect(this.master);

    for (const freq of [220, 112]) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, tBoom);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.22, tBoom + 0.62);
      osc.connect(shaper);
      osc.start(tBoom);
      osc.stop(tBoom + 0.66);
    }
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
