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
  railgun: '/audio/sfx/railgun.m4a',
  railgunZap: '/audio/sfx/railgun_zap.m4a',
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
    // Clean, punchy 2-stage Gauss Cannon: sharp sci-fi zap at 0ms + full-scale booming artillery cannon + pure sub-drop!
    this._playSample('railgunZap', 0.92, 1.12, 0.02, 0, 0.0);
    this._playSample('railgun', 1.35, 0.84, 0.02, 0.02, 0.105);
    this._subDrop(115, 26, 0.48, 1.1);
  }

  playGrenadeLaunch() {
    if (!this._ready()) return;
    // Chunky Metal Slug mortar-tube "THOOMP!"
    this._playSample('scattergun2', 0.72, 0.62, 0.06, 0, 0.08);
    this._subDrop(165, 52, 0.16, 0.75);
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

  playSolarFlamethrower(duration = 1.3) {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;

    // 1. Massive low-end "FWOOOSH!" fuel-ignition boom at 0ms
    this._playSample('explosionLg', 1.15, 0.62, 0.0);
    this._playSample('missile', 1.15, 0.56, 0.0);
    this._subDrop(145, 26, 0.58, 1.15);

    if (!this.noiseBuffer) return;

    // 2. Deep turbulent roaring flame body (shifted lower for heavy furnace weight!)
    const roarSrc = this.ctx.createBufferSource();
    roarSrc.buffer = this.noiseBuffer;
    roarSrc.loop = true;

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(380, now);
    lp.Q.value = 2.0;

    // 15Hz flame-flutter LFO modulating the roar cutoff for organic billowing fire!
    const lfo = this.ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(15, now);
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.setValueAtTime(155, now);
    lfo.connect(lfoGain);
    lfoGain.connect(lp.frequency);

    const roarGain = this.ctx.createGain();
    roarGain.gain.setValueAtTime(0.01, now);
    roarGain.gain.linearRampToValueAtTime(1.05, now + 0.05);
    roarGain.gain.setValueAtTime(0.98, now + Math.max(0.15, duration - 0.25));
    roarGain.gain.exponentialRampToValueAtTime(0.001, now + duration + 0.1);

    roarSrc.connect(lp);
    lp.connect(roarGain);
    roarGain.connect(this.master);

    // 3. Controlled pressurized jet-flame hiss & crackle layer (tucked behind the bass roar)
    const hissSrc = this.ctx.createBufferSource();
    hissSrc.buffer = this.noiseBuffer;
    hissSrc.loop = true;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1350, now);
    bp.Q.value = 0.85;

    const hissGain = this.ctx.createGain();
    hissGain.gain.setValueAtTime(0.01, now);
    hissGain.gain.linearRampToValueAtTime(0.42, now + 0.08);
    hissGain.gain.setValueAtTime(0.36, now + Math.max(0.15, duration - 0.28));
    hissGain.gain.exponentialRampToValueAtTime(0.001, now + duration + 0.05);

    hissSrc.connect(bp);
    bp.connect(hissGain);
    hissGain.connect(this.master);

    // 4a. Deep pure-sine subwoofer rumble (44Hz -> 30Hz) throughout the entire 1.3s stream
    const deepSub = this.ctx.createOscillator();
    deepSub.type = 'sine';
    deepSub.frequency.setValueAtTime(44, now);
    deepSub.frequency.linearRampToValueAtTime(30, now + duration);
    const deepSubGain = this.ctx.createGain();
    deepSubGain.gain.setValueAtTime(0.01, now);
    deepSubGain.gain.linearRampToValueAtTime(0.78, now + 0.05);
    deepSubGain.gain.setValueAtTime(0.72, now + Math.max(0.15, duration - 0.25));
    deepSubGain.gain.exponentialRampToValueAtTime(0.001, now + duration + 0.08);
    deepSub.connect(deepSubGain);
    deepSubGain.connect(this.master);

    // 4b. Punchy low-mid furnace growl (88Hz -> 62Hz sawtooth) so the bass hits hard on laptop/phone speakers too!
    const subOsc = this.ctx.createOscillator();
    subOsc.type = 'sawtooth';
    subOsc.frequency.setValueAtTime(88, now);
    subOsc.frequency.linearRampToValueAtTime(62, now + duration);
    const subLp = this.ctx.createBiquadFilter();
    subLp.type = 'lowpass';
    subLp.frequency.setValueAtTime(185, now);
    subLp.Q.value = 1.4;
    const subGain = this.ctx.createGain();
    subGain.gain.setValueAtTime(0.01, now);
    subGain.gain.linearRampToValueAtTime(0.58, now + 0.06);
    subGain.gain.setValueAtTime(0.52, now + Math.max(0.15, duration - 0.25));
    subGain.gain.exponentialRampToValueAtTime(0.001, now + duration + 0.07);

    subOsc.connect(subLp);
    subLp.connect(subGain);
    subGain.connect(this.master);

    const stopAt = now + duration + 0.14;
    roarSrc.start(now);
    roarSrc.stop(stopAt);
    lfo.start(now);
    lfo.stop(stopAt);
    hissSrc.start(now);
    hissSrc.stop(stopAt);
    deepSub.start(now);
    deepSub.stop(stopAt);
    subOsc.start(now);
    subOsc.stop(stopAt);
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
