import { loadSprites } from './sprites.js';
import { audio } from './audio.js';
import { GameWorld, WIDTH, HEIGHT, LOADOUT_OPTIONS } from './entities.js';
import { Stage1Director } from './stage1.js';
import { UiController } from './ui.js';

const stageFrame = document.getElementById('stage-frame');
const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d', { alpha: false });
ctx.imageSmoothingEnabled = false;

function resizeStage() {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const scale = Math.min(vw / WIDTH, vh / HEIGHT);
  const cssW = Math.floor(WIDTH * scale);
  const cssH = Math.floor(HEIGHT * scale);
  stageFrame.style.width = `${cssW}px`;
  stageFrame.style.height = `${cssH}px`;
}
window.addEventListener('resize', resizeStage);
resizeStage();

const ui = new UiController();
let sprites = null;

// Keyboard-only input state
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
  if (PREVENT_DEFAULT_CODES.has(e.code)) {
    e.preventDefault();
  }
  audio.init();
  if (e.code === 'KeyM' && !keys.has(e.code)) {
    audio.toggleMusic();
  }
  if (!keys.has(e.code)) {
    justPressed.add(e.code);
  }
  keys.add(e.code);
});

window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
});

window.addEventListener('blur', () => {
  keys.clear();
});

function wasPressed(...codes) {
  for (const c of codes) {
    if (justPressed.has(c)) return true;
  }
  return false;
}

function isDown(...codes) {
  for (const c of codes) {
    if (keys.has(c)) return true;
  }
  return false;
}

// Game State Machine: 'TITLE' | 'LOADOUT' | 'PLAYING' | 'RESULTS' | 'GAMEOVER'
let gameState = 'TITLE';
let uiTime = 0;

const loadoutState = {
  timer: 10.0,
  row: 0,
  indices: {
    mainGun: 0,
    shoulder: 0,
    booster: 0,
  },
};

let stage = new Stage1Director();
let world = null;

function getSelectedLoadout() {
  return {
    mainGun: LOADOUT_OPTIONS.mainGun[loadoutState.indices.mainGun].id,
    shoulder: LOADOUT_OPTIONS.shoulder[loadoutState.indices.shoulder].id,
    booster: LOADOUT_OPTIONS.booster[loadoutState.indices.booster].id,
  };
}

function enterLoadout() {
  if (!sprites) return;
  gameState = 'LOADOUT';
  loadoutState.timer = 10.0;
  loadoutState.row = 0;
  ui.lastLoadoutSig = '';
  ui.setScreen('LOADOUT');
  audio.setMusicMode('loadout');
  audio.playConfirm();
}

function startRun() {
  if (!sprites) return;
  stage = new Stage1Director();
  world = new GameWorld(sprites, getSelectedLoadout());
  gameState = 'PLAYING';
  ui.setScreen('PLAYING');
  audio.setMusicMode('stage');
  audio.playConfirm();
}

// Allow optional click on CTA buttons as well as keyboard shortcuts
document.getElementById('btn-start')?.addEventListener('click', () => {
  audio.init();
  if (gameState === 'TITLE') enterLoadout();
});

document.getElementById('btn-deploy')?.addEventListener('click', () => {
  audio.init();
  if (gameState === 'LOADOUT') startRun();
});

function updateLoadout(dt) {
  loadoutState.timer -= dt;

  const rowKeys = ['mainGun', 'shoulder', 'booster'];
  if (wasPressed('ArrowUp', 'KeyW')) {
    loadoutState.row = (loadoutState.row + 2) % 3;
    audio.playSelect();
  }
  if (wasPressed('ArrowDown', 'KeyS')) {
    loadoutState.row = (loadoutState.row + 1) % 3;
    audio.playSelect();
  }

  const activeKey = rowKeys[loadoutState.row];
  const optCount = LOADOUT_OPTIONS[activeKey].length;
  if (wasPressed('ArrowLeft', 'KeyA')) {
    loadoutState.indices[activeKey] = (loadoutState.indices[activeKey] + optCount - 1) % optCount;
    audio.playSelect();
  }
  if (wasPressed('ArrowRight', 'KeyD')) {
    loadoutState.indices[activeKey] = (loadoutState.indices[activeKey] + 1) % optCount;
    audio.playSelect();
  }

  if (wasPressed('Enter', 'Space', 'KeyZ', 'KeyJ') || loadoutState.timer <= 0) {
    startRun();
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

  const carW = (sprites.trainCar ? sprites.trainCar.width * 0.5 : 176) - 4;

  // Render logical 480x270 game space at 2x HD (960x540) for razor-sharp sprites & round bullets
  ctx.save();
  ctx.scale(2, 2);

  if (gameState === 'TITLE') {
    stage.scrollFar = (stage.scrollFar + 16 * dt) % (WIDTH * 2);
    stage.scrollMid = (stage.scrollMid + 64 * dt) % 180;
    stage.scrollTrain = (stage.scrollTrain + 195 * dt) % carW;
    stage.renderBackground(ctx, { sprites, tunnelDarkness: 0 });
    ui.setScreen('TITLE');
    if (wasPressed('Enter', 'Space', 'KeyZ', 'KeyJ')) {
      enterLoadout();
    }
  } else if (gameState === 'LOADOUT') {
    stage.scrollFar = (stage.scrollFar + 16 * dt) % (WIDTH * 2);
    stage.scrollMid = (stage.scrollMid + 64 * dt) % 180;
    stage.scrollTrain = (stage.scrollTrain + 195 * dt) % carW;
    stage.renderBackground(ctx, { sprites, tunnelDarkness: 0 });
    updateLoadout(dt);
    ui.updateLoadout(loadoutState, sprites, uiTime);
  } else if (gameState === 'PLAYING') {
    const input = {
      left: isDown('ArrowLeft', 'KeyA'),
      right: isDown('ArrowRight', 'KeyD'),
      up: isDown('ArrowUp', 'KeyW'),
      down: isDown('ArrowDown', 'KeyS'),
      fire: isDown('KeyZ', 'KeyJ'),
      shoulder: isDown('KeyX', 'KeyK'),
      overheatPressed: wasPressed('ShiftLeft', 'ShiftRight', 'Space'),
      vent: isDown('KeyC', 'KeyL'),
    };

    stage.update(dt, world);
    world.update(dt, input);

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
      gameState = 'RESULTS';
      ui.setScreen('RESULTS');
      ui.showResults(world, false);
    } else if (world.gameOver) {
      gameState = 'GAMEOVER';
      ui.setScreen('GAMEOVER');
      ui.showResults(world, true);
    }
  } else if (gameState === 'RESULTS' || gameState === 'GAMEOVER') {
    stage.renderBackground(ctx, world);
    world.renderEntities(ctx);
    if (wasPressed('KeyR', 'Enter', 'KeyZ', 'Space')) {
      startRun();
    } else if (wasPressed('KeyL')) {
      enterLoadout();
    }
  }

  ctx.restore();
  justPressed.clear();
  requestAnimationFrame(frame);
}

loadSprites()
  .then((loaded) => {
    sprites = loaded;
    ui.setScreen('TITLE');
    requestAnimationFrame(frame);
  })
  .catch((err) => {
    console.error('Failed to load sprites:', err);
  });
