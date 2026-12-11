// Metal Slug-caliber sprite loader with edge-seeded chroma-keying,
// green-spill removal, auto-cropping, and procedural weapon/FX accents.

export const PALETTE = {
  g0: '#14171f',
  g1: '#232834',
  g2: '#394152',
  g3: '#59657d',
  g4: '#8b99b5',
  g5: '#c8d2e6',
  r0: '#4a1b14',
  r1: '#7d2f21',
  r2: '#b84b2e',
  r3: '#e37744',
  y0: '#7a4f00',
  y1: '#d48c00',
  y2: '#f7c625',
  y3: '#fff099',
  c0: '#005b73',
  c1: '#00b8d4',
  c2: '#00f5ff',
  c3: '#c7feff',
  m0: '#6e0036',
  m1: '#d90b64',
  m2: '#ff2a85',
  m3: '#ffb8d9',
  f0: '#b82500',
  f1: '#ff5e00',
  f2: '#ffae00',
  f3: '#ffffff',
};

function makeCanvas(w, h, drawFn) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  if (drawFn) drawFn(ctx, w, h);
  return c;
}

function loadImage(src) {
  const base = import.meta.env.BASE_URL || './';
  const resolved = src.startsWith('/') ? `${base}${src.slice(1)}` : src;
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = resolved;
  });
}

// Removes #00FF00 chroma-key green background cleanly (including JPEG compression halo)
// and crops tightly to the opaque sprite bounds, then scales crisply to target dimensions.
function processChromaSprite(img, targetW, targetH, preserveAspect = true, clearInteriorGreen = true, strictBg = false) {
  // Work at max 512px for fast, clean flood-fill & despill
  const workScale = Math.min(1, 512 / Math.max(img.width, img.height));
  const sw = Math.max(1, Math.round(img.width * workScale));
  const sh = Math.max(1, Math.round(img.height * workScale));

  const work = document.createElement('canvas');
  work.width = sw;
  work.height = sh;
  const wctx = work.getContext('2d', { willReadFrequently: true });
  wctx.imageSmoothingEnabled = true;
  wctx.drawImage(img, 0, 0, sw, sh);

  const imgData = wctx.getImageData(0, 0, sw, sh);
  const d = imgData.data;

  const isGreenBg = (idx) => {
    const r = d[idx];
    const g = d[idx + 1];
    const b = d[idx + 2];
    if (strictBg) {
      return g > 180 && r < 95 && b < 95 && g > r * 1.9 && g > b * 1.9;
    }
    return g > 95 && g > r * 1.28 && g > b * 1.28;
  };

  // Flood-fill from all border pixels so enclosed interior colors stay safe
  const visited = new Uint8Array(sw * sh);
  const queue = new Int32Array(sw * sh);
  let head = 0;
  let tail = 0;

  const trySeed = (x, y) => {
    const p = y * sw + x;
    if (visited[p]) return;
    if (isGreenBg(p * 4)) {
      visited[p] = 1;
      queue[tail++] = p;
    }
  };

  for (let x = 0; x < sw; x++) {
    trySeed(x, 0);
    trySeed(x, sh - 1);
  }
  for (let y = 0; y < sh; y++) {
    trySeed(0, y);
    trySeed(sw - 1, y);
  }

  while (head < tail) {
    const p = queue[head++];
    d[p * 4 + 3] = 0;
    const x = p % sw;
    const y = (p - x) / sw;
    if (x > 0) trySeed(x - 1, y);
    if (x < sw - 1) trySeed(x + 1, y);
    if (y > 0) trySeed(x, y - 1);
    if (y < sh - 1) trySeed(x, y + 1);
  }

  // Also clear any isolated bright pure-green pockets (like between mech legs / wheels)
  if (clearInteriorGreen) {
    for (let p = 0; p < sw * sh; p++) {
      const idx = p * 4;
      if (d[idx + 3] === 0) continue;
      const r = d[idx];
      const g = d[idx + 1];
      const b = d[idx + 2];
      if (g > 150 && g > r * 1.55 && g > b * 1.55) {
        d[idx + 3] = 0;
      }
    }
  }

  // 2-pass edge despill: strip green JPEG halo on pixels touching transparency
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 1; y < sh - 1; y++) {
      for (let x = 1; x < sw - 1; x++) {
        const p = y * sw + x;
        const idx = p * 4;
        if (d[idx + 3] === 0) continue;
        const touchesTransparent =
          d[(p - 1) * 4 + 3] === 0 ||
          d[(p + 1) * 4 + 3] === 0 ||
          d[(p - sw) * 4 + 3] === 0 ||
          d[(p + sw) * 4 + 3] === 0;
        if (touchesTransparent) {
          const r = d[idx];
          const g = d[idx + 1];
          const b = d[idx + 2];
          const maxRB = Math.max(r, b);
          if (g > maxRB + 28) {
            if (!strictBg && pass === 0 && g > maxRB + 62) {
              d[idx + 3] = 0;
            } else if (!strictBg) {
              d[idx + 1] = Math.min(g, maxRB + 6);
            } else if (g > 185 && maxRB < 90) {
              d[idx + 3] = 0;
            }
          }
        }
      }
    }
  }

  wctx.putImageData(imgData, 0, 0);

  // Find tight bounding box
  let minX = sw;
  let minY = sh;
  let maxX = 0;
  let maxY = 0;
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      if (d[(y * sw + x) * 4 + 3] > 20) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX <= minX || maxY <= minY) {
    minX = 0;
    minY = 0;
    maxX = sw - 1;
    maxY = sh - 1;
  }

  const cropW = maxX - minX + 1;
  const cropH = maxY - minY + 1;

  let outW = targetW;
  let outH = targetH;
  if (preserveAspect) {
    const scale = Math.min(targetW / cropW, targetH / cropH);
    outW = Math.max(1, Math.round(cropW * scale));
    outH = Math.max(1, Math.round(cropH * scale));
  }

  const out = document.createElement('canvas');
  out.width = outW;
  out.height = outH;
  const octx = out.getContext('2d');
  octx.imageSmoothingEnabled = true;
  octx.imageSmoothingQuality = 'high';
  octx.drawImage(work, minX, minY, cropW, cropH, 0, 0, outW, outH);

  // Crisp alpha cutoff so scaled edges stay sharp & arcade-clean
  const od = octx.getImageData(0, 0, outW, outH);
  for (let i = 0; i < od.data.length; i += 4) {
    if (od.data[i + 3] < 110) {
      od.data[i + 3] = 0;
    } else {
      od.data[i + 3] = 255;
    }
  }
  octx.putImageData(od, 0, 0);

  return out;
}

export async function loadSprites(onProgress = null) {
  const sprites = {};

  const assetUrls = [
    '/assets/bg_canyon.jpg',
    '/assets/player_mech.jpg',
    '/assets/train_car.jpg',
    '/assets/scout_drone.jpg',
    '/assets/rail_turret.jpg',
    '/assets/kiln_boss.jpg',
    '/assets/leviathan_boss.jpg',
    '/assets/heavy_gunship.jpg',
    '/assets/shield_walker.jpg',
    '/assets/interceptor.jpg',
    '/assets/shoulder_missiles.jpg',
    '/assets/crate_cargo.jpg',
    '/assets/crate_repair.jpg',
    '/assets/crate_power.jpg',
    '/assets/pickup_repair.jpg',
    '/assets/pickup_power.jpg',
    '/assets/boss_gatling.jpg',
    '/assets/boss_missile_pod.jpg',
    '/assets/boss_core_door.jpg',
    '/assets/tunnel_mine.jpg',
    '/assets/explosion_fireball.jpg',
    '/assets/explosion_smoke.jpg',
    '/assets/explosion_plasma.jpg',
    '/assets/explosion_burst.jpg',
    '/assets/explosion_ring.jpg',
    '/assets/bullet_cyan.jpg',
    '/assets/bullet_magenta.jpg',
    '/assets/bullet_flame.jpg',
    '/assets/player_missile.jpg',
    '/assets/fx_overheat_wave.jpg',
    '/assets/explosion_pillar.jpg',
    '/assets/explosion_nova.jpg',
    '/assets/explosion_electric.jpg',
    '/assets/mech_razorwing.jpg',
    '/assets/mech_juggernaut.jpg',
    '/assets/player_plasma.jpg',
    '/assets/fx_thruster_orange.jpg',
    '/assets/fx_thruster_cyan.jpg',
    '/assets/fx_muzzle_flash.jpg',
    '/assets/logo_overheat.jpg',
    '/assets/fx_solar_beam.jpg',
    '/assets/player_grenade.jpg',
    '/assets/fx_crosshair.jpg',
    '/assets/bg_sky_foundry.jpg',
    '/assets/boss_titan_strider.jpg',
    '/assets/boss_dreadnought.jpg',
    '/assets/enemy_spectre.jpg',
    '/assets/enemy_viper.jpg',
    '/assets/enemy_laser_drone.jpg',
    '/assets/skyway_turret.jpg',
    '/assets/skyway_deck.jpg',
    '/assets/enemy_missile.jpg',
    '/assets/bg_reactor_citadel.jpg',
    '/assets/citadel_deck.jpg',
    '/assets/enemy_hydra_drone.jpg',
    '/assets/boss_kraken_core.jpg',
    '/assets/boss_valkyrie_hydra.jpg',
    '/assets/citadel_turret.jpg',
    '/assets/enemy_serpent_head.jpg',
    '/assets/enemy_serpent_seg.jpg',
    '/assets/enemy_maelstrom.jpg',
    '/assets/enemy_serpent_tail.jpg',
    '/assets/citadel_ceiling.jpg',
    '/assets/citadel_ceiling_pod.jpg',
    '/assets/boss_hydra_wall.jpg',
  ];

  let loadedCount = 0;
  const totalAssets = assetUrls.length;
  const loadTracked = (url) =>
    loadImage(url).then((img) => {
      loadedCount += 1;
      if (onProgress) onProgress(loadedCount, totalAssets);
      return img;
    });

  const [
    bgImg,
    mechImg,
    trainImg,
    droneImg,
    turretImg,
    kilnImg,
    leviathanImg,
    gunshipImg,
    walkerImg,
    interceptorImg,
    missilesImg,
    crateCargoImg,
    crateRepairImg,
    cratePowerImg,
    pickupRepairImg,
    pickupPowerImg,
    bossGatlingImg,
    bossMissileImg,
    bossCoreDoorImg,
    tunnelMineImg,
    expFireImg,
    expSmokeImg,
    expPlasmaImg,
    expBurstImg,
    expRingImg,
    bulletCyanImg,
    bulletMagentaImg,
    bulletFlameImg,
    playerMissileImg,
    fxOverheatWaveImg,
    expPillarImg,
    expNovaImg,
    expElectricImg,
    mechRazorwingImg,
    mechJuggernautImg,
    playerPlasmaImg,
    fxThrusterOrangeImg,
    fxThrusterCyanImg,
    fxMuzzleFlashImg,
    titleLogoImg,
    fxSolarBeamImg,
    playerGrenadeImg,
    fxCrosshairImg,
    bgSkyFoundryImg,
    bossTitanStriderImg,
    bossDreadnoughtImg,
    enemySpectreImg,
    enemyViperImg,
    enemyLaserDroneImg,
    skywayTurretImg,
    skywayDeckImg,
    enemyMissileImg,
    bgReactorCitadelImg,
    citadelDeckImg,
    enemyHydraDroneImg,
    bossKrakenCoreImg,
    bossValkyrieHydraImg,
    citadelTurretImg,
    enemySerpentHeadImg,
    enemySerpentSegImg,
    enemyMaelstromImg,
    enemySerpentTailImg,
    citadelCeilingImg,
    citadelCeilingPodImg,
    bossHydraWallImg,
  ] = await Promise.all(assetUrls.map(loadTracked));

  // Painted Metal Slug canyon backdrop at 2x HD (960x464) color-graded into
  // cool twilight navy/steel dusk so warm amber/orange fire, hazard yellow, and cyan/magenta pop!
  const bgCanvas = makeCanvas(960, 464);
  const bctx = bgCanvas.getContext('2d');
  bctx.imageSmoothingEnabled = true;
  bctx.imageSmoothingQuality = 'high';
  bctx.filter = 'hue-rotate(190deg) saturate(0.78) brightness(0.9) contrast(1.12)';
  bctx.drawImage(bgImg, 0, 0, bgImg.width, Math.round(bgImg.height * 0.84), 0, 0, 960, 464);
  bctx.filter = 'none';
  sprites.bgCanyon = bgCanvas;

  // Stage 2: SKY FOUNDRY full-height early-dawn cloudscape backdrop (960x540)
  // Warm rose-gold sunrise horizon under a cool pre-dawn violet zenith (keeps bullets & dark gunmetal silhouettes super crisp!)
  const skyCanvas = makeCanvas(960, 540);
  const sctx = skyCanvas.getContext('2d');
  sctx.imageSmoothingEnabled = true;
  sctx.imageSmoothingQuality = 'high';
  sctx.filter = 'brightness(0.92) saturate(1.2) contrast(1.06)';
  sctx.drawImage(bgSkyFoundryImg, 0, 0, bgSkyFoundryImg.width, bgSkyFoundryImg.height, 0, 0, 960, 540);
  sctx.filter = 'none';
  // Bake a soft golden-rose dawn horizon glow right into the backdrop (zero per-frame gradient overhead!)
  sctx.save();
  sctx.globalCompositeOperation = 'screen';
  const dawnGrad = sctx.createLinearGradient(0, 0, 0, 540);
  dawnGrad.addColorStop(0.0, 'rgba(30, 22, 65, 0.0)');
  dawnGrad.addColorStop(0.30, 'rgba(190, 95, 115, 0.14)');
  dawnGrad.addColorStop(0.52, 'rgba(255, 165, 95, 0.30)');
  dawnGrad.addColorStop(0.68, 'rgba(255, 195, 120, 0.18)');
  dawnGrad.addColorStop(1.0, 'rgba(140, 85, 105, 0.06)');
  sctx.fillStyle = dawnGrad;
  sctx.fillRect(0, 0, 960, 540);
  sctx.restore();
  sprites.bgSkyFoundry = skyCanvas;

  // Stage 3: REACTOR CITADEL cavernous dark gunmetal & molten reactor core backdrop (960x540)
  const citCanvas = makeCanvas(960, 540);
  const cctx = citCanvas.getContext('2d');
  cctx.imageSmoothingEnabled = true;
  cctx.imageSmoothingQuality = 'high';
  cctx.filter = 'brightness(0.76) contrast(1.1)';
  cctx.drawImage(bgReactorCitadelImg, 0, 0, bgReactorCitadelImg.width, bgReactorCitadelImg.height, 0, 0, 960, 540);
  cctx.filter = 'none';
  sprites.bgReactorCitadel = citCanvas;

  // Chroma-keyed Metal Slug sprites at exact 1:1 native pixel density for 960x540 (2x HD) gameplay
  sprites.playerMech = processChromaSprite(mechImg, 96, 88, true);
  sprites.mechRazorwing = processChromaSprite(mechRazorwingImg, 96, 92, true);
  sprites.mechJuggernaut = processChromaSprite(mechJuggernautImg, 108, 100, true);
  sprites.trainCar = processChromaSprite(trainImg, 368, 124, true);
  sprites.scoutDrone = processChromaSprite(droneImg, 64, 52, true);
  sprites.railTurret = processChromaSprite(turretImg, 76, 68, true);
  sprites.kilnBoss = processChromaSprite(kilnImg, 136, 132, true);
  sprites.leviathanBoss = processChromaSprite(leviathanImg, 336, 228, true);
  sprites.heavyGunship = processChromaSprite(gunshipImg, 128, 76, true);
  sprites.shieldWalker = processChromaSprite(walkerImg, 92, 88, true);
  sprites.interceptor = processChromaSprite(interceptorImg, 84, 52, true);

  // Metal Slug-caliber Shoulder Rig Sprite (exact 1:1 native 960x540 gameplay scale)
  sprites.shoulderMissiles = processChromaSprite(missilesImg, 44, 32, true);

  // Exact 1:1 native Retina (340x340) Mech Select Preview sprites (ZERO fractional scaling or upscaling!)
  sprites.playerMechHiRes = processChromaSprite(mechImg, 250, 230, true);
  sprites.mechRazorwingHiRes = processChromaSprite(mechRazorwingImg, 260, 250, true);
  sprites.mechJuggernautHiRes = processChromaSprite(mechJuggernautImg, 272, 252, true);
  sprites.shoulderMissilesHiRes = processChromaSprite(missilesImg, 114, 84, true);

  // Metal Slug-caliber Crates & Floating Supply Pods (2x HD)
  sprites.crateCargo = processChromaSprite(crateCargoImg, 60, 54, true, true);
  // Keep interior emerald-green liquid core & medical cross 100% intact on Repair Pod & Pickup!
  sprites.crateRepair = processChromaSprite(crateRepairImg, 62, 62, true, false, true);
  sprites.cratePower = processChromaSprite(cratePowerImg, 62, 62, true, true);
  sprites.pickupRepair = processChromaSprite(pickupRepairImg, 48, 48, true, false, true);
  sprites.pickupPower = processChromaSprite(pickupPowerImg, 48, 48, true, true);

  // Metal Slug-caliber IRONCLAD LEVIATHAN destructible boss parts, Tunnel Mine & Explosion VFX (2x HD)
  sprites.leviathanGatlingArm = processChromaSprite(bossGatlingImg, 96, 52, true, true);
  sprites.leviathanMissilePod = processChromaSprite(bossMissileImg, 84, 60, true, true);
  sprites.leviathanCoreDoor = processChromaSprite(bossCoreDoorImg, 70, 70, true, true);
  sprites.tunnelMine = processChromaSprite(tunnelMineImg, 44, 44, true, true);
  sprites.explosionFireball = processChromaSprite(expFireImg, 96, 96, true, true);
  sprites.explosionSmoke = processChromaSprite(expSmokeImg, 96, 96, true, true);
  sprites.explosionPlasma = processChromaSprite(expPlasmaImg, 96, 96, true, true);
  sprites.explosionBurst = processChromaSprite(expBurstImg, 102, 102, true, true);
  sprites.explosionRing = processChromaSprite(expRingImg, 100, 100, true, true);
  sprites.explosionPillar = processChromaSprite(expPillarImg, 96, 128, true, true);
  sprites.explosionNova = processChromaSprite(expNovaImg, 114, 114, true, true);
  sprites.explosionElectric = processChromaSprite(expElectricImg, 102, 102, true, true);

  // Hand-drawn Pixel-Art Bullets, Homing Missile & Overheat Shockwave Ring (2x HD)
  sprites.bulletCyan = processChromaSprite(bulletCyanImg, 22, 22, true, true);
  sprites.bulletMagenta = processChromaSprite(bulletMagentaImg, 22, 22, true, true);
  sprites.bulletFlame = processChromaSprite(bulletFlameImg, 26, 26, true, true);
  sprites.playerMissile = processChromaSprite(playerMissileImg, 44, 18, true, true);
  sprites.playerPlasma = processChromaSprite(playerPlasmaImg, 60, 28, true, true);
  sprites.fxOverheatWave = processChromaSprite(fxOverheatWaveImg, 260, 260, true, true);
  sprites.fxThrusterOrange = processChromaSprite(fxThrusterOrangeImg, 64, 34, true, true);
  sprites.fxThrusterCyan = processChromaSprite(fxThrusterCyanImg, 64, 34, true, true);
  sprites.fxThrusterOrangeHiRes = processChromaSprite(fxThrusterOrangeImg, 124, 66, true, true);
  sprites.fxThrusterCyanHiRes = processChromaSprite(fxThrusterCyanImg, 124, 66, true, true);
  sprites.fxMuzzleFlash = processChromaSprite(fxMuzzleFlashImg, 52, 42, true, true);
  sprites.titleLogo = processChromaSprite(titleLogoImg, 960, 260, true, true);
  sprites.fxSolarBeam = processChromaSprite(fxSolarBeamImg, 920, 128, false, true);
  sprites.playerGrenade = processChromaSprite(playerGrenadeImg, 40, 24, true, true);
  sprites.fxCrosshair = processChromaSprite(fxCrosshairImg, 56, 56, true, true);

  // Stage 2: SKY FOUNDRY High-Tech Enemies & Bosses (2x HD)
  sprites.bossTitanStrider = processChromaSprite(bossTitanStriderImg, 216, 164, true, true);
  sprites.bossDreadnought = processChromaSprite(bossDreadnoughtImg, 360, 224, true, true);
  sprites.enemySpectre = processChromaSprite(enemySpectreImg, 88, 72, true, true);
  sprites.enemyViper = processChromaSprite(enemyViperImg, 114, 86, true, true);
  sprites.enemyLaserDrone = processChromaSprite(enemyLaserDroneImg, 64, 52, true, true);
  sprites.skywayTurret = processChromaSprite(skywayTurretImg, 88, 88, true, true);
  sprites.skywayDeck = processChromaSprite(skywayDeckImg, 384, 114, true, true);

  // Stage 3: REACTOR CITADEL Tentacle-Rigged Enemies & Rival Ace Boss (2x HD)
  // Wide targetW so preserving aspect yields full-height dh=57px (214..271) grounded to the bottom edge!
  sprites.citadelDeck = processChromaSprite(citadelDeckImg, 680, 114, true, true);
  sprites.enemyHydraDrone = processChromaSprite(enemyHydraDroneImg, 96, 68, true, true);
  sprites.bossKrakenCore = processChromaSprite(bossKrakenCoreImg, 232, 174, true, true);
  sprites.bossValkyrieHydra = processChromaSprite(bossValkyrieHydraImg, 168, 138, true, true);
  sprites.bossHydraWall = processChromaSprite(bossHydraWallImg, 632, 396, true, true);
  sprites.citadelTurret = processChromaSprite(citadelTurretImg, 96, 96, true, true);
  sprites.enemySerpentHead = processChromaSprite(enemySerpentHeadImg, 68, 56, true, true);
  sprites.enemySerpentSeg = processChromaSprite(enemySerpentSegImg, 48, 38, true, true);
  sprites.enemyMaelstrom = processChromaSprite(enemyMaelstromImg, 132, 86, true, true);
  sprites.enemySerpentTail = processChromaSprite(enemySerpentTailImg, 72, 42, true, true);
  sprites.citadelCeiling = processChromaSprite(citadelCeilingImg, 460, 48, true, true);
  sprites.citadelCeilingPod = processChromaSprite(citadelCeilingPodImg, 96, 80, true, true);

  // Helper to slice a high-detail sprite into an independent articulated sub-part
  const slicePart = (src, x0Frac, y0Frac, x1Frac, y1Frac) => {
    const sx = Math.floor(src.width * x0Frac);
    const sy = Math.floor(src.height * y0Frac);
    const sw = Math.max(1, Math.ceil(src.width * (x1Frac - x0Frac)));
    const sh = Math.max(1, Math.ceil(src.height * (y1Frac - y0Frac)));
    const c = makeCanvas(sw, sh);
    c.getContext('2d').drawImage(src, sx, sy, sw, sh, 0, 0, sw, sh);
    return c;
  };

  // Helper to create a pure solid-white silhouette mask (classic 90s arcade hit flash!)
  const makeWhiteMask = (src) => {
    const c = makeCanvas(src.width, src.height);
    const cctx = c.getContext('2d');
    cctx.drawImage(src, 0, 0);
    cctx.globalCompositeOperation = 'source-in';
    cctx.fillStyle = '#ffffff';
    cctx.fillRect(0, 0, c.width, c.height);
    return c;
  };

  // Hand-drawn tinted pixel-art tactical crosshair reticles for Graze, Hits, Crate Impacts & Enemy Impacts
  const makeTintedCrosshair = (src, size, filter) => {
    if (!src) return null;
    const c = makeCanvas(size, size);
    const cctx = c.getContext('2d');
    cctx.imageSmoothingEnabled = false;
    if (filter) cctx.filter = filter;
    cctx.drawImage(src, 0, 0, size, size);
    cctx.filter = 'none';
    return c;
  };
  sprites.fxGrazeRing = makeTintedCrosshair(sprites.fxCrosshair, 56, 'hue-rotate(94deg) saturate(1.65) brightness(1.12)');
  sprites.fxHitRing = makeTintedCrosshair(sprites.fxCrosshair, 56, 'hue-rotate(-38deg) saturate(1.8) brightness(1.05)');
  sprites.fxCrateRing = makeTintedCrosshair(sprites.fxCrosshair, 56, 'hue-rotate(6deg) saturate(1.35) brightness(1.12)');
  sprites.fxEnemyHitCrosshair = makeTintedCrosshair(sprites.fxCrosshair, 44, null);
  // Electric blue-cyan Overheat wave for VX-09 Razorwing to match its cyan plasma!
  sprites.fxOverheatWaveCyan = makeTintedCrosshair(sprites.fxOverheatWave, 260, 'hue-rotate(178deg) saturate(1.45) brightness(1.12)');
  // Dedicated shootable enemy seeker missile sprite (angular gunmetal dart + swept crimson fins + magenta plasma plume!)
  sprites.enemyMissile = processChromaSprite(enemyMissileImg, 64, 28, true, false);

  // Pre-baked soft white vapor sprite (zero per-frame createRadialGradient allocations for rocket & steam trails!)
  const ws = makeCanvas(32, 32);
  const wctx = ws.getContext('2d');
  const wGrad = wctx.createRadialGradient(16, 16, 1.5, 16, 16, 15.5);
  wGrad.addColorStop(0, 'rgba(255, 252, 245, 0.72)');
  wGrad.addColorStop(0.5, 'rgba(220, 232, 248, 0.36)');
  wGrad.addColorStop(1, 'rgba(200, 215, 235, 0)');
  wctx.fillStyle = wGrad;
  wctx.fillRect(0, 0, 32, 32);
  sprites.fxWhiteSmoke = ws;

  // Articulated Player Mech layers (2x HD for gameplay + full Hi-Res for Loadout Preview!)
  const pm = sprites.playerMech;
  sprites.playerParts = {
    backLeg: slicePart(pm, 0.08, 0.56, 0.44, 1.0),
    frontLeg: slicePart(pm, 0.42, 0.56, 0.78, 1.0),
    torso: slicePart(pm, 0.0, 0.0, 0.68, 0.66),
    gunArm: slicePart(pm, 0.58, 0.34, 1.0, 0.72),
  };

  const pmHi = sprites.playerMechHiRes;
  sprites.playerPartsHiRes = {
    backLeg: slicePart(pmHi, 0.08, 0.56, 0.44, 1.0),
    frontLeg: slicePart(pmHi, 0.42, 0.56, 0.78, 1.0),
    torso: slicePart(pmHi, 0.0, 0.0, 0.68, 0.66),
    gunArm: slicePart(pmHi, 0.58, 0.34, 1.0, 0.72),
  };

  // Pure white silhouette masks for crisp 90s solid-white hit flash (no overlapping glow!)
  sprites.playerWhite = {
    backLeg: makeWhiteMask(sprites.playerParts.backLeg),
    frontLeg: makeWhiteMask(sprites.playerParts.frontLeg),
    torso: makeWhiteMask(sprites.playerParts.torso),
    gunArm: makeWhiteMask(sprites.playerParts.gunArm),
    shoulderMissiles: makeWhiteMask(sprites.shoulderMissiles),
    razorwing: makeWhiteMask(sprites.mechRazorwing),
    juggernaut: makeWhiteMask(sprites.mechJuggernaut),
  };

  // Articulated layers for VX-09 RAZORWING (reverse-joint walker legs + fighter-jet torso + twin plasma cannon)
  const rw = sprites.mechRazorwing;
  const razorwingParts = {
    backLeg: slicePart(rw, 0.44, 0.54, 0.72, 1.0),
    frontLeg: slicePart(rw, 0.18, 0.54, 0.52, 1.0),
    torso: slicePart(rw, 0.0, 0.0, 0.84, 0.58),
    gunArm: slicePart(rw, 0.44, 0.38, 1.0, 0.60),
  };

  // Articulated layers for HV-88 JUGGERNAUT (heavy piston legs + siege torso/cannon + rotary flak arm)
  const jg = sprites.mechJuggernaut;
  const juggernautParts = {
    backLeg: slicePart(jg, 0.05, 0.64, 0.44, 1.0),
    frontLeg: slicePart(jg, 0.46, 0.64, 0.82, 1.0),
    torso: slicePart(jg, 0.0, 0.0, 0.90, 0.72),
    gunArm: slicePart(jg, 0.62, 0.46, 1.0, 0.78),
  };

  // Unified Mech Sprite Registry for all 3 playable units (full articulated parts + white hit-flash masks!)
  sprites.mechs = {
    vanguard: {
      body: sprites.playerMech,
      hiRes: sprites.playerMechHiRes,
      white: makeWhiteMask(sprites.playerMech),
      parts: sprites.playerParts,
      whiteParts: sprites.playerWhite,
    },
    razorwing: {
      body: sprites.mechRazorwing,
      hiRes: sprites.mechRazorwingHiRes,
      white: sprites.playerWhite.razorwing,
      parts: razorwingParts,
      whiteParts: {
        backLeg: makeWhiteMask(razorwingParts.backLeg),
        frontLeg: makeWhiteMask(razorwingParts.frontLeg),
        torso: makeWhiteMask(razorwingParts.torso),
        gunArm: makeWhiteMask(razorwingParts.gunArm),
      },
    },
    juggernaut: {
      body: sprites.mechJuggernaut,
      hiRes: sprites.mechJuggernautHiRes,
      white: sprites.playerWhite.juggernaut,
      parts: juggernautParts,
      whiteParts: {
        backLeg: makeWhiteMask(juggernautParts.backLeg),
        frontLeg: makeWhiteMask(juggernautParts.frontLeg),
        torso: makeWhiteMask(juggernautParts.torso),
        gunArm: makeWhiteMask(juggernautParts.gunArm),
      },
    },
  };

  // Vlambeer-style pure solid-white hit-flash silhouette masks for every enemy & boss part!
  sprites.whiteMasks = {
    scoutDrone: makeWhiteMask(sprites.scoutDrone),
    railTurret: makeWhiteMask(sprites.railTurret),
    heavyGunship: makeWhiteMask(sprites.heavyGunship),
    shieldWalker: makeWhiteMask(sprites.shieldWalker),
    interceptor: makeWhiteMask(sprites.interceptor),
    tunnelMine: makeWhiteMask(sprites.tunnelMine),
    crateCargo: makeWhiteMask(sprites.crateCargo),
    crateRepair: makeWhiteMask(sprites.crateRepair),
    cratePower: makeWhiteMask(sprites.cratePower),
    kilnBoss: makeWhiteMask(sprites.kilnBoss),
    leviathanGatlingArm: makeWhiteMask(sprites.leviathanGatlingArm),
    leviathanMissilePod: makeWhiteMask(sprites.leviathanMissilePod),
    bossTitanStrider: makeWhiteMask(sprites.bossTitanStrider),
    bossDreadnought: makeWhiteMask(sprites.bossDreadnought),
    enemySpectre: makeWhiteMask(sprites.enemySpectre),
    enemyViper: makeWhiteMask(sprites.enemyViper),
    enemyLaserDrone: makeWhiteMask(sprites.enemyLaserDrone),
    skywayTurret: makeWhiteMask(sprites.skywayTurret),
    enemyHydraDrone: makeWhiteMask(sprites.enemyHydraDrone),
    bossKrakenCore: makeWhiteMask(sprites.bossKrakenCore),
    bossValkyrieHydra: makeWhiteMask(sprites.bossValkyrieHydra),
    citadelTurret: makeWhiteMask(sprites.citadelTurret),
    enemySerpentHead: makeWhiteMask(sprites.enemySerpentHead),
    enemySerpentSeg: makeWhiteMask(sprites.enemySerpentSeg),
    enemyMaelstrom: makeWhiteMask(sprites.enemyMaelstrom),
    enemySerpentTail: makeWhiteMask(sprites.enemySerpentTail),
    citadelCeilingPod: makeWhiteMask(sprites.citadelCeilingPod),
  };

  // Articulated Shield Walker layers (legs + upper torso/shield)
  const swSpr = sprites.shieldWalker;
  sprites.walkerParts = {
    backLeg: slicePart(swSpr, 0.48, 0.62, 0.88, 1.0),
    frontLeg: slicePart(swSpr, 0.16, 0.62, 0.56, 1.0),
    torso: slicePart(swSpr, 0.0, 0.0, 1.0, 0.70),
  };

  // Articulated KILN-04 Mid-Boss layers (pumping piston legs + furnace body)
  const kb = sprites.kilnBoss;
  sprites.kilnParts = {
    backLeg: slicePart(kb, 0.52, 0.64, 0.88, 1.0),
    frontLeg: slicePart(kb, 0.24, 0.64, 0.58, 1.0),
    torso: slicePart(kb, 0.0, 0.0, 1.0, 0.70),
  };

  // Articulated TITAN STRIDER Mid-Boss layers (pumping hydraulic front/rear legs + upper weapon chassis)
  const ts = sprites.bossTitanStrider;
  if (ts) {
    sprites.titanParts = {
      frontLegs: slicePart(ts, 0.04, 0.56, 0.52, 1.0),
      rearLegs: slicePart(ts, 0.52, 0.56, 0.98, 1.0),
      chassis: slicePart(ts, 0.0, 0.0, 1.0, 0.68),
    };
  }

  // Articulated HYDRA SENTINEL DRONE armored carapace (left 58%) so 3 live animated tentacles sway behind it!
  const hd = sprites.enemyHydraDrone;
  if (hd) {
    const body = slicePart(hd, 0.0, 0.0, 0.58, 1.0);
    sprites.hydraParts = {
      body,
      bodyMask: makeWhiteMask(body),
    };
  }

  return sprites;
}
