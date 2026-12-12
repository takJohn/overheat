import { PALETTE } from './sprites.js';
import { WIDTH, HEIGHT, TRAIN_DECK_Y, clamp } from './entities.js';
import { FloatingSupplyCrate } from './stage1.js';
import { audio } from './audio.js';

// =========================================================
// STAGE 2 HELPERS — DENSITY CAPS & SOFT ARCADE BEAM VFX
// =========================================================

function countActiveMissiles(world) {
  let n = 0;
  for (const e of world.enemies) {
    if (!e.dead && e instanceof EnemyHomingMissile) n++;
  }
  return n;
}

function countActiveByClass(world, Cls) {
  let n = 0;
  for (const e of world.enemies) {
    if (!e.dead && e instanceof Cls) n++;
  }
  return n;
}

export function drawSoftBeamCharge(ctx, muzzleX, muzzleY, frac, locked, age, palette) {
  const pulse = 0.55 + 0.45 * Math.sin(age * (locked ? 52 : 24));
  const laneHalf = Math.max(4, Math.round(18 - frac * 10));
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  // Soft feathered horizontal danger-lane mist (no hard edges)
  const laneGrad = ctx.createLinearGradient(0, muzzleY - laneHalf, 0, muzzleY + laneHalf);
  laneGrad.addColorStop(0, palette.clear);
  laneGrad.addColorStop(0.5, locked ? palette.laneLocked : palette.laneSoft);
  laneGrad.addColorStop(1, palette.clear);
  ctx.fillStyle = laneGrad;
  ctx.fillRect(0, Math.round(muzzleY - laneHalf), muzzleX, laneHalf * 2);

  // Sightline (dashed -> solid locked pulse)
  ctx.strokeStyle = locked ? palette.lineLocked(0.58 + pulse * 0.4) : palette.lineSoft(0.28 + frac * 0.45);
  ctx.lineWidth = locked ? 2.4 : 1.3;
  ctx.setLineDash(locked ? [] : [6, 5]);
  ctx.beginPath();
  ctx.moveTo(muzzleX, muzzleY);
  ctx.lineTo(0, muzzleY);
  ctx.stroke();
  ctx.setLineDash([]);

  // Converging plasma filaments pulling into the muzzle
  ctx.strokeStyle = palette.lineSoft(0.35 + frac * 0.45);
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 4; i++) {
    const a = age * 4.5 + i * (Math.PI * 0.5);
    const rOuter = 24 * (1 - frac * 0.55) + 4;
    const rInner = 4 + frac * 4;
    ctx.beginPath();
    ctx.moveTo(muzzleX + Math.cos(a) * rOuter, muzzleY + Math.sin(a) * rOuter);
    ctx.lineTo(muzzleX + Math.cos(a) * rInner, muzzleY + Math.sin(a) * rInner);
    ctx.stroke();
  }

  // Radial charging core orb
  const cr = 7 + frac * 18;
  const g = ctx.createRadialGradient(muzzleX, muzzleY, 1, muzzleX, muzzleY, cr);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.45, palette.orbMid);
  g.addColorStop(1, palette.clear);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(muzzleX, muzzleY, cr, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function drawSoftPlasmaBeam(ctx, muzzleX, muzzleY, beamH, age, palette, sweepAngle = 0) {
  const outerHalf = Math.max(8, beamH * 0.92);
  const beamLen = Math.max(muzzleX + 40, 520);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.translate(muzzleX, muzzleY);
  if (sweepAngle !== 0) ctx.rotate(sweepAngle);

  // Feathered vertical plasma gradient across the beam lane (zero harsh box edges)
  const bg = ctx.createLinearGradient(0, -outerHalf, 0, outerHalf);
  bg.addColorStop(0, palette.clear);
  bg.addColorStop(0.22, palette.beamOuter);
  bg.addColorStop(0.42, palette.beamMid);
  bg.addColorStop(0.5, '#ffffff');
  bg.addColorStop(0.58, palette.beamMid);
  bg.addColorStop(0.78, palette.beamOuter);
  bg.addColorStop(1, palette.clear);
  ctx.fillStyle = bg;
  ctx.fillRect(-beamLen, Math.round(-outerHalf), beamLen, Math.round(outerHalf * 2));

  // Rippling arcade plasma core wave + energy rings traveling leftward
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
  ctx.lineWidth = Math.max(2, beamH * 0.16);
  ctx.lineCap = 'round';
  ctx.beginPath();
  const amp = Math.max(1.2, beamH * 0.12);
  for (let x = 0; x >= -beamLen; x -= 18) {
    const wy = Math.sin(x * 0.065 + age * 46) * amp;
    if (x === 0) ctx.moveTo(x, wy);
    else ctx.lineTo(x, wy);
  }
  ctx.stroke();

  const ringPhase = (age * 460) % 56;
  ctx.strokeStyle = palette.beamMid;
  ctx.lineWidth = 1.6;
  for (let rx = -ringPhase; rx > -beamLen; rx -= 56) {
    ctx.beginPath();
    ctx.ellipse(rx, 0, 3.2, Math.max(4, beamH * 0.44), 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Blazing radial muzzle corona
  const fg = ctx.createRadialGradient(0, 0, 2, 0, 0, 30);
  fg.addColorStop(0, '#ffffff');
  fg.addColorStop(0.42, palette.orbMid);
  fg.addColorStop(1, palette.clear);
  ctx.fillStyle = fg;
  ctx.beginPath();
  ctx.arc(0, 0, 30, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export const SIEGE_AMBER_PALETTE = {
  clear: 'rgba(255, 80, 15, 0)',
  laneSoft: 'rgba(255, 165, 55, 0.16)',
  laneLocked: 'rgba(255, 130, 30, 0.28)',
  lineSoft: (a) => `rgba(255, 200, 90, ${a.toFixed(3)})`,
  lineLocked: (a) => `rgba(255, 165, 45, ${a.toFixed(3)})`,
  orbMid: 'rgba(255, 155, 35, 0.9)',
  beamOuter: 'rgba(255, 95, 20, 0.62)',
  beamMid: 'rgba(255, 210, 95, 0.9)',
};

const BOW_CYAN_PALETTE = {
  clear: 'rgba(0, 140, 255, 0)',
  laneSoft: 'rgba(0, 220, 255, 0.15)',
  laneLocked: 'rgba(0, 235, 255, 0.28)',
  lineSoft: (a) => `rgba(110, 240, 255, ${a.toFixed(3)})`,
  lineLocked: (a) => `rgba(0, 235, 255, ${a.toFixed(3)})`,
  orbMid: 'rgba(0, 229, 255, 0.88)',
  beamOuter: 'rgba(0, 175, 255, 0.6)',
  beamMid: 'rgba(130, 248, 255, 0.9)',
};

const EMITTER_PALETTES = {
  cyan: {
    mid: 'rgba(0, 229, 255, 0.9)',
    clear: 'rgba(0, 180, 255, 0)',
    ring: (a) => `rgba(120, 248, 255, ${a.toFixed(3)})`,
  },
  magenta: {
    mid: 'rgba(255, 65, 165, 0.9)',
    clear: 'rgba(255, 35, 130, 0)',
    ring: (a) => `rgba(255, 140, 210, ${a.toFixed(3)})`,
  },
  amber: {
    mid: 'rgba(255, 195, 65, 0.92)',
    clear: 'rgba(255, 120, 20, 0)',
    ring: (a) => `rgba(255, 225, 130, ${a.toFixed(3)})`,
  },
};

function spawnEnemyCasing(world, x, y, count = 1) {
  if (!world.casings) return;
  for (let i = 0; i < count; i++) {
    world.casings.push({
      x: x + (Math.random() - 0.5) * 2,
      y: y + (Math.random() - 0.5) * 2,
      vx: 26 + Math.random() * 28,
      vy: -48 - Math.random() * 24,
      rot: Math.random() * Math.PI * 2,
      vrot: 10 + Math.random() * 8,
      life: 0.72,
      bounced: false,
    });
  }
}

function drawBallisticMuzzleFlash(ctx, world, x, y, angle, frac, scale = 0.75) {
  const alpha = clamp(frac, 0, 1);
  if (alpha <= 0) return;
  const clampedScale = Math.min(1.0, scale * (0.82 + 0.18 * alpha));
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.translate(Math.round(x), Math.round(y));

  // Soft feathered amber-white flash corona right at the barrel tip
  const rad = 5 + alpha * 7 * clampedScale;
  const g = ctx.createRadialGradient(0, 0, 1, 0, 0, rad);
  g.addColorStop(0, `rgba(255, 255, 240, ${(0.95 * alpha).toFixed(3)})`);
  g.addColorStop(0.45, `rgba(255, 175, 55, ${(0.82 * alpha).toFixed(3)})`);
  g.addColorStop(1, 'rgba(255, 95, 15, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, rad, 0, Math.PI * 2);
  ctx.fill();

  const mf = world.sprites?.fxMuzzleFlash;
  if (mf) {
    const mw = Math.round(mf.width * 0.5 * clampedScale);
    const mh = Math.round(mf.height * 0.5 * clampedScale);
    ctx.rotate(angle);
    ctx.globalAlpha = alpha;
    ctx.drawImage(mf, -2, Math.round(-mh * 0.5), mw, mh);
  }
  ctx.restore();
}

function drawEnergyEmitterVfx(ctx, x, y, frac, isDischarge, colorKey = 'cyan', baseRadius = 7) {
  const f = clamp(frac, 0, 1);
  if (f <= 0) return;
  const pal = EMITTER_PALETTES[colorKey] || EMITTER_PALETTES.cyan;
  const rx = Math.round(x);
  const ry = Math.round(y);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  if (isDischarge) {
    const rad = baseRadius * (0.7 + f * 0.95);
    const g = ctx.createRadialGradient(rx, ry, 1, rx, ry, rad);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.42, pal.mid);
    g.addColorStop(1, pal.clear);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(rx, ry, rad, 0, Math.PI * 2);
    ctx.fill();

    // Expanding crisp discharge ring
    ctx.strokeStyle = pal.ring(f * 0.85);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(rx, ry, baseRadius * (0.55 + (1 - f) * 0.85), 0, Math.PI * 2);
    ctx.stroke();
  } else {
    // Pre-fire charge swell + tightening ring
    const rad = 3.5 + f * baseRadius;
    const g = ctx.createRadialGradient(rx, ry, 1, rx, ry, rad);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.5, pal.mid);
    g.addColorStop(1, pal.clear);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(rx, ry, rad, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = pal.ring(0.32 + f * 0.55);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(rx, ry, Math.max(2.5, (baseRadius + 3) * (1 - f * 0.62)), 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawMissileBayVfx(ctx, x, y, frac, isLaunch, baseRadius = 9) {
  const f = clamp(frac, 0, 1);
  if (f <= 0) return;
  const rx = Math.round(x);
  const ry = Math.round(y);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  if (isLaunch) {
    const rad = baseRadius * (0.75 + f * 0.95);
    const g = ctx.createRadialGradient(rx, ry, 1, rx, ry, rad);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.38, 'rgba(255, 195, 85, 0.95)');
    g.addColorStop(0.7, 'rgba(255, 75, 95, 0.72)');
    g.addColorStop(1, 'rgba(255, 40, 80, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(rx, ry, rad, 0, Math.PI * 2);
    ctx.fill();
  } else {
    const ringR = Math.max(3, (baseRadius + 3) - f * (baseRadius - 2));
    ctx.strokeStyle = `rgba(255, 80, 130, ${(0.48 + f * 0.52).toFixed(3)})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(rx, ry, ringR, 0, Math.PI * 2);
    ctx.stroke();

    const rad = 4.5 + f * (baseRadius * 0.65);
    const g = ctx.createRadialGradient(rx, ry, 1, rx, ry, rad);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.5, 'rgba(255, 65, 115, 0.88)');
    g.addColorStop(1, 'rgba(255, 40, 95, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(rx, ry, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// =========================================================
// STAGE 2 ENEMIES — VIPER-CLASS ORBITAL STRIKE FORCE
// =========================================================

class SpectreHunterDrone {
  constructor(x, y, swoopDir = 1) {
    this.x = x;
    this.y = y;
    this.baseY = y;
    this.swoopDir = swoopDir;
    this.hp = 38;
    this.maxHp = 38;
    this.radius = 12;
    this.age = 0;
    this.fireCd = 0.55 + Math.random() * 0.45;
    this.hitFlash = 0;
    this.recoil = 0;
    this.muzzleFlash = 0;
    this.muzzleAim = Math.PI;
    this.vy = 0;
    this.dead = false;
  }

  hitTest(x, y, r) {
    return Math.abs(x - this.x) <= 15 + r && Math.abs(y - this.y) <= 12 + r;
  }

  takeDamage(dmg, world) {
    this.hp -= dmg;
    this.hitFlash = 0.08;
    this.x += 2.6;
    if (this.hp <= 0 && !this.dead) {
      this.dead = true;
      world.spawnExplosion(this.x, this.y, 14, false);
      world.registerKill(this.x, this.y, 260);
    }
  }

  update(dt, world) {
    this.age += dt;
    if (this.hitFlash > 0) this.hitFlash -= dt;
    if (this.recoil > 0) this.recoil = Math.max(0, this.recoil - dt * 20);
    if (this.muzzleFlash > 0) this.muzzleFlash = Math.max(0, this.muzzleFlash - dt);

    const prevY = this.y;
    const spd = this.x > 330 ? 150 : this.x > 190 ? 94 : 162;
    this.x -= spd * dt;
    this.y = clamp(this.baseY + Math.sin(this.age * 3.2) * 32 * this.swoopDir, 34, TRAIN_DECK_Y - 28);
    this.vy = (this.y - prevY) / Math.max(0.001, dt);

    this.fireCd -= dt;
    if (this.fireCd <= 0 && this.x > world.player.x + 36 && this.x < WIDTH - 26) {
      this.fireCd = 1.35;
      const pitch = clamp(-this.vy * 0.0024, -0.32, 0.32);
      const cosP = Math.cos(pitch);
      const sinP = Math.sin(pitch);
      const mx = this.x + (-18) * cosP - 9 * sinP;
      const my = this.y + (-18) * sinP + 9 * cosP;
      const bx = this.x + (-7) * cosP - 8 * sinP;
      const by = this.y + (-7) * sinP + 8 * cosP;
      const ang = Math.atan2(world.player.y - my, world.player.x - mx);
      this.recoil = 3.2;
      this.muzzleFlash = 0.095;
      this.muzzleAim = ang;
      for (const off of [-0.09, 0.09]) {
        world.spawnEnemyBullet(
          mx,
          my,
          Math.cos(ang + off) * 138,
          Math.sin(ang + off) * 138,
          'tracer',
          3.3
        );
      }
      spawnEnemyCasing(world, bx, by, 1);
    }

    if (this.x < -38) this.dead = true;
  }

  render(ctx, world) {
    const spr = world.sprites.enemySpectre;
    if (!spr) return;
    const sw = spr.width * 0.5;
    const sh = spr.height * 0.5;
    const pitch = clamp(-this.vy * 0.0024, -0.32, 0.32);

    ctx.save();
    ctx.translate(Math.round(this.x), Math.round(this.y));
    ctx.rotate(pitch);
    ctx.translate(Math.round(this.recoil), 0);

    const tSpr = world.sprites.fxThrusterOrange;
    if (tSpr) {
      const sc = 0.48 + 0.12 * Math.sin(this.age * 48);
      const tw = Math.round(tSpr.width * 0.5 * sc);
      const th = Math.round(tSpr.height * 0.5 * sc);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.translate(Math.round(sw * 0.42), 0);
      ctx.scale(-1, Math.floor(this.age * 28) % 2 === 0 ? 1 : -1);
      ctx.drawImage(tSpr, -tw, Math.round(-th / 2), tw, th);
      ctx.restore();
    }

    ctx.drawImage(spr, Math.round(-sw / 2), Math.round(-sh / 2), sw, sh);
    if (this.fireCd <= 0.22 && this.x > world.player.x + 36 && this.x < WIDTH - 22) {
      const frac = 1 - clamp(this.fireCd / 0.22, 0, 1);
      drawEnergyEmitterVfx(ctx, -18, 9, frac * 0.55, false, 'amber', 4.5);
    }
    if (this.muzzleFlash > 0) {
      drawBallisticMuzzleFlash(ctx, world, -18, 9, this.muzzleAim - pitch, this.muzzleFlash / 0.095, 0.58);
    }
    if (this.hitFlash > 0) {
      const wm = world.sprites.whiteMasks?.enemySpectre || spr;
      ctx.save();
      ctx.globalAlpha = 0.85;
      ctx.drawImage(wm, Math.round(-sw / 2), Math.round(-sh / 2), sw, sh);
      ctx.restore();
    }
    ctx.restore();
  }
}

// Orbital Ferris-Wheel Formation Drone: drops in from the top of the screen & rotates in a tight ring!
class SpectreWheelDrone {
  constructor(hub, slotIndex, totalSlots) {
    this.hub = hub;
    this.slotIndex = slotIndex;
    this.baseAngle = (slotIndex / totalSlots) * Math.PI * 2;
    this.x = hub.x + Math.cos(this.baseAngle) * hub.radius;
    this.y = hub.y + Math.sin(this.baseAngle) * hub.radius;
    this.hp = 26;
    this.maxHp = 26;
    this.radius = 12;
    this.age = 0;
    this.vy = 0;
    this.fireCd = 0.6;
    this.hitFlash = 0;
    this.recoil = 0;
    this.muzzleFlash = 0;
    this.muzzleAim = Math.PI;
    this.dead = false;
  }

  hitTest(x, y, r) {
    return Math.abs(x - this.x) <= 14 + r && Math.abs(y - this.y) <= 11 + r;
  }

  takeDamage(dmg, world) {
    this.hp -= dmg;
    this.hitFlash = 0.08;
    if (this.hp <= 0 && !this.dead) {
      this.dead = true;
      world.spawnExplosion(this.x, this.y, 13, false);
      this.hub.aliveCount--;
      if (this.hub.aliveCount <= 0 && !this.hub.bonusAwarded) {
        this.hub.bonusAwarded = true;
        world.registerKill(this.x, this.y, 1200, 'WHEEL WIPE +1200');
        audio.playPickup();
      } else {
        world.registerKill(this.x, this.y, 240);
      }
    }
  }

  update(dt, world) {
    this.age += dt;
    if (this.hitFlash > 0) this.hitFlash -= dt;
    if (this.recoil > 0) this.recoil = Math.max(0, this.recoil - dt * 20);
    if (this.muzzleFlash > 0) this.muzzleFlash = Math.max(0, this.muzzleFlash - dt);

    // Advance the shared Ferris-wheel hub once per simulation tick
    if (this.hub.lastTick !== world.stageTime) {
      this.hub.lastTick = world.stageTime;
      this.hub.age += dt;
      if (this.hub.globalFireCd > 0) this.hub.globalFireCd -= dt;

      if (this.hub.age < 1.35) {
        // Phase A: Swoop down smoothly from the top of the screen while spinning
        const p = clamp(this.hub.age / 1.35, 0, 1);
        const ease = 1 - Math.pow(1 - p, 3);
        this.hub.x = this.hub.startX + (this.hub.targetX - this.hub.startX) * ease;
        this.hub.y = this.hub.startY + (this.hub.targetY - this.hub.startY) * ease;
        this.hub.angle += this.hub.spinSpeed * 1.15 * dt;
      } else if (this.hub.age < 6.8) {
        // Phase B: Steady Ferris-wheel rotation while gently drifting left & bobbing
        const holdT = this.hub.age - 1.35;
        this.hub.x -= 14 * dt;
        this.hub.y = this.hub.targetY + Math.sin(holdT * 1.35) * 11;
        this.hub.angle += this.hub.spinSpeed * dt;
      } else {
        // Phase C: Peel off smoothly to the left while spinning faster
        this.hub.x -= 135 * dt;
        this.hub.y -= 18 * dt;
        this.hub.angle += this.hub.spinSpeed * 1.35 * dt;
      }
    }

    const prevY = this.y;
    const ang = this.baseAngle + this.hub.angle;
    this.x = this.hub.x + Math.cos(ang) * this.hub.radius;
    this.y = this.hub.y + Math.sin(ang) * this.hub.radius;
    this.vy = (this.y - prevY) / Math.max(0.001, dt);

    // Rhythmic firing as each drone swings through the front-left apex of the wheel
    if (this.fireCd > 0) this.fireCd -= dt;
    if (
      this.hub.age > 1.05 &&
      this.hub.age < 6.6 &&
      this.fireCd <= 0 &&
      this.hub.globalFireCd <= 0 &&
      Math.cos(ang) < -0.82 &&
      this.y > 20 &&
      this.y < TRAIN_DECK_Y - 18 &&
      this.x > world.player.x + 36 &&
      this.x < WIDTH - 18
    ) {
      this.fireCd = 1.65;
      this.hub.globalFireCd = 0.44;
      const pitch = clamp(-this.vy * 0.0022, -0.3, 0.3);
      const cosP = Math.cos(pitch);
      const sinP = Math.sin(pitch);
      const mx = this.x + (-18) * cosP - 9 * sinP;
      const my = this.y + (-18) * sinP + 9 * cosP;
      const bx = this.x + (-7) * cosP - 8 * sinP;
      const by = this.y + (-7) * sinP + 8 * cosP;
      const aim = Math.atan2(world.player.y - my, world.player.x - mx);
      this.recoil = 3.0;
      this.muzzleFlash = 0.095;
      this.muzzleAim = aim;
      world.spawnEnemyBullet(
        mx,
        my,
        Math.cos(aim) * 140,
        Math.sin(aim) * 140,
        'tracer',
        3.2
      );
      spawnEnemyCasing(world, bx, by, 1);
    }

    if (this.hub.age > 6.8 && this.x < -42) {
      this.dead = true;
    }
  }

  render(ctx, world) {
    if (this.y < -30) return;
    const spr = world.sprites.enemySpectre;
    if (!spr) return;
    const sw = spr.width * 0.5;
    const sh = spr.height * 0.5;
    const pitch = clamp(-this.vy * 0.0022, -0.3, 0.3);

    ctx.save();
    ctx.translate(Math.round(this.x), Math.round(this.y));
    ctx.rotate(pitch);
    ctx.translate(Math.round(this.recoil), 0);

    const tSpr = world.sprites.fxThrusterOrange;
    if (tSpr) {
      const sc = 0.44 + 0.1 * Math.sin(this.age * 46 + this.slotIndex);
      const tw = Math.round(tSpr.width * 0.5 * sc);
      const th = Math.round(tSpr.height * 0.5 * sc);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.translate(Math.round(sw * 0.42), 0);
      ctx.scale(-1, Math.floor(this.age * 28) % 2 === 0 ? 1 : -1);
      ctx.drawImage(tSpr, -tw, Math.round(-th / 2), tw, th);
      ctx.restore();
    }

    ctx.drawImage(spr, Math.round(-sw / 2), Math.round(-sh / 2), sw, sh);
    if (this.muzzleFlash > 0) {
      drawBallisticMuzzleFlash(ctx, world, -18, 9, this.muzzleAim - pitch, this.muzzleFlash / 0.095, 0.56);
    }
    if (this.hitFlash > 0) {
      const wm = world.sprites.whiteMasks?.enemySpectre || spr;
      ctx.save();
      ctx.globalAlpha = 0.85;
      ctx.drawImage(wm, Math.round(-sw / 2), Math.round(-sh / 2), sw, sh);
      ctx.restore();
    }
    ctx.restore();
  }
}

// Top-Entry Dive Ribbon Drone: follow-the-leader S-curve fleet swooping down from the top edge!
class SpectreRibbonDrone {
  constructor(squad, index, entryX, diveDepth) {
    this.squad = squad;
    this.index = index;
    this.delay = index * 0.23;
    this.entryX = entryX;
    this.diveDepth = diveDepth;
    this.x = entryX;
    this.y = -28;
    this.hp = 24;
    this.maxHp = 24;
    this.radius = 12;
    this.age = 0;
    this.vy = 0;
    this.fired = false;
    this.hitFlash = 0;
    this.recoil = 0;
    this.muzzleFlash = 0;
    this.muzzleAim = Math.PI;
    this.dead = false;
  }

  hitTest(x, y, r) {
    if (this.age < this.delay || this.y < -12) return false;
    return Math.abs(x - this.x) <= 14 + r && Math.abs(y - this.y) <= 11 + r;
  }

  takeDamage(dmg, world) {
    this.hp -= dmg;
    this.hitFlash = 0.08;
    if (this.hp <= 0 && !this.dead) {
      this.dead = true;
      world.spawnExplosion(this.x, this.y, 13, false);
      this.squad.aliveCount--;
      if (this.squad.aliveCount <= 0 && !this.squad.bonusAwarded) {
        this.squad.bonusAwarded = true;
        world.registerKill(this.x, this.y, 900, 'FLEET WIPE +900');
        audio.playPickup();
      } else {
        world.registerKill(this.x, this.y, 220);
      }
    }
  }

  update(dt, world) {
    this.age += dt;
    if (this.hitFlash > 0) this.hitFlash -= dt;
    if (this.recoil > 0) this.recoil = Math.max(0, this.recoil - dt * 20);
    if (this.muzzleFlash > 0) this.muzzleFlash = Math.max(0, this.muzzleFlash - dt);
    if (this.age < this.delay) return;

    const t = this.age - this.delay;
    const prevY = this.y;
    // Parametric swoop: drop in from top, loop across mid-arena, pull up and exit left
    this.x = this.entryX - t * 112 + Math.sin(t * 2.4) * 28;
    this.y = -24 + Math.min(1, t * 0.72) * (this.diveDepth + 24) - Math.sin(t * 2.15) * 42;
    this.y = Math.min(this.y, TRAIN_DECK_Y - 26);
    this.vy = (this.y - prevY) / Math.max(0.001, dt);

    if (!this.fired && t > 1.15 && this.x > world.player.x + 36 && this.x < WIDTH - 20 && this.y > 24) {
      this.fired = true;
      const pitch = clamp(-this.vy * 0.0022, -0.34, 0.34);
      const cosP = Math.cos(pitch);
      const sinP = Math.sin(pitch);
      const mx = this.x + (-18) * cosP - 9 * sinP;
      const my = this.y + (-18) * sinP + 9 * cosP;
      const bx = this.x + (-7) * cosP - 8 * sinP;
      const by = this.y + (-7) * sinP + 8 * cosP;
      const aim = Math.atan2(world.player.y - my, world.player.x - mx);
      this.recoil = 3.0;
      this.muzzleFlash = 0.095;
      this.muzzleAim = aim;
      world.spawnEnemyBullet(
        mx,
        my,
        Math.cos(aim) * 136,
        Math.sin(aim) * 136,
        'tracer',
        3.2
      );
      spawnEnemyCasing(world, bx, by, 1);
    }

    if (this.x < -42) this.dead = true;
  }

  render(ctx, world) {
    if (this.age < this.delay || this.y < -30) return;
    const spr = world.sprites.enemySpectre;
    if (!spr) return;
    const sw = spr.width * 0.5;
    const sh = spr.height * 0.5;
    const pitch = clamp(-this.vy * 0.0022, -0.34, 0.34);

    ctx.save();
    ctx.translate(Math.round(this.x), Math.round(this.y));
    ctx.rotate(pitch);
    ctx.translate(Math.round(this.recoil), 0);

    const tSpr = world.sprites.fxThrusterOrange;
    if (tSpr) {
      const sc = 0.46 + 0.1 * Math.sin(this.age * 46 + this.index);
      const tw = Math.round(tSpr.width * 0.5 * sc);
      const th = Math.round(tSpr.height * 0.5 * sc);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.translate(Math.round(sw * 0.42), 0);
      ctx.scale(-1, Math.floor(this.age * 28) % 2 === 0 ? 1 : -1);
      ctx.drawImage(tSpr, -tw, Math.round(-th / 2), tw, th);
      ctx.restore();
    }

    ctx.drawImage(spr, Math.round(-sw / 2), Math.round(-sh / 2), sw, sh);
    if (this.muzzleFlash > 0) {
      drawBallisticMuzzleFlash(ctx, world, -18, 9, this.muzzleAim - pitch, this.muzzleFlash / 0.095, 0.56);
    }
    if (this.hitFlash > 0) {
      const wm = world.sprites.whiteMasks?.enemySpectre || spr;
      ctx.save();
      ctx.globalAlpha = 0.85;
      ctx.drawImage(wm, Math.round(-sw / 2), Math.round(-sh / 2), sw, sh);
      ctx.restore();
    }
    ctx.restore();
  }
}

// Regular Elite Enemy: Viper Missile-Carrier Drone (launches shootable crimson homing missiles!)
export class ViperMissileCarrier {
  constructor(y = 84) {
    this.x = WIDTH + 40;
    this.y = y;
    this.baseY = y;
    this.hp = 260;
    this.maxHp = 260;
    this.radius = 20;
    this.age = 0;
    this.salvoCd = 1.25;
    this.lockTimer = 0;
    this.nextFromTop = true;
    this.salvoToggle = 0;
    this.hitFlash = 0;
    this.recoil = 0;
    this.launchFlash = 0;
    this.lastLaunchTop = true;
    this.dead = false;
  }

  getBankTilt() {
    return Math.cos(this.age * 2.1) * 0.085 + this.recoil * 0.026;
  }

  getPodPos(fromTop) {
    const tilt = this.getBankTilt();
    const cosT = Math.cos(tilt);
    const sinT = Math.sin(tilt);
    const lx = -10;
    const ly = fromTop ? -14 : 14;
    return {
      x: this.x + this.recoil + lx * cosT - ly * sinT,
      y: this.y + lx * sinT + ly * cosT,
    };
  }

  hitTest(x, y, r) {
    return Math.abs(x - this.x) <= 24 + r && Math.abs(y - this.y) <= 17 + r;
  }

  takeDamage(dmg, world) {
    this.hp -= dmg;
    this.hitFlash = 0.08;
    if (this.hp <= 0 && !this.dead) {
      this.dead = true;
      world.spawnExplosion(this.x, this.y, 18, true);
      world.registerKill(this.x, this.y, 750, 'VIPER DOWN');
    }
  }

  update(dt, world) {
    this.age += dt;
    if (this.hitFlash > 0) this.hitFlash -= dt;
    if (this.launchFlash > 0) this.launchFlash = Math.max(0, this.launchFlash - dt);
    if (this.recoil > 0) this.recoil = Math.max(0, this.recoil - dt * 16);
    if (this.hp < this.maxHp * 0.45 && Math.random() < 0.28) {
      world.spawnSmoke(this.x + 8, this.y - 4, -36, -12, 4.2);
    }

    // Cruise into firing lane, hold briefly while launching homing missiles, then drift left
    if (this.x > 335) {
      this.x -= 82 * dt;
    } else if (this.age < 7.2) {
      this.x += Math.sin(this.age * 1.4) * 18 * dt;
    } else {
      this.x -= 76 * dt;
    }
    this.y = clamp(this.baseY + Math.sin(this.age * 2.1) * 18, 42, TRAIN_DECK_Y - 52);

    if (this.lockTimer > 0) {
      this.lockTimer -= dt;
      if (this.lockTimer <= 0 && this.x < WIDTH - 18 && this.x > 54) {
        this.salvoCd = 2.15;
        const fromTop = this.nextFromTop;
        const pod = this.getPodPos(fromTop);
        this.recoil = 3.6;
        this.launchFlash = 0.16;
        this.lastLaunchTop = fromTop;
        // Horizontal upper/lower missile racks on Viper fire straight horizontally LEFT off the rails!
        const launchAng = Math.PI + (fromTop ? 0.05 : -0.05);
        world.enemies.push(new EnemyHomingMissile(pod.x, pod.y, launchAng));
        world.spawnSmoke(pod.x + 4, pod.y, 26, fromTop ? -8 : 8, 3.8, true);
        world.spawnSparks(pod.x, pod.y, 3, PALETTE.f2, -32, fromTop ? -6 : 6);
        audio.playMissileLaunch();
      }
    } else {
      this.salvoCd -= dt;
      if (this.salvoCd <= 0 && this.x < WIDTH - 26 && this.x > 72) {
        if (countActiveMissiles(world) < 3) {
          this.nextFromTop = this.salvoToggle++ % 2 === 0;
          this.lockTimer = 0.34;
          audio.playMissileLock?.();
        } else {
          this.salvoCd = 0.75;
        }
      }
    }

    if (this.hp < this.maxHp * 0.45 && Math.random() < 0.25) {
      world.spawnSmoke(this.x + 8, this.y - 4, -40, -18, 4.5);
    }

    if (this.x < -52) this.dead = true;
  }

  render(ctx, world) {
    const spr = world.sprites.enemyViper;
    if (!spr) return;
    const sw = spr.width * 0.5;
    const sh = spr.height * 0.5;
    const rx = Math.round(this.x + this.recoil);
    const ry = Math.round(this.y);
    const bankTilt = this.getBankTilt();

    ctx.save();
    ctx.translate(rx, ry);
    ctx.rotate(bankTilt);

    // Animated twin rear exhaust thruster flames
    const tSpr = world.sprites.fxThrusterOrange;
    if (tSpr) {
      for (const yOff of [-6, 6]) {
        const sc = 0.44 + 0.14 * Math.sin(this.age * 46 + yOff);
        const tw = Math.round(tSpr.width * 0.5 * sc);
        const th = Math.round(tSpr.height * 0.5 * sc);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.translate(Math.round(sw * 0.42), yOff);
        ctx.scale(-1, Math.floor(this.age * 28 + yOff) % 2 === 0 ? 1 : -1);
        ctx.drawImage(tSpr, -tw, Math.round(-th / 2), tw, th);
        ctx.restore();
      }
    }

    ctx.drawImage(spr, Math.round(-sw / 2), Math.round(-sh / 2), sw, sh);
    if (this.hitFlash > 0) {
      const wm = world.sprites.whiteMasks?.enemyViper || spr;
      ctx.save();
      ctx.globalAlpha = 0.85;
      ctx.drawImage(wm, Math.round(-sw / 2), Math.round(-sh / 2), sw, sh);
      ctx.restore();
    }
    ctx.restore();

    if (this.lockTimer > 0) {
      const frac = 1 - clamp(this.lockTimer / 0.34, 0, 1);
      const pod = this.getPodPos(this.nextFromTop);
      drawMissileBayVfx(ctx, pod.x, pod.y, frac, false, 9);
    }
    if (this.launchFlash > 0) {
      const pod = this.getPodPos(this.lastLaunchTop);
      drawMissileBayVfx(ctx, pod.x, pod.y, this.launchFlash / 0.16, true, 10);
    }
  }
}

// Paired Gundam-funnel inspired Laser Emitter Drones that project a telegraphed energy tether between them!
class AegisLaserDrone {
  constructor(x, y, partner = null) {
    this.x = x;
    this.y = y;
    this.baseY = y;
    this.partner = partner;
    this.isLeader = !partner;
    this.hp = 46;
    this.maxHp = 46;
    this.radius = 11;
    this.age = 0;
    this.hitFlash = 0;
    this.recoil = 0;
    this.fireFlash = 0;
    this.dead = false;
    this.beamState = 'idle'; // 'idle' | 'charge' | 'fire'
    this.beamTimer = 1.1;
    this.fireCd = 1.35;
  }

  hitTest(x, y, r) {
    const dx = x - this.x;
    const dy = y - this.y;
    return dx * dx + dy * dy <= (this.radius + r) ** 2;
  }

  takeDamage(dmg, world) {
    this.hp -= dmg;
    this.hitFlash = 0.08;
    if (this.hp <= 0 && !this.dead) {
      this.dead = true;
      world.spawnExplosion(this.x, this.y, 14, false);
      world.registerKill(this.x, this.y, 320);
    }
  }

  update(dt, world) {
    this.age += dt;
    if (this.hitFlash > 0) this.hitFlash -= dt;
    if (this.recoil > 0) this.recoil = Math.max(0, this.recoil - dt * 18);
    if (this.fireFlash > 0) this.fireFlash = Math.max(0, this.fireFlash - dt);

    this.x -= 64 * dt;
    this.y = this.baseY + Math.sin(this.age * 2.6) * 8;

    const hasPartner = this.partner && !this.partner.dead;
    if (this.isLeader && hasPartner) {
      this.beamTimer -= dt;
      if (this.beamState === 'idle' && this.beamTimer <= 0 && this.x < WIDTH - 40 && this.x > 64) {
        this.beamState = 'charge';
        this.beamTimer = 0.82;
      } else if (this.beamState === 'charge' && this.beamTimer <= 0) {
        this.beamState = 'fire';
        this.beamTimer = 0.92;
        audio.playPlasma(true);
      } else if (this.beamState === 'fire') {
        // Check vertical tether beam collision with player!
        const p = world.player;
        if (!world.gameOver && !p.isDying && p.invulnTimer <= 0) {
          const minY = Math.min(this.y, this.partner.y);
          const maxY = Math.max(this.y, this.partner.y);
          if (Math.abs(p.x - this.x) <= 10 && p.y >= minY && p.y <= maxY) {
            p.takeHit(this.x, p.y, 'bullet');
          }
        }
        if (this.beamTimer <= 0) {
          this.beamState = 'idle';
          this.beamTimer = 1.45;
        }
      }
    } else {
      // Solo fallback: fire aimed cyan funnel bolts from the front emitter lens
      this.beamState = 'idle';
      this.fireCd -= dt;
      if (this.fireCd <= 0 && this.x > world.player.x + 32 && this.x < WIDTH - 24) {
        this.fireCd = 1.45;
        const mx = this.x - 11 + this.recoil;
        const my = this.y + 1;
        const ang = Math.atan2(world.player.y - my, world.player.x - mx);
        this.recoil = 2.6;
        this.fireFlash = 0.13;
        world.spawnEnemyBullet(mx, my, Math.cos(ang) * 124, Math.sin(ang) * 124, 'cyan', 3.4);
      }
    }

    if (this.x < -34) this.dead = true;
  }

  render(ctx, world) {
    // Draw tethered laser barrier BEFORE drone sprites so emitters sit cleanly on top
    if (this.isLeader && this.partner && !this.partner.dead) {
      const bx = Math.round(this.x);
      const y1 = Math.round(this.y);
      const y2 = Math.round(this.partner.y);
      if (this.beamState === 'charge') {
        const pulse = 0.5 + 0.5 * Math.sin(this.age * 36);
        const frac = 1 - clamp(this.beamTimer / 0.82, 0, 1);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = `rgba(255, 60, 145, ${(0.35 + pulse * 0.45).toFixed(3)})`;
        ctx.lineWidth = this.beamTimer < 0.28 ? 2.0 : 1.2;
        ctx.setLineDash(this.beamTimer < 0.28 ? [] : [4, 4]);
        ctx.beginPath();
        ctx.moveTo(bx, y1);
        ctx.lineTo(bx, y2);
        ctx.stroke();
        ctx.setLineDash([]);
        for (const ey of [y1, y2]) {
          const r = 5 + frac * 7;
          const eg = ctx.createRadialGradient(bx, ey, 1, bx, ey, r);
          eg.addColorStop(0, '#ffffff');
          eg.addColorStop(0.5, 'rgba(255, 55, 145, 0.85)');
          eg.addColorStop(1, 'rgba(255, 40, 130, 0)');
          ctx.fillStyle = eg;
          ctx.beginPath();
          ctx.arc(bx, ey, r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      } else if (this.beamState === 'fire') {
        const flicker = 0.85 + 0.15 * Math.sin(this.age * 60);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = `rgba(255, 42, 133, ${(0.7 * flicker).toFixed(3)})`;
        ctx.lineWidth = 9;
        ctx.beginPath();
        ctx.moveTo(bx, y1);
        ctx.lineTo(bx, y2);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(bx, y1);
        ctx.lineTo(bx, y2);
        ctx.stroke();
        for (const ey of [y1, y2]) {
          const eg = ctx.createRadialGradient(bx, ey, 1, bx, ey, 11);
          eg.addColorStop(0, '#ffffff');
          eg.addColorStop(0.5, 'rgba(255, 55, 145, 0.85)');
          eg.addColorStop(1, 'rgba(255, 40, 130, 0)');
          ctx.fillStyle = eg;
          ctx.beginPath();
          ctx.arc(bx, ey, 11, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    const spr = world.sprites.enemyLaserDrone;
    if (!spr) return;
    const sw = spr.width * 0.5;
    const sh = spr.height * 0.5;
    const rx = Math.round(this.x + this.recoil);
    const dx = Math.round(rx - sw / 2);
    const dy = Math.round(this.y - sh / 2);
    ctx.drawImage(spr, dx, dy, sw, sh);

    // Front energy emitter lens pre-fire charge glow & crisp cyan discharge flash
    const hasPartner = this.partner && !this.partner.dead;
    const firesSolo = !this.isLeader || !hasPartner;
    const lensX = rx - 11;
    const lensY = this.y + 1;
    if (firesSolo && this.fireCd <= 0.3 && this.x > world.player.x + 32 && this.x < WIDTH - 24) {
      const frac = 1 - clamp(this.fireCd / 0.3, 0, 1);
      drawEnergyEmitterVfx(ctx, lensX, lensY, frac, false, 'cyan', 6.5);
    }
    if (this.fireFlash > 0) {
      drawEnergyEmitterVfx(ctx, lensX, lensY, this.fireFlash / 0.13, true, 'cyan', 8);
    }

    // Active tether emitter node glow on top of facing drone edge
    if (this.isLeader && hasPartner && (this.beamState === 'charge' || this.beamState === 'fire')) {
      const topY = Math.min(this.y, this.partner.y) + 9;
      const botY = Math.max(this.y, this.partner.y) - 9;
      const frac = this.beamState === 'fire' ? 1 : 1 - clamp(this.beamTimer / 0.82, 0, 1);
      drawEnergyEmitterVfx(ctx, this.x, topY, frac, this.beamState === 'fire', 'magenta', 6.5);
      drawEnergyEmitterVfx(ctx, this.x, botY, frac, this.beamState === 'fire', 'magenta', 6.5);
    }

    if (this.hitFlash > 0) {
      const wm = world.sprites.whiteMasks?.enemyLaserDrone || spr;
      ctx.save();
      ctx.globalAlpha = 0.85;
      ctx.drawImage(wm, dx, dy, sw, sh);
      ctx.restore();
    }
  }
}

// Bolted Skyway Deck Defense Turret equipped with cycling Cyan Energy Shield & Homing Missiles!
class SkywayMissileTurret {
  constructor(x) {
    this.x = x;
    this.y = TRAIN_DECK_Y - 18;
    this.hp = 96;
    this.maxHp = 96;
    this.radius = 18;
    this.age = 0;
    this.shieldUp = true;
    this.shieldTimer = 1.35;
    this.preDropLocked = false;
    this.fireCd = 0.85;
    this.hitFlash = 0;
    this.recoil = 0;
    this.missileFlash = 0;
    this.boltFlash = 0;
    this.dead = false;
  }

  getPodPos(world) {
    const spr = world?.sprites?.skywayTurret;
    const sh = spr ? spr.height * 0.5 : 44;
    const rx = this.x + this.recoil * 0.4;
    const dy = TRAIN_DECK_Y - sh + 2;
    return { x: rx - 9, y: dy + 9 };
  }

  hitTest(x, y, r) {
    return Math.abs(x - this.x) <= 20 + r && Math.abs(y - this.y) <= 18 + r;
  }

  takeDamage(dmg, world, heavy = false, hx = null, hy = null) {
    if (this.shieldUp && !heavy) {
      // Front cyan energy shield deflects light primary fire (pierced by Heavy/Railgun/Overheat/Mortar!)
      world.spawnSparks(hx !== null ? hx : this.x - 16, hy !== null ? hy : this.y, 4, PALETTE.c2, -75, -25);
      audio.playShieldDeflect?.();
      return;
    }
    this.hp -= dmg;
    this.hitFlash = 0.08;
    if (this.hp <= 0 && !this.dead) {
      this.dead = true;
      world.spawnExplosion(this.x, this.y, 18, true, true);
      world.registerKill(this.x, this.y, 480, 'SHIELD TURRET');
    }
  }

  update(dt, world) {
    this.age += dt;
    if (this.hitFlash > 0) this.hitFlash -= dt;
    if (this.missileFlash > 0) this.missileFlash = Math.max(0, this.missileFlash - dt);
    if (this.boltFlash > 0) this.boltFlash = Math.max(0, this.boltFlash - dt);
    if (this.recoil > 0) this.recoil = Math.max(0, this.recoil - dt * 18);

    this.x -= 52 * dt;

    // Cycle front energy shield up/down with clear 0.45s pre-drop flicker + missile lock telegraph
    this.shieldTimer -= dt;
    if (this.shieldUp && !this.preDropLocked && this.shieldTimer <= 0.45) {
      this.preDropLocked = true;
      if (this.x > 48 && this.x < WIDTH - 20 && countActiveMissiles(world) < 3) {
        audio.playMissileLock?.();
      }
    }
    if (this.shieldTimer <= 0) {
      this.shieldUp = !this.shieldUp;
      this.preDropLocked = false;
      this.shieldTimer = this.shieldUp ? 1.65 : 2.15;
      if (!this.shieldUp && this.x > 44 && this.x < WIDTH - 22) {
        const pod = this.getPodPos(world);
        if (countActiveMissiles(world) < 3) {
          // Launch straight out along the 8-tube pod's exact ~25° up-left axis before banking!
          world.enemies.push(new EnemyHomingMissile(pod.x, pod.y, Math.PI + 0.44));
          world.spawnSmoke(pod.x + 3, pod.y + 2, 24, 14, 3.8, true);
          world.spawnSparks(pod.x, pod.y, 3, PALETTE.f2, -30, -18);
          this.recoil = 3.5;
          this.missileFlash = 0.16;
          audio.playMissileLaunch();
        } else {
          // Fallback aimed cyan bolt if missile cap is already reached
          const ang = Math.atan2(world.player.y - (pod.y + 1), world.player.x - pod.x);
          world.spawnEnemyBullet(pod.x, pod.y + 1, Math.cos(ang) * 128, Math.sin(ang) * 128, 'cyan', 3.4);
          this.recoil = 2.8;
          this.boltFlash = 0.13;
        }
      }
    }

    this.fireCd -= dt;
    if (this.fireCd <= 0 && !this.shieldUp && this.x > 44 && this.x < WIDTH - 22) {
      this.fireCd = 1.25;
      const pod = this.getPodPos(world);
      this.recoil = 3.0;
      this.boltFlash = 0.13;
      const ang = Math.atan2(world.player.y - (pod.y + 1), world.player.x - pod.x);
      world.spawnEnemyBullet(pod.x, pod.y + 1, Math.cos(ang) * 128, Math.sin(ang) * 128, 'cyan', 3.4);
    }

    if (this.hp < this.maxHp * 0.45 && Math.random() < 0.28) {
      world.spawnSmoke(this.x + 4, this.y - 8, -40, -18, 4.5);
    }

    if (this.x < -44) this.dead = true;
  }

  render(ctx, world) {
    const spr = world.sprites.skywayTurret;
    if (!spr) return;
    const sw = spr.width * 0.5;
    const sh = spr.height * 0.5;
    const rx = Math.round(this.x + this.recoil * 0.4);
    const dy = Math.round(TRAIN_DECK_Y - sh + 2);
    const dx = Math.round(rx - sw / 2);

    ctx.drawImage(spr, dx, dy, sw, sh);

    // Curved glowing cyan plasma energy shield arc + pre-drop flicker / pre-raise shimmer telegraph
    const sx = dx + 10;
    const sy = dy + sh * 0.52;
    if (this.shieldUp) {
      const preDrop = this.shieldTimer <= 0.45;
      const flicker = preDrop ? (Math.sin(this.age * 58) > -0.15 ? 1.0 : 0.2) : 1.0;
      const shAlpha = (0.48 + 0.2 * Math.sin(this.age * 16)) * flicker;
      const arcR = preDrop ? 19 - (1 - this.shieldTimer / 0.45) * 2.5 : 20;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      ctx.strokeStyle = preDrop
        ? `rgba(140, 245, 255, ${(shAlpha * 0.72).toFixed(3)})`
        : `rgba(0, 229, 255, ${(shAlpha * 0.55).toFixed(3)})`;
      ctx.lineWidth = preDrop ? 5 : 6;
      if (preDrop) ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(sx, sy, arcR, Math.PI * 0.68, Math.PI * 1.32);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = preDrop
        ? `rgba(255, 255, 255, ${(shAlpha * 0.95).toFixed(3)})`
        : `rgba(180, 252, 255, ${(shAlpha * 0.95).toFixed(3)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(sx, sy, arcR, Math.PI * 0.72, Math.PI * 1.28);
      ctx.stroke();

      // Crimson lock-on pulse on top 8-tube missile bay right before shield drops
      if (preDrop) {
        const frac = 1 - clamp(this.shieldTimer / 0.45, 0, 1);
        const pod = this.getPodPos(world);
        drawMissileBayVfx(ctx, pod.x, pod.y, frac, false, 9);
      }
      ctx.restore();
    } else if (this.shieldTimer <= 0.35) {
      // Subtle reforming cyan shimmer right before shield snaps back up
      const frac = 1 - clamp(this.shieldTimer / 0.35, 0, 1);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = `rgba(0, 229, 255, ${(0.22 + frac * 0.38).toFixed(3)})`;
      ctx.lineWidth = 2;
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.arc(sx, sy, 20, Math.PI * 0.72, Math.PI * 1.28);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    const pod = this.getPodPos(world);
    if (this.missileFlash > 0) {
      drawMissileBayVfx(ctx, pod.x, pod.y, this.missileFlash / 0.16, true, 10);
    }
    if (!this.shieldUp && this.fireCd <= 0.28 && this.x > 44 && this.x < WIDTH - 22) {
      const frac = 1 - clamp(this.fireCd / 0.28, 0, 1);
      drawEnergyEmitterVfx(ctx, pod.x, pod.y + 1, frac, false, 'cyan', 6.5);
    }
    if (this.boltFlash > 0) {
      drawEnergyEmitterVfx(ctx, pod.x, pod.y + 1, this.boltFlash / 0.13, true, 'cyan', 8);
    }

    if (this.hitFlash > 0) {
      const wm = world.sprites.whiteMasks?.skywayTurret || spr;
      ctx.save();
      ctx.globalAlpha = 0.85;
      ctx.drawImage(wm, dx, dy, sw, sh);
      ctx.restore();
    }
  }
}

// =========================================================
// SHOOTABLE ENEMY HOMING MISSILE (Intercept for Score + Heat!)
// =========================================================

export class EnemyHomingMissile {
  constructor(x, y, initAngle = Math.PI) {
    this.x = x;
    this.y = y;
    this.launchAngle = initAngle;
    // Start with slower rail-clear ejection speed along the exact launcher tube axis before igniting!
    this.vx = Math.cos(initAngle) * 72;
    this.vy = Math.sin(initAngle) * 72;
    this.railClearTime = 0.22;
    this.ignited = false;
    this.hp = 12;
    this.maxHp = 12;
    this.radius = 7;
    this.age = 0;
    this.maxAge = 4.0;
    this.hitFlash = 0;
    this.trail = [];
    this.dead = false;
    this.breakOnRam = false;
  }

  hitTest(x, y, r) {
    const dx = x - this.x;
    const dy = y - this.y;
    return dx * dx + dy * dy <= (this.radius + r) ** 2;
  }

  takeDamage(dmg, world) {
    this.hp -= dmg;
    this.hitFlash = 0.06;
    if (this.hp <= 0 && !this.dead) {
      this.dead = true;
      world.spawnExplosion(this.x, this.y, 10, false);
      world.registerKill(this.x, this.y, 250, 'INTERCEPT');
    }
  }

  update(dt, world) {
    this.age += dt;
    if (this.hitFlash > 0) this.hitFlash -= dt;

    const p = world.player;
    const cur = Math.atan2(this.vy, this.vx);
    if (this.age < this.railClearTime) {
      // Phase 1: Straight tube-clear ejection along launchAngle (zero premature sideways bending!)
      const spd = Math.min(118, Math.hypot(this.vx, this.vy) + 195 * dt);
      this.vx = Math.cos(this.launchAngle) * spd;
      this.vy = Math.sin(this.launchAngle) * spd;
      if (Math.random() < 0.78) {
        world.spawnSmoke(
          this.x - Math.cos(this.launchAngle) * 6,
          this.y - Math.sin(this.launchAngle) * 6,
          -Math.cos(this.launchAngle) * 34,
          -Math.sin(this.launchAngle) * 34,
          3.4,
          true
        );
      }
    } else {
      if (!this.ignited) {
        this.ignited = true;
        // Booster ignition puff once cleanly clear of the launcher tube!
        world.spawnSmoke(
          this.x - Math.cos(cur) * 8,
          this.y - Math.sin(cur) * 8,
          -Math.cos(cur) * 46,
          -Math.sin(cur) * 46,
          4.2,
          true
        );
      }
      // Phase 2: Smoothly steer toward the player for 2.4s, then fly straight so it's dodgeable AND shootable!
      if (this.age < 2.6 && !world.gameOver && !p.isDying) {
        const desired = Math.atan2(p.y - this.y, p.x - this.x);
        let diff = desired - cur;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const turn = clamp(diff, -2.55 * dt, 2.55 * dt);
        const spd = Math.min(188, Math.hypot(this.vx, this.vy) + 115 * dt);
        const na = cur + turn;
        this.vx = Math.cos(na) * spd;
        this.vy = Math.sin(na) * spd;
      }
      if (Math.random() < 0.52) {
        world.spawnSmoke(
          this.x - Math.cos(cur) * 8,
          this.y - Math.sin(cur) * 8,
          -Math.cos(cur) * 24,
          -Math.sin(cur) * 24,
          2.6,
          true
        );
      }
    }

    this.x += this.vx * dt;
    this.y += this.vy * dt;

    this.trail.push({ x: this.x, y: this.y });
    if (this.trail.length > 9) this.trail.shift();

    // Explode on contact with the player (deals 1 armor damage via body contact or direct detonation)
    if (!world.gameOver && !p.isDying && Math.hypot(p.x - this.x, p.y - this.y) <= 14) {
      this.dead = true;
      world.spawnExplosion(this.x, this.y, 12, false);
      if (p.invulnTimer <= 0) {
        p.takeHit(this.x, this.y, 'bullet');
      }
      return;
    }

    if (this.age >= this.maxAge || this.x < -28 || this.x > WIDTH + 28 || this.y < -28 || this.y > HEIGHT + 28) {
      this.dead = true;
    }
  }

  render(ctx, world) {
    // High-visibility glowing magenta-white contrail so incoming homing missiles are unmistakable!
    if (this.trail.length > 1) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      for (let i = 1; i < this.trail.length; i++) {
        const frac = i / this.trail.length;
        ctx.strokeStyle = `rgba(255, 75, 165, ${(frac * 0.68).toFixed(3)})`;
        ctx.lineWidth = 2.0 + frac * 3.6;
        ctx.beginPath();
        ctx.moveTo(this.trail[i - 1].x, this.trail[i - 1].y);
        ctx.lineTo(this.trail[i].x, this.trail[i].y);
        ctx.stroke();

        ctx.strokeStyle = `rgba(255, 230, 245, ${(frac * 0.85).toFixed(3)})`;
        ctx.lineWidth = 0.8 + frac * 1.4;
        ctx.beginPath();
        ctx.moveTo(this.trail[i - 1].x, this.trail[i - 1].y);
        ctx.lineTo(this.trail[i].x, this.trail[i].y);
        ctx.stroke();
      }
      ctx.restore();
    }

    const spr = world.sprites.enemyMissile || world.sprites.playerMissile;
    const ang = Math.atan2(this.vy, this.vx);
    const pulse = 0.78 + 0.22 * Math.sin(this.age * 24);
    const emergeScale = clamp(0.55 + (this.age / 0.1) * 0.45, 0.55, 1.0);
    ctx.save();
    ctx.translate(Math.round(this.x), Math.round(this.y));
    ctx.rotate(ang);
    ctx.scale(emergeScale, emergeScale);
    if (this.age >= this.railClearTime - 0.03 && this.age <= this.railClearTime + 0.14) {
      const igFrac = 1 - clamp((this.age - (this.railClearTime - 0.03)) / 0.17, 0, 1);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const ig = ctx.createRadialGradient(-12, 0, 1, -12, 0, 13 * igFrac + 4);
      ig.addColorStop(0, '#ffffff');
      ig.addColorStop(0.45, `rgba(255, 120, 210, ${(0.9 * igFrac).toFixed(3)})`);
      ig.addColorStop(1, 'rgba(255, 40, 140, 0)');
      ctx.fillStyle = ig;
      ctx.beginPath();
      ctx.arc(-12, 0, 13 * igFrac + 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Soft pulsing hot-magenta visibility aura behind the dark gunmetal dart
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const aura = ctx.createRadialGradient(-2, 0, 2, -2, 0, 17);
    aura.addColorStop(0, `rgba(255, 180, 230, ${(0.58 * pulse).toFixed(3)})`);
    aura.addColorStop(0.5, `rgba(255, 55, 145, ${(0.42 * pulse).toFixed(3)})`);
    aura.addColorStop(1, 'rgba(255, 30, 120, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(-2, 0, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (spr) {
      const mw = spr.width * 0.5;
      const mh = spr.height * 0.5;
      ctx.drawImage(spr, Math.round(-mw / 2), Math.round(-mh / 2), mw, mh);
      if (this.hitFlash > 0) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.85;
        ctx.drawImage(spr, Math.round(-mw / 2), Math.round(-mh / 2), mw, mh);
      }
    }
    ctx.restore();
  }
}

// =========================================================
// STAGE 2 MID-BOSS: TITAN STRIDER (Colossal 4-Legged Siege Walker!)
// Strides along the Orbital Skyway Deck firing dorsal homing
// missile salvos & a telegraphed Plasma-Rail Siege Cannon!
// =========================================================

class TitanStriderMidBoss {
  constructor() {
    this.name = 'MID-BOSS: TITAN STRIDER';
    this.x = WIDTH + 78;
    this.y = TRAIN_DECK_Y - 38;
    this.hp = 2600;
    this.maxHp = 2600;
    this.radius = 40;
    this.age = 0;
    this.hitFlash = 0;
    this.dead = false;

    this.state = 'enter'; // 'enter' | 'salvo' | 'beam_charge' | 'beam_fire' | 'flak'
    this.stateTimer = 1.25;
    this.salvoCd = 0.3;
    this.salvoCount = 0;
    this.salvoLocked = false;
    this.salvoSweepCd = 0.9;
    this.fireCd = 0.4;
    this.flakVolley = 0;
    this.flakFlash = 0;
    this.flakAim = Math.PI + 0.4;
    this.missileFlash = 0;
    this.lastMissilePod = 0;
    this.recoil = 0;
    this.cycleCount = 0;
    this.enragedAnnounced = false;
  }

  getChassisPose(world) {
    const spr = world?.sprites?.bossTitanStrider;
    const sh = spr ? spr.height * 0.5 : 82;
    const strideBob = this.state === 'beam_charge' || this.state === 'beam_fire' ? 0 : Math.abs(Math.sin(this.age * 7.5)) * -3.5;
    const rx = this.x + this.recoil;
    const ry = TRAIN_DECK_Y - sh * 0.5 + 2 + strideBob;
    const tilt = this.state === 'beam_fire' ? (this.beamSweep || 0) * 0.28 : this.recoil * 0.015;
    return { rx, ry, tilt, strideBob };
  }

  getChassisPoint(world, lx, ly) {
    const { rx, ry, tilt } = this.getChassisPose(world);
    const cosT = Math.cos(tilt);
    const sinT = Math.sin(tilt);
    return {
      x: rx + lx * cosT - ly * sinT,
      y: ry + lx * sinT + ly * cosT,
    };
  }

  getHpRatio() {
    return clamp(this.hp / this.maxHp, 0, 1);
  }

  getHudHealthRatio() {
    return this.getHpRatio();
  }

  hitTest(x, y, r) {
    return Math.abs(x - this.x) <= 46 + r && Math.abs(y - this.y) <= 36 + r;
  }

  takeDamage(dmg, world) {
    if (this.dead) return;
    this.hp -= dmg;
    this.hitFlash = 0.07;
    if (this.hp <= 0) {
      this.dead = true;
      audio.playArmorBreak();
      world.triggerHitstop(3);
      world.triggerFlash(0.38, '#ffb070');
      world.spawnExplosion(this.x, this.y, 28, true, true);
      world.spawnExplosion(this.x - 24, this.y - 16, 16, false, true);
      world.cancelEnemyBullets(75);
      for (const e of world.enemies) {
        if (e instanceof EnemyHomingMissile && !e.dead) {
          e.dead = true;
          world.spawnExplosion(e.x, e.y, 8, false);
        }
      }
      world.registerKill(this.x, this.y - 18, 7500, 'TITAN STRIDER DOWN!');
    }
  }

  update(dt, world) {
    this.age += dt;
    if (this.hitFlash > 0) this.hitFlash -= dt;
    if (this.flakFlash > 0) this.flakFlash = Math.max(0, this.flakFlash - dt);
    if (this.missileFlash > 0) this.missileFlash = Math.max(0, this.missileFlash - dt);
    if (this.recoil > 0) this.recoil = Math.max(0, this.recoil - dt * 16);

    // Heavy hydraulic foot sparks on the Orbital Skyway Deck
    if (Math.random() < 0.35) {
      world.spawnSparks(this.x - 24 + Math.random() * 48, TRAIN_DECK_Y - 1, 1, PALETTE.y2, -85, -22);
    }
    if (this.hp < this.maxHp * 0.45 && Math.random() < 0.38) {
      world.spawnSmoke(this.x + 8, this.y - 22, -40, -20, 5.5);
    }

    this.stateTimer -= dt;

    if (this.state === 'enter') {
      this.x += (372 - this.x) * Math.min(1, dt * 3.0);
      if (this.stateTimer <= 0) {
        this.state = 'salvo';
        this.stateTimer = 2.6;
        this.salvoCd = 0.42;
        this.salvoCount = 0;
        this.salvoLocked = false;
      }
    } else if (this.state === 'salvo') {
      // Stride rhythmically on the Skyway Deck while launching dorsal shootable homing missiles + anti-air suppression!
      const enraged = this.hp < this.maxHp * 0.5;
      if (enraged && !this.enragedAnnounced) {
        this.enragedAnnounced = true;
        world.addFloatingText(this.x - 10, this.y - 46, 'TITAN OVERDRIVE!', '#ff5e4d', 1.15);
      }
      const targetX = 360 + Math.sin(this.age * (enraged ? 1.85 : 1.45)) * 34;
      this.x += (targetX - this.x) * Math.min(1, dt * 2.8);

      const maxSalvo = enraged ? 4 : 3;
      this.salvoCd -= dt;
      if (!this.salvoLocked && this.salvoCount === 0 && this.salvoCd <= 0.3) {
        this.salvoLocked = true;
        audio.playMissileLock?.();
      }
      if (this.salvoCd <= 0 && this.salvoCount < maxSalvo) {
        this.salvoCd = enraged ? 0.42 : 0.5;
        if (countActiveMissiles(world) < 4) {
          const podIdx = this.salvoCount % 2;
          const pod = this.getChassisPoint(world, podIdx === 0 ? 8 : 21, podIdx === 0 ? -28 : -29);
          world.enemies.push(new EnemyHomingMissile(pod.x, pod.y, Math.PI + 0.55 + podIdx * 0.2));
          world.spawnSmoke(pod.x, pod.y, -24, -26, 4.5, true);
          world.spawnSparks(pod.x, pod.y, 3, PALETTE.f2, -26, -30);
          this.missileFlash = 0.15;
          this.lastMissilePod = podIdx;
          this.recoil = Math.max(this.recoil, 1.8);
          audio.playMissileLaunch();
        }
        this.salvoCount++;
      }

      // Clean wide-gapped 3-way ballistic AA burst from the upper angled Anti-Air Flak Turret
      this.salvoSweepCd -= dt;
      if (this.salvoSweepCd <= 0) {
        this.salvoSweepCd = enraged ? 1.1 : 1.3;
        const flak = this.getChassisPoint(world, -29, -31);
        const breech = this.getChassisPoint(world, -15, -25);
        const aim = Math.atan2(world.player.y - flak.y, world.player.x - flak.x);
        this.flakFlash = 0.14;
        this.flakAim = aim;
        this.recoil = Math.max(this.recoil, 2.4);
        for (const off of [-0.24, 0, 0.24]) {
          world.spawnEnemyBullet(
            flak.x,
            flak.y,
            Math.cos(aim + off) * 138,
            Math.sin(aim + off) * 138,
            'tracer',
            3.5
          );
        }
        spawnEnemyCasing(world, breech.x, breech.y, 2);
      }

      if (this.stateTimer <= 0) {
        this.cycleCount++;
        if (enraged || this.cycleCount % 2 === 1) {
          const chargeDur = enraged ? 0.96 : 1.06;
          this.state = 'beam_charge';
          this.stateTimer = chargeDur;
          audio.playSiegeCharge?.(chargeDur);
          world.addFloatingText(this.x - 16, this.y - 42, 'SIEGE BEAM CHARGE!', '#ffaa33', 1.0);
        } else {
          this.state = 'flak';
          this.stateTimer = 2.45;
          this.fireCd = 0.55;
          this.flakVolley = 0;
        }
      }
    } else if (this.state === 'beam_charge') {
      // Brace firmly on the deck and charge the massive central amber plasma-rail siege cannon!
      this.x += (384 - this.x) * Math.min(1, dt * 4.0);
      if (Math.random() < 0.55) {
        const muzzle = this.getChassisPoint(world, -48, 6);
        const ang = Math.random() * Math.PI * 2;
        world.spawnSparks(muzzle.x + Math.cos(ang) * 18, muzzle.y + Math.sin(ang) * 18, 1, PALETTE.f2, -Math.cos(ang) * 65, -Math.sin(ang) * 65);
      }
      if (this.stateTimer <= 0) {
        this.state = 'beam_fire';
        this.beamDuration = 1.4;
        this.stateTimer = this.beamDuration;
        this.beamSweep = 0;
        this.recoil = 7.0;
        audio.playSiegeFire?.(this.beamDuration);
        world.addShake(9.0, -1, 0);
        world.triggerFlash(0.24, '#ffd080');
      }
    } else if (this.state === 'beam_fire') {
      // Hold level along the Skyway Deck for 0.34s (jump over), then arc smoothly upwards ~45 deg (drop underneath!)
      const elapsed = Math.max(0, (this.beamDuration || 1.4) - this.stateTimer);
      const holdDur = 0.34;
      const sweepDur = Math.max(0.1, (this.beamDuration || 1.4) - holdDur);
      const maxSweep = 0.78;
      const sweepFrac = elapsed <= holdDur ? 0 : Math.pow(clamp((elapsed - holdDur) / sweepDur, 0, 1), 1.08);
      this.beamSweep = sweepFrac * maxSweep;

      const muzzle = this.getChassisPoint(world, -48, 6);
      const muzzleX = muzzle.x;
      const muzzleY = muzzle.y;
      const beamAng = Math.PI + this.beamSweep;
      const dirX = Math.cos(beamAng);
      const dirY = Math.sin(beamAng);

      const p = world.player;
      if (!world.gameOver && !p.isDying && p.invulnTimer <= 0) {
        const vx = p.x - muzzleX;
        const vy = p.y - muzzleY;
        const proj = vx * dirX + vy * dirY;
        if (proj > 0 && proj < 520) {
          const perp = Math.abs(vx * -dirY + vy * dirX);
          if (perp <= 14) {
            p.takeHit(p.x, p.y, 'bullet');
          }
        }
      }
      if (this.stateTimer <= 0) {
        this.beamSweep = 0;
        this.state = 'flak';
        this.stateTimer = 2.45;
        this.fireCd = 0.65; // Clean landing recovery beat before flak starts
        this.flakVolley = 0;
      }
    } else if (this.state === 'flak') {
      const enraged = this.hp < this.maxHp * 0.5;
      const targetX = 346 + Math.sin(this.age * (enraged ? 2.1 : 1.75)) * 34;
      this.x += (targetX - this.x) * Math.min(1, dt * 2.8);

      this.fireCd -= dt;
      if (this.fireCd <= 0) {
        this.fireCd = enraged ? 0.58 : 0.72;
        const flak = this.getChassisPoint(world, -29, -31);
        const breech = this.getChassisPoint(world, -15, -25);
        const aim = Math.atan2(world.player.y - flak.y, world.player.x - flak.x);
        this.recoil = 2.8;
        this.flakVolley++;
        this.flakFlash = 0.14;
        this.flakAim = aim;
        if (this.flakVolley % 2 === 1) {
          // 5-way wide-gapped aimed ballistic AA spread from the upper twin-barrel Flak Turret
          for (const off of [-0.40, -0.20, 0, 0.20, 0.40]) {
            world.spawnEnemyBullet(
              flak.x,
              flak.y,
              Math.cos(aim + off) * 142,
              Math.sin(aim + off) * 142,
              'tracer',
              3.5
            );
          }
        } else {
          // 4-way off-aim staggered ballistic AA spread from the upper twin-barrel Flak Turret
          for (const off of [-0.36, -0.12, 0.12, 0.36]) {
            world.spawnEnemyBullet(
              flak.x,
              flak.y,
              Math.cos(aim + off) * 134,
              Math.sin(aim + off) * 134,
              'tracer',
              3.5
            );
          }
        }
        spawnEnemyCasing(world, breech.x, breech.y, 2);
      }

      if (this.stateTimer <= 0) {
        this.state = 'salvo';
        this.stateTimer = 2.6;
        this.salvoCd = 0.42;
        this.salvoCount = 0;
        this.salvoLocked = false;
        this.salvoSweepCd = 1.05;
      }
    }
  }

  render(ctx, world) {
    const spr = world.sprites.bossTitanStrider;
    if (!spr) return;
    const sw = spr.width * 0.5;
    const sh = spr.height * 0.5;
    const pose = this.getChassisPose(world);
    const rx = Math.round(pose.rx);
    const ry = Math.round(pose.ry);
    const siegeMuzzle = this.getChassisPoint(world, -48, 6);
    const muzzleX = Math.round(siegeMuzzle.x);
    const muzzleY = Math.round(siegeMuzzle.y);

    // Soft oval grounded shadow on the Skyway Deck
    ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
    ctx.beginPath();
    ctx.ellipse(rx, TRAIN_DECK_Y, 44, 3.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Central Plasma-Rail Siege Cannon Telegraph OR Active Blazing Beam!
    if (this.state === 'beam_charge') {
      const frac = 1 - clamp(this.stateTimer / 1.05, 0, 1);
      const locked = this.stateTimer <= 0.42;
      drawSoftBeamCharge(ctx, muzzleX, muzzleY, frac, locked, this.age, SIEGE_AMBER_PALETTE);
    } else if (this.state === 'beam_fire') {
      const ratio = clamp(this.stateTimer / (this.beamDuration || 1.28), 0, 1);
      const beamH = Math.max(6, Math.round(26 * Math.min(1, ratio * 4.2) * (0.92 + 0.1 * Math.sin(this.age * 55))));
      drawSoftPlasmaBeam(ctx, muzzleX, muzzleY, beamH, this.age, SIEGE_AMBER_PALETTE, this.beamSweep || 0);
    }

    // Articulated pumping hydraulic legs + chassis pitching with sweeping Siege Laser!
    const parts = world.sprites.titanParts;
    if (parts) {
      const planted = this.state === 'beam_charge' || this.state === 'beam_fire';
      const stride = this.age * 8.5;
      const sSin = planted ? 0 : Math.sin(stride);
      const sCos = planted ? 0 : Math.cos(stride);
      const baseLeft = Math.round(rx - sw / 2);
      const baseTop = Math.round(TRAIN_DECK_Y - sh + 2);
      const legY = baseTop + Math.round(sh * 0.56);

      // Rear hydraulic leg pair
      ctx.save();
      ctx.translate(baseLeft + Math.round(sw * 0.52 + sSin * 4.5), legY + Math.min(0, sCos * 3.2));
      ctx.drawImage(parts.rearLegs, 0, 0, parts.rearLegs.width * 0.5, parts.rearLegs.height * 0.5);
      ctx.restore();

      // Front hydraulic leg pair (counter-phased stride)
      ctx.save();
      ctx.translate(baseLeft + Math.round(sw * 0.04 - sSin * 4.5), legY + Math.min(0, -sCos * 3.2));
      ctx.drawImage(parts.frontLegs, 0, 0, parts.frontLegs.width * 0.5, parts.frontLegs.height * 0.5);
      ctx.restore();

      // Upper armored chassis bobs with stride & tilts upward during the sweeping laser!
      const chassisTilt = this.state === 'beam_fire' ? (this.beamSweep || 0) * 0.28 : this.recoil * 0.015;
      ctx.save();
      ctx.translate(rx, ry);
      ctx.rotate(chassisTilt);
      ctx.drawImage(parts.chassis, Math.round(-sw / 2), Math.round(-sh / 2), parts.chassis.width * 0.5, parts.chassis.height * 0.5);
      ctx.restore();
    } else {
      ctx.drawImage(spr, Math.round(rx - sw / 2), Math.round(ry - sh / 2), sw, sh);
    }

    // Dorsal missile bay lock-on telegraph & launch ignition flash during salvo
    const enraged = this.hp < this.maxHp * 0.5;
    const maxSalvo = enraged ? 4 : 3;
    if (this.state === 'salvo' && this.salvoCount < maxSalvo && this.salvoCd <= 0.3) {
      const frac = 1 - clamp(this.salvoCd / 0.3, 0, 1);
      const podIdx = this.salvoCount % 2;
      const pod = this.getChassisPoint(world, podIdx === 0 ? 8 : 21, podIdx === 0 ? -28 : -29);
      drawMissileBayVfx(ctx, pod.x, pod.y, frac, false, 9.5);
    }
    if (this.missileFlash > 0) {
      const podIdx = this.lastMissilePod;
      const pod = this.getChassisPoint(world, podIdx === 0 ? 8 : 21, podIdx === 0 ? -28 : -29);
      drawMissileBayVfx(ctx, pod.x, pod.y, this.missileFlash / 0.15, true, 10.5);
    }

    // Upper Anti-Air Flak Turret ballistic pre-heat & hand-drawn muzzle flash (separate from Siege Laser!)
    const flakPreCharge = (this.state === 'flak' && this.fireCd <= 0.24) || (this.state === 'salvo' && this.salvoSweepCd <= 0.22);
    const flakPos = this.getChassisPoint(world, -29, -31);
    if (flakPreCharge && this.flakFlash <= 0) {
      const frac = 1 - clamp((this.state === 'flak' ? this.fireCd / 0.24 : this.salvoSweepCd / 0.22), 0, 1);
      drawEnergyEmitterVfx(ctx, flakPos.x, flakPos.y, frac * 0.65, false, 'amber', 6);
    }
    if (this.flakFlash > 0) {
      drawBallisticMuzzleFlash(ctx, world, flakPos.x, flakPos.y, this.flakAim, this.flakFlash / 0.14, 0.85);
    }
    if (this.hitFlash > 0) {
      const wm = world.sprites.whiteMasks?.bossTitanStrider || spr;
      ctx.save();
      ctx.globalAlpha = 0.82;
      ctx.drawImage(wm, Math.round(rx - sw / 2), Math.round(ry - sh / 2), sw, sh);
      ctx.restore();
    }
  }
}

// =========================================================
// STAGE 2 BOSS: AETHER DREADNOUGHT (Twin-Core Sky Fortress)
// =========================================================

class AetherDreadnought {
  constructor() {
    this.name = 'BOSS: AETHER DREADNOUGHT';
    this.x = WIDTH + 100;
    this.y = 136;
    this.radius = 56;

    // Phase 1: 2 Destructible Wing Turbine Cannons
    this.upperHp = 900;
    this.upperMaxHp = 900;
    this.upperAlive = true;
    this.upperFlash = 0;

    this.lowerHp = 900;
    this.lowerMaxHp = 900;
    this.lowerAlive = true;
    this.lowerFlash = 0;

    // Phase 2: Twin Synchronized Bow Plasma Cores
    this.phase = 1;
    this.coreHp = 1600;
    this.coreMaxHp = 1600;
    this.coreFlash = 0;

    this.age = 0;
    this.recoil = 0;
    this.upperCd = 1.1;
    this.upperSalvoCount = 0;
    this.upperGunFlash = 0;
    this.upperAim = Math.PI;
    this.lowerCd = 1.85; // Staggered out-of-phase with upper turbine for clean alternating rhythm
    this.lowerSalvoCount = 0;
    this.lowerLockPlayed = false;
    this.lowerGunFlash = 0;
    this.lowerAim = Math.PI;
    this.lowerMissileFlash = 0;
    this.coreCd = 0.24;
    this.coreShotFlash = 0;
    this.coreBurstCd = 2.4;
    this.coreBurstFlash = 0;
    this.beamMissileFlash = 0;
    this.beamMissileFromTop = false;
    this.beamState = 'idle'; // 'idle' | 'charge' | 'fire'
    this.beamTimer = 3.1;
    this.lockedBeamY = null;
    this.spiralAngle = 0;
    this.armorFeedbackCd = 0;
    this.dyingTimer = 0;
    this.dyingBlastCd = 0;
    this.dead = false;
  }

  getBankTilt() {
    return this.lockedBeamY !== null ? 0 : Math.cos(this.age * 1.15) * 0.032;
  }

  getHullPoint(lx, ly) {
    const tilt = this.getBankTilt();
    const cosT = Math.cos(tilt);
    const sinT = Math.sin(tilt);
    return {
      x: this.x + this.recoil + lx * cosT - ly * sinT,
      y: this.y + lx * sinT + ly * cosT,
    };
  }

  getUpperPos() {
    return { x: this.x + 10, y: this.y - 31 };
  }

  getLowerPos() {
    return { x: this.x + 20, y: this.y + 37 };
  }

  getCorePos() {
    return { x: this.x - 66, y: this.y + 5 };
  }

  getTargetPoints() {
    const pts = [];
    if (this.upperAlive) pts.push(this.getUpperPos());
    if (this.lowerAlive) pts.push(this.getLowerPos());
    if (this.phase === 2) pts.push(this.getCorePos());
    return pts.length > 0 ? pts : [{ x: this.x, y: this.y }];
  }

  hitTest(x, y, r) {
    if (this.dyingTimer > 0) return false;
    if (this.phase === 1) {
      if (this.upperAlive) {
        const u = this.getUpperPos();
        if (Math.abs(x - u.x) <= 30 + r && Math.abs(y - u.y) <= 22 + r) return true;
      }
      if (this.lowerAlive) {
        const l = this.getLowerPos();
        if (Math.abs(x - l.x) <= 30 + r && Math.abs(y - l.y) <= 22 + r) return true;
      }
      // Narrow armored central fuselage so horizontal shots lined up with upper/lower turbines pass the bow cleanly
      return Math.abs(x - this.x) <= 84 + r && Math.abs(y - this.y) <= 14 + r;
    }
    const c = this.getCorePos();
    if (Math.abs(x - c.x) <= 34 + r && Math.abs(y - c.y) <= 28 + r) return true;
    return Math.abs(x - this.x) <= 84 + r && Math.abs(y - this.y) <= 46 + r;
  }

  takeDamage(dmg, world, heavy = false, hx = null, hy = null) {
    if (this.dead || this.dyingTimer > 0) return;

    const damageUpper = (amount) => {
      if (!this.upperAlive) return;
      const u = this.getUpperPos();
      this.upperHp -= amount;
      this.upperFlash = 0.08;
      if (this.upperHp <= 0) {
        this.upperAlive = false;
        world.partBreaks++;
        audio.playArmorBreak();
        world.triggerHitstop(3);
        world.spawnExplosion(u.x, u.y, 20, true);
        world.registerKill(u.x, u.y - 10, 3500, 'UPPER TURBINE DESTROYED!');
      }
    };

    const damageLower = (amount) => {
      if (!this.lowerAlive) return;
      const l = this.getLowerPos();
      this.lowerHp -= amount;
      this.lowerFlash = 0.08;
      if (this.lowerHp <= 0) {
        this.lowerAlive = false;
        world.partBreaks++;
        audio.playArmorBreak();
        world.triggerHitstop(3);
        world.spawnExplosion(l.x, l.y, 20, true);
        world.registerKill(l.x, l.y - 10, 3500, 'LOWER TURBINE DESTROYED!');
      }
    };

    if (this.phase === 1) {
      let hitPart = false;
      if (this.upperAlive) {
        const u = this.getUpperPos();
        const inBox = hx === null || (Math.abs(hx - u.x) <= 32 && Math.abs(hy - u.y) <= 24);
        const heavyBand = heavy && hy !== null && Math.abs(hy - u.y) <= 26;
        if (inBox || heavyBand) {
          damageUpper(dmg);
          hitPart = true;
        }
      }
      if (!hitPart && this.lowerAlive) {
        const l = this.getLowerPos();
        const inBox = hx === null || (Math.abs(hx - l.x) <= 32 && Math.abs(hy - l.y) <= 24);
        const heavyBand = heavy && hy !== null && Math.abs(hy - l.y) <= 26;
        if (inBox || heavyBand) {
          damageLower(dmg);
          hitPart = true;
        }
      }

      // Heavy AoE / piercing attacks (Thermal Nova, Siege Mortar, Railgun, Mega-Beam) still damage nearest active turbine
      if (!hitPart && heavy) {
        const u = this.getUpperPos();
        const l = this.getLowerPos();
        const pickUpper =
          this.upperAlive &&
          (!this.lowerAlive || hy === null || Math.abs(hy - u.y) <= Math.abs(hy - l.y));
        if (pickUpper) damageUpper(dmg * 0.85);
        else if (this.lowerAlive) damageLower(dmg * 0.85);
        hitPart = true;
      }

      if (!hitPart && hx !== null && hy !== null) {
        // Glancing armor hit (20%) so fuselage shots never feel completely dead
        const u = this.getUpperPos();
        const l = this.getLowerPos();
        const pickUpper = this.upperAlive && (!this.lowerAlive || Math.abs(hy - u.y) <= Math.abs(hy - l.y));
        if (pickUpper) damageUpper(dmg * 0.2);
        else if (this.lowerAlive) damageLower(dmg * 0.2);

        world.spawnSparks(hx, hy, 2, PALETTE.g4, -65, -18);
        if (this.armorFeedbackCd <= 0) {
          this.armorFeedbackCd = 0.7;
          world.addFloatingText(hx, hy - 8, 'ARMOR! HIT TURBINES', PALETTE.g4, 0.7);
        }
      }

      if (!this.upperAlive && !this.lowerAlive) {
        this.phase = 2;
        audio.playArmorBreak();
        world.triggerFlash(0.45, '#bfe8ff');
        world.showBanner('TWIN CORES EXPOSED!', 'DESTROY THE BOW PLASMA REACTORS', 2.4);
        world.cancelEnemyBullets(65);
        this.beamState = 'idle';
        this.beamTimer = 2.8;
        this.lockedBeamY = null;
      }
    } else {
      const c = this.getCorePos();
      const hitCore = hx === null || heavy || (Math.abs(hx - c.x) <= 34 && Math.abs(hy - c.y) <= 28);
      if (hitCore) {
        this.coreHp -= dmg;
        this.coreFlash = 0.08;
        if (this.coreHp <= 0) {
          this.coreHp = 0;
          this.dyingTimer = 2.0;
          this.beamState = 'idle';
          this.lockedBeamY = null;
          audio.playArmorBreak();
          world.cancelEnemyBullets(100);
        }
      } else if (hx !== null && hy !== null) {
        // Glancing armor hit (20%) on rear hull
        this.coreHp = Math.max(1, this.coreHp - dmg * 0.2);
        world.spawnSparks(hx, hy, 2, PALETTE.g4, -65, -18);
        if (this.armorFeedbackCd <= 0) {
          this.armorFeedbackCd = 0.7;
          world.addFloatingText(hx, hy - 8, 'ARMOR! HIT BOW CORE', PALETTE.c2, 0.7);
        }
      }
    }
  }

  getHpRatio() {
    const total = this.upperMaxHp + this.lowerMaxHp + this.coreMaxHp;
    const cur =
      (this.upperAlive ? Math.max(0, this.upperHp) : 0) +
      (this.lowerAlive ? Math.max(0, this.lowerHp) : 0) +
      Math.max(0, this.coreHp);
    return clamp(cur / total, 0, 1);
  }

  getHudHealthRatio() {
    return this.getHpRatio();
  }

  update(dt, world) {
    this.age += dt;
    if (this.recoil > 0) this.recoil = Math.max(0, this.recoil - dt * 16);
    if (this.upperFlash > 0) this.upperFlash -= dt;
    if (this.lowerFlash > 0) this.lowerFlash -= dt;
    if (this.coreFlash > 0) this.coreFlash -= dt;
    if (this.upperGunFlash > 0) this.upperGunFlash = Math.max(0, this.upperGunFlash - dt);
    if (this.lowerGunFlash > 0) this.lowerGunFlash = Math.max(0, this.lowerGunFlash - dt);
    if (this.lowerMissileFlash > 0) this.lowerMissileFlash = Math.max(0, this.lowerMissileFlash - dt);
    if (this.coreShotFlash > 0) this.coreShotFlash = Math.max(0, this.coreShotFlash - dt);
    if (this.coreBurstFlash > 0) this.coreBurstFlash = Math.max(0, this.coreBurstFlash - dt);
    if (this.beamMissileFlash > 0) this.beamMissileFlash = Math.max(0, this.beamMissileFlash - dt);
    if (this.armorFeedbackCd > 0) this.armorFeedbackCd -= dt;

    if (this.dyingTimer > 0) {
      this.dyingTimer -= dt;
      this.y += 14 * dt;
      this.dyingBlastCd -= dt;
      if (this.dyingBlastCd <= 0) {
        this.dyingBlastCd = 0.22;
        world.spawnExplosion(
          this.x + (Math.random() - 0.5) * 110,
          this.y + (Math.random() - 0.5) * 60,
          12,
          false
        );
      }
      if (this.dyingTimer <= 0) {
        this.dead = true;
        world.cancelEnemyBullets(100);
        world.spawnExplosion(this.x, this.y, 28, true);
        world.registerKill(this.x, this.y, 15000, 'DREADNOUGHT DOWN!');
        world.clearTime = world.stageTime;
        world.victoryDelay = 1.65;
        world.player.invulnTimer = Math.max(world.player.invulnTimer, 2.0);
      }
      return;
    }

    // Majestic aerial hovering sway (lock altitude during Bow Mega-Beam lock/fire so dodging is fair!)
    const beamLocked = this.beamState === 'fire' || (this.beamState === 'charge' && this.beamTimer <= 0.42);
    if (beamLocked && this.lockedBeamY === null) {
      this.lockedBeamY = this.y;
    } else if (!beamLocked) {
      this.lockedBeamY = null;
    }
    const targetX = 376 + Math.sin(this.age * 0.9) * 14;
    const targetY = this.lockedBeamY !== null ? this.lockedBeamY : 136 + Math.sin(this.age * 1.15) * 26;
    this.x += (targetX - this.x) * Math.min(1, dt * 2.2);
    this.y += (targetY - this.y) * Math.min(1, dt * (this.lockedBeamY !== null ? 8.0 : 2.4));

    if (!this.upperAlive && Math.random() < 0.4) {
      const u = this.getUpperPos();
      world.spawnSmoke(u.x, u.y, -55, -18, 5);
    }
    if (!this.lowerAlive && Math.random() < 0.4) {
      const l = this.getLowerPos();
      world.spawnSmoke(l.x, l.y, -55, -12, 5);
    }

    if (this.phase === 1) {
      // Wait until Dreadnought has slid well onscreen before opening fire
      if (this.x < WIDTH - 60) {
        if (this.upperAlive) {
          this.upperCd -= dt;
          if (this.upperCd <= 0) {
            // Clean alternating cadence; speeds up moderately once lower turbine breaks
            this.upperCd = this.lowerAlive ? 1.48 : 1.12;
            this.upperSalvoCount++;
            const gun = this.getHullPoint(-14, -31);
            const breech = this.getHullPoint(4, -33);
            const aim = Math.atan2(world.player.y - gun.y, world.player.x - gun.x);
            this.upperGunFlash = 0.14;
            this.upperAim = aim;
            this.recoil = Math.max(this.recoil, 2.2);
            // Wide, clearly weaveable 5-way ballistic autocannon fan from the dorsal twin barrels!
            const halfStep = this.upperSalvoCount % 2 === 0 ? 0.11 : 0;
            for (let i = -2; i <= 2; i++) {
              const a = aim + i * 0.22 + halfStep;
              world.spawnEnemyBullet(gun.x, gun.y, Math.cos(a) * 134, Math.sin(a) * 134, 'tracer', 3.4);
            }
            spawnEnemyCasing(world, breech.x, breech.y, 2);
          }
        }
        if (this.lowerAlive) {
          this.lowerCd -= dt;
          const willFireMissile = this.lowerSalvoCount % 2 === 1;
          if (willFireMissile && !this.lowerLockPlayed && this.lowerCd <= 0.34 && countActiveMissiles(world) < 2) {
            this.lowerLockPlayed = true;
            audio.playMissileLock?.();
          }
          if (this.lowerCd <= 0) {
            // Staggered rhythm with wide 3-way ballistic autocannon spread + single shootable homing missile
            this.lowerCd = this.upperAlive ? 1.78 : 1.32;
            this.lowerLockPlayed = false;
            const gun = this.getHullPoint(-6, 37);
            const breech = this.getHullPoint(12, 35);
            const aim = Math.atan2(world.player.y - gun.y, world.player.x - gun.x);
            this.lowerGunFlash = 0.14;
            this.lowerAim = aim;
            this.recoil = Math.max(this.recoil, 2.2);
            for (let i = -1; i <= 1; i++) {
              const a = aim + i * 0.24;
              world.spawnEnemyBullet(gun.x, gun.y, Math.cos(a) * 138, Math.sin(a) * 138, 'tracer', 3.5);
            }
            spawnEnemyCasing(world, breech.x, breech.y, 2);
            if (willFireMissile && countActiveMissiles(world) < 2) {
              const bay = this.getHullPoint(14, 40);
              // Ventral 3-tube missile bay faces straight horizontally LEFT!
              world.enemies.push(new EnemyHomingMissile(bay.x, bay.y, Math.PI - 0.05));
              world.spawnSmoke(bay.x + 4, bay.y, 24, 6, 3.8, true);
              world.spawnSparks(bay.x, bay.y, 3, PALETTE.f2, -26, 6);
              this.lowerMissileFlash = 0.16;
              audio.playMissileLaunch();
            }
            this.lowerSalvoCount++;
          }
        }
      }
    } else {
      // Phase 2: Readable 2-arm symmetric wave curtain + wide 3-way aimed bursts + clean Bow Plasma Mega-Beam windows
      const coreEnraged = this.coreHp < this.coreMaxHp * 0.45;
      this.coreCd -= dt;
      // Pause spiral bullets during beam charge & fire so the player gets a clean dodge window!
      if (this.coreCd <= 0 && this.beamState === 'idle') {
        this.coreCd = coreEnraged ? 0.18 : 0.22;
        this.spiralAngle += coreEnraged ? 0.3 : 0.26;
        const c = this.getHullPoint(-68, 5);
        const spd = coreEnraged ? 128 : 118;
        const wave = Math.sin(this.spiralAngle) * 0.72;
        this.coreShotFlash = 0.09;
        // 2 symmetric streams with a generous center/flank dodge channel
        for (const offset of [-0.26, 0.26]) {
          const a = Math.PI + wave + offset;
          world.spawnEnemyBullet(
            c.x,
            c.y,
            Math.cos(a) * spd,
            Math.sin(a) * spd,
            offset < 0 ? 'magenta' : 'cyan',
            3.4
          );
        }
      }

      // Periodic wide-gapped 3-way aimed amber burst during idle phase
      this.coreBurstCd -= dt;
      if (this.coreBurstCd <= 0 && this.beamState === 'idle') {
        this.coreBurstCd = coreEnraged ? 2.1 : 2.55;
        const c = this.getHullPoint(-68, 5);
        const aim = Math.atan2(world.player.y - c.y, world.player.x - c.x);
        this.coreBurstFlash = 0.14;
        for (let i = -1; i <= 1; i++) {
          const a = aim + i * 0.25;
          world.spawnEnemyBullet(c.x, c.y, Math.cos(a) * 138, Math.sin(a) * 138, 'yellow', 3.4);
        }
      }

      this.beamTimer -= dt;
      if (this.beamState === 'idle' && this.beamTimer <= 0) {
        this.beamState = 'charge';
        const chargeDur = coreEnraged ? 0.98 : 1.08;
        this.beamTimer = chargeDur;
        audio.playSiegeCharge?.(chargeDur);
        const c = this.getCorePos();
        world.addFloatingText(c.x - 10, c.y - 34, 'BOW PLASMA BEAM!', '#5ef2ff', 1.0);
      } else if (this.beamState === 'charge' && this.beamTimer <= 0) {
        this.beamState = 'fire';
        this.beamTimer = 0.85;
        this.recoil = 6.0;
        audio.playSiegeFire?.(0.85);
        world.addShake(8.5, -1, 0);
        world.triggerFlash(0.2, '#99f3ff');
        // Launch a single shootable homing missile on beam ignition so you stay active without getting trapped
        if (countActiveMissiles(world) < 2) {
          const fromTop = world.player.y < this.y;
          const pt = fromTop ? this.getHullPoint(14, 40) : this.getHullPoint(10, -31);
          // Both dorsal 6-tube and ventral 3-tube bays point straight horizontally LEFT!
          world.enemies.push(new EnemyHomingMissile(pt.x, pt.y, Math.PI + (fromTop ? -0.06 : 0.06)));
          world.spawnSmoke(pt.x + 4, pt.y, 24, fromTop ? 8 : -8, 3.8, true);
          world.spawnSparks(pt.x, pt.y, 3, PALETTE.f2, -26, fromTop ? 6 : -6);
          this.beamMissileFlash = 0.16;
          this.beamMissileFromTop = fromTop;
          audio.playMissileLaunch();
        }
      } else if (this.beamState === 'fire') {
        const c = this.getCorePos();
        const p = world.player;
        if (!world.gameOver && !p.isDying && p.invulnTimer <= 0) {
          if (p.x < c.x && Math.abs(p.y - c.y) <= 18) {
            p.takeHit(p.x, c.y, 'bullet');
          }
        }
        if (this.beamTimer <= 0) {
          this.beamState = 'idle';
          this.beamTimer = coreEnraged ? 2.65 : 3.15;
          this.lockedBeamY = null;
        }
      }
    }
  }

  render(ctx, world) {
    const spr = world.sprites.bossDreadnought;
    if (!spr) return;
    const sw = spr.width * 0.5;
    const sh = spr.height * 0.5;
    const rx = Math.round(this.x + this.recoil);
    const ry = Math.round(this.y);

    // Phase 2 Bow Plasma Mega-Beam telegraph / fire (soft feathered arcade VFX aligned to emitter aperture!)
    if (this.phase === 2 && this.dyingTimer <= 0) {
      const c = this.getHullPoint(-68, 5);
      const bx = Math.round(c.x);
      const by = Math.round(c.y);
      if (this.beamState === 'charge') {
        const frac = 1 - clamp(this.beamTimer / 1.02, 0, 1);
        const locked = this.beamTimer <= 0.42;
        drawSoftBeamCharge(ctx, bx, by, frac, locked, this.age, BOW_CYAN_PALETTE);
      } else if (this.beamState === 'fire') {
        const ratio = clamp(this.beamTimer / 0.85, 0, 1);
        const bh = Math.max(7, Math.round(28 * Math.min(1, ratio * 3.5) * (0.92 + 0.1 * Math.sin(this.age * 52))));
        drawSoftPlasmaBeam(ctx, bx, by, bh, this.age, BOW_CYAN_PALETTE);
      }
    }

    // Subtle aerodynamic pitch sway as the Dreadnought banks vertically
    const bankTilt = this.getBankTilt();

    ctx.save();
    ctx.translate(rx, ry);
    ctx.rotate(bankTilt);

    // Triple blazing rear main engine thrusters matching the 3 engine bells on boss_dreadnought.jpg!
    const tSpr = world.sprites.fxThrusterOrange;
    if (tSpr && this.dyingTimer <= 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const [oy, baseSc] of [[-17, 0.72], [0, 1.0], [17, 0.72]]) {
        const sc = baseSc * (0.86 + 0.16 * Math.sin(this.age * 42 + oy));
        const tw = Math.round(tSpr.width * 0.5 * sc);
        const th = Math.round(tSpr.height * 0.5 * sc);
        ctx.save();
        ctx.translate(Math.round(sw * 0.45), oy);
        ctx.scale(-1, Math.floor(this.age * 28 + oy) % 2 === 0 ? 1 : -1);
        ctx.drawImage(tSpr, -tw, Math.round(-th / 2), tw, th);
        ctx.restore();
      }
      ctx.restore();
    }

    ctx.drawImage(spr, Math.round(-sw / 2), Math.round(-sh / 2), sw, sh);

    // Live crackling plasma glow inside the split-jaw bow reactor
    if (this.dyingTimer <= 0) {
      const pulse = 0.55 + 0.45 * Math.sin(this.age * (this.phase === 2 ? 22 : 11));
      const r = (this.phase === 2 ? 15 : 10) * pulse;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const cg = ctx.createRadialGradient(-66, 5, 1, -66, 5, r);
      cg.addColorStop(0, '#ffffff');
      cg.addColorStop(0.5, this.phase === 2 ? 'rgba(0, 229, 255, 0.78)' : 'rgba(255, 155, 45, 0.65)');
      cg.addColorStop(1, 'rgba(0, 180, 255, 0)');
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.arc(-66, 5, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();

    // Phase 1 ballistic autocannon pre-heat, muzzle flashes & ventral missile-bay VFX
    if (this.phase === 1 && this.dyingTimer <= 0 && this.x < WIDTH - 60) {
      if (this.upperAlive) {
        const uGun = this.getHullPoint(-14, -31);
        if (this.upperCd <= 0.24 && this.upperGunFlash <= 0) {
          const frac = 1 - clamp(this.upperCd / 0.24, 0, 1);
          drawEnergyEmitterVfx(ctx, uGun.x, uGun.y, frac * 0.65, false, 'amber', 6);
        }
        if (this.upperGunFlash > 0) {
          drawBallisticMuzzleFlash(ctx, world, uGun.x, uGun.y, this.upperAim, this.upperGunFlash / 0.14, 0.82);
        }
      }
      if (this.lowerAlive) {
        const lGun = this.getHullPoint(-6, 37);
        const lBay = this.getHullPoint(14, 40);
        const isMissile = this.lowerSalvoCount % 2 === 1;
        if (this.lowerCd <= 0.24 && this.lowerGunFlash <= 0) {
          const frac = 1 - clamp(this.lowerCd / 0.24, 0, 1);
          drawEnergyEmitterVfx(ctx, lGun.x, lGun.y, frac * 0.65, false, 'amber', 6);
        }
        if (this.lowerGunFlash > 0) {
          drawBallisticMuzzleFlash(ctx, world, lGun.x, lGun.y, this.lowerAim, this.lowerGunFlash / 0.14, 0.8);
        }
        if (isMissile && this.lowerCd <= 0.34) {
          const frac = 1 - clamp(this.lowerCd / 0.34, 0, 1);
          drawMissileBayVfx(ctx, lBay.x, lBay.y, frac, false, 9);
        }
        if (this.lowerMissileFlash > 0) {
          drawMissileBayVfx(ctx, lBay.x, lBay.y, this.lowerMissileFlash / 0.16, true, 10);
        }
      }
    }

    // Phase 2 bow plasma reactor emitter charge/discharge & beam-ignition missile flash
    if (this.phase === 2 && this.dyingTimer <= 0) {
      const c = this.getHullPoint(-68, 5);
      if (this.beamState === 'idle') {
        if (this.coreBurstCd <= 0.28) {
          const frac = 1 - clamp(this.coreBurstCd / 0.28, 0, 1);
          drawEnergyEmitterVfx(ctx, c.x, c.y, frac, false, 'amber', 9);
        }
        if (this.coreShotFlash > 0) {
          drawEnergyEmitterVfx(ctx, c.x, c.y, this.coreShotFlash / 0.09, true, 'cyan', 9.5);
        }
        if (this.coreBurstFlash > 0) {
          drawEnergyEmitterVfx(ctx, c.x, c.y, this.coreBurstFlash / 0.14, true, 'amber', 11);
        }
      }
      if (this.beamMissileFlash > 0) {
        const pt = this.beamMissileFromTop ? this.getHullPoint(14, 40) : this.getHullPoint(10, -31);
        drawMissileBayVfx(ctx, pt.x, pt.y, this.beamMissileFlash / 0.16, true, 10);
      }
    }

    if (this.upperFlash > 0 || this.lowerFlash > 0 || this.coreFlash > 0) {
      const wm = world.sprites.whiteMasks?.bossDreadnought || spr;
      ctx.save();
      ctx.globalAlpha = 0.55;
      ctx.drawImage(wm, Math.round(rx - sw / 2), Math.round(ry - sh / 2), sw, sh);
      ctx.restore();
    }
  }

  renderWeakpointHud(ctx) {
    if (this.dyingTimer > 0) return;

    const drawHud = (cx, cy, halfW, halfH, ratio, color, flashing) => {
      const x0 = Math.round(cx - halfW);
      const y0 = Math.round(cy - halfH);
      const w = Math.round(halfW * 2);
      const h = Math.round(halfH * 2);
      const bl = 5;
      ctx.save();
      ctx.fillStyle = 'rgba(6, 8, 16, 0.85)';
      ctx.fillRect(x0 - 1, y0 - 1, bl + 2, 3);
      ctx.fillRect(x0 - 1, y0 - 1, 3, bl + 2);
      ctx.fillRect(x0 + w - bl - 1, y0 - 1, bl + 2, 3);
      ctx.fillRect(x0 + w - 2, y0 - 1, 3, bl + 2);
      ctx.fillRect(x0 - 1, y0 + h - 2, bl + 2, 3);
      ctx.fillRect(x0 - 1, y0 + h - bl - 1, 3, bl + 2);
      ctx.fillRect(x0 + w - bl - 1, y0 + h - 2, bl + 2, 3);
      ctx.fillRect(x0 + w - 2, y0 + h - bl - 1, 3, bl + 2);

      ctx.globalAlpha = flashing ? 1.0 : 0.78 + 0.22 * Math.sin(this.age * 10);
      ctx.fillStyle = flashing ? '#ffffff' : color;
      ctx.fillRect(x0, y0, bl, 1);
      ctx.fillRect(x0, y0, 1, bl);
      ctx.fillRect(x0 + w - bl, y0, bl, 1);
      ctx.fillRect(x0 + w - 1, y0, 1, bl);
      ctx.fillRect(x0, y0 + h - 1, bl, 1);
      ctx.fillRect(x0, y0 + h - bl, 1, bl);
      ctx.fillRect(x0 + w - bl, y0 + h - 1, bl, 1);
      ctx.fillRect(x0 + w - 1, y0 + h - bl, 1, bl);

      const barW = 28;
      const bx = Math.round(cx - barW / 2);
      const by = y0 - 5;
      ctx.globalAlpha = 0.95;
      ctx.fillStyle = 'rgba(6, 8, 16, 0.88)';
      ctx.fillRect(bx - 1, by - 1, barW + 2, 4);
      ctx.fillStyle = flashing ? '#ffffff' : color;
      ctx.fillRect(bx, by, Math.max(1, Math.round(barW * clamp(ratio, 0, 1))), 2);
      ctx.restore();
    };

    if (this.upperAlive) {
      const u = this.getUpperPos();
      drawHud(u.x, u.y, 20, 14, this.upperHp / this.upperMaxHp, PALETTE.y3, this.upperFlash > 0);
    }
    if (this.lowerAlive) {
      const l = this.getLowerPos();
      drawHud(l.x, l.y, 20, 14, this.lowerHp / this.lowerMaxHp, PALETTE.y3, this.lowerFlash > 0);
    }
    if (this.phase === 2) {
      const c = this.getCorePos();
      drawHud(c.x, c.y, 24, 18, this.coreHp / this.coreMaxHp, PALETTE.c2, this.coreFlash > 0);
    }
  }
}

// =========================================================
// STAGE 2 DIRECTOR: "SKY FOUNDRY"
// =========================================================

export class Stage2Director {
  constructor() {
    this.stageNum = 2;
    this.stageTitle = 'STAGE 2 · SKY FOUNDRY';
    this.scrollFar = 0;
    this.scrollMid = 0;
    this.scrollTrain = 0;

    this.phase = 0;
    this.waveTimer = 1.4;
    this.platformTimer = 5.2;
    this.supplyTimer = 13.0;
    this.stormFlash = 0;
    this.stormCd = 4.0;
    this.valkyrieSpawned = false;
    this.valkyrieDefeated = false;
    this.dreadnoughtSpawned = false;
    this.firstWheelSpawned = false;
    this.wheelSpinToggle = 1;
    this.sectionName = 'CLOUDLINE BREACH';
  }

  spawnLaserPair(world, x, yTop, yBot) {
    const bot = new AegisLaserDrone(x, yBot, null);
    const top = new AegisLaserDrone(x, yTop, bot);
    bot.partner = top;
    bot.isLeader = false;
    world.enemies.push(top, bot);
  }

  spawnFerrisWheel(world, count = 6, targetX = 355, targetY = 108, radius = 48) {
    const spinDir = this.wheelSpinToggle;
    this.wheelSpinToggle *= -1;
    const hub = {
      startX: targetX + 46,
      startY: -radius - 26,
      x: targetX + 46,
      y: -radius - 26,
      targetX,
      targetY,
      radius,
      angle: 0,
      spinSpeed: spinDir * 1.9,
      age: 0,
      lastTick: -1,
      globalFireCd: 0.45,
      aliveCount: count,
      bonusAwarded: false,
    };
    for (let i = 0; i < count; i++) {
      world.enemies.push(new SpectreWheelDrone(hub, i, count));
    }
  }

  spawnDiveRibbon(world, count = 5, entryX = 418, diveDepth = 152) {
    const squad = { aliveCount: count, bonusAwarded: false };
    for (let i = 0; i < count; i++) {
      world.enemies.push(new SpectreRibbonDrone(squad, i, entryX, diveDepth));
    }
  }

  update(dt, world) {
    this.scrollFar = (this.scrollFar + 24 * dt) % (WIDTH * 2);
    this.scrollMid = (this.scrollMid + 115 * dt) % 220;
    const deckW = (world && world.sprites && world.sprites.skywayDeck ? world.sprites.skywayDeck.width * 0.5 : 190) - 2;
    this.scrollTrain = (this.scrollTrain + 245 * dt) % deckW;

    if (this.stormFlash > 0) this.stormFlash = Math.max(0, this.stormFlash - dt * 2.5);
    if (this.phase === 4) {
      this.stormCd -= dt;
      if (this.stormCd <= 0) {
        this.stormCd = 3.2 + Math.random() * 2.8;
        this.stormFlash = 0.28;
      }
    }

    if (world.stageClear || world.gameOver) return;

    // Periodic Floating Supply Crates
    this.supplyTimer -= dt;
    if (this.supplyTimer <= 0) {
      this.supplyTimer = 15.0 + Math.random() * 4.0;
      const needHp = world.player.hp <= 3;
      const needPwr = world.player.weaponLevel < 3;
      const dropType = needHp && (!needPwr || Math.random() < 0.65) ? 'health' : needPwr ? 'power' : 'health';
      world.enemies.push(new FloatingSupplyCrate(WIDTH + 22, 56 + Math.random() * 130, dropType));
    }

    const t = world.stageTime;

    // PHASE 1: 0:00–0:40 (CLOUDLINE BREACH)
    if (t < 40) {
      if (this.phase !== 1) {
        this.phase = 1;
        this.sectionName = 'CLOUDLINE BREACH';
        world.showBanner('STAGE 2: SKY FOUNDRY', 'SECTOR 1 // CLOUDLINE BREACH', 2.8);
      }
      if (t < 38.0) {
        this.waveTimer -= dt;
        if (this.waveTimer <= 0) {
          this.waveTimer = 2.65;
          const roll = Math.random();
          const vipers = countActiveByClass(world, ViperMissileCarrier);
          const lasers = countActiveByClass(world, AegisLaserDrone);
          const wheels = countActiveByClass(world, SpectreWheelDrone);
          const ribbons = countActiveByClass(world, SpectreRibbonDrone);
          if (!this.firstWheelSpawned && t >= 10.5 && wheels === 0) {
            this.firstWheelSpawned = true;
            this.waveTimer = 3.2;
            this.spawnFerrisWheel(world, 6, 355, 108, 48);
          } else if (t > 16 && roll < 0.25 && vipers < 1) {
            world.enemies.push(new ViperMissileCarrier(62 + Math.random() * 68));
          } else if (t > 20 && roll < 0.44 && wheels === 0) {
            this.waveTimer = 3.1;
            this.spawnFerrisWheel(world, 5, 348 + Math.random() * 24, 96 + Math.random() * 24, 46);
          } else if (t > 7 && roll < 0.64 && ribbons === 0) {
            this.spawnDiveRibbon(world, 5, 412 + Math.random() * 24, 138 + Math.random() * 26);
          } else if (t > 8 && roll < 0.82 && lasers < 2) {
            const yTop = 50 + Math.random() * 40;
            this.spawnLaserPair(world, WIDTH + 24, yTop, Math.min(TRAIN_DECK_Y - 34, yTop + 98));
          } else {
            const yBase = 56 + Math.random() * 105;
            const dir = yBase < TRAIN_DECK_Y * 0.5 ? 1 : -1;
            for (let i = 0; i < 3; i++) {
              world.enemies.push(new SpectreHunterDrone(WIDTH + 20 + i * 32, clamp(yBase + (i - 1) * 20, 38, TRAIN_DECK_Y - 30), dir));
            }
          }
        }
        this.platformTimer -= dt;
        if (this.platformTimer <= 0) {
          this.platformTimer = 6.8 + Math.random() * 2.2;
          if (countActiveByClass(world, SkywayMissileTurret) < 1) {
            world.enemies.push(new SkywayMissileTurret(WIDTH + 28));
          }
        }
      }
      return;
    }

    // PHASE 2: 0:40–1:16 (ORBITAL APPROACH)
    if (t < 76) {
      if (this.phase !== 2) {
        this.phase = 2;
        this.sectionName = 'ORBITAL APPROACH';
        world.showBanner('SECTOR 2 // ORBITAL APPROACH', 'BREAK AEGIS GATES & VIPER CARRIERS!', 2.5);
      }
      if (t < 73.0) {
        this.waveTimer -= dt;
        if (this.waveTimer <= 0) {
          this.waveTimer = 2.55;
          const roll = Math.random();
          const vipers = countActiveByClass(world, ViperMissileCarrier);
          const lasers = countActiveByClass(world, AegisLaserDrone);
          const wheels = countActiveByClass(world, SpectreWheelDrone);
          const ribbons = countActiveByClass(world, SpectreRibbonDrone);
          if (roll < 0.26 && wheels === 0) {
            this.waveTimer = 3.1;
            this.spawnFerrisWheel(world, 6, 344 + Math.random() * 28, 96 + Math.random() * 26, 50);
          } else if (roll < 0.52 && vipers < 2) {
            world.enemies.push(new ViperMissileCarrier(56 + Math.random() * 72));
          } else if (roll < 0.72 && ribbons === 0) {
            this.spawnDiveRibbon(world, 5, 416 + Math.random() * 22, 146 + Math.random() * 24);
          } else if (roll < 0.88 && lasers < 2) {
            const yTop = 46 + Math.random() * 40;
            this.spawnLaserPair(world, WIDTH + 24, yTop, Math.min(TRAIN_DECK_Y - 34, yTop + 104));
          } else {
            const yBase = 52 + Math.random() * 105;
            for (let i = 0; i < 4; i++) {
              world.enemies.push(new SpectreHunterDrone(WIDTH + 20 + i * 28, clamp(yBase + (i - 1.5) * 18, 36, TRAIN_DECK_Y - 30), i % 2 === 0 ? 1 : -1));
            }
          }
        }
        this.platformTimer -= dt;
        if (this.platformTimer <= 0) {
          this.platformTimer = 6.2 + Math.random() * 2.0;
          if (countActiveByClass(world, SkywayMissileTurret) < 2) {
            world.enemies.push(new SkywayMissileTurret(WIDTH + 28));
          }
        }
      }
      return;
    }

    // PHASE 3: MID-BOSS — TITAN STRIDER (Colossal 4-Legged Siege Walker on the Skyway Deck!)
    if (!this.valkyrieDefeated) {
      if (this.phase !== 3) {
        this.phase = 3;
        this.sectionName = 'SIEGE INTERCEPT';
        world.clearRegularEnemiesForBoss();
        audio.playMidBossWarning();
        world.showBanner('WARNING // HEAVY SIEGE WALKER', 'TITAN STRIDER — JUMP OVER SIEGE BEAM!', 2.8);
      }
      if (!this.valkyrieSpawned) {
        this.valkyrieSpawned = true;
        const mb = new TitanStriderMidBoss();
        world.enemies.push(mb);
        world.activeBoss = mb;
      } else if (!world.activeBoss || world.activeBoss.dead) {
        this.valkyrieDefeated = true;
        world.activeBoss = null;
        world.stageTime = Math.max(world.stageTime, 108);
      }
      return;
    }

    // PHASE 4: 1:48–2:16 (STORM CORRIDOR)
    if (t < 136) {
      if (this.phase !== 4) {
        this.phase = 4;
        this.sectionName = 'STORM CORRIDOR';
        this.waveTimer = 2.2;
        world.showBanner('SECTOR 4 // STORM CORRIDOR', 'HIGH-ALTITUDE INTERCEPT!', 2.6);
      }
      if (t < 133.0) {
        this.waveTimer -= dt;
        if (this.waveTimer <= 0) {
          this.waveTimer = 2.35;
          const roll = Math.random();
          const vipers = countActiveByClass(world, ViperMissileCarrier);
          const turrets = countActiveByClass(world, SkywayMissileTurret);
          const lasers = countActiveByClass(world, AegisLaserDrone);
          const wheels = countActiveByClass(world, SpectreWheelDrone);
          const ribbons = countActiveByClass(world, SpectreRibbonDrone);
          if (roll < 0.28 && wheels === 0) {
            this.waveTimer = 2.9;
            this.spawnFerrisWheel(world, 6, 342 + Math.random() * 28, 98 + Math.random() * 22, 52);
          } else if (roll < 0.54 && vipers < 2) {
            world.enemies.push(new ViperMissileCarrier(62 + Math.random() * 68));
            if (turrets < 2) {
              world.enemies.push(new SkywayMissileTurret(WIDTH + 34));
            }
          } else if (roll < 0.76 && ribbons === 0) {
            this.spawnDiveRibbon(world, 5, 420, 154);
          } else if (roll < 0.90 && lasers < 2) {
            const yTop = 46 + Math.random() * 38;
            this.spawnLaserPair(world, WIDTH + 24, yTop, Math.min(TRAIN_DECK_Y - 34, yTop + 104));
            world.enemies.push(new SpectreHunterDrone(WIDTH + 54, yTop + 52, 1));
          } else {
            for (let i = 0; i < 4; i++) {
              world.enemies.push(new SpectreHunterDrone(WIDTH + 20 + i * 26, 48 + i * 36, i % 2 === 0 ? 1 : -1));
            }
          }
        }
      }
      return;
    }

    // PHASE 5: FINAL BOSS — AETHER DREADNOUGHT
    if (this.phase !== 5) {
      this.phase = 5;
      this.sectionName = 'SKY FORTRESS';
      world.clearRegularEnemiesForBoss();
      audio.setMusicMode('boss');
      audio.preloadBgm('stage3');
      audio.playMidBossWarning();
      world.showBanner('WARNING // SKY FORTRESS', 'AETHER DREADNOUGHT APPROACHING', 3.0);
    }
    if (!this.dreadnoughtSpawned) {
      this.dreadnoughtSpawned = true;
      const boss = new AetherDreadnought();
      world.enemies.push(boss);
      world.activeBoss = boss;
    }
  }

  renderBackground(ctx, world) {
    // 1. Hand-Drawn Stage 2 Stormy Sunset Sky Foundry Cloudscape (seamless mirror-scroll!)
    if (world.sprites && world.sprites.bgSkyFoundry) {
      const bg = world.sprites.bgSkyFoundry;
      const off = Math.floor(this.scrollFar) % (WIDTH * 2);
      const drawMirrored = (xPos, mirrored) => {
        if (xPos + WIDTH < 0 || xPos > WIDTH) return;
        ctx.save();
        if (mirrored) {
          ctx.translate(xPos + WIDTH, 0);
          ctx.scale(-1, 1);
          ctx.drawImage(bg, 0, 0, WIDTH, HEIGHT);
        } else {
          ctx.drawImage(bg, xPos, 0, WIDTH, HEIGHT);
        }
        ctx.restore();
      };
      drawMirrored(-off, false);
      drawMirrored(WIDTH - off, true);
      drawMirrored(WIDTH * 2 - off, false);
    } else {
      ctx.fillStyle = '#151226';
      ctx.fillRect(0, 0, WIDTH, HEIGHT);
    }

    // 2. Subtle early-dawn atmospheric grading (cool pre-dawn top for HUD contrast + warm sunrise horizon)
    const skyVeil = ctx.createLinearGradient(0, 0, 0, HEIGHT);
    skyVeil.addColorStop(0, 'rgba(20, 18, 46, 0.30)');
    skyVeil.addColorStop(0.35, 'rgba(32, 18, 38, 0.08)');
    skyVeil.addColorStop(0.65, 'rgba(255, 155, 95, 0.06)');
    skyVeil.addColorStop(1, 'rgba(28, 16, 30, 0.14)');
    ctx.fillStyle = skyVeil;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    if (this.stormFlash > 0.01) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(255, 225, 195, ${this.stormFlash.toFixed(3)})`;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);
      ctx.restore();
    }

    // 3. Soft high-altitude dawn wind wisps rushing across the open sky (zero per-frame gradients!)
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.lineWidth = 1.1;
    ctx.strokeStyle = 'rgba(255, 224, 195, 0.16)';
    const wt = performance.now() * 0.001;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const wx = WIDTH - ((wt * (260 + (i % 4) * 55) + i * 89) % (WIDTH + 70)) + 35;
      const wy = 24 + ((i * 23) % (TRAIN_DECK_Y - 40));
      const len = 18 + (i % 3) * 12;
      ctx.moveTo(wx, wy);
      ctx.lineTo(wx + len, wy);
    }
    ctx.stroke();
    ctx.restore();

    // 4. Speeding Elevated Orbital Skyway Steel Bridge Deck along TRAIN_DECK_Y (clouds show right through the open trusses!)
    if (world.sprites && world.sprites.skywayDeck) {
      const deck = world.sprites.skywayDeck;
      const dw = deck.width * 0.5;
      const dh = deck.height * 0.5;
      const step = Math.max(32, dw - 2);
      const deckOff = Math.floor(this.scrollTrain) % step;
      for (let x = -deckOff - step; x < WIDTH + step; x += step) {
        ctx.drawImage(deck, x, TRAIN_DECK_Y - 2, dw, dh);
      }
    }
  }

  renderLightingOverlay() {
    // Open sky stage — always crisp 100% visibility!
  }
}
