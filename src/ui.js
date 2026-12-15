import { TitleFire } from './titleFire.js';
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

// Native 5×7 lettering for the cockpit. Each row is a 5-bit mask, left to right.
// Cache complete strips at their final sizes so no text is resampled in play.
const TYPE = {
  '#': [10,10,31,10,31,10,10], '@': [14,17,23,21,23,16,14],
  A: [14,17,17,31,17,17,17], B: [30,17,17,30,17,17,30], C: [15,16,16,16,16,16,15],
  D: [30,17,17,17,17,17,30], E: [31,16,16,30,16,16,31], F: [31,16,16,30,16,16,16],
  G: [15,16,16,23,17,17,15], H: [17,17,17,31,17,17,17], I: [14,4,4,4,4,4,14],
  J: [7,2,2,2,2,18,12], K: [17,18,20,24,20,18,17], L: [16,16,16,16,16,16,31],
  M: [17,27,21,21,17,17,17], N: [17,25,25,21,19,19,17], O: [14,17,17,17,17,17,14],
  P: [30,17,17,30,16,16,16], Q: [14,17,17,17,21,18,13], R: [30,17,17,30,20,18,17],
  S: [15,16,16,14,1,1,30], T: [31,4,4,4,4,4,4], U: [17,17,17,17,17,17,14],
  V: [17,17,17,17,17,10,4], W: [17,17,17,21,21,21,10], X: [17,17,10,4,10,17,17],
  Y: [17,17,10,4,4,4,4], Z: [31,1,2,4,8,16,31],
  0: [14,17,17,17,17,17,14], 1: [4,12,4,4,4,4,14], 2: [30,1,1,14,16,16,31],
  3: [30,1,1,14,1,1,30], 4: [2,6,10,18,31,2,2], 5: [31,16,16,30,1,1,30],
  6: [14,16,16,30,17,17,14], 7: [31,1,2,4,8,8,8], 8: [14,17,17,14,17,17,14],
  9: [14,17,17,15,1,1,14], '%': [25,25,2,4,8,19,19], '!': [4,4,4,4,4,0,4],
  ':': [0,4,4,0,4,4,0], '/': [1,1,2,4,8,16,16], '-': [0,0,0,31,0,0,0],
  '.': [0,0,0,0,0,4,4], '+': [0,4,4,31,4,4,0], '&': [12,18,20,8,21,18,13],
};

const INK = '#060912';
const WHITE = '#fffaf0';
const ICE = '#76f6ff';
const GOLD = '#ffd34c';
const ALARM = '#ff7058';
const SLATE = '#abc4d5';
const glyphCache = new Map();

export function letters(ctx, label, x, y, color = WHITE, size = 1, align = 'left') {
  const step = size * 6 + (size === 1 ? 1 : 0);
  const width = step * label.length - 1;
  if (align === 'center') x -= Math.floor(width / 2);
  if (align === 'right') x -= width;

  const key = color + size;
  let atlas = glyphCache.get(key);
  const stride = step + 5;
  const height = size * 7 + 5;
  if (!atlas) {
    atlas = document.createElement('canvas');
    atlas.width = stride * 64;
    atlas.height = height;
    const g = atlas.getContext('2d');
    for (const [char, rows] of Object.entries(TYPE)) {
      const start = (char.charCodeAt(0) - 32) * stride + 2;
      for (const outline of [true, false]) {
        const pad = outline ? 1 : 0;
        for (let row = 0; row < 7; row++) {
          g.fillStyle = outline ? INK : color;
          for (let col = 0; col < 5; col++) {
            if (!(rows[row] & (16 >> col))) continue;
            g.fillRect(start + col * size - pad, 2 + row * size - pad,
              size + 2 * pad + (size > 1 ? 1 : 0), size + 3 * pad);
          }
        }
      }
    }
    glyphCache.set(key, atlas);
  }
  for (let i = 0; i < label.length; i++) {
    const idx = label.charCodeAt(i) - 32;
    if (idx > 0 && idx < 64) {
      ctx.drawImage(atlas, idx * stride, 0, stride, height, x + step * i - 2, y - 2, stride, height);
    }
  }
}

function slat(ctx, x, y, w, h, slope, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x + slope, y);
  ctx.lineTo(x + w + slope, y);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x, y + h);
  ctx.closePath();
  ctx.fill();
}

function trim(ctx, x, y, w, h, filled, color, dim = '#293847') {
  slat(ctx, x - 2, y - 2, w + 4, h + 4, 4, INK);
  slat(ctx, x, y, w, h, 4, dim);
  const length = Math.round(w * clamp(filled, 0, 1));
  if (!length) return;
  slat(ctx, x, y, length, h, 4, color);
  slat(ctx, x + 3, y, length, 2, 1, '#ffffff9c');
  slat(ctx, x, y + h - 2, length, 2, 1, '#15051d69');
}

function bossObjective(boss) {
  if (boss.dyingTimer > 0) return 'TARGET DOWN';
  const phase1 = boss.phase === 1;
  if (boss.name.includes('KILN')) return 'TARGET THE REAR FUEL TANK';
  if (boss.name.includes('TITAN')) return 'DODGE THE SWEEPING BEAM';
  if (boss.name.includes('KRAKEN')) return 'WEAVE BETWEEN THE TENTACLES';
  if (boss.name.includes('VALKYRIE')) return 'BEAT ACE TO DROP SHIELD';
  if (boss.name.includes('HYDRA')) return phase1 ? 'DESTROY THE CORE' : 'DODGE THE REACTOR BEAM';
  if (boss.name.includes('DREADNOUGHT')) {
    if (!phase1) return 'DESTROY THE EXPOSED BOW CORE';
    if (!boss.upperAlive) return 'BREAK THE LOWER TURBINE';
    if (!boss.lowerAlive) return 'BREAK THE UPPER TURBINE';
    return 'BREAK BOTH WING TURBINES';
  }
  if (!phase1) return 'DESTROY THE EXPOSED CORE';
  if (!boss.gatlingAlive) return 'BREAK THE MISSILE POD';
  if (!boss.missileAlive) return 'BREAK THE GATLING MOUNT';
  return 'BREAK BOTH WEAPON MOUNTS';
}

function drawBanner(ctx, world, compact) {
  const intro = world.bannerText.match(/^STAGE (\d+): (.+)/);
  const sector = world.bannerText.match(/^SECTOR (\d+) \/\/ (.+)/);
  const warning = world.bannerText.startsWith('WARNING');
  const accent = warning ? ALARM : GOLD;
  const title = intro?.[2] || sector?.[2] || world.bannerText.replace(/^WARNING \/\/ /, '');
  const caption = intro ? 'STAGE 0' + intro[1] : sector ? 'SECTOR 0' + sector[1] : warning ? 'WARNING' : '';
  const subtitle = world.bannerSub.replaceAll('—', '-').replaceAll('·', '-')
    .replace(/^STAGE [12]\/2[: /]+/, '');
  // Use the deck area for events after deployment to keep moving targets visible.
  const y = intro ? 95 : compact ? 438 : 461;
  const scale = title.length > 24 ? 2 : 3;
  const w = Math.max(300, title.length * 6 * scale + 54, subtitle.length * (compact ? 12 : 7) + 44);
  ctx.save();
  ctx.globalAlpha = clamp(world.bannerTimer * 2.2, 0, 1);
  const shade = ctx.createLinearGradient(480 - w * 0.75, 0, 480 + w * 0.75, 0);
  shade.addColorStop(0, '#05091400');
  shade.addColorStop(0.23, '#050914bb');
  shade.addColorStop(0.5, '#050914e6');
  shade.addColorStop(0.77, '#050914bb');
  shade.addColorStop(1, '#05091400');
  ctx.fillStyle = shade;
  ctx.fillRect(480 - w * 0.75, y - 11, w * 1.5, 71);
  if (caption) {
    letters(ctx, caption, 480, y - 1, accent, 2, 'center');
    const edge = caption.length * 6 + 10;
    for (let i = 0; i < 4; i++) {
      slat(ctx, 480 - edge - 8 - i * 10, y, 6, 11, 4, accent);
      slat(ctx, 480 + edge + i * 10, y, 6, 11, 4, accent);
    }
  }
  letters(ctx, title, 480, y + (caption ? 19 : 7), WHITE, scale, 'center');
  letters(ctx, subtitle, 480, y + (caption ? 47 : 37), caption ? SLATE : accent, compact ? 2 : 1, 'center');
  ctx.restore();
}

// Mid-boss fights can run long. Use the director's actual restart time as
// soon as it is known so the progress bar still tracks the final approach.
const ROUTES = {
  1: { sector: 45, midBoss: 90, restart: 'bridgeStart', earliest: 118.5, approach: 31.5 },
  2: { sector: 40, midBoss: 76, restart: 'stormStart', earliest: 108, approach: 28 },
  3: { sector: 38, midBoss: 72, restart: 'innerStart', earliest: 102, approach: 26 },
};

// The HUD is a transparent, unshaken layer in the same 960×540 space as the art.
export function drawHud(ctx, world, stage, touch = false, compact = touch) {
  // Never downsample one-pixel strokes into a smaller viewport.
  const labelSize = compact ? 2 : 1;
  const gaugeX = compact ? 86 : 62;
  const valueX = gaugeX + 154;
  const p = world.player;
  const ready = p.isOverheatReady();
  const red = p.isRedZone();
  const lock = p.lockoutTimer > 0;
  const active = p.overdriveTimer > 0 || p.megaBeamTimer > 0;
  const heat = clamp(p.heat, 0, 100);
  const pulse = Math.sin(world.stageTime * 7) > 0;
  const danger = p.hp <= 1;
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  const shade = ctx.createLinearGradient(0, 0, 0, 73);
  shade.addColorStop(0, '#040913cf');
  shade.addColorStop(0.5, '#04091362');
  shade.addColorStop(1, '#04091300');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, 960, 73);

  // Paired hull and heat gauges. Empty armor cells remain visible after a hit.
  letters(ctx, 'ARMOR', 17, compact ? 12 : 16, danger ? ALARM : ICE, labelSize);
  const cell = Math.floor(144 / p.maxHp);
  for (let i = 0; i < p.maxHp; i++) {
    trim(ctx, gaugeX + cell * i, 14, cell - 4, 11, i < p.hp ? 1 : 0,
      danger ? (pulse ? WHITE : ALARM) : p.hitFlashTimer > 0 ? WHITE : '#30dcfa');
  }
  letters(ctx, p.hp + '/' + p.maxHp, valueX, 11, danger ? ALARM : ICE, 2);
  const heatColor = lock || p.overdriveTimer > 0 ? ICE : red && !ready ? ALARM : GOLD;
  letters(ctx, 'HEAT', 17, compact ? 32 : 36, heatColor, labelSize);
  const lit = ready ? (pulse ? WHITE : '#ffe567') : heatColor;
  trim(ctx, gaugeX, 33, 140, 13, heat / 100, lit);
  if (!lock && !active && !ready && !red) slat(ctx, gaugeX + 112, 33, 28, 13, 4, '#8a3133');
  for (let i = 1; i < 20; i++) {
    slat(ctx, gaugeX + i * 7, 33, 1, 13, 4, i === 16 ? WHITE : '#06091280');
  }
  letters(ctx, Math.floor(heat) + '%', valueX, 32, ready ? WHITE : heatColor, 2);
  if (ready || active || lock || red) {
    const trigger = world.usingPad ? 'LB' : 'SPACE';
    const prompt = touch ? 'TAP OVERHEAT' : trigger + ' / ' + (compact ? 'OVERHEAT' : p.mech.specialName);
    const status = active ? p.mech.specialName + ' ' + Math.max(p.overdriveTimer, p.megaBeamTimer).toFixed(1) + 'S'
      : lock ? 'VENTING ' + p.lockoutTimer.toFixed(1) + 'S'
        : ready ? prompt : 'RED ZONE / 2X SCORE';
    const height = compact ? 22 : 15;
    slat(ctx, 15, 51, 13 + status.length * (compact ? 12 : 7), height, 5, '#060912d9');
    slat(ctx, 12, 51, 4, height, 5, lit);
    letters(ctx, status, 24, 55, lit, labelSize);
  }

  const boss = world.activeBoss;
  if (boss && !boss.dead) {
    const ratio = clamp(boss.getHudHealthRatio(), 0, 1);
    const name = boss.name.replace(/^.*?: /, '').replace(' (ACE)', '');
    letters(ctx, name, 333, 11, WHITE, 2);
    letters(ctx, Math.ceil(ratio * 100) + '%', 627, 11, ALARM, 2, 'right');
    trim(ctx, 332, 31, 292, 9, ratio, '#ff4c59', '#422132');
    for (let i = 1; i < 10; i++) slat(ctx, 332 + Math.round(29.2 * i), 31, 2, 9, 4, INK);
    const objective = bossObjective(boss);
    const width = objective.length * (compact ? 12 : 7) + 20;
    slat(ctx, 478 - Math.floor(width / 2), 43, width, compact ? 22 : 15, 5, '#060912d9');
    letters(ctx, objective, 480, 47, GOLD, labelSize, 'center');
  } else {
    const id = world.stageNum || 1;
    const route = ROUTES[id];
    const restart = stage[route.restart] || route.earliest;
    const dur = restart + route.approach;
    const y = compact ? 9 : 14;
    letters(ctx, (compact ? 'S0' : 'STAGE 0') + id, compact ? 314 : 348, y, GOLD, labelSize);
    letters(ctx, stage.sectionName, compact ? 469 : 490, y, WHITE, labelSize, 'center');
    letters(ctx, formatTime(world.stageTime), compact ? 646 : 612, y, SLATE, labelSize, 'right');
    trim(ctx, 348, 28, 260, 5, world.stageTime / dur, ICE);
    for (const gate of [route.sector, route.midBoss, restart]) {
      const x = 348 + Math.round(260 * gate / dur);
      slat(ctx, x - 1, 26, 5, 9, 3, INK);
      slat(ctx, x, 27, 3, 7, 3, world.stageTime >= gate ? WHITE : SLATE);
    }
  }

  // Tabular score with muted leading zeroes and a chain countdown on kills.
  const score = String(world.score);
  const padding = '0'.repeat(Math.max(0, 8 - score.length));
  letters(ctx, 'SCORE', 783, compact ? 15 : 18, GOLD, labelSize, 'right');
  letters(ctx, padding, 943 - score.length * 18, 11, '#6b849a', 3, 'right');
  letters(ctx, score, 943, 11, WHITE, 3, 'right');
  // The red zone doubles the current chain, including at full charge.
  const chaining = world.chainTimer > 0 && world.chain > 1;
  if (chaining || red) {
    const chainColor = red ? ALARM : GOLD;
    const label = red ? (chaining ? (compact ? 'CHAIN+HEAT' : 'CHAIN + HEAT') : 'HEAT') : 'CHAIN';
    if (chaining) trim(ctx, compact ? 697 : 730, 43, 65, 7, world.chainTimer / 2, chainColor);
    letters(ctx, label, 896, compact ? 39 : 43, WHITE, labelSize, 'right');
    letters(ctx, 'X' + world.chain * (red ? 2 : 1), 943, 39, chainColor, 2, 'right');
  }

  // Equipment sits below the playable deck line, out of the flight path.
  const cooldown = Math.max(0, p.shoulderCd, p.lockoutTimer, p.megaBeamTimer);
  const gun = p.mech.shoulder === 'missiles' ? 'MISSILES' : p.mech.shoulder === 'grenade' ? 'MORTAR' : 'RAILGUN';
  const available = cooldown <= 0;
  const rigColor = available ? GOLD : SLATE;
  const width = compact ? (touch ? 254 : 310) : 222;
  const top = compact ? 497 : 500;
  slat(ctx, 10, top, width, 530 - top, 9, '#050913dd');
  slat(ctx, 9, top, 4, 530 - top, 9, rigColor);
  letters(ctx, 'LV' + p.weaponLevel, 25, 508, p.weaponLevel > 1 ? GOLD : WHITE, 2);
  letters(ctx, (touch ? '' : world.usingPad ? 'RB / ' : 'X / ') + gun, 74, top + 5, WHITE, labelSize);
  letters(ctx, available ? 'READY' : (Math.ceil(cooldown * 10) / 10).toFixed(1) + 'S', width, top + 5, rigColor, labelSize, 'right');
  trim(ctx, 72, 519, width - 76, 5, 1 - cooldown / p.shoulderMaxCd, rigColor);

  if (world.bannerTimer > 0) drawBanner(ctx, world, compact);
  ctx.restore();
}

export class UiController {
  constructor() {
    this.elTitle = document.getElementById('screen-title');
    this.elDeploy = document.getElementById('btn-deploy');
    this.elTitleLogoCanvas = document.getElementById('title-logo-canvas');
    this.titleLogoCtx = this.elTitleLogoCanvas ? this.elTitleLogoCanvas.getContext('2d') : null;
    this.titleFire = null;
    this.elLoadout = document.getElementById('screen-loadout');
    this.elHud = document.getElementById('hud-overlay');
    this.elPause = document.getElementById('screen-pause');
    this.elPauseMeta = document.getElementById('pause-meta');
    this.elMusicState = document.getElementById('music-state');
    this.elCrtState = document.getElementById('crt-state');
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
    this.elMechDescription = document.getElementById('mech-description');
    this.stageButtons = Array.from(document.querySelectorAll('.stage-pill'));
    this.elLoadoutSlots = document.getElementById('loadout-slots');
    this.mechPreviewCanvases = [];

    this.hudCtx = document.getElementById('hud-canvas').getContext('2d');
    this.compactHud = window.matchMedia?.('(max-width: 959px), (max-height: 539px)');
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
    this.titleFire ??= new TitleFire(sprites.titleLogo);
    this.titleFire.draw(this.titleLogoCtx, time);
  }

  renderHighScores() {
    const list = document.getElementById('title-highscores-list');
    const scores = loadHighScores();
    list.parentElement.classList.toggle('hidden', scores.length === 0);
    list.replaceChildren();
    for (const [index, score] of scores.entries()) {
      const entry = document.createElement('span');
      entry.className = 'hs-entry';
      const rank = document.createElement('b');
      rank.textContent = String(index + 1).padStart(2, '0');
      entry.append(rank, ' ' + score.mechCode + '  ' + Number(score.score).toLocaleString('en-US') + '  ' + score.rank);
      list.append(entry);
    }
  }

  applyCrtSetting() {
    if (this.elCrtScanlines) {
      this.elCrtScanlines.classList.toggle('hidden', !this.crtEnabled);
    }
    this.elCrtState.textContent = this.crtEnabled ? 'ON' : 'OFF';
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
    this.elMusicState.textContent = isMusicOn ? 'ON' : 'OFF';
    this.applyCrtSetting();
  }

  setScreen(state) {
    if (this.lastScreen === state) return;
    this.lastScreen = state;
    if (state === 'TITLE') this.renderHighScores();
    else this.titleFire = null;
    if (state !== 'PLAYING' && state !== 'PAUSED') this.elDamageVignette.style.opacity = '0';
    this.elTitle.classList.toggle('hidden', state !== 'TITLE');
    this.elLoadout.classList.toggle('hidden', state !== 'LOADOUT');
    this.elHud.classList.toggle('hidden', state !== 'PLAYING' && state !== 'PAUSED');
    if (this.elPause) this.elPause.classList.toggle('hidden', state !== 'PAUSED');
    this.elResults.classList.toggle('hidden', state !== 'RESULTS' && state !== 'GAMEOVER');
  }

  initLoadoutCards(sprites) {
    if (this.mechCardsReady) return;
    this.mechCardsReady = true;

    const stat = (label, value) => `
      <span class="mech-stat">
        ${label}
        <span class="stat-pips" aria-label="${value} of 5">
          ${Array.from({ length: 5 }, (_, i) => `<span class="stat-pip${i < value ? ' on' : ''}"></span>`).join('')}
        </span>
      </span>`;

    this.elLoadoutSlots.innerHTML = MECH_ROSTER.map((m, i) => `
      <button class="mech-card" data-mech-idx="${i}" style="--accent:${m.accent}">
        <span class="mech-selected-pill">SELECTED</span>
        <span class="mech-code">${m.code}</span>
        <span class="mech-name">${m.name}</span>
        <span class="mech-role">${m.role.replace(' // ', ' · ')}</span>
        <canvas class="mech-preview-canvas" data-mech-canvas="${i}" width="340" height="320"></canvas>
        <span class="mech-stats-row">
          ${stat('ARMOR ' + m.maxHp, m.stats.armor)}
          ${stat('SPEED', m.stats.speed)}
          ${stat('ATTACK', m.stats.attack)}
        </span>
        <span class="mech-kit-line">${m.mainGunName} + ${m.shoulderName}</span>
        <span class="mech-special-line">${m.specialName}</span>
      </button>`).join('');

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
    if (!this.mechCardsReady) this.initLoadoutCards(null);

    if (this.elDeploy.textContent !== 'DEPLOY') this.elDeploy.textContent = 'DEPLOY';
    const activeIdx = loadoutState.mechIndex || 0;
    const stage = loadoutState.stageNum || 1;
    const sig = `${activeIdx}-${stage}`;
    if (sig !== this.lastLoadoutSig) {
      this.lastLoadoutSig = sig;
      this.mechCardEls.forEach((card, i) => {
        card.classList.toggle('active', i === activeIdx);
        card.setAttribute('aria-pressed', String(i === activeIdx));
      });
      this.stageButtons.forEach((button, i) => button.setAttribute('aria-pressed', String(i + 1 === stage)));
      const descriptions = {
        nova: 'Blast nearby enemies and erase bullets.',
        overdrive: 'Clear bullets and fire triple plasma for 4.5s.',
        megaBeam: 'Sweep away bullets with a 1.3s plasma beam.',
      };
      this.elMechDescription.textContent = descriptions[MECH_ROSTER[activeIdx].specialId];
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
    const touch = document.body.classList.contains('is-touch');
    this.hudCtx.clearRect(0, 0, 960, 540);
    drawHud(this.hudCtx, world, stage, touch, !!this.compactHud?.matches);
    if (touch) {
      const p = world.player;
      const label = p.mech.shoulder === 'missiles' ? 'MISSILE' : p.mech.shoulder === 'grenade' ? 'MORTAR' : 'RAILGUN';
      if (this.elTouchShoulder.textContent !== label) this.elTouchShoulder.textContent = label;
      this.elTouchOverheat.classList.toggle('ready', p.isOverheatReady());
      this.elTouchShoulder.classList.toggle('cooling', p.shoulderCd > 0 || p.lockoutTimer > 0 || p.megaBeamTimer > 0);
    }
    this.elDamageVignette.style.opacity = String(clamp(world.damageVignette || 0, 0, 1));
  }

  showResults(world, isGameOver) {
    const stageNum = world.stageNum || 1;
    const hasNextStage = !isGameOver && stageNum < 3;
    this.elResultsCard.classList.toggle('gameover', isGameOver);
    this.elResultsHeader.textContent = isGameOver ? 'MECH DESTROYED' : hasNextStage ? 'STAGE CLEAR' : 'ALL STAGES CLEAR';
    const p = world.player;
    const boss = world.activeBoss;
    const touch = document.body.classList.contains('is-touch');
    const names = ['SCRAPYARD EXPRESS', 'SKY FOUNDRY', 'REACTOR CITADEL'];
    document.getElementById('result-stage').textContent =
      `STAGE 0${stageNum}  /  ${names[stageNum - 1]}  /  ${p.mech.name}`;
    const next = document.getElementById('btn-results-next');
    const retry = document.getElementById('btn-results-restart');
    next.classList.toggle('hidden', !hasNextStage);
    const hint = (key, pad) => touch ? '' : world.usingPad ? (pad ? ' [' + pad + ']' : '') : ' [' + key + ']';
    next.textContent = 'NEXT STAGE';
    retry.textContent = 'RETRY STAGE ' + stageNum + hint('R');
    document.getElementById('btn-results-mech').textContent = 'CHANGE MECH' + hint('L', 'BACK');

    let headline;
    const detail = document.createElement('span');
    if (hasNextStage) {
      const hp = Math.min(p.maxHp, p.hp + 1);
      headline = `${names[stageNum]}  /  ARMOR ${hp}/${p.maxHp}  /  WEAPON LV${p.weaponLevel}`;
      detail.textContent = 'YOUR SCORE CARRIES OVER. RETRY STARTS A FRESH RUN.';
    } else if (isGameOver && boss && !boss.dead && !(boss.dyingTimer > 0)) {
      headline = boss.name.replace(/^.*?: /, '') + '  /  ' + Math.ceil(boss.getHudHealthRatio() * 100) + '% LEFT';
      detail.textContent = bossObjective(boss);
    } else if (isGameOver) {
      const key = touch ? 'TAP OVERHEAT' : world.usingPad ? 'PRESS LB' : 'PRESS SPACE';
      headline = 'RETRY TIP  /  ' + p.mech.specialName;
      detail.textContent = key + ' AT 100% HEAT TO CLEAR INCOMING BULLETS.';
    } else {
      headline = 'MISSION COMPLETE';
      detail.textContent = 'RETRY STAGE 3 OR SELECT A NEW STAGE IN THE HANGAR.';
    }
    document.getElementById('results-footer').replaceChildren(headline, detail);

    const stats = [
      ['TOTAL SCORE', world.score.toLocaleString('en-US')],
      ['STAGE TIME', formatTime(world.clearTime || world.stageTime)],
      ['STAGE HITS', `${world.hitsTaken}`],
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

    this.elResultsRankBox.style.borderColor = rank.color;
    this.elResultsRankLetter.textContent = rank.grade;
    this.elResultsRankLetter.style.color = rank.color;
    if (this.elResultsNewRecord) {
      this.elResultsNewRecord.classList.toggle('hidden', !isNewRecord);
    }
  }
}
