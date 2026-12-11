import { MECH_ROSTER, clamp } from './entities.js';

const HIGHSCORE_STORAGE_KEY = 'overheat_highscores_v1';

function loadHighScores() {
  try {
    const raw = window.localStorage.getItem(HIGHSCORE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 3) : [];
  } catch {
    return [];
  }
}

function saveHighScore(entry) {
  const list = loadHighScores();
  const prevBest = list.length > 0 ? list[0].score : 0;
  list.push(entry);
  list.sort((a, b) => b.score - a.score);
  const top3 = list.slice(0, 3);
  try {
    window.localStorage.setItem(HIGHSCORE_STORAGE_KEY, JSON.stringify(top3));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
  return entry.score > 0 && entry.score > prevBest;
}

function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function calculateRank(world) {
  let pts = 0;
  if (world.score >= 45000) pts += 45;
  else if (world.score >= 28000) pts += 34;
  else if (world.score >= 16000) pts += 22;
  else pts += 10;

  const t = world.clearTime || world.stageTime;
  if (t <= 175) pts += 30;
  else if (t <= 200) pts += 22;
  else if (t <= 230) pts += 14;
  else pts += 8;

  if (world.hitsTaken === 0) pts += 30;
  else if (world.hitsTaken === 1) pts += 22;
  else if (world.hitsTaken <= 3) pts += 14;
  else pts += 4;

  if (pts >= 88) return { grade: 'S', color: '#fff099' };
  if (pts >= 68) return { grade: 'A', color: '#00f5ff' };
  if (pts >= 46) return { grade: 'B', color: '#ffae00' };
  return { grade: 'C', color: '#8b99b5' };
}

export class UiController {
  constructor() {
    this.elTitle = document.getElementById('screen-title');
    this.elTitleLogoCanvas = document.getElementById('title-logo-canvas');
    this.titleLogoCtx = this.elTitleLogoCanvas ? this.elTitleLogoCanvas.getContext('2d') : null;
    this.logoScratch = document.createElement('canvas');
    this.logoScratch.width = 960;
    this.logoScratch.height = 260;
    this.logoScratchCtx = this.logoScratch.getContext('2d');
    this.logoEmbers = [];
    this.lastLogoTime = 0;
    this.elHighScoresList = document.getElementById('title-highscores-list');
    this.elLoadout = document.getElementById('screen-loadout');
    this.elHud = document.getElementById('hud-overlay');
    this.elPause = document.getElementById('screen-pause');
    this.elPauseMeta = document.getElementById('pause-meta');
    this.elPauseMusicBtn = document.getElementById('btn-pause-music');
    this.elPauseCrtBtn = document.getElementById('btn-pause-crt');
    this.elCrtScanlines = document.getElementById('crt-scanlines');
    this.crtEnabled = true;
    try {
      const savedCrt = window.localStorage.getItem('overheat_crt_v1');
      if (savedCrt === 'off') this.crtEnabled = false;
    } catch {
      // Ignore storage access errors
    }
    this.applyCrtSetting();
    this.elResults = document.getElementById('screen-results');

    // Mech Select elements
    this.elLoadoutTimer = document.getElementById('loadout-timer');
    this.elLoadoutSlots = document.getElementById('loadout-slots');
    this.mechPreviewCanvases = [];

    // HUD elements
    this.elHeatBox = document.getElementById('hud-heat-box');
    this.elHeatStatus = document.getElementById('hud-heat-status');
    this.elHeatPct = document.getElementById('hud-heat-pct');
    this.elHeatFill = document.getElementById('hud-heat-fill');
    this.elShoulderName = document.getElementById('hud-shoulder-name');
    this.elShoulderState = document.getElementById('hud-shoulder-state');
    this.elShoulderFill = document.getElementById('hud-shoulder-fill');

    this.elCenterBox = document.getElementById('hud-center-box');
    this.elSectorName = document.getElementById('hud-sector-name');
    this.elStageTime = document.getElementById('hud-stage-time');
    this.elProgressFill = document.getElementById('hud-progress-fill');
    this.elSectorSub = document.getElementById('hud-sector-sub');

    this.elScore = document.getElementById('hud-score');
    this.elArmorPips = document.getElementById('hud-armor-pips');
    this.elChainRow = document.getElementById('hud-chain-row');
    this.elChainVal = document.getElementById('hud-chain-val');
    this.elChainFill = document.getElementById('hud-chain-fill');

    this.elBanner = document.getElementById('hud-banner');
    this.elBannerTitle = document.getElementById('hud-banner-title');
    this.elBannerSub = document.getElementById('hud-banner-sub');
    this.elDamageVignette = document.getElementById('damage-vignette');
    this.elTouchOverheat = document.getElementById('btn-touch-overheat');
    this.elTouchShoulder = document.getElementById('btn-touch-shoulder');

    // Results elements
    this.elResultsCard = document.getElementById('results-card');
    this.elResultsHeader = document.getElementById('results-header');
    this.elResultsStats = document.getElementById('results-stats');
    this.elResultsRankBox = document.getElementById('results-rank-box');
    this.elResultsRankLetter = document.getElementById('results-rank-letter');
    this.elResultsNewRecord = document.getElementById('results-new-record');

    this.lastLoadoutSig = '';
    this.lastScreen = '';
  }

  renderTitleLogo(sprites, time = 0) {
    if (!this.titleLogoCtx || !sprites?.titleLogo) return;
    const ctx = this.titleLogoCtx;
    const sctx = this.logoScratchCtx;
    const spr = sprites.titleLogo;
    const dt = Math.min(0.05, Math.max(0, time - this.lastLogoTime));
    this.lastLogoTime = time;

    // Spawn rising hand-drawn flame/smoke embers along the fiery bottom of the wordmark
    if (dt > 0 && Math.random() < 0.35 && this.logoEmbers.length < 18) {
      this.logoEmbers.push({
        x: 155 + Math.random() * 650,
        y: 190 + Math.random() * 24,
        vx: (Math.random() - 0.5) * 28,
        vy: -42 - Math.random() * 48,
        size: 16 + Math.random() * 14,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 3,
        isSmoke: Math.random() < 0.35,
        life: 0.9 + Math.random() * 0.6,
        maxLife: 1.5,
      });
    }

    ctx.clearRect(0, 0, 960, 260);
    ctx.imageSmoothingEnabled = false;

    // 1. Subtle heavy hover bob + draw base logo onto scratch canvas for alpha-masked chrome sweep
    const bob = Math.round(Math.sin(time * 2.6) * 4);
    const lx = Math.round((960 - spr.width) / 2);
    const ly = Math.round((260 - spr.height) / 2) + bob;

    sctx.clearRect(0, 0, 960, 260);
    sctx.imageSmoothingEnabled = false;
    sctx.globalCompositeOperation = 'source-over';
    sctx.drawImage(spr, lx, ly);

    // 2. Diagonal Neo-Geo chrome glint sweep every 3.4 seconds (strictly masked to logo pixels!)
    const cycle = time % 3.4;
    if (cycle < 0.85) {
      const p = cycle / 0.85;
      const sx = -180 + p * 1320;
      sctx.save();
      sctx.globalCompositeOperation = 'source-atop';
      const grad = sctx.createLinearGradient(sx - 70, 0, sx + 70, 120);
      grad.addColorStop(0, 'rgba(255, 255, 255, 0)');
      grad.addColorStop(0.45, 'rgba(255, 245, 210, 0.52)');
      grad.addColorStop(0.55, 'rgba(255, 255, 255, 0.72)');
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      sctx.fillStyle = grad;
      sctx.fillRect(0, 0, 960, 260);
      sctx.restore();
    }

    // 3. Draw composited logo + gentle molten heat pulse
    ctx.drawImage(this.logoScratch, 0, 0);
    const heatPulse = 0.08 + 0.08 * Math.sin(time * 7.5);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = heatPulse;
    ctx.drawImage(spr, lx, ly);
    ctx.restore();

    // 4. Update & draw rising hand-drawn pixel-art flame embers & heat smoke wisps
    for (let i = this.logoEmbers.length - 1; i >= 0; i--) {
      const e = this.logoEmbers[i];
      e.life -= dt;
      if (e.life <= 0) {
        this.logoEmbers.splice(i, 1);
        continue;
      }
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      e.rot += e.vrot * dt;
      const alpha = clamp(e.life / e.maxLife, 0, 1);
      const eSpr = e.isSmoke ? sprites.explosionSmoke : sprites.bulletFlame;
      if (!eSpr) continue;
      const sz = Math.round(e.size * (e.isSmoke ? 1.0 + (1 - alpha) * 0.7 : 0.65 + alpha * 0.45));
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = alpha * (e.isSmoke ? 0.28 : 0.72);
      ctx.translate(Math.round(e.x), Math.round(e.y));
      ctx.rotate(e.rot);
      ctx.drawImage(eSpr, Math.round(-sz / 2), Math.round(-sz / 2), sz, sz);
      ctx.restore();
    }
  }

  renderHighScores() {
    if (!this.elHighScoresList) return;
    const scores = loadHighScores();
    if (scores.length === 0) {
      this.elHighScoresList.innerHTML =
        '<span class="hs-empty">NO RECORDED SORTIES YET — DEPLOY TO SET THE BENCHMARK</span>';
      return;
    }
    this.elHighScoresList.innerHTML = scores
      .map(
        (s, i) => `
          <span class="hs-entry">
            <span class="hs-rank">#${i + 1} ${s.rank}</span>
            <span class="hs-mech">${s.mechCode}</span>
            <span>${Number(s.score).toLocaleString('en-US')}</span>
          </span>`
      )
      .join('');
  }

  applyCrtSetting() {
    if (this.elCrtScanlines) {
      this.elCrtScanlines.classList.toggle('hidden', !this.crtEnabled);
    }
    if (this.elPauseCrtBtn) {
      this.elPauseCrtBtn.textContent = `▦ CRT SCANLINES: ${this.crtEnabled ? 'ON' : 'OFF'} [V]`;
    }
  }

  toggleCrt() {
    this.crtEnabled = !this.crtEnabled;
    try {
      window.localStorage.setItem('overheat_crt_v1', this.crtEnabled ? 'on' : 'off');
    } catch {
      // Ignore storage access errors
    }
    this.applyCrtSetting();
    return this.crtEnabled;
  }

  updatePause(world, isMusicOn) {
    if (this.elPauseMeta && world) {
      const m = world.player.mech;
      this.elPauseMeta.textContent = `${m.code} ${m.name} · ${formatTime(world.stageTime)} · ${world.score.toLocaleString('en-US')} PTS`;
    }
    if (this.elPauseMusicBtn) {
      this.elPauseMusicBtn.textContent = `♪ MUSIC: ${isMusicOn ? 'ON' : 'OFF'} [M]`;
    }
    this.applyCrtSetting();
  }

  setScreen(state) {
    if (this.lastScreen === state) return;
    this.lastScreen = state;
    this.elTitle.classList.toggle('hidden', state !== 'TITLE');
    this.elLoadout.classList.toggle('hidden', state !== 'LOADOUT');
    this.elHud.classList.toggle('hidden', state !== 'PLAYING' && state !== 'PAUSED');
    if (this.elPause) this.elPause.classList.toggle('hidden', state !== 'PAUSED');
    this.elResults.classList.toggle('hidden', state !== 'RESULTS' && state !== 'GAMEOVER');
  }

  initLoadoutCards(sprites) {
    if (this.mechCardsReady) return;
    this.mechCardsReady = true;

    const makeBars = (val, color) => {
      let html = '';
      for (let i = 0; i < 5; i++) {
        html += `<span class="stat-pip ${i < val ? 'on' : ''}" style="${i < val ? `background:${color};box-shadow:0 0 6px ${color}88` : ''}"></span>`;
      }
      return html;
    };

    this.elLoadoutSlots.innerHTML = MECH_ROSTER.map((m, i) => `
        <div class="glass-panel mech-card" data-mech-idx="${i}">
          <div class="mech-selected-pill">★ SELECTED</div>
          <div class="mech-card-top">
            <span class="mech-name">${m.code} ${m.name}</span>
            <span class="mech-role">${m.role}</span>
          </div>
          <canvas class="mech-preview-canvas" data-mech-canvas="${i}" width="340" height="320"></canvas>
          <div class="mech-stats-row">
            <div class="mech-stat"><span>ARMOR (${m.maxHp})</span><div class="stat-pips">${makeBars(m.stats.armor, '#00ff88')}</div></div>
            <div class="mech-stat"><span>SPEED</span><div class="stat-pips">${makeBars(m.stats.speed, '#00e5ff')}</div></div>
            <div class="mech-stat"><span>ATTACK</span><div class="stat-pips">${makeBars(m.stats.attack, '#ff6a1a')}</div></div>
          </div>
          <div class="mech-kit-line">
            <strong>${m.mainGunName}</strong> + ${m.shoulderName}
          </div>
          <div class="mech-special-line" style="color:${m.accent}">
            ⚡ ${m.specialName}
            <span class="mech-special-sub">${m.specialDesc}</span>
          </div>
        </div>`).join('');

    this.mechCardEls = Array.from(this.elLoadoutSlots.querySelectorAll('.mech-card'));
    this.mechPreviewCanvases = Array.from(this.elLoadoutSlots.querySelectorAll('.mech-preview-canvas')).map((c) => {
      const cctx = c.getContext('2d');
      cctx.imageSmoothingEnabled = false;
      return cctx;
    });

    if (sprites) {
      this.updateLoadout({ mechIndex: 0 }, sprites, 0);
    }
  }

  updateLoadout(loadoutState, sprites, time) {
    if (this.elLoadoutTimer) {
      this.elLoadoutTimer.textContent = 'HANGAR READY';
      this.elLoadoutTimer.classList.remove('urgent');
    }

    if (!this.mechCardsReady) {
      this.initLoadoutCards(null);
    }

    const activeIdx = loadoutState.mechIndex || 0;
    const sig = `mech-${activeIdx}`;

    if (sig !== this.lastLoadoutSig) {
      this.lastLoadoutSig = sig;
      MECH_ROSTER.forEach((m, i) => {
        const card = this.mechCardEls[i];
        if (!card) return;
        const selected = i === activeIdx;
        card.classList.toggle('active', selected);
        card.style.borderTopColor = selected ? m.accent : '';
        card.style.borderColor = selected ? m.accent : '';
        card.style.boxShadow = selected ? `0 0 28px ${m.accent}55, inset 0 0 18px ${m.accent}22` : '';
        const pill = card.querySelector('.mech-selected-pill');
        if (pill) {
          pill.classList.toggle('show', selected);
          pill.style.background = selected ? m.accent : '';
          pill.style.color = selected ? '#0a0d16' : '';
        }
        const nameEl = card.querySelector('.mech-name');
        if (nameEl) {
          nameEl.style.color = selected ? m.accent : '#eef3ff';
        }
      });
    }

    // Animate ALL 3 Mechs simultaneously with full unclipped framing!
    MECH_ROSTER.forEach((m, i) => {
      const ctx = this.mechPreviewCanvases[i];
      if (!ctx) return;
      ctx.clearRect(0, 0, 340, 320);
      ctx.imageSmoothingEnabled = false;

      const mechSpr = sprites?.mechs?.[m.id]?.hiRes;
      if (!mechSpr) return;

      const selected = i === activeIdx;
      const bobAmp = selected ? 5 : 2;
      const bob = Math.round(Math.sin(time * (m.id === 'razorwing' ? 7 : m.id === 'juggernaut' ? 3.5 : 5) + i * 1.4) * bobAmp);
      const mw = mechSpr.width;
      const mh = mechSpr.height;
      const cx = 180;
      const cy = (m.id === 'vanguard' ? 182 : 168) + bob;

      // 1. Unit-colored Aura Glow (brighter on selected unit)
      const grad = ctx.createRadialGradient(cx, cy, 18, cx, cy, 144);
      const alpha = selected ? 0.38 : 0.16;
      grad.addColorStop(
        0,
        m.id === 'razorwing'
          ? `rgba(0, 229, 255, ${alpha})`
          : m.id === 'juggernaut'
            ? `rgba(255, 110, 25, ${alpha})`
            : `rgba(247, 198, 37, ${alpha})`
      );
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 340, 320);

      // 2. Hand-drawn Pixel-Art Thruster Plume seated directly inside each mech's actual rear nozzle
      const thrusterHi =
        m.id === 'razorwing' ? sprites.fxThrusterCyanHiRes : sprites.fxThrusterOrangeHiRes;
      if (thrusterHi) {
        const flicker = Math.floor(time * 28 + i) % 2 === 0 ? 1.0 : 0.84;
        const baseScale = m.id === 'razorwing' ? 0.96 : m.id === 'juggernaut' ? 0.68 : 0.82;
        const sc = (selected ? baseScale : baseScale * 0.62) * flicker;
        const tw = Math.round(thrusterHi.width * sc);
        const th = Math.round(thrusterHi.height * (0.72 + sc * 0.28));
        const jetX = cx - (m.id === 'razorwing' ? 70 : m.id === 'juggernaut' ? 92 : 74);
        const jetY = cy - (m.id === 'razorwing' ? 58 : m.id === 'juggernaut' ? 34 : 20);
        const flipY = Math.floor(time * 20 + i) % 2 === 0 ? 1 : -1;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.translate(jetX + 10, jetY);
        ctx.scale(1, flipY);
        ctx.drawImage(thrusterHi, -tw, Math.round(-th / 2), tw, th);
        ctx.restore();
      }

      // 3. Mounted Shoulder Missile Pod on Vanguard only
      if (m.id === 'vanguard' && sprites.shoulderMissilesHiRes) {
        ctx.drawImage(sprites.shoulderMissilesHiRes, Math.round(cx - 68), Math.round(cy - 150));
      }

      // 4. Main Mech Sprite (exact 1:1 native pixel draw)
      ctx.drawImage(mechSpr, Math.round(cx - mw / 2), Math.round(cy - mh / 2));
    });
  }

  updateHud(world, stage) {
    const p = world.player;
    const red = p.isRedZone();
    const lock = p.lockoutTimer > 0;

    // Heat Gauge
    const ready = p.isOverheatReady();
    this.elHeatBox.classList.toggle('red-zone', red && !ready);
    this.elHeatBox.classList.toggle('lockout', lock);
    this.elHeatBox.classList.toggle('overheat-ready', ready);
    this.elHeatFill.classList.toggle('red-zone', red && !ready);
    this.elHeatFill.classList.toggle('lockout', lock);
    this.elHeatFill.classList.toggle('overheat-ready', ready);
    if (this.elTouchOverheat) {
      this.elTouchOverheat.classList.toggle('ready', ready);
    }
    if (this.elTouchShoulder) {
      this.elTouchShoulder.textContent =
        p.mech.shoulder === 'missiles' ? 'MISSILE' : p.mech.shoulder === 'grenade' ? 'MORTAR' : 'RAILGUN';
    }

    if (p.overdriveTimer > 0) {
      this.elHeatStatus.textContent = `⚡ HYPER OVERDRIVE ${p.overdriveTimer.toFixed(1)}s`;
      this.elHeatStatus.style.color = '#00f5ff';
    } else if (p.megaBeamTimer > 0) {
      this.elHeatStatus.textContent = `🔥 SOLAR OBLITERATOR ${p.megaBeamTimer.toFixed(1)}s`;
      this.elHeatStatus.style.color = '#fff2a6';
    } else if (lock) {
      this.elHeatStatus.textContent = `❄ VENT LOCKOUT ${p.lockoutTimer.toFixed(1)}s`;
      this.elHeatStatus.style.color = '#00f5ff';
    } else if (p.isOverheatReady()) {
      this.elHeatStatus.textContent = `⚡ ${p.mech.specialName} [SPACE]`;
      this.elHeatStatus.style.color = '#ffffff';
    } else if (red) {
      this.elHeatStatus.textContent = '🔥 RED ZONE · 2X SCORE';
      this.elHeatStatus.style.color = '#fff2a6';
    } else {
      this.elHeatStatus.textContent = `${p.mech.code} REACTOR HEAT`;
      this.elHeatStatus.style.color = '#eef3ff';
    }

    this.elHeatPct.textContent = `${Math.round(p.heat)}%`;
    this.elHeatFill.style.width = `${clamp(p.heat, 0, 100)}%`;

    // Shoulder Weapon cooldown bar (Overheat is unified directly into the main Reactor Heat bar!)
    this.elShoulderName.textContent = `${p.mech.shoulderName} [X]`;
    const sRatio = 1 - clamp(p.shoulderCd / p.shoulderMaxCd, 0, 1);
    this.elShoulderFill.style.width = `${Math.round(sRatio * 100)}%`;
    this.elShoulderState.textContent = p.shoulderCd <= 0 && !lock ? 'READY' : `${Math.max(0, p.shoulderCd).toFixed(1)}s`;

    // Center Stage Progress or Boss HP
    if (world.activeBoss && !world.activeBoss.dead) {
      this.elCenterBox.classList.add('boss-mode');
      this.elProgressFill.classList.add('boss-hp');
      this.elSectorName.textContent = world.activeBoss.name;
      this.elStageTime.textContent = `${Math.round(world.activeBoss.getHudHealthRatio() * 100)}%`;
      this.elProgressFill.style.width = `${Math.round(world.activeBoss.getHudHealthRatio() * 100)}%`;
      this.elSectorSub.textContent =
        world.activeBoss.name.includes('KILN')
          ? 'WEAKPOINT: REAR YELLOW FUEL TANK'
          : world.activeBoss.name.includes('TITAN')
            ? 'JUMP OVER, THEN DUCK UNDER SWEEPING BEAM!'
            : world.activeBoss.name.includes('KRAKEN')
              ? 'WEAVE TENTACLE RIBBONS & CORE PLASMA BEAM!'
              : world.activeBoss.name.includes('VALKYRIE')
                ? world.activeBoss.phase === 1
                  ? 'STAGE 1/2 · DEFEAT VALKYRIE-X TO BREAK CORE SHIELD!'
                  : 'STAGE 1/2 · VALKYRIE OVERDRIVE — BREAK CORE SHIELD!'
                : world.activeBoss.name.includes('HYDRA CORE')
                  ? world.activeBoss.phase === 1
                    ? 'STAGE 2/2 · SHIELD SHATTERED — DESTROY HYDRA CORE!'
                    : 'STAGE 2/2 · CORE MELTDOWN — DODGE REACTOR BEAM!'
                  : world.activeBoss.name.includes('DREADNOUGHT')
                  ? world.activeBoss.phase === 1
                    ? 'PHASE 1 · DESTROY WING TURBINES'
                    : 'PHASE 2 · DESTROY TWIN BOW CORES'
                  : world.activeBoss.phase === 1
                    ? 'PHASE 1 · SHEAR OFF WEAPON MOUNTS'
                    : 'PHASE 2 · DESTROY EXPOSED REACTOR CORE';
    } else {
      this.elCenterBox.classList.remove('boss-mode');
      this.elProgressFill.classList.remove('boss-hp');
      this.elSectorName.textContent = stage.sectionName;
      this.elStageTime.textContent = formatTime(world.stageTime);
      const totalDur = stage.stageNum === 3 ? 132 : stage.stageNum === 2 ? 140 : 165;
      const pct = clamp((world.stageTime / totalDur) * 100, 0, 100);
      this.elProgressFill.style.width = `${pct.toFixed(1)}%`;
      this.elSectorSub.textContent = stage.stageTitle || 'STAGE 1 · SCRAPYARD EXPRESS';
    }

    // Score, Armor & Chain
    this.elScore.textContent = world.score.toLocaleString('en-US');

    const compact = p.maxHp > 6;
    let pipsHtml = '';
    for (let i = 0; i < p.maxHp; i++) {
      const cls = i < p.hp ? (p.hp <= 1 ? 'armor-pip critical' : 'armor-pip active') : 'armor-pip';
      pipsHtml += `<div class="${cls}${compact ? ' compact' : ''}"></div>`;
    }
    this.elArmorPips.innerHTML = pipsHtml;

    if (world.chain > 1 || world.chainTimer > 0) {
      this.elChainRow.style.opacity = '1';
      this.elChainVal.textContent = `WPN LV${p.weaponLevel} · CHAIN x${world.chain}`;
      this.elChainFill.style.width = `${Math.round(clamp(world.chainTimer / 2.0, 0, 1) * 100)}%`;
    } else {
      this.elChainRow.style.opacity = p.weaponLevel > 1 ? '0.9' : '0.5';
      this.elChainVal.textContent = `WPN LV${p.weaponLevel} · CHAIN x1`;
      this.elChainFill.style.width = '0%';
    }

    // Crimson screen-edge damage vignette pulse on hull hit
    if (this.elDamageVignette) {
      this.elDamageVignette.style.opacity = String(clamp(world.damageVignette || 0, 0, 1));
    }

    // Center Banner
    if (world.bannerTimer > 0) {
      this.elBanner.classList.remove('hidden');
      this.elBanner.style.opacity = String(clamp(world.bannerTimer * 1.4, 0, 1));
      this.elBannerTitle.textContent = world.bannerText;
      this.elBannerSub.textContent = world.bannerSub;
    } else {
      this.elBanner.classList.add('hidden');
    }
  }

  showResults(world, isGameOver) {
    const stageNum = world.stageNum || 1;
    const hasNextStage = !isGameOver && stageNum < 3;
    this.elResultsCard.classList.toggle('gameover', isGameOver);
    this.elResultsHeader.textContent = isGameOver
      ? 'MECH DESTROYED // SORTIE FAILED'
      : stageNum === 3
        ? 'ALL STAGES CLEAR // REACTOR CITADEL LIBERATED!'
        : stageNum === 2
          ? 'STAGE 2 CLEAR // SKY FOUNDRY CONQUERED!'
          : 'STAGE 1 CLEAR // SCRAPYARD EXPRESS';

    const elNextBtn = document.getElementById('btn-results-next');
    const elRestartBtn = document.getElementById('btn-results-restart');
    const elFooter = document.getElementById('results-footer');
    if (elNextBtn) {
      elNextBtn.classList.toggle('hidden', !hasNextStage);
      if (stageNum === 1) {
        elNextBtn.textContent = '▶ STAGE 2: SKY FOUNDRY [ENTER]';
      } else if (stageNum === 2) {
        elNextBtn.textContent = '▶ STAGE 3: REACTOR CITADEL [ENTER]';
      }
    }
    if (elRestartBtn) elRestartBtn.classList.toggle('primary', !hasNextStage);
    if (elFooter) {
      elFooter.innerHTML =
        stageNum === 1 && hasNextStage
          ? 'PRESS [ENTER] FOR STAGE 2: SKY FOUNDRY · [R] RETRY STAGE 1<span>PRESS [L] TO CHANGE MECH</span>'
          : stageNum === 2 && hasNextStage
            ? 'PRESS [ENTER] FOR STAGE 3: REACTOR CITADEL · [R] RETRY STAGE 2<span>PRESS [L] TO CHANGE MECH</span>'
            : 'PRESS [R] OR [ENTER] FOR INSTANT RESTART<span>PRESS [L] TO CHANGE MECH</span>';
    }

    const stats = [
      ['TOTAL SCORE', world.score.toLocaleString('en-US')],
      ['TIME', formatTime(world.clearTime || world.stageTime)],
      ['HITS TAKEN', `${world.hitsTaken}`],
      ['MAX KILL CHAIN', `x${world.maxChain}`],
      ['BULLETS GRAZED', `${world.grazeCount}`],
      ['PART BREAKS', `${world.partBreaks}`],
    ];

    this.elResultsStats.innerHTML = stats
      .map(([k, v]) => `<div class="stat-row"><span>${k}</span><span>${v}</span></div>`)
      .join('');

    const rank = isGameOver ? { grade: 'F', color: '#ff2a85' } : calculateRank(world);
    const isNewRecord = saveHighScore({
      score: world.score,
      rank: rank.grade,
      mechCode: world.player?.mech?.code || 'MK-IV',
      cleared: !isGameOver,
      time: Math.round(world.clearTime || world.stageTime),
    });
    this.renderHighScores();

    this.elResultsRankBox.style.borderColor = rank.color;
    this.elResultsRankLetter.textContent = rank.grade;
    this.elResultsRankLetter.style.color = rank.color;
    if (this.elResultsNewRecord) {
      this.elResultsNewRecord.classList.toggle('hidden', !isNewRecord);
    }
  }
}
