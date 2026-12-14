// OVERHEAT Sample-Driven Audio Engine
// - Real 192kbps MP3 Heavy Metal / Arcade Synth BGM Loops (public/audio/bgm_*.mp3)
//   with seamless looping, smooth crossfades, and M-key mute.
// - Real CC0 Studio SFX Samples (public/audio/sfx/*.wav & *.ogg) decoded into
//   zero-latency polyphonic Web Audio AudioBuffers with dynamic pitch variation & sub-drop layering.

const BGM_TRACKS = {
  title: '/audio/bgm_title.m4a',
  loadout: '/audio/bgm_loadout.m4a',
  stage: '/audio/bgm_stage.m4a',
  stage2: '/audio/bgm_stage2.m4a',
  stage3: '/audio/bgm_stage3.m4a',
  boss: '/audio/bgm_boss.m4a',
};

const SFX_FILES = {
  gatling1: '/audio/sfx/gatling.m4a',
  gatling2: '/audio/sfx/gatling_2.m4a',
  gatling3: '/audio/sfx/gatling_3.m4a',
  scattergun1: '/audio/sfx/scattergun.m4a',
  scattergun2: '/audio/sfx/scattergun_2.m4a',
  scattergun3: '/audio/sfx/scattergun_3.m4a',
  plasma: '/audio/sfx/plasma.m4a',
  missile: '/audio/sfx/missile.m4a',
  railgun: '/audio/sfx/railgun.m4a',
  railgunZap: '/audio/sfx/railgun_zap.m4a',
  explosionSm: '/audio/sfx/explosion_sm.m4a',
  explosionLg: '/audio/sfx/explosion_lg.m4a',
  explosion3: '/audio/sfx/explosion_3.m4a',
  hit1: '/audio/sfx/hit.m4a',
  hit2: '/audio/sfx/hit_2.m4a',
  hit3: '/audio/sfx/hit_3.m4a',
  armorBreak: '/audio/sfx/armor_break.m4a',
  boost: '/audio/sfx/boost.m4a',
  graze: '/audio/sfx/graze.m4a',
  pickupHealth: '/audio/sfx/pickup_health.m4a',
  pickupPower: '/audio/sfx/pickup_power.m4a',
  uiSelect: '/audio/sfx/ui_select.m4a',
  uiConfirm: '/audio/sfx/ui_confirm.m4a',
  warning: '/audio/sfx/warning.m4a',
  midbossSiren: '/audio/sfx/midboss_siren.m4a',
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
    this.bgmNeedsPlay = false;
    this.fadeInterval = null;
    this.bgmDuckFactor = 1.0;
    this.duckInterval = null;
    this.bgmPreloading = new Map();
    this.trackId = 0;
    this.playAttempt = 0;
    this.startTimer = null;
    this.recovering = false;
    this.bossBuffer = null;
    this.musicSource = null;
    this.stageDecode = null;
    this.stagePending = false;
    this.streamMode = null;
    this.musicGain = null;

    this.lastGatlingTime = 0;
    this.lastGrazeTime = 0;
    this.lastHitTime = 0;
    this.lastMissileLockTime = 0;
    this.lastShieldDeflectTime = 0;
    this.lastSiegeChargeTime = 0;
    this.lastSiegeFireTime = 0;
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
    el.setAttribute('webkit-playsinline', '');
    el.style.display = 'none';
    if (typeof document !== 'undefined' && document.body) {
      document.body.appendChild(el);
    }
    // A browser or an OS interruption can pause media without rejecting play().
    el.addEventListener('pause', () => {
      if (el.paused && !document.hidden && !el.error) this.recoverMusic();
    });
    el.addEventListener('playing', () => {
      if (el.paused || this.musicSource) return;
      this.bgmNeedsPlay = false;
      this._watchStream(this.trackId, el.currentTime);
    });
    this.bgmEl = el;
    return el;
  }

  recoverMusic() {
    if (!this.activeMode || this.bgmMuted || this.muted) return;
    if (this.ctx && this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    if (!this.musicSource && (this.bgmEl.paused || this.bgmNeedsPlay)) this._tryPlayBgm();
  }

  _resetPlayback() {
    this.stagePending = false;
    this.trackId++;
    this.playAttempt++;
    this.recovering = false;
    this.bgmNeedsPlay = false;
    clearTimeout(this.startTimer);
    this.startTimer = null;
    this._stopMusicSource();
  }

  _watchStream(track, position) {
    clearTimeout(this.startTimer);
    this.startTimer = setTimeout(() => {
      if (track !== this.trackId || this.musicSource) return;
      const now = this.bgmEl.currentTime;
      if (document.hidden || Math.abs(now - position) > .05) {
        this._watchStream(track, now);
      } else {
        this._recoverStart(track);
      }
    }, 1800);
  }

  // Use the same audio clock as SFX. Keep just one decoded stage at a time.
  _decodeStage(mode) {
    if (this.stageDecode?.mode === mode) return this.stageDecode.pending;
    const pending = this.preloadBgm(mode).then(bytes => {
      if (!bytes) throw new Error('Stage audio missing');
      return this.ctx.decodeAudioData(bytes.slice(0));
    }).catch(() => {
      if (this.stageDecode?.pending === pending) this.stageDecode = null;
      return null;
    });
    this.stageDecode = { mode, pending };
    return pending;
  }

  _playStage(mode) {
    const track = this.trackId;
    this.stagePending = true;
    const stream = () => {
      if (track !== this.trackId || this.musicSource) return;
      this.stagePending = false;
      this.startTimer = null;
      this._selectStream(mode);
      this._tryPlayBgm();
    };
    // Don't wait indefinitely for a full download on a slow connection.
    this.startTimer = setTimeout(stream, 2500);
    this._decodeStage(mode).then(buffer => {
      if (track !== this.trackId || !this.stagePending) return;
      clearTimeout(this.startTimer);
      this.stagePending = false;
      if (buffer && this.ctx.state === 'running') this._startMusicSource(buffer, 0);
      else stream();
    });
  }

  _selectStream(mode) {
    this.streamMode = mode;
    this.bgmEl.src = this._resolveUrl(BGM_TRACKS[mode]);
    this.bgmEl.muted = false;
  }

  _tryPlayBgm() {
    const bgm = this.bgmEl;
    if (!bgm || !this.activeMode || this.bgmMuted || this.muted || this.musicSource) return;
    if (this.activeMode === 'boss' && this.bossBuffer && this.ctx) {
      this._startMusicSource(this.bossBuffer);
      return;
    }
    if (this.stagePending) return;
    if (this.streamMode !== this.activeMode && this.activeMode.startsWith('stage')) {
      if (this.ctx?.state === 'running') {
        this._playStage(this.activeMode);
        return;
      }
      this._selectStream(this.activeMode);
    }
    bgm.muted = false;
    const track = this.trackId;
    const attempt = ++this.playAttempt;
    // Keep the original deadline even if the player is tapping fire repeatedly.
    if (this.startTimer === null) {
      this.startTimer = setTimeout(() => this._recoverStart(track), 1800);
    }
    const rejected = () => {
      if (attempt !== this.playAttempt || this.musicSource) return;
      this.bgmNeedsPlay = true;
      this._recoverStart(track);
    };
    try {
      bgm.play()?.catch(rejected);
    } catch {
      rejected();
    }
  }

  async _recoverStart(track) {
    if (track !== this.trackId || this.musicSource || this.recovering) return;
    clearTimeout(this.startTimer);
    this.startTimer = null;
    this.bgmNeedsPlay = true;
    if (!this.ctx || this.ctx.state !== 'running') return;
    // A stalled native stream can resume from its last playback position.
    this.recovering = true;
    const mode = this.activeMode;
    try {
      const bytes = await this.preloadBgm(mode);
      if (track !== this.trackId || !this.bgmNeedsPlay) return;
      const buffer = mode === 'boss' ? this.bossBuffer
        : mode.startsWith('stage') ? await this._decodeStage(mode)
        : bytes && await this.ctx.decodeAudioData(bytes.slice(0));
      if (track === this.trackId && this.bgmNeedsPlay && buffer && !this.musicSource) {
        this._startMusicSource(buffer);
      }
    } catch {
      // Keep the next user gesture available for a native media retry.
      this.bgmPreloading.delete(mode);
    } finally {
      if (track === this.trackId) this.recovering = false;
    }
  }

  _getTargetVolume(mode) {
    if (this.bgmMuted || this.muted) return 0;
    const base = mode === 'boss' ? Math.min(1, this.bgmVolume + 0.08) : this.bgmVolume;
    const pausedScale = this.bgmPaused ? 0.32 : 1.0;
    return Math.max(0, Math.min(1, base * pausedScale * this.bgmDuckFactor));
  }

  _stopMusicSource() {
    if (this.musicSource) {
      try {
        this.musicSource.stop();
      } catch {
        // Already stopped
      }
      try {
        this.musicSource.disconnect();
      } catch {
        // Ignore
      }
      this.musicSource = null;
    }
    if (this.musicGain) {
      try {
        this.musicGain.disconnect();
      } catch {
        // Ignore
      }
      this.musicGain = null;
    }
  }

  _startMusicSource(buffer, position = this.bgmEl.currentTime) {
    if (!this.ctx || !buffer || this.bgmMuted || this.muted) return false;
    if (this.ctx.state !== 'running') {
      this.ctx.resume().catch(() => {});
    }
    this._stopMusicSource();
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    // Skip the 6.0s sparse intro hits so the driving heavy-metal boss riff slams in on frame 0!
    const dropOffset = this.activeMode === 'boss' && buffer.duration > 10 ? 6.0 : 0;
    src.loopStart = dropOffset;
    src.loopEnd = buffer.duration;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(this._getTargetVolume(this.activeMode), this.ctx.currentTime);
    src.connect(g);
    g.connect(this.master || this.ctx.destination);
    const offset = this.activeMode === 'boss' ? dropOffset : position % buffer.duration;
    src.start(0, offset);
    this.playAttempt++;
    clearTimeout(this.startTimer);
    this.startTimer = null;
    this.bgmNeedsPlay = false;
    this.musicSource = src;
    this.musicGain = g;
    this.bgmEl.pause();
    this.bgmEl.muted = true;
    return true;
  }

  _syncBgmVolume() {
    if (!this.activeMode) return;
    const vol = this._getTargetVolume(this.activeMode);
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setTargetAtTime(vol, this.ctx.currentTime, 0.03);
    }
    if (this.bgmEl && this.fadeInterval === null) {
      try {
        this.bgmEl.volume = vol;
      } catch {
        // Ignore read-only volume on iOS
      }
    }
  }

  preloadBgm(mode) {
    const url = BGM_TRACKS[mode];
    if (!url || (mode === 'boss' && (this.bossBuffer || !this.ctx))) return;
    if (this.bgmPreloading.has(mode)) return this.bgmPreloading.get(mode);
    const pending = fetch(this._resolveUrl(url))
      .then(res => {
        if (!res.ok) throw new Error('Music unavailable');
        return res.arrayBuffer();
      })
      .then(async bytes => {
        if (mode !== 'boss') return bytes;
        this.bossBuffer = await this.ctx.decodeAudioData(bytes);
      })
      .catch(() => {
        this.bgmPreloading.delete(mode);
      });
    this.bgmPreloading.set(mode, pending);
    return pending;
  }

  duckMusic(duckRatio = 0.22, holdMs = 1550, rampDownMs = 140, rampUpMs = 520) {
    if (this.duckInterval !== null) {
      clearInterval(this.duckInterval);
      this.duckInterval = null;
    }
    const startTime = performance.now();
    const totalMs = rampDownMs + holdMs + rampUpMs;
    const startFactor = this.bgmDuckFactor;

    this.duckInterval = window.setInterval(() => {
      const elapsed = performance.now() - startTime;
      if (elapsed < rampDownMs) {
        const p = elapsed / Math.max(1, rampDownMs);
        this.bgmDuckFactor = startFactor + (duckRatio - startFactor) * p;
      } else if (elapsed < rampDownMs + holdMs) {
        this.bgmDuckFactor = duckRatio;
      } else if (elapsed < totalMs) {
        const p = (elapsed - rampDownMs - holdMs) / Math.max(1, rampUpMs);
        this.bgmDuckFactor = duckRatio + (1.0 - duckRatio) * p;
      } else {
        this.bgmDuckFactor = 1.0;
        clearInterval(this.duckInterval);
        this.duckInterval = null;
      }
      this._syncBgmVolume();
    }, 30);
  }

  setPaused(paused) {
    this.bgmPaused = Boolean(paused);
    this._syncBgmVolume();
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

    // Resume/unlock BGM immediately inside this user gesture (skip if Web Audio boss loop is already playing!)
    if (this.activeMode && !this.musicSource && !this.bgmMuted && !this.muted && (bgm.paused || this.bgmNeedsPlay)) {
      try {
        bgm.volume = this._getTargetVolume(this.activeMode);
      } catch {
        // Ignore read-only volume on iOS
      }
      this._tryPlayBgm();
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
    this.ctx.addEventListener('statechange', () => {
      if (this.ctx.state === 'running' && this.bgmNeedsPlay) this.recoverMusic();
    });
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
  // STREAMING MUSIC WITH WEB AUDIO FALLBACK
  // =========================================================

  setMusicMode(mode) {
    const url = BGM_TRACKS[mode];
    if (!url) return;
    const bgm = this._ensureBgmEl();

    if (this.activeMode === mode) {
      if (this.musicSource) {
        this._syncBgmVolume();
        return;
      }
      if (!this.bgmMuted && !this.muted && (bgm.paused || this.bgmNeedsPlay)) {
        try {
          bgm.volume = this._getTargetVolume(mode);
        } catch {
          // Ignore read-only volume on iOS
        }
        this._tryPlayBgm();
      }
      return;
    }

    this._resetPlayback();
    this.activeMode = mode;
    this.streamMode = null;
    if (this.stageDecode?.mode !== mode) this.stageDecode = null;
    if (this.fadeInterval !== null) {
      clearInterval(this.fadeInterval);
      this.fadeInterval = null;
    }

    // Reset any leftover mid-boss ducking so new tracks enter cleanly!
    if (this.duckInterval !== null) {
      clearInterval(this.duckInterval);
      this.duckInterval = null;
    }
    this.bgmDuckFactor = 1.0;

    // 0ms instant Web Audio playback for Final Boss music (works even outside a user gesture on iOS Safari!)
    if (mode === 'boss' && this.bossBuffer && this.ctx) {
      bgm.pause();
      bgm.muted = true;
      try {
        bgm.currentTime = 0;
      } catch {
        // Ignore if not seekable
      }
      this.bgmNeedsPlay = false;
      if (!this.bgmMuted && !this.muted) {
        this._startMusicSource(this.bossBuffer);
      }
      return;
    }

    const targetVol = this._getTargetVolume(mode);
    // Assign src directly without calling bgm.load() so iOS Safari preserves the user-gesture unlock!
    if (mode.startsWith('stage')) {
      bgm.pause();
      bgm.muted = true;
    } else {
      this._selectStream(mode);
    }

    // Pre-decode final boss M4A into Web Audio during stage play for guaranteed 0ms boss drop!
    if (mode.startsWith('stage')) {
      window.setTimeout(() => this.preloadBgm('boss'), 1500);
    }

    if (this.bgmMuted || this.muted) {
      bgm.volume = 0;
      return;
    }

    // Boss music slams in immediately at full volume (skipping the 6s sparse intro on fallback too!)
    if (mode === 'boss') {
      try {
        bgm.volume = targetVol;
        bgm.currentTime = 6.0;
      } catch {
        // Ignore read-only volume / unseekable state on iOS
      }
      this._tryPlayBgm();
      return;
    }

    // Start briskly at 0.55 on desktop for a snappy fade-in (iOS Safari ignores .volume and plays at full volume)
    try {
      bgm.volume = Math.min(targetVol, 0.55);
    } catch {
      // Ignore read-only volume on iOS
    }
    this._tryPlayBgm();

    const step = 0.12;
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
      this._resetPlayback();
      bgm.pause();
    } else if (this.activeMode) {
      if (this.activeMode === 'boss' && this.bossBuffer && this.ctx) {
        this._startMusicSource(this.bossBuffer);
      } else {
        try {
          bgm.volume = this._getTargetVolume(this.activeMode);
        } catch {
          // Ignore read-only volume on iOS
        }
        this._tryPlayBgm();
      }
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

  playMidBossWarning() {
    // For Final Boss, use only a light brief duck so the new boss track hits immediately alongside the siren!
    // For Mid-Boss, keep stage music rolling while dialing it down cleanly under the 2-blast warning siren.
    if (this.activeMode === 'boss') {
      this.duckMusic(0.65, 950, 80, 320);
    } else {
      this.duckMusic(0.22, 2600, 140, 520);
    }
    this._playSample('midbossSiren', 0.92, 1.0, 0.0);
  }

  playSelect() {
    this._playSample('uiSelect', 0.48, 1.05, 0.03);
  }

  playConfirm() {
    this._playSample('uiConfirm', 0.62, 1.0, 0.0);
  }

  // =========================================================
  // STAGE 2 (SKY FOUNDRY) — 90s ARCADE / NEO-GEO SYNTH + LAYERED SFX
  // =========================================================

  playMissileLock() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    // Guard against overlapping 3-beep alerts when multiple launchers telegraph together
    if (now - this.lastMissileLockTime < 0.24) return;
    this.lastMissileLockTime = now;

    // Urgent cockpit RWR missile lock-on warning signal (rapid 3-pulse BEEP-BEEP-BEEP!)
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1150, now);
    bp.Q.value = 1.6;
    bp.connect(this.master);

    const pulses = [
      { offset: 0.0, freq: 780, dur: 0.056, vol: 0.22 },
      { offset: 0.082, freq: 920, dur: 0.056, vol: 0.25 },
      { offset: 0.164, freq: 780, dur: 0.068, vol: 0.27 },
    ];

    for (const p of pulses) {
      const t = now + p.offset;
      // Slightly detuned square + sawtooth pair for classic gritty arcade cockpit buzzer
      const sq = this.ctx.createOscillator();
      sq.type = 'square';
      sq.frequency.setValueAtTime(p.freq, t);

      const saw = this.ctx.createOscillator();
      saw.type = 'sawtooth';
      saw.frequency.setValueAtTime(p.freq * 1.008, t);

      // Flat-topped staccato gate (reads as electronic alarm, not a decaying ping)
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(p.vol, t + 0.004);
      g.gain.setValueAtTime(p.vol, t + p.dur - 0.008);
      g.gain.linearRampToValueAtTime(0.001, t + p.dur);

      const sawG = this.ctx.createGain();
      sawG.gain.setValueAtTime(0.001, t);
      sawG.gain.linearRampToValueAtTime(p.vol * 0.45, t + 0.004);
      sawG.gain.setValueAtTime(p.vol * 0.45, t + p.dur - 0.008);
      sawG.gain.linearRampToValueAtTime(0.001, t + p.dur);

      sq.connect(g);
      g.connect(bp);
      saw.connect(sawG);
      sawG.connect(bp);

      sq.start(t);
      sq.stop(t + p.dur + 0.01);
      saw.start(t);
      saw.stop(t + p.dur + 0.01);
    }
  }

  playShieldDeflect() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    // Rate-limited (~85ms) so rapid gatling / scattergun fire never clips or fatigues
    if (now - this.lastShieldDeflectTime < 0.085) return;
    this.lastShieldDeflectTime = now;

    const v = 0.94 + Math.random() * 0.14;

    // 1. Crystalline energy-shield fundamental ping
    const osc1 = this.ctx.createOscillator();
    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(1480 * v, now);
    osc1.frequency.exponentialRampToValueAtTime(1920 * v, now + 0.02);
    osc1.frequency.exponentialRampToValueAtTime(1240 * v, now + 0.11);

    const g1 = this.ctx.createGain();
    g1.gain.setValueAtTime(0.001, now);
    g1.gain.linearRampToValueAtTime(0.24, now + 0.004);
    g1.gain.exponentialRampToValueAtTime(0.001, now + 0.115);

    osc1.connect(g1);
    g1.connect(this.master);
    osc1.start(now);
    osc1.stop(now + 0.125);

    // 2. Inharmonic metallic/glass overtone shimmer (ratio ~2.32)
    const osc2 = this.ctx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(3430 * v, now);
    osc2.frequency.exponentialRampToValueAtTime(2650 * v, now + 0.075);

    const g2 = this.ctx.createGain();
    g2.gain.setValueAtTime(0.001, now);
    g2.gain.linearRampToValueAtTime(0.12, now + 0.003);
    g2.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

    osc2.connect(g2);
    g2.connect(this.master);
    osc2.start(now);
    osc2.stop(now + 0.09);

    // 3. Tight resonant ricochet spark transient
    if (this.noiseBuffer) {
      const nSrc = this.ctx.createBufferSource();
      nSrc.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(3800 * v, now);
      bp.Q.value = 5.0;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.22, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.036);
      nSrc.connect(bp);
      bp.connect(ng);
      ng.connect(this.master);
      nSrc.start(now);
      nSrc.stop(now + 0.045);
    }

    // 4. High-pitched shimmer sample accent
    this._playSample('graze', 0.24, 1.75 * v, 0.05);
  }

  playSiegeCharge(duration = 1.0) {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    if (now - this.lastSiegeChargeTime < 0.15) return;
    this.lastSiegeChargeTime = now;

    const dur = Math.max(0.35, Math.min(2.0, duration));
    const stopAt = now + dur + 0.05;

    // 1. Rising sawtooth plasma-rail turbine hum through sweeping resonant lowpass
    const saw = this.ctx.createOscillator();
    saw.type = 'sawtooth';
    saw.frequency.setValueAtTime(75, now);
    saw.frequency.exponentialRampToValueAtTime(420, now + dur);

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(240, now);
    lp.frequency.exponentialRampToValueAtTime(2600, now + dur);
    lp.Q.value = 4.2;

    const sawGain = this.ctx.createGain();
    sawGain.gain.setValueAtTime(0.01, now);
    sawGain.gain.linearRampToValueAtTime(0.32, now + dur * 0.82);
    sawGain.gain.linearRampToValueAtTime(0.42, now + dur * 0.96);
    sawGain.gain.exponentialRampToValueAtTime(0.001, now + dur + 0.03);

    saw.connect(lp);
    lp.connect(sawGain);
    sawGain.connect(this.master);

    // 2. Accelerating high-voltage capacitor whine with rising tremolo pulse
    const whine = this.ctx.createOscillator();
    whine.type = 'triangle';
    whine.frequency.setValueAtTime(220, now);
    whine.frequency.exponentialRampToValueAtTime(1320, now + dur);

    const trem = this.ctx.createOscillator();
    trem.type = 'sine';
    trem.frequency.setValueAtTime(10, now);
    trem.frequency.exponentialRampToValueAtTime(28, now + dur);

    const tremDepth = this.ctx.createGain();
    tremDepth.gain.setValueAtTime(0.004, now);
    tremDepth.gain.linearRampToValueAtTime(0.08, now + dur * 0.88);
    tremDepth.gain.exponentialRampToValueAtTime(0.001, now + dur + 0.02);

    const whineGain = this.ctx.createGain();
    whineGain.gain.setValueAtTime(0.01, now);
    whineGain.gain.linearRampToValueAtTime(0.19, now + dur * 0.9);
    whineGain.gain.exponentialRampToValueAtTime(0.001, now + dur + 0.03);

    trem.connect(tremDepth);
    tremDepth.connect(whineGain.gain);
    whine.connect(whineGain);
    whineGain.connect(this.master);

    // 3. Sub-bass pressure build
    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(48, now);
    sub.frequency.exponentialRampToValueAtTime(108, now + dur);

    const subGain = this.ctx.createGain();
    subGain.gain.setValueAtTime(0.01, now);
    subGain.gain.linearRampToValueAtTime(0.34, now + dur * 0.92);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + dur + 0.025);

    sub.connect(subGain);
    subGain.connect(this.master);

    // 4. Pressurized plasma air-intake hiss
    if (this.noiseBuffer) {
      const nSrc = this.ctx.createBufferSource();
      nSrc.buffer = this.noiseBuffer;
      nSrc.loop = true;

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(900, now);
      bp.frequency.exponentialRampToValueAtTime(3200, now + dur);
      bp.Q.value = 2.0;

      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.005, now);
      nGain.gain.linearRampToValueAtTime(0.16, now + dur * 0.92);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + dur + 0.025);

      nSrc.connect(bp);
      bp.connect(nGain);
      nGain.connect(this.master);
      nSrc.start(now);
      nSrc.stop(stopAt);
    }

    saw.start(now);
    saw.stop(stopAt);
    whine.start(now);
    whine.stop(stopAt);
    trem.start(now);
    trem.stop(stopAt);
    sub.start(now);
    sub.stop(stopAt);
  }

  playSiegeFire(duration = 0.88) {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    if (now - this.lastSiegeFireTime < 0.12) return;
    this.lastSiegeFireTime = now;

    const dur = Math.max(0.35, Math.min(2.0, duration));
    const stopAt = now + dur + 0.14;

    // Briefly dip BGM slightly so the massive siege beam cuts right through the heavy metal track!
    this.duckMusic(0.55, Math.round(dur * 780), 45, 320);

    // 1. Massive chest-thumping plasma-rail ignition slam
    this._playSample('railgunZap', 1.25, 0.86, 0.02, 0, 0.0);
    this._playSample('railgun', 1.45, 0.68, 0.02, 0.01, 0.07);
    this._playSample('explosionLg', 1.25, 0.68, 0.02, 0.015);
    this._playSample('armorBreak', 0.85, 0.78, 0.02, 0.0);
    this._subDrop(165, 22, 0.72, 1.35);

    // Soft-clipping overdrive curve for thick, roaring 90s arcade mega-laser harmonics
    const shaper = this.ctx.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      const x = (i * 2) / 256 - 1;
      curve[i] = Math.tanh(x * 3.4);
    }
    shaper.curve = curve;

    const beamLp = this.ctx.createBiquadFilter();
    beamLp.type = 'lowpass';
    beamLp.frequency.setValueAtTime(3200, now);
    beamLp.frequency.exponentialRampToValueAtTime(1150, now + dur);
    beamLp.Q.value = 2.6;

    const beamGain = this.ctx.createGain();
    beamGain.gain.setValueAtTime(0.01, now);
    beamGain.gain.linearRampToValueAtTime(0.62, now + 0.022);
    beamGain.gain.setValueAtTime(0.56, now + Math.max(0.14, dur - 0.18));
    beamGain.gain.exponentialRampToValueAtTime(0.001, now + dur + 0.09);

    shaper.connect(beamLp);
    beamLp.connect(beamGain);
    beamGain.connect(this.master);

    // 2. Dual detuned sawtooth + square sub-octave plasma roar
    const saw1 = this.ctx.createOscillator();
    saw1.type = 'sawtooth';
    saw1.frequency.setValueAtTime(124, now);
    saw1.frequency.linearRampToValueAtTime(84, now + dur);

    const saw2 = this.ctx.createOscillator();
    saw2.type = 'sawtooth';
    saw2.frequency.setValueAtTime(128.5, now);
    saw2.frequency.linearRampToValueAtTime(87.2, now + dur);

    const sqSub = this.ctx.createOscillator();
    sqSub.type = 'square';
    sqSub.frequency.setValueAtTime(62, now);
    sqSub.frequency.linearRampToValueAtTime(42, now + dur);

    const sqMix = this.ctx.createGain();
    sqMix.gain.setValueAtTime(0.55, now);

    saw1.connect(shaper);
    saw2.connect(shaper);
    sqSub.connect(sqMix);
    sqMix.connect(shaper);

    // 3. Heavy pure-sine sub-bass floor during the entire sweeping laser
    const subOsc = this.ctx.createOscillator();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(58, now);
    subOsc.frequency.linearRampToValueAtTime(34, now + dur);

    const subGain = this.ctx.createGain();
    subGain.gain.setValueAtTime(0.01, now);
    subGain.gain.linearRampToValueAtTime(0.78, now + 0.02);
    subGain.gain.setValueAtTime(0.7, now + Math.max(0.14, dur - 0.18));
    subGain.gain.exponentialRampToValueAtTime(0.001, now + dur + 0.1);

    subOsc.connect(subGain);
    subGain.connect(this.master);

    // 4. High-energy electric plasma roar & sizzle
    if (this.noiseBuffer) {
      const nSrc = this.ctx.createBufferSource();
      nSrc.buffer = this.noiseBuffer;
      nSrc.loop = true;

      const crackleBp = this.ctx.createBiquadFilter();
      crackleBp.type = 'bandpass';
      crackleBp.frequency.setValueAtTime(2200, now);
      crackleBp.frequency.linearRampToValueAtTime(980, now + dur);
      crackleBp.Q.value = 1.1;

      const lfo = this.ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(28, now);
      const lfoGain = this.ctx.createGain();
      lfoGain.gain.setValueAtTime(380, now);
      lfo.connect(lfoGain);
      lfoGain.connect(crackleBp.frequency);

      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.01, now);
      nGain.gain.linearRampToValueAtTime(0.48, now + 0.025);
      nGain.gain.setValueAtTime(0.42, now + Math.max(0.14, dur - 0.2));
      nGain.gain.exponentialRampToValueAtTime(0.001, now + dur + 0.08);

      nSrc.connect(crackleBp);
      crackleBp.connect(nGain);
      nGain.connect(this.master);

      nSrc.start(now);
      nSrc.stop(stopAt);
      lfo.start(now);
      lfo.stop(stopAt);
    }

    saw1.start(now);
    saw1.stop(stopAt);
    saw2.start(now);
    saw2.stop(stopAt);
    sqSub.start(now);
    sqSub.stop(stopAt);
    subOsc.start(now);
    subOsc.stop(stopAt);
  }
}

export const audio = new SoundEngine();
