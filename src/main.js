import { drawCredits, creditsDuration } from './credits.js';
import { createResultsMenu } from './resultsMenu.js';
import { readPad } from './gamepad.js';
import { loadSprites } from './sprites.js';
import { audio } from './audio.js';
import { GameWorld, WIDTH, HEIGHT, MECH_ROSTER } from './entities.js';
import { Stage1Director } from './stage1.js';
import { Stage2Director } from './stage2.js';
import { Stage3Director } from './stage3.js';
import { UiController } from './ui.js';

const stageFrame = document.getElementById('stage-frame');
const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d', { alpha: false });
ctx.imageSmoothingEnabled = false;

const ui = new UiController();

function resizeStage() {
  const vv = window.visualViewport;
  const vw = vv ? vv.width : window.innerWidth;
  const vh = vv ? vv.height : window.innerHeight;
  const scale = Math.min(vw / WIDTH, vh / HEIGHT);
  const cssW = Math.floor(WIDTH * scale);
  const cssH = Math.floor(HEIGHT * scale);
  stageFrame.style.width = `${cssW}px`;
  stageFrame.style.height = `${cssH}px`;
  // Scale HUD proportionally when stage-frame shrinks (e.g. 600x900 portrait or compact windows)
  const hudScale = Math.min(1, Math.max(0.55, cssW / 900));
  stageFrame.style.setProperty('--hud-scale', hudScale.toFixed(3));
}
window.addEventListener('resize', resizeStage);
window.addEventListener('orientationchange', () => {
  setTimeout(resizeStage, 120);
});
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', resizeStage);
}
resizeStage();

// Auto-detect touch devices (desktop stays 100% clean)
function enableTouchMode() {
  document.body.classList.add('is-touch');
}
if (window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0) {
  enableTouchMode();
}
window.addEventListener(
  'touchstart',
  () => {
    enableTouchMode();
    if (sprites) audio.init();
  },
  { passive: true }
);
window.addEventListener(
  'touchend',
  () => {
    if (sprites) audio.init();
  },
  { passive: true }
);
window.addEventListener(
  'click',
  () => {
    if (sprites) audio.init();
  },
  { passive: true }
);
window.addEventListener(
  'pointerup',
  () => {
    if (sprites) audio.init();
  },
  { passive: true }
);

let sprites = null;

// Keyboard and controller input
const keys = new Set();
const justPressed = new Set();

const PREVENT_DEFAULT_CODES = new Set([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Space',
]);

window.addEventListener('keydown', (e) => {
  setPadHints(false);
  // Avoid a second native click on a previously focused results button.
  const results = gameState === 'RESULTS' || gameState === 'GAMEOVER';
  if (PREVENT_DEFAULT_CODES.has(e.code) || (results && (e.code === 'Enter' || e.code === 'NumpadEnter'))) {
    e.preventDefault();
  }
  if (!sprites) return;
  audio.init();
  if (e.code === 'KeyM' && !keys.has(e.code)) {
    audio.toggleMusic();
    if (gameState === 'PAUSED' && world) {
      ui.updatePause(world, !audio.bgmMuted);
    }
  }
  if (!keys.has(e.code)) {
    justPressed.add(e.code);
  }
  keys.add(e.code);
});

window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
  if (sprites && audio.bgmNeedsPlay) audio.init();
});

let padKeys = new Set();
let padIndex = null;
let usingPad = false;
function setPadHints(active) {
  if (active === usingPad) return;
  usingPad = active;
  for (const key of document.querySelectorAll('[data-pad]')) {
    key.dataset.keyboard ??= key.textContent;
    key.textContent = active ? key.dataset.pad : key.dataset.keyboard;
  }
}
let waitForRelease = false;

function suspendInput() {
  keys.clear();
  justPressed.clear();
  padKeys.clear();
  waitForRelease = true;
  resetTouchInput();
  pauseRun();
}

window.addEventListener('blur', suspendInput);
window.addEventListener('focus', () => audio.recoverMusic());
document.addEventListener('visibilitychange', () => {
  if (document.hidden) suspendInput();
  else audio.recoverMusic();
});

function pollPad() {
  if (!navigator.getGamepads || document.hidden || !document.hasFocus()) return;
  let pads;
  try { pads = navigator.getGamepads(); } catch { return; }
  let pad = pads[padIndex];
  if (!pad && padIndex !== null) {
    padIndex = null;
    setPadHints(false);
    suspendInput();
    return;
  }
  if (!pad) {
    pad = Array.from(pads).find(p => p?.mapping === 'standard' && p.buttons.some(b => b.pressed));
    if (!pad) {
      waitForRelease = false;
      return;
    }
    padIndex = pad.index;
    audio.init();
  }
  const next = readPad(pad, padKeys);
  if (waitForRelease) {
    waitForRelease = next.size > 0;
    return;
  }
  for (const code of next) {
    if (!padKeys.has(code)) {
      setPadHints(true);
      justPressed.add(code);
    }
  }
  padKeys = next;
}

function wasPressed(...codes) {
  for (const c of codes) {
    if (justPressed.has(c)) return true;
  }
  return false;
}

function isDown(...codes) {
  for (const c of codes) {
    if (keys.has(c) || padKeys.has(c)) return true;
  }
  return false;
}

// Game State Machine: 'TITLE' | 'LOADOUT' | 'PLAYING' | 'PAUSED' | 'CREDITS' | 'RESULTS' | 'GAMEOVER'
let gameState = 'TITLE';
let uiTime = 0;
let resultsLockTimer = 0;
let creditsTime = 0;

function showClearMenu() {
  gameState = 'RESULTS';
  resultsLockTimer = .4;
  ui.setScreen('RESULTS');
  resultsMenu.reset();
}

canvas.addEventListener('click', () => {
  if (gameState === 'CREDITS' && creditsTime >= .6) showClearMenu();
});

const loadoutState = {
  mechIndex: 0,
  stageNum: 1,
};

let stage = new Stage1Director();
let world = null;

function syncStageSelectUi() {
  const b1 = document.getElementById('btn-stage-1');
  const b2 = document.getElementById('btn-stage-2');
  const b3 = document.getElementById('btn-stage-3');
  const deployBtn = document.getElementById('btn-deploy');
  if (b1) b1.classList.toggle('active', loadoutState.stageNum === 1);
  if (b2) b2.classList.toggle('active', loadoutState.stageNum === 2);
  if (b3) b3.classList.toggle('active', loadoutState.stageNum === 3);
  if (deployBtn) {
    deployBtn.textContent =
      loadoutState.stageNum === 3
        ? '▶ BREACH REACTOR CITADEL [ENTER / Z]'
        : loadoutState.stageNum === 2
          ? '▶ LAUNCH TO SKY FOUNDRY [ENTER / Z]'
          : '▶ DROP TO SCRAPYARD EXPRESS [ENTER / Z]';
  }
  // Warm the selected stage's BGM in browser cache while in the Hangar so deployment music starts instantly!
  audio.preloadBgm(loadoutState.stageNum === 3 ? 'stage3' : loadoutState.stageNum === 2 ? 'stage2' : 'stage');
}

function getSelectedMech() {
  return MECH_ROSTER[loadoutState.mechIndex] || MECH_ROSTER[0];
}

function enterLoadout() {
  if (!sprites) return;
  resetTouchInput();
  gameState = 'LOADOUT';
  ui.lastLoadoutSig = '';
  syncStageSelectUi();
  ui.setScreen('LOADOUT');
  audio.setPaused(false);
  audio.setMusicMode('loadout');
  audio.playConfirm();
}

function startRun(stageNum = loadoutState.stageNum, carryOver = null) {
  if (!sprites) return;
  resetTouchInput();
  loadoutState.stageNum = stageNum;
  stage = stageNum === 3 ? new Stage3Director() : stageNum === 2 ? new Stage2Director() : new Stage1Director();
  world = new GameWorld(sprites, getSelectedMech(), stageNum);
  if (carryOver) {
    world.score = carryOver.score;
    world.maxChain = carryOver.maxChain;
    world.grazeCount = carryOver.grazeCount;
    world.partBreaks = carryOver.partBreaks;
    world.player.weaponLevel = carryOver.weaponLevel;
    world.player.hp = Math.min(world.player.maxHp, carryOver.hp + 1);
  }
  gameState = 'PLAYING';
  ui.setScreen('PLAYING');
  audio.setPaused(false);
  audio.setMusicMode(stageNum === 3 ? 'stage3' : stageNum === 2 ? 'stage2' : 'stage');
  audio.playConfirm();
}

function advanceToNextStage() {
  const nextStage = Math.min(3, (world?.stageNum || 1) + 1);
  if (!world) return startRun(nextStage);
  startRun(nextStage, {
    score: world.score,
    maxChain: world.maxChain,
    grazeCount: world.grazeCount,
    partBreaks: world.partBreaks,
    weaponLevel: world.player.weaponLevel,
    hp: world.player.hp,
  });
}

const PAUSE_BTN_IDS = [
  'btn-pause-resume',
  'btn-pause-restart',
  'btn-pause-mech',
  'btn-pause-music',
  'btn-pause-crt',
];
let pauseIndex = 0;

function syncPauseSelection() {
  PAUSE_BTN_IDS.forEach((id, idx) => {
    document.getElementById(id)?.classList.toggle('selected', idx === pauseIndex);
  });
}

function activatePauseOption(idx) {
  if (idx === 0) {
    resumeRun();
  } else if (idx === 1) {
    startRun();
  } else if (idx === 2) {
    enterLoadout();
  } else if (idx === 3) {
    audio.toggleMusic();
    if (world) ui.updatePause(world, !audio.bgmMuted);
    audio.playSelect();
  } else if (idx === 4) {
    ui.toggleCrt();
    audio.playSelect();
  }
}

PAUSE_BTN_IDS.forEach((id, idx) => {
  document.getElementById(id)?.addEventListener('mouseenter', () => {
    if (gameState === 'PAUSED') {
      pauseIndex = idx;
      syncPauseSelection();
    }
  });
});

function pauseRun() {
  if (gameState !== 'PLAYING' || !world) return;
  resetTouchInput();
  gameState = 'PAUSED';
  pauseIndex = 0;
  audio.setPaused(true);
  audio.playSelect();
  ui.setScreen('PAUSED');
  ui.updatePause(world, !audio.bgmMuted);
  syncPauseSelection();
}

function resumeRun() {
  if (gameState !== 'PAUSED') return;
  gameState = 'PLAYING';
  audio.setPaused(false);
  audio.playConfirm();
  ui.setScreen('PLAYING');
}

// Allow optional click on CTA buttons, mech cards & pause buttons as well as keyboard shortcuts
const btnStart = document.getElementById('btn-start');
btnStart?.addEventListener('click', () => {
  if (!sprites) return;
  audio.init();
  if (gameState === 'TITLE') enterLoadout();
});

document.getElementById('btn-deploy')?.addEventListener('click', () => {
  audio.init();
  if (gameState === 'LOADOUT') startRun();
});

document.getElementById('btn-pause-resume')?.addEventListener('click', () => {
  audio.init();
  resumeRun();
});

document.getElementById('btn-pause-restart')?.addEventListener('click', () => {
  audio.init();
  if (gameState === 'PAUSED') startRun();
});

document.getElementById('btn-pause-mech')?.addEventListener('click', () => {
  audio.init();
  if (gameState === 'PAUSED') enterLoadout();
});

document.getElementById('btn-pause-music')?.addEventListener('click', () => {
  audio.init();
  audio.toggleMusic();
  if (world) ui.updatePause(world, !audio.bgmMuted);
});

document.getElementById('btn-pause-crt')?.addEventListener('click', () => {
  audio.init();
  ui.toggleCrt();
  audio.playSelect();
});

// Multi-touch mobile input state (left thumb drag-to-fly + right thumb action buttons)
const touchInput = {
  moveId: null,
  lastX: 0,
  lastY: 0,
  dx: 0,
  dy: 0,
  active: false,
  fire: false,
  shoulder: false,
  overheatQueued: false,
};

const touchBtnResetters = [];

function resetTouchInput() {
  touchInput.moveId = null;
  touchInput.active = false;
  touchInput.dx = 0;
  touchInput.dy = 0;
  touchInput.fire = false;
  touchInput.shoulder = false;
  touchInput.overheatQueued = false;
  for (const fn of touchBtnResetters) fn();
  document.querySelectorAll('.touch-btn.pressed').forEach((el) => el.classList.remove('pressed'));
}

// Bind drag-to-fly on the full window so the black letterbox bars around the 16:9 canvas work too!
window.addEventListener(
  'touchstart',
  (e) => {
    if (gameState !== 'PLAYING') return;
    if (e.target && e.target.closest && e.target.closest('button, #touch-actions, #btn-touch-pause, .touch-btn')) {
      return;
    }
    e.preventDefault();
    audio.init();
    if (touchInput.moveId === null && e.changedTouches.length > 0) {
      const t = e.changedTouches[0];
      touchInput.moveId = t.identifier;
      touchInput.lastX = t.clientX;
      touchInput.lastY = t.clientY;
      touchInput.active = true;
    }
  },
  { passive: false }
);

window.addEventListener(
  'touchmove',
  (e) => {
    if (touchInput.moveId === null) return;
    e.preventDefault();
    const rect = stageFrame.getBoundingClientRect();
    for (const t of e.changedTouches) {
      if (t.identifier === touchInput.moveId) {
        const rawDx = t.clientX - touchInput.lastX;
        const rawDy = t.clientY - touchInput.lastY;
        touchInput.lastX = t.clientX;
        touchInput.lastY = t.clientY;
        if (rect.width > 0 && rect.height > 0) {
          touchInput.dx += (rawDx / rect.width) * WIDTH * 1.18;
          touchInput.dy += (rawDy / rect.height) * HEIGHT * 1.18;
        }
        break;
      }
    }
  },
  { passive: false }
);

const endMoveTouch = (e) => {
  for (const t of e.changedTouches) {
    if (t.identifier === touchInput.moveId) {
      touchInput.moveId = null;
      touchInput.active = false;
      break;
    }
  }
};
window.addEventListener('touchend', endMoveTouch, { passive: true });
window.addEventListener('touchcancel', endMoveTouch, { passive: true });

function bindHoldTouchBtn(id, onChange) {
  const el = document.getElementById(id);
  if (!el) return;
  const activeIds = new Set();
  touchBtnResetters.push(() => {
    activeIds.clear();
  });
  const start = (e) => {
    e.preventDefault();
    audio.init();
    for (const t of e.changedTouches) {
      activeIds.add(t.identifier);
    }
    el.classList.add('pressed');
    onChange(true);
  };
  const end = (e) => {
    let removed = false;
    for (const t of e.changedTouches) {
      if (activeIds.delete(t.identifier)) removed = true;
    }
    if (removed && activeIds.size === 0) {
      el.classList.remove('pressed');
      onChange(false);
    }
  };
  el.addEventListener('touchstart', start, { passive: false });
  // Listen on window so sliding off the button or rapid multi-touch never leaves a button stuck or locked!
  window.addEventListener('touchend', end, { passive: true });
  window.addEventListener('touchcancel', end, { passive: true });
}

bindHoldTouchBtn('btn-touch-fire', (down) => {
  touchInput.fire = down;
});
bindHoldTouchBtn('btn-touch-shoulder', (down) => {
  touchInput.shoulder = down;
});

const elTouchOverheat = document.getElementById('btn-touch-overheat');
if (elTouchOverheat) {
  elTouchOverheat.addEventListener(
    'touchstart',
    (e) => {
      e.preventDefault();
      audio.init();
      elTouchOverheat.classList.add('pressed');
      touchInput.overheatQueued = true;
    },
    { passive: false }
  );
  const endOh = (e) => {
    e.preventDefault();
    elTouchOverheat.classList.remove('pressed');
  };
  elTouchOverheat.addEventListener('touchend', endOh, { passive: false });
  elTouchOverheat.addEventListener('touchcancel', endOh, { passive: false });
}

const btnTouchPause = document.getElementById('btn-touch-pause');
btnTouchPause?.addEventListener(
  'touchstart',
  (e) => {
    e.preventDefault();
    audio.init();
    pauseRun();
  },
  { passive: false }
);
btnTouchPause?.addEventListener('click', () => {
  audio.init();
  pauseRun();
});

document.getElementById('btn-stage-1')?.addEventListener('click', () => {
  audio.init();
  loadoutState.stageNum = 1;
  syncStageSelectUi();
  audio.playSelect();
});

document.getElementById('btn-stage-2')?.addEventListener('click', () => {
  audio.init();
  loadoutState.stageNum = 2;
  syncStageSelectUi();
  audio.playSelect();
});

document.getElementById('btn-stage-3')?.addEventListener('click', () => {
  audio.init();
  loadoutState.stageNum = 3;
  syncStageSelectUi();
  audio.playSelect();
});

const resultsMenu = createResultsMenu(
  [...document.querySelectorAll('.results-actions button')],
  () => audio.playSelect()
);

document.getElementById('btn-results-next')?.addEventListener('click', () => {
  audio.init();
  if (gameState === 'RESULTS' && world && (world.stageNum || 1) < 3) advanceToNextStage();
});

document.getElementById('btn-results-restart')?.addEventListener('click', () => {
  audio.init();
  if (gameState === 'RESULTS' || gameState === 'GAMEOVER') startRun(loadoutState.stageNum);
});

document.getElementById('btn-results-mech')?.addEventListener('click', () => {
  audio.init();
  if (gameState === 'RESULTS' || gameState === 'GAMEOVER') enterLoadout();
});

document.getElementById('btn-dismiss-rotate')?.addEventListener('click', () => {
  document.body.classList.add('portrait-dismissed');
  resizeStage();
});

document.getElementById('loadout-slots')?.addEventListener('click', (e) => {
  if (gameState !== 'LOADOUT') return;
  const card = e.target.closest('[data-mech-idx]');
  if (!card) return;
  audio.init();
  const idx = Number(card.dataset.mechIdx);
  if (!Number.isNaN(idx) && idx >= 0 && idx < MECH_ROSTER.length) {
    loadoutState.mechIndex = idx;
    audio.playSelect();
  }
});

function updateLoadout() {
  const count = MECH_ROSTER.length;
  if (wasPressed('ArrowUp', 'KeyW', 'ArrowLeft', 'KeyA')) {
    loadoutState.mechIndex = (loadoutState.mechIndex + count - 1) % count;
    audio.playSelect();
  }
  if (wasPressed('ArrowDown', 'KeyS', 'ArrowRight', 'KeyD')) {
    loadoutState.mechIndex = (loadoutState.mechIndex + 1) % count;
    audio.playSelect();
  }

  if (wasPressed('PreviousStage', 'NextStage')) {
    loadoutState.stageNum = (loadoutState.stageNum + (wasPressed('NextStage') ? 0 : 1)) % 3 + 1;
    syncStageSelectUi();
    audio.playSelect();
  }
  if (wasPressed('Digit1', 'Numpad1')) {
    loadoutState.stageNum = 1;
    syncStageSelectUi();
    audio.playSelect();
  }
  if (wasPressed('Digit2', 'Numpad2')) {
    loadoutState.stageNum = 2;
    syncStageSelectUi();
    audio.playSelect();
  }
  if (wasPressed('Digit3', 'Numpad3')) {
    loadoutState.stageNum = 3;
    syncStageSelectUi();
    audio.playSelect();
  }

  if (wasPressed('Enter', 'Space', 'KeyZ', 'KeyJ')) {
    startRun(loadoutState.stageNum);
  }
}

let lastTime = performance.now();

function frame(now) {
  const rawDt = (now - lastTime) / 1000;
  lastTime = now;
  const dt = Math.min(rawDt, 0.05);
  uiTime += dt;

  if (!sprites) {
    ctx.fillStyle = '#090b12';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    requestAnimationFrame(frame);
    return;
  }

  pollPad();
  const carW =
    stage && stage.stageNum === 3
      ? (sprites.citadelDeck ? sprites.citadelDeck.width * 0.5 : 192) - 2
      : stage && stage.stageNum === 2
        ? (sprites.skywayDeck ? sprites.skywayDeck.width * 0.5 : 192) - 2
        : (sprites.trainCar ? sprites.trainCar.width * 0.5 : 176) - 4;

  // Render logical 480x270 game space at 2x HD (960x540) for razor-sharp sprites & round bullets
  ctx.save();
  ctx.scale(2, 2);

  if (gameState === 'TITLE' || gameState === 'LOADOUT') {
    stage.scrollFar = (stage.scrollFar + 16 * dt) % (WIDTH * 2);
    stage.scrollMid = (stage.scrollMid + 64 * dt) % 180;
    stage.scrollTrain = (stage.scrollTrain + 195 * dt) % carW;
    stage.renderBackground(ctx, { sprites, tunnelDarkness: 0 });
    if (gameState === 'TITLE') {
      ui.renderTitleLogo(sprites, uiTime);
      if (wasPressed('Enter', 'Space', 'KeyZ', 'KeyJ')) enterLoadout();
    } else {
      updateLoadout();
      ui.updateLoadout(loadoutState, sprites, uiTime);
    }
  } else if (gameState === 'PLAYING') {
    if (wasPressed('Escape', 'KeyP')) {
      pauseRun();
    } else {
      world.usingPad = usingPad;
      const input = {
        left: isDown('ArrowLeft', 'KeyA'),
        right: isDown('ArrowRight', 'KeyD'),
        up: isDown('ArrowUp', 'KeyW'),
        down: isDown('ArrowDown', 'KeyS'),
        fire: isDown('KeyZ', 'KeyJ') || touchInput.fire,
        shoulder: isDown('KeyX', 'KeyK') || touchInput.shoulder,
        overheatPressed: wasPressed('ShiftLeft', 'ShiftRight', 'Space') || touchInput.overheatQueued,
        touchActive: touchInput.active,
        touchDx: touchInput.dx,
        touchDy: touchInput.dy,
      };
      touchInput.dx = 0;
      touchInput.dy = 0;
      touchInput.overheatQueued = false;

      stage.update(dt, world);
      world.update(dt, input);
    }

    // Steve Swink damped harmonic directional shake + subtle spatial camera lead
    const osc = Math.sin(world.shakePhase);
    const sx =
      world.camLeadX * 0.45 +
      (world.shakeMag > 0
        ? osc * world.shakeMag * 0.65 + world.shakeDirX * world.shakeMag * 0.55
        : 0);
    const sy =
      world.camLeadY * 0.45 +
      (world.shakeMag > 0
        ? Math.cos(world.shakePhase * 1.17) * world.shakeMag * 0.65 + world.shakeDirY * world.shakeMag * 0.55
        : 0);

    ctx.save();
    ctx.translate(Math.round(sx), Math.round(sy));
    stage.renderBackground(ctx, world);
    world.renderEntities(ctx);
    stage.renderLightingOverlay(ctx, world);
    // Strict STG layer priority: enemy bullets always draw ON TOP of explosions & tunnel darkness!
    world.renderTopBulletLayer(ctx);
    ctx.restore();

    if (world.flashAlpha > 0) {
      ctx.save();
      ctx.globalAlpha = world.flashAlpha;
      ctx.fillStyle = world.flashColor;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);
      ctx.restore();
    }

    ui.updateHud(world, stage);

    if (world.stageClear) {
      resetTouchInput();
      // Save the score immediately, even if the player closes during the roll.
      ui.showResults(world, false);
      if (world.stageNum === 3) {
        creditsTime = 0;
        gameState = 'CREDITS';
        ui.setScreen('CREDITS');
      } else {
        showClearMenu();
      }
      // Pre-warm the next stage's BGM during the Results screen so Stage 1 -> 2 -> 3 music starts at 0ms!
      if (world.stageNum === 1) audio.preloadBgm('stage2');
      else if (world.stageNum === 2) audio.preloadBgm('stage3');
    } else if (world.gameOver) {
      resetTouchInput();
      gameState = 'GAMEOVER';
      resultsLockTimer = 0.4;
      ui.setScreen('GAMEOVER');
      ui.showResults(world, true);
      resultsMenu.reset();
    }
  } else if (gameState === 'CREDITS') {
    creditsTime += dt;
    const hint = usingPad ? 'A / START TO SKIP' : document.body.classList.contains('is-touch')
      ? 'TAP TO SKIP' : 'Z / ENTER TO SKIP';
    drawCredits(ctx, sprites, creditsTime, world.player.mech.id, hint);
    if (creditsTime >= creditsDuration ||
        (creditsTime >= .6 && wasPressed('Enter', 'KeyZ', 'KeyJ', 'Escape', 'Space'))) {
      showClearMenu();
    }
  } else if (gameState === 'PAUSED') {
    // Freeze the live battlefield behind the Pause overlay
    stage.renderBackground(ctx, world);
    world.renderEntities(ctx);
    stage.renderLightingOverlay(ctx, world);
    world.renderTopBulletLayer(ctx);
    if (wasPressed('Escape', 'KeyP')) {
      resumeRun();
    } else if (wasPressed('ArrowUp', 'KeyW')) {
      pauseIndex = (pauseIndex + PAUSE_BTN_IDS.length - 1) % PAUSE_BTN_IDS.length;
      syncPauseSelection();
      audio.playSelect();
    } else if (wasPressed('ArrowDown', 'KeyS')) {
      pauseIndex = (pauseIndex + 1) % PAUSE_BTN_IDS.length;
      syncPauseSelection();
      audio.playSelect();
    } else if (wasPressed('Enter', 'Space', 'KeyZ')) {
      activatePauseOption(pauseIndex);
    } else if (wasPressed('KeyR')) {
      startRun();
    } else if (wasPressed('KeyL')) {
      enterLoadout();
    } else if (wasPressed('KeyV')) {
      ui.toggleCrt();
      audio.playSelect();
    }
  } else if (gameState === 'RESULTS' || gameState === 'GAMEOVER') {
    stage.renderBackground(ctx, world);
    world.renderEntities(ctx);
    const locked = resultsLockTimer > 0;
    if (locked) resultsLockTimer -= dt;
    if (!locked && wasPressed('KeyR')) {
      startRun(loadoutState.stageNum);
    } else if (!locked && wasPressed('KeyL')) {
      enterLoadout();
    } else {
      resultsMenu.update(wasPressed, locked);
    }
  }

  ctx.restore();
  justPressed.clear();
  requestAnimationFrame(frame);
}

loadSprites((done, total) => {
  if (btnStart) {
    const pct = Math.round((done / total) * 100);
    btnStart.textContent = pct < 100 ? `LOADING ASSETS... ${pct}%` : 'PREPARING HANGAR...';
  }
})
  .then((loaded) => {
    sprites = loaded;
    if (btnStart) {
      btnStart.disabled = false;
      btnStart.textContent = 'START GAME';
    }
    ui.setScreen('TITLE');
    ui.renderTitleLogo(sprites);
    // Pre-build the 3 Mech Select cards & preview canvases once so pressing Enter on Title is 0ms instant!
    ui.initLoadoutCards(sprites);
    requestAnimationFrame(frame);
  })
  .catch((err) => {
    console.error('Failed to load sprites:', err);
    if (btnStart) {
      btnStart.textContent = 'ASSET LOAD ERROR — RELOAD PAGE';
    }
  });
