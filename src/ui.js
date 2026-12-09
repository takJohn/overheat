import { LOADOUT_OPTIONS, clamp } from './entities.js';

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
    this.elLoadout = document.getElementById('screen-loadout');
    this.elHud = document.getElementById('hud-overlay');
    this.elResults = document.getElementById('screen-results');

    // Loadout elements
    this.elLoadoutTimer = document.getElementById('loadout-timer');
    this.elLoadoutSlots = document.getElementById('loadout-slots');
    this.previewCanvas = document.getElementById('loadout-preview-canvas');
    this.previewCtx = this.previewCanvas.getContext('2d');
    this.previewCtx.imageSmoothingEnabled = false;

    // HUD elements
    this.elHeatBox = document.getElementById('hud-heat-box');
    this.elHeatStatus = document.getElementById('hud-heat-status');
    this.elHeatPct = document.getElementById('hud-heat-pct');
    this.elHeatFill = document.getElementById('hud-heat-fill');
    this.elShoulderName = document.getElementById('hud-shoulder-name');
    this.elShoulderState = document.getElementById('hud-shoulder-state');
    this.elShoulderFill = document.getElementById('hud-shoulder-fill');
    this.elBoostState = document.getElementById('hud-boost-state');
    this.elBoostFill = document.getElementById('hud-boost-fill');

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

    // Results elements
    this.elResultsCard = document.getElementById('results-card');
    this.elResultsHeader = document.getElementById('results-header');
    this.elResultsStats = document.getElementById('results-stats');
    this.elResultsRankBox = document.getElementById('results-rank-box');
    this.elResultsRankLetter = document.getElementById('results-rank-letter');

    this.lastLoadoutSig = '';
    this.lastScreen = '';
  }

  setScreen(state) {
    if (this.lastScreen === state) return;
    this.lastScreen = state;
    this.elTitle.classList.toggle('hidden', state !== 'TITLE');
    this.elLoadout.classList.toggle('hidden', state !== 'LOADOUT');
    this.elHud.classList.toggle('hidden', state !== 'PLAYING');
    this.elResults.classList.toggle('hidden', state !== 'RESULTS' && state !== 'GAMEOVER');
  }

  updateLoadout(loadoutState, sprites, time) {
    const rem = Math.max(0, loadoutState.timer);
    this.elLoadoutTimer.textContent = `DEPLOY: ${rem.toFixed(1)}s`;
    this.elLoadoutTimer.classList.toggle('urgent', rem < 3.0);

    const sig = `${loadoutState.row}-${loadoutState.indices.mainGun}-${loadoutState.indices.shoulder}-${loadoutState.indices.booster}`;
    if (sig !== this.lastLoadoutSig) {
      this.lastLoadoutSig = sig;
      const categories = [
        { key: 'mainGun', label: '1. MAIN GUN', list: LOADOUT_OPTIONS.mainGun },
        { key: 'shoulder', label: '2. SHOULDER RIG', list: LOADOUT_OPTIONS.shoulder },
        { key: 'booster', label: '3. REACTOR CORE', list: LOADOUT_OPTIONS.booster },
      ];
      this.elLoadoutSlots.innerHTML = categories
        .map((cat, r) => {
          const idx = loadoutState.indices[cat.key];
          const cur = cat.list[idx];
          const pills = cat.list
            .map(
              (item, i) =>
                `<span class="opt-pill ${i === idx ? 'selected' : ''}">${item.name}</span>`
            )
            .join('');
          return `
            <div class="glass-panel slot-card ${loadoutState.row === r ? 'active' : ''}">
              <div class="slot-label">${cat.label}</div>
              <div class="pill-row">${pills}</div>
              <div class="slot-desc">${cur.desc}</div>
            </div>`;
        })
        .join('');
    }

    // Animated Retina (340x340) Metal Slug Mech preview — EVERY sprite drawn at exact 1:1 native pixels!
    const ctx = this.previewCtx;
    ctx.clearRect(0, 0, 340, 340);
    ctx.imageSmoothingEnabled = false;
    if (sprites && sprites.playerMechHiRes) {
      const mainGun = LOADOUT_OPTIONS.mainGun[loadoutState.indices.mainGun].id;
      const shoulder = LOADOUT_OPTIONS.shoulder[loadoutState.indices.shoulder].id;
      const booster = LOADOUT_OPTIONS.booster[loadoutState.indices.booster].id;

      const bob = Math.round(Math.sin(time * 5) * 6);
      const img = sprites.playerMechHiRes;
      const mw = img.width;
      const mh = img.height;
      const cx = 170;
      const cy = 196 + bob;

      // 1. Booster Aura Glow
      const grad = ctx.createRadialGradient(cx, cy, 20, cx, cy, 145);
      grad.addColorStop(0, booster === 'cryo' ? 'rgba(0, 229, 255, 0.34)' : 'rgba(255, 130, 30, 0.34)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 340, 340);

      // 2. Animated Booster Thruster Plume behind rear nozzles
      const flicker = 0.8 + 0.3 * Math.sin(time * 38);
      const jetLen = (booster === 'fury' ? 68 : 42) * flicker;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = booster === 'cryo' ? '#00f5ff' : '#ff6a1a';
      ctx.beginPath();
      ctx.moveTo(cx - 92, cy - 44);
      ctx.lineTo(cx - 92 - jetLen, cy - 20);
      ctx.lineTo(cx - 92, cy + 4);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(cx - 92, cy - 32);
      ctx.lineTo(cx - 92 - jetLen * 0.55, cy - 20);
      ctx.lineTo(cx - 92, cy - 8);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // 3. Mounted Shoulder Rig (exact 1:1 native pixel draw — zero scaling!)
      const shoulderSpr =
        shoulder === 'missiles' ? sprites.shoulderMissilesHiRes : sprites.shoulderRailgunHiRes;
      if (shoulderSpr) {
        const sx = shoulder === 'missiles' ? cx - 68 : cx - 58;
        const sy = shoulder === 'missiles' ? cy - 152 : cy - 134;
        ctx.drawImage(shoulderSpr, Math.round(sx), Math.round(sy));
      }

      // 4. Main Mech Body (exact 1:1 native pixel draw across all 3 Main Guns!)
      const partsHi = sprites.playerPartsHiRes;
      if (partsHi && mainGun !== 'gatling') {
        const left = Math.round(cx - mw / 2);
        const top = Math.round(cy - mh / 2);
        ctx.drawImage(partsHi.backLeg, Math.round(left + mw * 0.08), Math.round(top + mh * 0.56));
        ctx.drawImage(partsHi.frontLeg, Math.round(left + mw * 0.42), Math.round(top + mh * 0.56));
        ctx.drawImage(partsHi.torso, left, top);
        const gunSpr = mainGun === 'scattergun' ? sprites.weaponScattergunHiRes : sprites.weaponPlasmaHiRes;
        if (gunSpr) {
          ctx.drawImage(gunSpr, Math.round(cx + 4), Math.round(cy - 28));
        }
      } else {
        ctx.drawImage(img, Math.round(cx - mw / 2), Math.round(cy - mh / 2));
      }
    }
  }

  updateHud(world, stage) {
    const p = world.player;
    const red = p.isRedZone();
    const lock = p.lockoutTimer > 0;

    // Heat Gauge
    this.elHeatBox.classList.toggle('red-zone', red);
    this.elHeatBox.classList.toggle('lockout', lock);
    this.elHeatFill.classList.toggle('red-zone', red);
    this.elHeatFill.classList.toggle('lockout', lock);

    if (lock) {
      this.elHeatStatus.textContent = `❄ VENT LOCKOUT ${p.lockoutTimer.toFixed(1)}s`;
      this.elHeatStatus.style.color = '#00f5ff';
    } else if (p.isOverheatReady()) {
      this.elHeatStatus.textContent = '⚡ OVERHEAT READY [SPACE/SHF]';
      this.elHeatStatus.style.color = '#ffffff';
    } else if (red) {
      this.elHeatStatus.textContent = '🔥 RED ZONE · 2X SCORE';
      this.elHeatStatus.style.color = '#fff2a6';
    } else if (p.isVenting) {
      this.elHeatStatus.textContent = '❄ MANUAL VENTING...';
      this.elHeatStatus.style.color = '#00e5ff';
    } else {
      this.elHeatStatus.textContent = 'REACTOR HEAT';
      this.elHeatStatus.style.color = '#eef3ff';
    }

    this.elHeatPct.textContent = `${Math.round(p.heat)}%`;
    this.elHeatFill.style.width = `${clamp(p.heat, 0, 100)}%`;

    // Shoulder & Overheat Ready mini bars
    this.elShoulderName.textContent = p.loadout.shoulder === 'missiles' ? 'MISSILES [X]' : 'RAILGUN [X]';
    const sRatio = 1 - clamp(p.shoulderCd / p.shoulderMaxCd, 0, 1);
    this.elShoulderFill.style.width = `${Math.round(sRatio * 100)}%`;
    this.elShoulderState.textContent = p.shoulderCd <= 0 && !lock ? 'RDY' : `${Math.max(0, p.shoulderCd).toFixed(1)}s`;

    const ohPct = Math.round(clamp(p.heat, 0, 100));
    this.elBoostFill.style.width = `${ohPct}%`;
    this.elBoostFill.style.background = p.isOverheatReady() ? '#fff099' : lock ? '#00e5ff' : '#ff6a1a';
    this.elBoostState.textContent = p.isOverheatReady() ? 'FIRE!' : lock ? 'COOL' : `${ohPct}%`;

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
          : world.activeBoss.phase === 1
            ? 'PHASE 1 · SHEAR OFF WEAPON MOUNTS'
            : 'PHASE 2 · DESTROY EXPOSED REACTOR CORE';
    } else {
      this.elCenterBox.classList.remove('boss-mode');
      this.elProgressFill.classList.remove('boss-hp');
      this.elSectorName.textContent = stage.sectionName;
      this.elStageTime.textContent = formatTime(world.stageTime);
      const pct = clamp((world.stageTime / 165) * 100, 0, 100);
      this.elProgressFill.style.width = `${pct.toFixed(1)}%`;
      this.elSectorSub.textContent = 'STAGE 1 · SCRAPYARD EXPRESS';
    }

    // Score, Armor & Chain
    this.elScore.textContent = world.score.toLocaleString('en-US');

    let pipsHtml = '';
    for (let i = 0; i < p.maxHp; i++) {
      const cls = i < p.hp ? (p.hp <= 1 ? 'armor-pip critical' : 'armor-pip active') : 'armor-pip';
      pipsHtml += `<div class="${cls}"></div>`;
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
    this.elResultsCard.classList.toggle('gameover', isGameOver);
    this.elResultsHeader.textContent = isGameOver
      ? 'MECH DESTROYED // SORTIE FAILED'
      : 'STAGE 1 CLEAR // SCRAPYARD EXPRESS';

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

    if (isGameOver) {
      this.elResultsRankBox.style.borderColor = '#ff2a85';
      this.elResultsRankLetter.textContent = 'F';
      this.elResultsRankLetter.style.color = '#ff2a85';
    } else {
      const rank = calculateRank(world);
      this.elResultsRankBox.style.borderColor = rank.color;
      this.elResultsRankLetter.textContent = rank.grade;
      this.elResultsRankLetter.style.color = rank.color;
    }
  }
}
