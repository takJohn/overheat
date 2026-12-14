import { PALETTE } from './sprites.js';
import { WIDTH, HEIGHT, TRAIN_DECK_Y, clamp } from './entities.js';
import { FloatingSupplyCrate, drawArrival, signalArrival } from './stage1.js';
import {
  EnemyHomingMissile,
  drawSoftBeamCharge,
  drawSweepWarning,
  drawSoftPlasmaBeam,
  SIEGE_AMBER_PALETTE,
} from './stage2.js';
import { audio } from './audio.js';

// =========================================================
// STAGE 3 HELPERS — ARTICULATED MECHANICAL TENTACLES & CAPS
// =========================================================

const HYDRA_MAGENTA_PALETTE = {
  clear: 'rgba(255, 40, 145, 0)',
  laneSoft: 'rgba(255, 70, 175, 0.16)',
  laneLocked: 'rgba(255, 65, 160, 0.28)',
  lineSoft: (a) => `rgba(255, 110, 195, ${a.toFixed(3)})`,
  lineLocked: (a) => `rgba(255, 220, 245, ${a.toFixed(3)})`,
  orbMid: 'rgba(255, 75, 180, 0.92)',
  beamOuter: 'rgba(255, 45, 145, 0.34)',
  beamMid: 'rgba(255, 120, 210, 0.86)',
};

// Both sweep bosses share the same pivot and angle in the warning, beam and
// collision passes. The moving chevrons mark the side that is about to burn.
const SWEEP_ANGLE = 0.26;

function beamHeight(boss, height) {
  const fade = clamp(boss.stateTimer * 4 / boss.beamDuration, 0, 1);
  return Math.max(6, Math.round(height * fade * (0.92 + 0.1 * Math.sin(boss.age * 55))));
}

function collideBeam(world, boss, x, y, height, angle = 0) {
  const p = world.player;
  if (world.gameOver || p.isDying || p.invulnTimer > 0 || boss.stateTimer <= 0) return;
  const dx = x - p.x, dy = y - p.y;
  const along = dx * Math.cos(angle) + dy * Math.sin(angle);
  const across = Math.abs(dx * Math.sin(angle) - dy * Math.cos(angle));
  if (along > 0 && along < 520 && across <= 4 + beamHeight(boss, height) * 0.4) {
    p.takeHit(p.x, p.y, 'bullet');
  }
}

function countActiveMissiles(world) {
  let n = 0;
  for (const e of world.enemies) {
    if (!e.dead && e instanceof EnemyHomingMissile) n++;
  }
  return n;
}

/**
 * Transforms a local hardpoint (lx, ly) into world space given an anchor (ax, ay),
 * rotation angle, and optional scale (sx, sy).
 */
function transformHardpoint(ax, ay, lx, ly, rot = 0, sx = 1, sy = 1) {
  // The sprite anchor is pixel-snapped before rotation in every render pass.
  ax = Math.round(ax);
  ay = Math.round(ay);
  const slx = lx * sx;
  const sly = ly * sy;
  if (rot === 0) return { x: ax + slx, y: ay + sly };
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  return {
    x: ax + slx * c - sly * s,
    y: ay + slx * s + sly * c,
  };
}

/**
 * Soft feathered radial plasma charge & discharge flare (90s Neo-Geo additive glow,
 * zero hard-edged ovals or fillRects).
 */
function drawPlasmaMuzzleFlare(ctx, x, y, chargeFrac, flashFrac, color = 'magenta', baseRad = 5) {
  const c = clamp(chargeFrac, 0, 1);
  const f = clamp(flashFrac, 0, 1);
  if (c <= 0 && f <= 0) return;

  const isCyan = color === 'cyan';
  const isAmber = color === 'amber';
  const isCrimson = color === 'crimson';
  const midRgb = isCyan
    ? '60, 235, 255'
    : isAmber
      ? '255, 175, 55'
      : isCrimson
        ? '255, 75, 120'
        : '255, 70, 195';
  const outerRgb = isCyan
    ? '0, 145, 255'
    : isAmber
      ? '255, 80, 15'
      : isCrimson
        ? '220, 25, 80'
        : '255, 25, 130';

  const intensity = Math.max(c * 0.78, f);
  const rad = baseRad + c * (baseRad * 0.75) + f * (baseRad * 1.45);

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  const g = ctx.createRadialGradient(x, y, 0.8, x, y, rad);
  g.addColorStop(0, `rgba(255, 255, 255, ${(0.72 + intensity * 0.28).toFixed(3)})`);
  g.addColorStop(0.42, `rgba(${midRgb}, ${(0.88 * intensity).toFixed(3)})`);
  g.addColorStop(1, `rgba(${outerRgb}, 0)`);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, rad, 0, Math.PI * 2);
  ctx.fill();

  // Crisp feathered cross-star discharge rays on actual shot release
  if (f > 0.05) {
    const rayLen = rad * (1.2 + f * 0.55);
    const rayW = Math.max(1.2, baseRad * 0.34 * f);
    for (const ang of [0, Math.PI * 0.5, Math.PI * 0.25, -Math.PI * 0.25]) {
      const len = ang === 0 || ang === Math.PI * 0.5 ? rayLen : rayLen * 0.65;
      const dx = Math.cos(ang) * len;
      const dy = Math.sin(ang) * len;
      const rg = ctx.createLinearGradient(x - dx, y - dy, x + dx, y + dy);
      rg.addColorStop(0, `rgba(${outerRgb}, 0)`);
      rg.addColorStop(0.5, `rgba(255, 255, 255, ${(0.78 * f).toFixed(3)})`);
      rg.addColorStop(1, `rgba(${outerRgb}, 0)`);
      ctx.strokeStyle = rg;
      ctx.lineWidth = rayW;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x - dx, y - dy);
      ctx.lineTo(x + dx, y + dy);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/**
 * Soft feathered ballistic muzzle flash using fxMuzzleFlash sprite + warm amber bloom.
 */
function drawBallisticMuzzleFlash(ctx, world, x, y, flashFrac, scale = 0.38) {
  const f = clamp(flashFrac, 0, 1);
  if (f <= 0) return;
  const mf = world?.sprites?.fxMuzzleFlash;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.translate(x, y);

  // Soft amber core bloom
  const rad = 6 + f * 8;
  const bg = ctx.createRadialGradient(0, 0, 0.8, 0, 0, rad);
  bg.addColorStop(0, `rgba(255, 255, 235, ${(0.85 * f).toFixed(3)})`);
  bg.addColorStop(0.45, `rgba(255, 175, 55, ${(0.75 * f).toFixed(3)})`);
  bg.addColorStop(1, 'rgba(255, 95, 15, 0)');
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.arc(0, 0, rad, 0, Math.PI * 2);
  ctx.fill();

  if (mf) {
    ctx.globalAlpha = f;
    ctx.scale(-1, 1);
    const fw = mf.width * scale;
    const fh = mf.height * scale;
    ctx.drawImage(mf, -4, -fh / 2, fw, fh);
  }
  ctx.restore();
}

/**
 * Renders a living, articulated 90s Metal Slug mechanical tentacle arm
 * (dark charcoal gunmetal links, crimson armor collars, 1px dark outlines,
 * and a glowing magenta/amber plasma claw emitter at the tip).
 * Returns the tip coordinates { x, y } so projectiles erupt from the exact claw!
 */
function computeTentaclePoints(baseX, baseY, segments, segLen, baseAngle, waveAmp, waveFreq, phase) {
  const pts = [{ x: baseX, y: baseY }];
  let x = baseX;
  let y = baseY;
  for (let i = 1; i <= segments; i++) {
    const frac = i / segments;
    const bend = Math.sin(phase - frac * waveFreq) * waveAmp * (0.45 + frac * 0.85);
    const ang = baseAngle + bend;
    x += Math.cos(ang) * segLen;
    y += Math.sin(ang) * segLen;
    pts.push({ x, y, ang, frac });
  }
  return pts;
}

function drawMechanicalTentacle(ctx, pts, baseRadius = 5.2, glowIntensity = 0.75, glowColor = 'magenta') {
  if (!pts || pts.length < 2) return;
  const n = pts.length;
  const leftEdge = [];
  const rightEdge = [];
  const normals = [];

  for (let i = 0; i < n; i++) {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(n - 1, i + 1)];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const frac = i / Math.max(1, n - 1);
    const halfW = Math.max(1.2, baseRadius * (1 - frac * 0.58));
    normals.push({ nx, ny, halfW, dx: dx / len, dy: dy / len });
    leftEdge.push({ x: pts[i].x + nx * halfW, y: pts[i].y + ny * halfW });
    rightEdge.push({ x: pts[i].x - nx * halfW, y: pts[i].y - ny * halfW });
  }

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // 1. Continuous tapered armored cable body (zero bunched-up circles/balls!)
  ctx.beginPath();
  ctx.moveTo(leftEdge[0].x, leftEdge[0].y);
  for (let i = 1; i < n; i++) ctx.lineTo(leftEdge[i].x, leftEdge[i].y);
  for (let i = n - 1; i >= 0; i--) ctx.lineTo(rightEdge[i].x, rightEdge[i].y);
  ctx.closePath();
  ctx.fillStyle = '#3f4552';
  ctx.fill();
  ctx.strokeStyle = '#111319';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // 2. Metallic top-edge specular ridge along the cable spine
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const hx = pts[i].x + normals[i].nx * (normals[i].halfW * 0.42);
    const hy = pts[i].y + normals[i].ny * (normals[i].halfW * 0.42);
    if (i === 0) ctx.moveTo(hx, hy);
    else ctx.lineTo(hx, hy);
  }
  ctx.strokeStyle = '#8b95a8';
  ctx.lineWidth = Math.max(1, baseRadius * 0.28);
  ctx.stroke();

  // 3. Crisp angled ribbed armor collar bands (gunmetal & matte crimson stripes across the cable)
  for (let i = 1; i < n - 1; i++) {
    const nm = normals[i];
    const isCrimson = i % 2 === 0;
    ctx.strokeStyle = isCrimson ? '#a8323a' : '#232732';
    ctx.lineWidth = isCrimson ? Math.max(1.8, baseRadius * 0.45) : 1.1;
    ctx.beginPath();
    ctx.moveTo(leftEdge[i].x, leftEdge[i].y);
    ctx.lineTo(rightEdge[i].x, rightEdge[i].y);
    ctx.stroke();
  }

  // 4. Sleek twin-prong plasma claw at the tentacle tip
  const tip = pts[n - 1];
  const tipN = normals[n - 1];
  const clawLen = Math.max(3.5, baseRadius * 1.15);
  const spread = Math.max(1.8, tipN.halfW * 1.1);
  ctx.strokeStyle = '#111319';
  ctx.lineWidth = 2.6;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(tip.x + tipN.nx * spread * side * 0.5, tip.y + tipN.ny * spread * side * 0.5);
    ctx.lineTo(
      tip.x + tipN.dx * clawLen + tipN.nx * spread * side,
      tip.y + tipN.dy * clawLen + tipN.ny * spread * side
    );
    ctx.stroke();
  }
  ctx.strokeStyle = '#b93b44';
  ctx.lineWidth = 1.3;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(tip.x + tipN.nx * spread * side * 0.5, tip.y + tipN.ny * spread * side * 0.5);
    ctx.lineTo(
      tip.x + tipN.dx * clawLen + tipN.nx * spread * side,
      tip.y + tipN.dy * clawLen + tipN.ny * spread * side
    );
    ctx.stroke();
  }

  // 5. Glowing plasma emitter core nestled inside the twin-prong claw (only for firing tentacles!)
  if (glowIntensity > 0) {
    const tipR = 4.2 + glowIntensity * 3.8;
    ctx.globalCompositeOperation = 'lighter';
    const gx = tip.x + tipN.dx * (clawLen * 0.45);
    const gy = tip.y + tipN.dy * (clawLen * 0.45);
    const g = ctx.createRadialGradient(gx, gy, 0.8, gx, gy, tipR);
    g.addColorStop(0, '#ffffff');
    if (glowColor === 'amber') {
      g.addColorStop(0.45, `rgba(255, 165, 55, ${(0.85 * glowIntensity).toFixed(3)})`);
      g.addColorStop(1, 'rgba(255, 80, 15, 0)');
    } else {
      g.addColorStop(0.45, `rgba(255, 65, 175, ${(0.88 * glowIntensity).toFixed(3)})`);
      g.addColorStop(1, 'rgba(255, 30, 130, 0)');
    }
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(gx, gy, tipR, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// =========================================================
// STAGE 3 ENEMIES — TENTACLE-RIGGED REACTOR CITADEL FORCES
// =========================================================

// 1. Hydra Sentinel Drone: armored mechanical squid-sentinel firing curling plasma tendril bursts!
class HydraSentinelDrone {
  constructor(x, y, swoopDir = 1) {
    this.x = x;
    this.y = y;
    this.baseY = y;
    this.swoopDir = swoopDir;
    this.hp = 34;
    this.maxHp = 34;
    this.radius = 13;
    this.age = 0;
    this.fireCd = 1.05;
    this.swimDelay = 0;
    this.burstLeft = 0;
    this.burstStep = 0;
    this.burstCd = 0;
    this.recoil = 0;
    this.muzzleFlash = 0;
    this.lastShotColor = 'magenta';
    this.hitFlash = 0;
    this.vy = 0;
    this.dead = false;
  }

  getMuzzleLocal(world) {
    const parts = world?.sprites?.hydraParts;
    if (parts) return { lx: -parts.body.width * 0.5 * 0.64, ly: 3.5 };
    const spr = world?.sprites?.enemyHydraDrone;
    if (spr) return { lx: -spr.width * 0.5 * 0.44, ly: 3.5 };
    return { lx: -18, ly: 3.5 };
  }

  hitTest(x, y, r) {
    return Math.abs(x - this.x) <= 17 + r && Math.abs(y - this.y) <= 12 + r;
  }

  takeDamage(dmg, world) {
    this.hp -= dmg;
    this.hitFlash = 0.08;
    this.x += 2.2;
    if (this.hp <= 0 && !this.dead) {
      this.dead = true;
      world.spawnExplosion(this.x, this.y, 14, false);
      world.registerKill(this.x, this.y, 300);
    }
  }

  update(dt, world) {
    this.age += dt;
    if (this.hitFlash > 0) this.hitFlash -= dt;
    if (this.recoil > 0) this.recoil = Math.max(0, this.recoil - dt * 18);
    if (this.muzzleFlash > 0) this.muzzleFlash -= dt;

    const prevY = this.y;
    const spd = this.x > 330 ? 142 : this.x > 180 ? 86 : 155;
    this.x -= spd * dt;
    this.y = clamp(this.baseY + Math.sin((this.age - this.swimDelay) * 2.7) * 38 * this.swoopDir, 34, TRAIN_DECK_Y - 30);
    this.vy = (this.y - prevY) / Math.max(0.001, dt);

    // Fires a curling 3-orb plasma whip-tendril from its front cyan/magenta plasma nozzle!
    this.fireCd -= dt;
    if (this.fireCd <= 0 && this.burstLeft === 0 && this.x > world.player.x + 40 && this.x < WIDTH - 22) {
      this.fireCd = 1.65;
      this.burstLeft = 3;
      this.burstStep = 0;
      this.burstCd = 0;
    }

    if (this.burstLeft > 0) {
      this.burstCd -= dt;
      if (this.burstCd <= 0) {
        this.recoil = 2.6;
        const pitch = clamp(-this.vy * 0.0022, -0.28, 0.28);
        const swim = Math.sin(this.age * 8.5);
        const sx = 0.975 + swim * 0.025;
        const sy = 0.98 - swim * 0.02;
        const { lx, ly } = this.getMuzzleLocal(world);
        const muzzle = transformHardpoint(this.x + this.recoil, this.y, lx, ly, pitch, sx, sy);
        // Commit the whole whip to the initial sightline. A single sidestep
        // now dodges the tail of the burst instead of dragging it across you.
        if (this.burstStep === 0) this.whipAim = Math.atan2(world.player.y - muzzle.y, world.player.x - muzzle.x);
        const aim = this.whipAim;
        const whipOff = (this.burstStep - 1) * 0.076 * this.swoopDir;
        const spdB = 132 + this.burstStep * 6;
        const shotColor = this.burstStep === 1 ? 'cyan' : 'magenta';
        this.lastShotColor = shotColor;
        this.muzzleFlash = 0.095;
        world.spawnEnemyBullet(
          muzzle.x,
          muzzle.y,
          Math.cos(aim + whipOff) * spdB,
          Math.sin(aim + whipOff) * spdB,
          shotColor,
          3.4
        );
        this.burstStep++;
        this.burstLeft--;
        this.burstCd = 0.115;
      }
    }

    if (this.x < -42) this.dead = true;
  }

  render(ctx, world) {
    const spr = world.sprites.enemyHydraDrone;
    const parts = world.sprites.hydraParts;
    if (!spr) return;
    const sw = spr.width * 0.5;
    const sh = spr.height * 0.5;
    const pitch = clamp(-this.vy * 0.0022, -0.28, 0.28);
    // Rhythmic squid-propulsion swimming pulse
    const swim = Math.sin(this.age * 8.5);
    const sx = 0.975 + swim * 0.025;
    const sy = 0.98 - swim * 0.02;
    const { lx, ly } = this.getMuzzleLocal(world);
    const canTelegraph = this.x < WIDTH - 12 && this.x > world.player.x + 30;
    const chargeFrac =
      this.burstLeft > 0
        ? 0.72
        : canTelegraph && this.fireCd > 0 && this.fireCd <= 0.36
          ? 1 - clamp(this.fireCd / 0.36, 0, 1)
          : 0;
    const flashFrac = this.muzzleFlash > 0 ? clamp(this.muzzleFlash / 0.095, 0, 1) : 0;

    ctx.save();
    ctx.translate(Math.round(this.x + this.recoil), Math.round(this.y));
    ctx.rotate(pitch);
    ctx.scale(sx, sy);

    if (parts) {
      const bw = parts.body.width * 0.5;
      const bh = parts.body.height * 0.5;
      // 3 live swaying mechanical tentacles streaming from the rear carapace sockets!
      const tentConfigs = [
        { ox: 4, oy: -4, ang: -0.18, phase: 0.0 },
        { ox: 6, oy: 1, ang: 0.0, phase: 2.1 },
        { ox: 4, oy: 6, ang: 0.18, phase: 4.2 },
      ];
      for (const tc of tentConfigs) {
        const pts = computeTentaclePoints(
          tc.ox,
          tc.oy,
          5,
          4.4,
          tc.ang,
          0.34,
          2.8,
          this.age * 7.8 + tc.phase
        );
        drawMechanicalTentacle(ctx, pts, 2.3, 0, 'magenta');
      }

      ctx.drawImage(parts.body, Math.round(-bw * 0.68), Math.round(-bh / 2), bw, bh);
      if (this.hitFlash > 0) {
        ctx.save();
        ctx.globalAlpha = 0.85;
        ctx.drawImage(parts.bodyMask || parts.body, Math.round(-bw * 0.68), Math.round(-bh / 2), bw, bh);
        ctx.restore();
      }
    } else {
      ctx.drawImage(spr, Math.round(-sw / 2), Math.round(-sh / 2), sw, sh);
      if (this.hitFlash > 0) {
        const wm = world.sprites.whiteMasks?.enemyHydraDrone || spr;
        ctx.save();
        ctx.globalAlpha = 0.85;
        ctx.drawImage(wm, Math.round(-sw / 2), Math.round(-sh / 2), sw, sh);
        ctx.restore();
      }
    }

    // Pre-fire plasma charge swell & bright per-shot discharge flash right at the front nozzle
    drawPlasmaMuzzleFlare(
      ctx,
      lx,
      ly,
      chargeFrac,
      flashFrac,
      flashFrac > 0 ? this.lastShotColor : 'magenta',
      4.5
    );
    ctx.restore();
  }
}

// 2. Orbital Hydra Ferris-Wheel Drone: drops in from the ceiling in a spinning tentacle-drone ring!
class HydraWheelDrone {
  constructor(hub, slotIndex, totalSlots) {
    this.hub = hub;
    this.slotIndex = slotIndex;
    this.baseAngle = (slotIndex / totalSlots) * Math.PI * 2;
    this.x = hub.x + Math.cos(this.baseAngle) * hub.radius;
    this.y = hub.y + Math.sin(this.baseAngle) * hub.radius;
    this.hp = 24;
    this.maxHp = 24;
    this.radius = 12;
    this.age = 0;
    this.vy = 0;
    this.fireCd = 0.55;
    this.recoil = 0;
    this.muzzleFlash = 0;
    this.hitFlash = 0;
    this.dead = false;
  }

  getMuzzleLocal(world) {
    const parts = world?.sprites?.hydraParts;
    if (parts) return { lx: -parts.body.width * 0.5 * 0.64, ly: 3.5 };
    const spr = world?.sprites?.enemyHydraDrone;
    if (spr) return { lx: -spr.width * 0.5 * 0.44, ly: 3.5 };
    return { lx: -18, ly: 3.5 };
  }

  hitTest(x, y, r) {
    return Math.abs(x - this.x) <= 15 + r && Math.abs(y - this.y) <= 11 + r;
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
        world.registerKill(this.x, this.y, 1500, 'HYDRA RING WIPE +1500');
        audio.playPickup();
      } else {
        world.registerKill(this.x, this.y, 260);
      }
    }
  }

  update(dt, world) {
    this.age += dt;
    if (this.hitFlash > 0) this.hitFlash -= dt;
    if (this.recoil > 0) this.recoil = Math.max(0, this.recoil - dt * 18);
    if (this.muzzleFlash > 0) this.muzzleFlash -= dt;

    if (this.hub.lastTick !== world.stageTime) {
      this.hub.lastTick = world.stageTime;
      this.hub.age += dt;
      if (this.hub.globalFireCd > 0) this.hub.globalFireCd -= dt;

      if (this.hub.age < 1.3) {
        const p = clamp(this.hub.age / 1.3, 0, 1);
        const ease = 1 - Math.pow(1 - p, 3);
        this.hub.x = this.hub.startX + (this.hub.targetX - this.hub.startX) * ease;
        this.hub.y = this.hub.startY + (this.hub.targetY - this.hub.startY) * ease;
        this.hub.angle += this.hub.spinSpeed * 1.15 * dt;
      } else if (this.hub.age < 6.6) {
        const holdT = this.hub.age - 1.3;
        this.hub.x -= 15 * dt;
        this.hub.y = this.hub.targetY + Math.sin(holdT * 1.45) * 12;
        this.hub.angle += this.hub.spinSpeed * dt;
      } else {
        this.hub.x -= 140 * dt;
        this.hub.y -= 16 * dt;
        this.hub.angle += this.hub.spinSpeed * 1.35 * dt;
      }
    }

    const prevY = this.y;
    const ang = this.baseAngle + this.hub.angle;
    this.x = this.hub.x + Math.cos(ang) * this.hub.radius;
    this.y = this.hub.y + Math.sin(ang) * this.hub.radius;
    this.vy = (this.y - prevY) / Math.max(0.001, dt);

    if (this.fireCd > 0) this.fireCd -= dt;
    if (
      this.hub.age > 1.0 &&
      this.hub.age < 6.4 &&
      this.fireCd <= 0 &&
      this.hub.globalFireCd <= 0 &&
      Math.cos(ang) < -0.82 &&
      this.y > 20 &&
      this.y < TRAIN_DECK_Y - 18 &&
      this.x > world.player.x + 36 &&
      this.x < WIDTH - 18
    ) {
      this.fireCd = 1.5;
      this.hub.globalFireCd = 0.42;
      this.recoil = 2.8;
      this.muzzleFlash = 0.14;
      const pitch = clamp(-this.vy * 0.002, -0.28, 0.28);
      const { lx, ly } = this.getMuzzleLocal(world);
      const muzzle = transformHardpoint(this.x + this.recoil, this.y, lx, ly, pitch);
      const aim = Math.atan2(world.player.y - muzzle.y, world.player.x - muzzle.x);
      world.spawnEnemyBullet(
        muzzle.x,
        muzzle.y,
        Math.cos(aim) * 142,
        Math.sin(aim) * 142,
        this.slotIndex % 2 === 0 ? 'magenta' : 'cyan',
        3.4
      );
    }

    if (this.hub.age > 6.6 && this.x < -46) this.dead = true;
  }

  render(ctx, world) {
    if (this.y < -30) return;
    const spr = world.sprites.enemyHydraDrone;
    const parts = world.sprites.hydraParts;
    if (!spr) return;
    const sw = spr.width * 0.5;
    const sh = spr.height * 0.5;
    const pitch = clamp(-this.vy * 0.002, -0.28, 0.28);
    const { lx, ly } = this.getMuzzleLocal(world);
    const shotColor = this.slotIndex % 2 === 0 ? 'magenta' : 'cyan';
    const ang = this.baseAngle + this.hub.angle;
    const inArc =
      this.hub.age > 0.85 &&
      this.hub.age < 6.4 &&
      this.fireCd <= 0.35 &&
      Math.cos(ang) < -0.45 &&
      this.y > 20 &&
      this.y < TRAIN_DECK_Y - 18 &&
      this.x > world.player.x + 30 &&
      this.x < WIDTH - 14;
    const chargeFrac = inArc ? clamp((-Math.cos(ang) - 0.45) / 0.42, 0, 1) : 0;
    const flashFrac = this.muzzleFlash > 0 ? clamp(this.muzzleFlash / 0.14, 0, 1) : 0;

    ctx.save();
    ctx.translate(Math.round(this.x + this.recoil), Math.round(this.y));
    ctx.rotate(pitch);

    if (parts) {
      const bw = parts.body.width * 0.5;
      const bh = parts.body.height * 0.5;
      // 3 live swaying mechanical tentacles trailing each orbital wheel sentinel!
      const tentConfigs = [
        { ox: 4, oy: -4, ang: -0.18, phase: this.slotIndex * 1.1 },
        { ox: 6, oy: 1, ang: 0.0, phase: this.slotIndex * 1.1 + 2.1 },
        { ox: 4, oy: 6, ang: 0.18, phase: this.slotIndex * 1.1 + 4.2 },
      ];
      for (const tc of tentConfigs) {
        const pts = computeTentaclePoints(tc.ox, tc.oy, 5, 4.2, tc.ang, 0.34, 2.8, this.age * 8.2 + tc.phase);
        drawMechanicalTentacle(ctx, pts, 2.2, 0, 'magenta');
      }
      ctx.drawImage(parts.body, Math.round(-bw * 0.68), Math.round(-bh / 2), bw, bh);
      if (this.hitFlash > 0) {
        ctx.save();
        ctx.globalAlpha = 0.85;
        ctx.drawImage(parts.bodyMask || parts.body, Math.round(-bw * 0.68), Math.round(-bh / 2), bw, bh);
        ctx.restore();
      }
    } else {
      ctx.drawImage(spr, Math.round(-sw / 2), Math.round(-sh / 2), sw, sh);
      if (this.hitFlash > 0) {
        const wm = world.sprites.whiteMasks?.enemyHydraDrone || spr;
        ctx.save();
        ctx.globalAlpha = 0.85;
        ctx.drawImage(wm, Math.round(-sw / 2), Math.round(-sh / 2), sw, sh);
        ctx.restore();
      }
    }

    drawPlasmaMuzzleFlare(ctx, lx, ly, chargeFrac, flashFrac, shotColor, 4.4);
    ctx.restore();
  }
}

// 3. Conduit serpent. A charge travels up the five armored links toward
// the jaw. Blowing the lit link dumps that charge into nearby enemy fire.
class ConduitTentacleSerpent {
  constructor(yBase = 96, amp = 34) {
    this.x = WIDTH + 34;
    this.y = yBase;
    this.baseY = yBase;
    this.amp = amp;
    this.headHp = 95;
    this.headMaxHp = 95;
    this.headFlash = 0;
    this.segments = [];
    for (let i = 0; i < 5; i++) {
      this.segments.push({ x: this.x + 12 + (i + 1) * 16, y: yBase, hp: 32, maxHp: 32, hitFlash: 0 });
    }
    this.hp = this.headHp + this.segments.length * 32;
    this.maxHp = this.hp;
    this.radius = 16;
    this.age = 0;
    this.fireCd = 0.9;
    this.headRecoil = 0;
    this.mouthFlash = 0;
    this.dead = false;
  }

  chargedLink() {
    // The last quarter-second belongs to the glowing mouth.
    if (this.fireCd < 0.25 || this.fireCd > 1.3 || !this.segments.length) return -1;
    return Math.min(this.segments.length - 1, Math.floor((this.fireCd - 0.25) * this.segments.length / 1.05));
  }

  discharge(seg, world) {
    const radius = 96;
    for (let i = world.enemyBullets.length - 1; i >= 0; i--) {
      const b = world.enemyBullets[i];
      if ((b.x - seg.x) ** 2 + (b.y - seg.y) ** 2 <= radius ** 2) world.eraseBullet(i, 'ice');
    }
    world.shockwaves.push({ x: seg.x, y: seg.y, r: 4, maxR: radius, life: 0.26, speed: 360, isCyan: true });
    this.fireCd = 1.55;
    audio.playArmorBreak();
  }

  getHeadAngle() {
    const refNext = this.segments.length > 0 ? this.segments[0] : { x: this.x + 16, y: this.y };
    return clamp(Math.atan2(refNext.y - this.y, refNext.x - this.x), -0.45, 0.45);
  }

  hitTest(x, y, r) {
    if (Math.hypot(x - this.x, y - this.y) <= 15 + r) return true;
    for (const seg of this.segments) {
      if (Math.hypot(x - seg.x, y - seg.y) <= 12 + r) return true;
    }
    return false;
  }

  takeDamage(dmg, world, heavy = false, hx = null, hy = null) {
    if (this.dead) return;

    // Determine which exact body segment or head was hit!
    let hitSegIdx = -1;
    if (hx !== null && hy !== null && this.segments.length > 0) {
      let bestDist = Math.hypot(hx - this.x, hy - this.y);
      for (let i = 0; i < this.segments.length; i++) {
        const d = Math.hypot(hx - this.segments[i].x, hy - this.segments[i].y);
        if (d < bestDist || (bestDist > 18 && d <= 20)) {
          bestDist = d;
          hitSegIdx = i;
        }
      }
      // Heavy piercing beams/AoE also chew into the frontmost remaining segment!
      if (heavy && hitSegIdx === -1 && this.segments.length > 0) {
        hitSegIdx = 0;
      }
    } else if (this.segments.length > 0) {
      hitSegIdx = 0;
    }

    if (hitSegIdx >= 0 && hitSegIdx < this.segments.length) {
      const seg = this.segments[hitSegIdx];
      seg.hp -= dmg;
      seg.hitFlash = 0.08;
      if (seg.hp <= 0) {
        world.spawnExplosion(seg.x, seg.y, 13, false);
        world.partBreaks = (world.partBreaks || 0) + 1;
        const charged = hitSegIdx === this.chargedLink();
        if (charged) this.discharge(seg, world);
        world.registerKill(seg.x, seg.y, charged ? 440 : 220, charged ? 'SHORT CIRCUIT' : 'LINK');
        this.segments.splice(hitSegIdx, 1);
      }
    } else {
      // Head is armored (55% glancing damage) while body segments still protect it; full damage once body is gone!
      const mult = this.segments.length > 0 ? (heavy ? 0.75 : 0.55) : 1.0;
      this.headHp -= dmg * mult;
      this.headFlash = 0.08;
      if (this.headHp <= 0 && !this.dead) {
        this.dead = true;
        world.spawnExplosion(this.x, this.y, 20, true);
        for (const seg of this.segments) {
          world.spawnExplosion(seg.x, seg.y, 12, false);
        }
        world.registerKill(this.x, this.y, 950, 'DRAGON DESTROYED!');
      }
    }

    // Keep aggregate hp in sync for any HUD/system checks
    let total = Math.max(0, this.headHp);
    for (const seg of this.segments) total += Math.max(0, seg.hp);
    this.hp = total;
  }

  update(dt, world) {
    this.age += dt;
    if (this.headFlash > 0) this.headFlash -= dt;
    if (this.headRecoil > 0) this.headRecoil = Math.max(0, this.headRecoil - dt * 18);
    if (this.mouthFlash > 0) this.mouthFlash -= dt;

    // Each link follows the same path with a short delay.
    this.x -= 74 * dt;
    this.y = clamp(this.baseY + Math.sin(this.age * 3.1) * this.amp, 32, TRAIN_DECK_Y - 26);

    for (let i = 0; i < this.segments.length; i++) {
      const seg = this.segments[i];
      if (seg.hitFlash > 0) seg.hitFlash -= dt;
      const tBack = this.age - (i + 1) * 0.16;
      seg.x = this.x + 10 + (i + 1) * 16;
      seg.y = clamp(this.baseY + Math.sin(tBack * 3.1) * this.amp, 28, TRAIN_DECK_Y - 22);
    }

    this.fireCd -= dt;
    if (this.fireCd <= 0 && this.x < WIDTH - 20 && this.x > world.player.x + 38) {
      this.fireCd = 1.3;
      this.headRecoil = 3.4;
      this.mouthFlash = 0.16;
      const headAng = this.getHeadAngle();
      const jaw = transformHardpoint(this.x + this.headRecoil, this.y, -13, 3.5, headAng);
      const aim = Math.atan2(world.player.y - jaw.y, world.player.x - jaw.x);
      for (const off of [-0.14, 0.14]) {
        world.spawnEnemyBullet(
          jaw.x,
          jaw.y,
          Math.cos(aim + off) * 136,
          Math.sin(aim + off) * 136,
          'magenta',
          3.4
        );
      }
    }

    const tailX = this.segments.length > 0 ? this.segments[this.segments.length - 1].x : this.x;
    if (tailX < -42) this.dead = true;
  }

  render(ctx, world) {
    const headSpr = world?.sprites?.enemySerpentHead;
    const segSpr = world?.sprites?.enemySerpentSeg;
    if (!headSpr || !segSpr) return;

    const headWm = world.sprites.whiteMasks?.enemySerpentHead || headSpr;
    const segWm = world.sprites.whiteMasks?.enemySerpentSeg || segSpr;
    const tailSpr = world.sprites.enemySerpentTail || segSpr;
    const tailWm = world.sprites.whiteMasks?.enemySerpentTail || tailSpr;

    // Draw surviving interlocking armored vertebra segments from tail stinger to neck!
    const segW = segSpr.width * 0.5;
    const segH = segSpr.height * 0.5;
    const tailW = tailSpr.width * 0.5;
    const tailH = tailSpr.height * 0.5;
    const liveLink = this.chargedLink();
    // The armature stays visible through the gaps between plated joints,
    // especially at the steepest point in the serpent's turn.
    if (this.segments.length) {
      ctx.save();
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(this.x, this.y);
      for (const seg of this.segments) ctx.lineTo(seg.x, seg.y);
      ctx.lineWidth = 7;
      ctx.strokeStyle = '#100e19';
      ctx.stroke();
      ctx.lineWidth = 4.5;
      ctx.strokeStyle = '#48404a';
      ctx.stroke();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#211e2a';
      ctx.stroke();
      ctx.lineWidth = 0.8;
      ctx.strokeStyle = '#a34945';
      ctx.stroke();
      ctx.restore();
    }
    for (let i = this.segments.length - 1; i >= 0; i--) {
      const cur = this.segments[i];
      const prev = i === 0 ? { x: this.x, y: this.y } : this.segments[i - 1];
      const ang = Math.atan2(cur.y - prev.y, cur.x - prev.x);
      const isTail = i === this.segments.length - 1;

      ctx.save();
      ctx.translate(Math.round(cur.x), Math.round(cur.y));
      ctx.rotate(ang);
      if (isTail) {
        // Anchor left collar onto the previous segment coupling so the stinger trails cleanly!
        ctx.drawImage(tailSpr, Math.round(-tailW * 0.28), Math.round(-tailH / 2), tailW, tailH);
        if (cur.hitFlash > 0) {
          ctx.globalAlpha = 0.85;
          ctx.drawImage(tailWm, Math.round(-tailW * 0.28), Math.round(-tailH / 2), tailW, tailH);
        }
      } else {
        const taper = 1 - (i / 6) * 0.18;
        const dw = segW * taper;
        const dh = segH * taper;
        ctx.drawImage(segSpr, Math.round(-dw / 2), Math.round(-dh / 2), dw, dh);
        if (cur.hitFlash > 0) {
          ctx.globalAlpha = 0.85;
          ctx.drawImage(segWm, Math.round(-dw / 2), Math.round(-dh / 2), dw, dh);
        }
      }
      if (i === liveLink) {
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'lighter';
        heatBloom(ctx, 0, 0, 14, '15,185,255', 0.94);
        ctx.strokeStyle = '#84fbff';
        ctx.lineWidth = 1.1;
        for (const side of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(-5, side * 4);
          ctx.lineTo(-2, side * 7);
          ctx.lineTo(3, side * 7);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // Draw fierce armored mechanical dragon head leading the remaining chain!
    const headAng = this.getHeadAngle();
    const hw = headSpr.width * 0.5;
    const hh = headSpr.height * 0.5;
    const canCharge = this.x < WIDTH - 14 && this.x > world.player.x + 30;
    const chargeFrac = canCharge && this.fireCd > 0 && this.fireCd <= 0.4 ? 1 - clamp(this.fireCd / 0.4, 0, 1) : 0;
    const flashFrac = this.mouthFlash > 0 ? clamp(this.mouthFlash / 0.16, 0, 1) : 0;

    ctx.save();
    ctx.translate(Math.round(this.x + this.headRecoil), Math.round(this.y));
    ctx.rotate(headAng);
    ctx.drawImage(headSpr, Math.round(-hw / 2), Math.round(-hh / 2), hw, hh);
    if (this.headFlash > 0) {
      ctx.globalAlpha = 0.85;
      ctx.drawImage(headWm, Math.round(-hw / 2), Math.round(-hh / 2), hw, hh);
    }
    // Plasma throat charge swell & open-jaw discharge flash synced to the dragon's mouth!
    drawPlasmaMuzzleFlare(ctx, -13, 3.5, chargeFrac, flashFrac, 'magenta', 5.2);
    ctx.restore();
  }
}

// 4. Citadel Hydra Turret: bespoke Stage 3 deck turret with angled twin-prong plasma cannon + lower missile pod!
class CitadelWhipTurret {
  constructor(x) {
    this.x = x;
    this.y = TRAIN_DECK_Y - 20;
    this.hp = 110;
    this.maxHp = 110;
    this.radius = 21;
    this.age = 0;
    this.whipCd = 1.35;
    this.missileCd = 2.6;
    this.lockPlayed = false;
    this.recoil = 0;
    this.plasmaFlash = 0;
    this.missileFlash = 0;
    this.hitFlash = 0;
    this.dead = false;
  }

  getSpriteSize(world) {
    const spr = world?.sprites?.citadelTurret || world?.sprites?.skywayTurret;
    return spr ? { sw: spr.width * 0.5, sh: spr.height * 0.5 } : { sw: 48, sh: 48 };
  }

  hitTest(x, y, r) {
    return Math.abs(x - this.x) <= 21 + r && Math.abs(y - this.y) <= 20 + r;
  }

  takeDamage(dmg, world) {
    this.hp -= dmg;
    this.hitFlash = 0.08;
    if (this.hp <= 0 && !this.dead) {
      this.dead = true;
      world.spawnExplosion(this.x, this.y, 20, true, true);
      world.registerKill(this.x, this.y, 620, 'HYDRA TURRET DOWN');
    }
  }

  update(dt, world) {
    this.age += dt;
    if (this.hitFlash > 0) this.hitFlash -= dt;
    if (this.recoil > 0) this.recoil = Math.max(0, this.recoil - dt * 16);
    if (this.plasmaFlash > 0) this.plasmaFlash -= dt;
    if (this.missileFlash > 0) this.missileFlash -= dt;

    const spd = this.x > 345 ? 76 : this.x > 165 ? 32 : 58;
    this.x -= spd * dt;

    const { sh } = this.getSpriteSize(world);

    // Angled upper twin-prong plasma cannon fires 3-shot upward magenta arc!
    this.whipCd -= dt;
    if (this.whipCd <= 0 && this.x < WIDTH - 20 && this.x > world.player.x + 28) {
      this.whipCd = 1.6;
      this.recoil = 3.2;
      this.plasmaFlash = 0.18;
      const muzzle = transformHardpoint(this.x + this.recoil, TRAIN_DECK_Y, -18, -sh + 14, this.recoil * 0.018);
      const aim = Math.atan2(world.player.y - muzzle.y, world.player.x - muzzle.x);
      for (const off of [-0.22, 0, 0.22]) {
        world.spawnEnemyBullet(
          muzzle.x,
          muzzle.y,
          Math.cos(aim + off) * 132,
          Math.sin(aim + off) * 132,
          'magenta',
          3.4
        );
      }
    }

    // Lower 4-tube armored missile pod fires shootable enemy seeker missiles!
    this.missileCd -= dt;
    if (!this.lockPlayed && this.missileCd <= 0.36 && this.x < WIDTH - 24 && countActiveMissiles(world) < 3) {
      this.lockPlayed = true;
      audio.playMissileLock?.();
    }
    if (this.missileCd <= 0 && this.x < WIDTH - 20 && this.x > world.player.x + 36) {
      this.missileCd = 3.05;
      this.lockPlayed = false;
      if (countActiveMissiles(world) < 3) {
        this.recoil = 3.6;
        this.missileFlash = 0.18;
        const pod = transformHardpoint(this.x + this.recoil, TRAIN_DECK_Y, -14, -12.5, this.recoil * 0.018);
        // Lower-left 4-tube missile bay on citadel_turret.jpg faces straight horizontally LEFT!
        world.enemies.push(new EnemyHomingMissile(pod.x, pod.y, Math.PI));
        world.spawnSmoke(pod.x + 4, pod.y, 22, -4, 3.8, true);
        world.spawnSmoke(pod.x + 2, pod.y + 1, 14, -2, 2.8, false);
        audio.playMissileLaunch();
      }
    }

    if (this.x < -40) this.dead = true;
  }

  render(ctx, world) {
    const spr = world.sprites.citadelTurret || world.sprites.skywayTurret;
    if (!spr) return;
    const sw = spr.width * 0.5;
    const sh = spr.height * 0.5;
    const rx = Math.round(this.x + this.recoil);

    ctx.save();
    ctx.translate(rx, TRAIN_DECK_Y);
    ctx.scale(1, 0.14);
    heatBloom(ctx, 0, 0, 23, '0,0,0', 0.6);
    ctx.restore();

    // Subtle hydraulic rock-back on recoil while base stays bolted to the deck
    ctx.save();
    ctx.translate(rx, TRAIN_DECK_Y);
    ctx.rotate(this.recoil * 0.018);
    ctx.drawImage(spr, Math.round(-sw / 2), Math.round(-sh + 2), sw, sh);

    // Crackling magenta plasma charge/muzzle flash inside the angled twin-prong emitter!
    const canPlasmaCharge = this.x < WIDTH - 14 && this.x > world.player.x + 24;
    const pCharge =
      canPlasmaCharge && this.whipCd > 0 && this.whipCd <= 0.34 ? 1 - clamp(this.whipCd / 0.34, 0, 1) : 0;
    const pFlash = this.plasmaFlash > 0 ? clamp(this.plasmaFlash / 0.18, 0, 1) : 0;
    if (pCharge > 0 || pFlash > 0) {
      const px = -18;
      const py = -sh + 14;
      drawPlasmaMuzzleFlare(ctx, px, py, pCharge, pFlash, 'magenta', 5.5);
      // Subtle twin-prong plasma filament crackle while charging/discharging
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const arcAlpha = Math.max(pCharge * 0.65, pFlash * 0.9);
      ctx.strokeStyle = `rgba(255, 190, 245, ${arcAlpha.toFixed(3)})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(px - 2, py - 4);
      ctx.lineTo(px + Math.sin(this.age * 48) * 2.2, py);
      ctx.lineTo(px + 2, py + 4);
      ctx.stroke();
      ctx.restore();
    }

    // Lower 4-tube missile bay lock-on telegraph & launch flash!
    const canMissileLock =
      this.missileCd > 0 && this.missileCd <= 0.36 && this.x < WIDTH - 18 && countActiveMissiles(world) < 3;
    const mCharge = canMissileLock ? 1 - clamp(this.missileCd / 0.36, 0, 1) : 0;
    const mFlash = this.missileFlash > 0 ? clamp(this.missileFlash / 0.18, 0, 1) : 0;
    if (mCharge > 0 || mFlash > 0) {
      const mx = -14;
      const my = -12.5;
      drawPlasmaMuzzleFlare(ctx, mx, my, mCharge * 0.7, mFlash, mFlash > 0 ? 'amber' : 'crimson', 4.5);
      if (mCharge > 0) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = `rgba(255, 95, 140, ${(0.45 + mCharge * 0.5).toFixed(3)})`;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.arc(mx, my, 9.5 - mCharge * 4.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    if (this.hitFlash > 0) {
      const wm = world.sprites.whiteMasks?.citadelTurret || spr;
      ctx.save();
      ctx.globalAlpha = 0.85;
      ctx.drawImage(wm, Math.round(-sw / 2), Math.round(-sh + 2), sw, sh);
      ctx.restore();
    }
    ctx.restore();
  }
}

// 5. Maelstrom Disc-Carrier: Stage 3 heavy gunship launching rapidly spinning oval plasma discs!
class MaelstromDiscCarrier {
  constructor(y = 84) {
    this.x = WIDTH + 48;
    this.y = y;
    this.baseY = y;
    this.hp = 175;
    this.maxHp = 175;
    this.radius = 22;
    this.age = 0;
    this.discCd = 1.25;
    this.gunCd = 2.1;
    this.bank = 0;
    this.volleyToggle = 0;
    this.recoil = 0;
    this.discFlash = 0;
    this.gunFlash = 0;
    this.hitFlash = 0;
    this.dead = false;
  }

  getBankTilt() {
    return this.bank + this.recoil * 0.012;
  }

  getSpriteSize(world) {
    const spr = world?.sprites?.enemyMaelstrom;
    return spr ? { sw: spr.width * 0.5, sh: spr.height * 0.5 } : { sw: 66, sh: 43 };
  }

  hitTest(x, y, r) {
    return Math.abs(x - this.x) <= 28 + r && Math.abs(y - this.y) <= 18 + r;
  }

  takeDamage(dmg, world) {
    this.hp -= dmg;
    this.hitFlash = 0.08;
    if (this.hp <= 0 && !this.dead) {
      this.dead = true;
      world.spawnExplosion(this.x, this.y, 20, true);
      world.registerKill(this.x, this.y, 820, 'MAELSTROM DOWN');
    }
  }

  update(dt, world) {
    this.age += dt;
    if (this.hitFlash > 0) this.hitFlash -= dt;
    if (this.recoil > 0) this.recoil = Math.max(0, this.recoil - dt * 16);
    if (this.discFlash > 0) this.discFlash -= dt;
    if (this.gunFlash > 0) this.gunFlash -= dt;

    if (this.hp < this.maxHp * 0.45 && Math.random() < 0.28) {
      world.spawnSmoke(this.x + 12, this.y - 4, -36, -14, 4.4);
    }

    // Cruise into firing lane, hold briefly while launching spinning discs, then drift left
    if (this.x > 338) {
      this.x -= 82 * dt;
    } else if (this.age < 7.6) {
      this.x += Math.sin(this.age * 1.35) * 18 * dt;
    } else {
      this.x -= 76 * dt;
    }
    this.y = clamp(this.baseY + Math.sin(this.age * 1.95) * 18, 44, TRAIN_DECK_Y - 50);

    const { sw, sh } = this.getSpriteSize(world);

    const attackTilt = Math.atan2(this.y + sh * 0.23 - world.player.y, Math.max(60, this.x - world.player.x));
    const bank = this.gunCd <= 0.48 ? clamp(attackTilt, -0.36, 0.36) : Math.cos(this.age * 1.95) * 0.075;
    this.bank += (bank - this.bank) * Math.min(1, dt * 9);

    // Front magnetic plasma ring launches rapidly spinning oval plasma discs!
    this.discCd -= dt;
    if (this.discCd <= 0 && this.x < WIDTH - 20 && this.x > world.player.x + 36) {
      this.discCd = 1.65;
      this.recoil = 4.6;
      this.discFlash = 0.2;
      this.volleyToggle++;
      const ring = transformHardpoint(this.x + this.recoil, this.y, -sw * 0.38, 1, this.getBankTilt());
      const aim = Math.atan2(world.player.y - ring.y, world.player.x - ring.x);
      const spread = this.volleyToggle % 2 === 1 ? [-0.24, 0, 0.24] : [-0.14, 0.14];
      for (const off of spread) {
        world.spawnEnemyBullet(
          ring.x,
          ring.y,
          Math.cos(aim + off) * 134,
          Math.sin(aim + off) * 134,
          'spinner',
          4.2
        );
      }
    }

    // Lower belly autocannon fires a covering 2-shot ballistic tracer burst
    this.gunCd -= dt;
    if (this.gunCd <= 0 && this.x < WIDTH - 24 && this.x > world.player.x + 42) {
      this.gunCd = 2.25;
      this.gunFlash = 0.12;
      this.recoil = Math.max(this.recoil, 1.8);
      const tilt = this.getBankTilt();
      const gun = transformHardpoint(this.x + this.recoil, this.y, -sw * 0.24, sh * 0.23, tilt);
      const breach = transformHardpoint(this.x + this.recoil, this.y, -sw * 0.08, sh * 0.23, tilt);
      for (const speed of [133, 150]) {
        world.spawnEnemyBullet(gun.x, gun.y, -Math.cos(tilt) * speed, -Math.sin(tilt) * speed, 'tracer', 3.4);
      }
      if (world.casings) {
        for (let k = 0; k < 2; k++) {
          world.casings.push({
            x: breach.x,
            y: breach.y,
            vx: 26 + Math.random() * 24,
            vy: -38 - Math.random() * 20,
            rot: Math.random() * 6,
            vrot: 10 + Math.random() * 6,
            life: 0.7,
          });
        }
      }
    }

    if (this.x < -58) this.dead = true;
  }

  render(ctx, world) {
    const spr = world.sprites.enemyMaelstrom;
    if (!spr) return;
    const sw = spr.width * 0.5;
    const sh = spr.height * 0.5;
    const rx = Math.round(this.x + this.recoil);
    const ry = Math.round(this.y);
    const bankTilt = this.getBankTilt();

    ctx.save();
    ctx.translate(rx, ry);
    ctx.rotate(bankTilt);

    // Animated rear jet thruster flame
    const tSpr = world.sprites.fxThrusterOrange;
    if (tSpr) {
      const sc = 0.52 + 0.14 * Math.sin(this.age * 46);
      const tw = Math.round(tSpr.width * 0.5 * sc);
      const th = Math.round(tSpr.height * 0.5 * sc);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.translate(Math.round(sw * 0.44), -2);
      ctx.scale(-1, Math.floor(this.age * 28) % 2 === 0 ? 1 : -1);
      ctx.drawImage(tSpr, -tw, Math.round(-th / 2), tw, th);
      ctx.restore();
    }

    ctx.drawImage(spr, Math.round(-sw / 2), Math.round(-sh / 2), sw, sh);

    // Front magnetic ring spin-up charge & cyan release arc flash!
    const canDiscCharge = this.x < WIDTH - 14 && this.x > world.player.x + 30;
    const discCharge =
      canDiscCharge && this.discCd > 0 && this.discCd <= 0.42 ? 1 - clamp(this.discCd / 0.42, 0, 1) : 0;
    const discFlashFrac = this.discFlash > 0 ? clamp(this.discFlash / 0.2, 0, 1) : 0;
    if (discCharge > 0 || discFlashFrac > 0) {
      const ringX = -sw * 0.38;
      const ringY = 1;
      drawPlasmaMuzzleFlare(ctx, ringX, ringY, discCharge, discFlashFrac, 'cyan', 6.2);

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      // Rotating magnetic ring spin-up arcs around the C-clamp emitter
      if (discCharge > 0) {
        const spin = this.age * (10 + discCharge * 18);
        const arcR = 9.5 - discCharge * 2.0;
        ctx.strokeStyle = `rgba(110, 245, 255, ${(0.45 + discCharge * 0.5).toFixed(3)})`;
        ctx.lineWidth = 1.6;
        for (let i = 0; i < 3; i++) {
          const a0 = spin + i * ((Math.PI * 2) / 3);
          ctx.beginPath();
          ctx.arc(ringX, ringY, arcR, a0, a0 + 0.95);
          ctx.stroke();
        }
        // Spinning foreshortened plasma disc core forming inside the magnetic clamp
        ctx.save();
        ctx.translate(ringX, ringY);
        ctx.rotate(spin * 1.4);
        ctx.scale(1, 0.42);
        const coreR = 3.5 + discCharge * 4.5;
        const cg = ctx.createRadialGradient(0, 0, 0.5, 0, 0, coreR);
        cg.addColorStop(0, '#ffffff');
        cg.addColorStop(0.55, `rgba(95, 245, 255, ${(0.85 * discCharge).toFixed(3)})`);
        cg.addColorStop(1, 'rgba(0, 175, 255, 0)');
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.arc(0, 0, coreR, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Expanding cyan magnetic release shock ring on disc launch
      if (discFlashFrac > 0) {
        const exp = 1 - discFlashFrac;
        ctx.strokeStyle = `rgba(170, 252, 255, ${(discFlashFrac * 0.92).toFixed(3)})`;
        ctx.lineWidth = 1.2 + discFlashFrac * 1.6;
        ctx.beginPath();
        ctx.arc(ringX, ringY, 6 + exp * 13, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Lower belly autocannon ballistic muzzle flash!
    if (this.gunFlash > 0) {
      drawBallisticMuzzleFlash(ctx, world, -sw * 0.24, sh * 0.23, clamp(this.gunFlash / 0.12, 0, 1), 0.34);
    }

    if (this.hitFlash > 0) {
      const wm = world.sprites.whiteMasks?.enemyMaelstrom || spr;
      ctx.save();
      ctx.globalAlpha = 0.85;
      ctx.drawImage(wm, Math.round(-sw / 2), Math.round(-sh / 2), sw, sh);
      ctx.restore();
    }
    ctx.restore();
  }
}

// 6. Citadel Ceiling Seeker Pod: bolted upside-down onto the Reactor Ceiling Gantry, dropping shootable homing missiles!
class CeilingSeekerPod {
  constructor(x) {
    this.x = x;
    this.y = 34;
    this.hp = 105;
    this.maxHp = 105;
    this.radius = 20;
    this.age = 0;
    this.missileCd = 1.45;
    this.lockPlayed = false;
    this.recoil = 0;
    this.launchFlash = 0;
    this.tubeIdx = 0;
    this.lastTubeIdx = 0;
    this.hitFlash = 0;
    this.dead = false;
  }

  getTubeLocal(world, idx) {
    const spr = world?.sprites?.citadelCeilingPod;
    const sh = spr ? spr.height * 0.5 : 40;
    const step = idx % 4;
    return {
      lx: -18 + step * 1.6,
      ly: sh * 0.56 + step * 2.8,
    };
  }

  hitTest(x, y, r) {
    return Math.abs(x - this.x) <= 22 + r && Math.abs(y - this.y) <= 18 + r;
  }

  takeDamage(dmg, world) {
    this.hp -= dmg;
    this.hitFlash = 0.08;
    if (this.hp <= 0 && !this.dead) {
      this.dead = true;
      world.spawnExplosion(this.x, this.y, 18, true, false);
      world.registerKill(this.x, this.y, 580, 'CEILING POD DOWN');
    }
  }

  update(dt, world) {
    this.age += dt;
    if (this.hitFlash > 0) this.hitFlash -= dt;
    if (this.recoil > 0) this.recoil = Math.max(0, this.recoil - dt * 16);
    if (this.launchFlash > 0) this.launchFlash -= dt;

    const spd = this.x > 345 ? 78 : this.x > 155 ? 36 : 62;
    this.x -= spd * dt;

    // Telegraph & drop shootable crimson/magenta homing seeker missiles downward-left from the 4-tube bay!
    this.missileCd -= dt;
    if (!this.lockPlayed && this.missileCd <= 0.36 && this.x < WIDTH - 20 && countActiveMissiles(world) < 4) {
      this.lockPlayed = true;
      audio.playMissileLock?.();
    }
    if (this.missileCd <= 0 && this.x < WIDTH - 18 && this.x > world.player.x + 28) {
      this.missileCd = 2.45;
      this.lockPlayed = false;
      if (countActiveMissiles(world) < 4) {
        this.recoil = 4.2;
        this.launchFlash = 0.18;
        this.lastTubeIdx = this.tubeIdx;
        const { lx, ly } = this.getTubeLocal(world, this.tubeIdx);
        this.tubeIdx = (this.tubeIdx + 1) % 4;
        const tube = transformHardpoint(this.x + this.recoil, 18, lx, ly, -this.recoil * 0.02);
        world.enemies.push(new EnemyHomingMissile(tube.x, tube.y, Math.PI - 0.56));
        world.spawnSmoke(tube.x, tube.y, -16, 18, 3.8, true);
        world.spawnSmoke(tube.x + 3, tube.y - 2, -8, 10, 3.0, false);
        audio.playMissileLaunch();
      }
    }

    if (this.x < -44) this.dead = true;
  }

  render(ctx, world) {
    const spr = world.sprites.citadelCeilingPod;
    if (!spr) return;
    const sw = spr.width * 0.5;
    const sh = spr.height * 0.5;
    const rx = Math.round(this.x + this.recoil);
    const mountY = 18; // Flush with underside of the scrolling Reactor Ceiling Gantry!

    ctx.save();
    ctx.translate(rx, mountY);
    // Subtle recoil pitch-back around the ceiling pivot bracket when launching a missile
    ctx.rotate(-this.recoil * 0.02);
    ctx.drawImage(spr, Math.round(-sw / 2), 0, sw, sh);

    // Crimson lock-on pulse right on the downward-angled 4-tube missile bay
    const canLock = this.missileCd > 0 && this.missileCd <= 0.36 && this.x < WIDTH - 16 && countActiveMissiles(world) < 4;
    if (canLock) {
      const frac = 1 - clamp(this.missileCd / 0.36, 0, 1);
      const { lx, ly } = this.getTubeLocal(world, this.tubeIdx);
      drawPlasmaMuzzleFlare(ctx, lx, ly, frac * 0.85, 0, 'crimson', 5.0);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = `rgba(255, 80, 140, ${(0.5 + frac * 0.5).toFixed(3)})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(lx, ly, 11 - frac * 5.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Bright amber-crimson launch flash right from the firing tube
    if (this.launchFlash > 0) {
      const flashFrac = clamp(this.launchFlash / 0.18, 0, 1);
      const { lx, ly } = this.getTubeLocal(world, this.lastTubeIdx);
      drawPlasmaMuzzleFlare(ctx, lx, ly, 0, flashFrac, 'amber', 5.8);
    }

    if (this.hitFlash > 0) {
      const wm = world.sprites.whiteMasks?.citadelCeilingPod || spr;
      ctx.save();
      ctx.globalAlpha = 0.85;
      ctx.drawImage(wm, Math.round(-sw / 2), 0, sw, sh);
      ctx.restore();
    }
    ctx.restore();
  }
}

// =========================================================
// STAGE 3 MID-BOSS: KRAKEN-09 SIEGE OCTOPOD
// Industrial bio-mechanical octopod with live whipping tentacles,
// curling bullet-tendril waves, and a sweeping core plasma beam!
// =========================================================

// 16-bit Neo-Geo raster-strip wave displacement for Kraken-09's 4 hand-drawn tentacles (0 at dome sockets, fluid wave at claws!)
function krakenTentacleWaveY(u, age, isWhip) {
  if (u >= 0.64) return 0;
  const t = clamp((0.64 - u) / 0.64, 0, 1);
  const amp = (isWhip ? 8.5 : 4.8) * Math.pow(t, 1.45);
  const freq = isWhip ? 7.4 : 3.6;
  return Math.sin(age * freq - t * 4.4) * amp;
}

// Helper to draw Kraken-09 (or its white hit-flash mask) with seamless animated raster-strip tentacles
function drawKrakenAnimated(ctx, img, sw, sh, age, isWhip) {
  const srcW = img.width;
  const srcH = img.height;
  const splitU = 0.28; // Left of cannon muzzle (tentacles only)
  const anchorU = 0.64; // Rear underside socket anchor
  const domeCutV = 0.58; // Below cannon & visor (lower tentacles)
  const x0 = -sw / 2;
  const y0 = -sh / 2;
  const stripPx = 2; // 2 logical px strips (4 native px) for silky 60fps Neo-Geo wave

  // 1. Rigid right dome (u >= anchorU, full height) + rigid upper dome/cannon (splitU <= u < anchorU, v < domeCutV)
  const sxAnchor = Math.floor(srcW * anchorU);
  const dxAnchor = x0 + sw * anchorU;
  ctx.drawImage(img, sxAnchor, 0, srcW - sxAnchor, srcH, dxAnchor, y0, sw * (1 - anchorU), sh);

  const sxSplit = Math.floor(srcW * splitU);
  const syCut = Math.floor(srcH * domeCutV);
  const dxSplit = x0 + sw * splitU;
  ctx.drawImage(img, sxSplit, 0, sxAnchor - sxSplit, syCut, dxSplit, y0, sw * (anchorU - splitU), sh * domeCutV);

  // 2. Waving lower tentacle arms (splitU <= u < anchorU, v >= domeCutV)
  const midStartX = sw * splitU;
  const midEndX = sw * anchorU;
  for (let lx = midStartX; lx < midEndX; lx += stripPx) {
    const w = Math.min(stripPx, midEndX - lx);
    const u = (lx + w * 0.5) / sw;
    const dy = krakenTentacleWaveY(u, age, isWhip);
    const sx = (lx / sw) * srcW;
    const sStripW = (w / sw) * srcW;
    ctx.drawImage(
      img,
      sx,
      syCut,
      sStripW,
      srcH - syCut,
      x0 + lx,
      y0 + sh * domeCutV + dy,
      w,
      sh * (1 - domeCutV)
    );
  }

  // 3. Waving front tentacle claws & forearms (0 <= u < splitU, full height)
  for (let lx = 0; lx < midStartX; lx += stripPx) {
    const w = Math.min(stripPx, midStartX - lx);
    const u = (lx + w * 0.5) / sw;
    const dy = krakenTentacleWaveY(u, age, isWhip);
    const sx = (lx / sw) * srcW;
    const sStripW = (w / sw) * srcW;
    ctx.drawImage(img, sx, 0, sStripW, srcH, x0 + lx, y0 + dy, w, sh);
  }
}

class Kraken09MidBoss {
  constructor() {
    this.name = 'MID-BOSS: KRAKEN-09';
    this.x = WIDTH + 84;
    this.y = 122;
    this.hp = 3200;
    this.maxHp = 3200;
    this.radius = 44;
    this.age = 0;
    this.hitFlash = 0;
    this.dead = false;

    this.state = 'enter'; // 'enter' | 'whip' | 'lash' | 'beam_charge' | 'beam_fire'
    this.stateTimer = 1.3;
    this.whipCd = 0.18;
    this.whipTick = 0;
    this.lashCd = 0.45;
    this.lashCount = 0;
    this.lashLocked = false;
    this.beamDuration = 1.25;
    this.beamSweep = 0;
    this.recoil = 0;
    this.cycleCount = 0;
    this.enragedAnnounced = false;
    this.clawTips = [
      { ox: -44, oy: -4, u: 0.08 },
      { ox: -36, oy: 11, u: 0.14 },
      { ox: -40, oy: 23, u: 0.11 },
      { ox: -20, oy: 30, u: 0.32 },
    ];
    this.clawFlash = [0, 0, 0, 0];
    this.clawColor = ['magenta', 'magenta', 'magenta', 'magenta'];
    this.missileFlash = 0;
  }

  getPose() {
    return {
      rx: this.x + this.recoil,
      ry: this.y + Math.sin(this.age * 4.5) * 1.4,
      sway: this.state === 'beam_fire' ? this.beamSweep * 0.25 : Math.sin(this.age * 2.4) * 0.04,
    };
  }

  getHardpoint(ox, oy) {
    const pose = this.getPose();
    return transformHardpoint(pose.rx, pose.ry, ox, oy, pose.sway);
  }

  getClawTip(index) {
    const tip = this.clawTips[index];
    const whipping = this.state === 'whip' || this.state === 'lash';
    return this.getHardpoint(tip.ox, tip.oy + krakenTentacleWaveY(tip.u, this.age, whipping));
  }

  getHpRatio() {
    return clamp(this.hp / this.maxHp, 0, 1);
  }

  getHudHealthRatio() {
    return this.getHpRatio();
  }

  hitTest(x, y, r) {
    return Math.abs(x - this.x) <= 48 + r && Math.abs(y - this.y) <= 38 + r;
  }

  takeDamage(dmg, world) {
    if (this.dead) return;
    this.hp -= dmg;
    this.hitFlash = 0.07;
    if (this.hp <= 0) {
      this.dead = true;
      audio.playArmorBreak();
      world.triggerHitstop(3);
      world.triggerFlash(0.4, '#ff80d0');
      world.spawnExplosion(this.x, this.y, 28, true, false);
      world.spawnExplosion(this.x - 24, this.y + 18, 16, false, false);
      world.cancelEnemyBullets(85);
      for (const e of world.enemies) {
        if (e instanceof EnemyHomingMissile && !e.dead) {
          e.dead = true;
          world.spawnExplosion(e.x, e.y, 8, false);
        }
      }
      world.registerKill(this.x, this.y - 16, 9000, 'KRAKEN-09 DESTROYED!');
    }
  }

  update(dt, world) {
    this.age += dt;
    if (this.hitFlash > 0) this.hitFlash -= dt;
    if (this.recoil > 0) this.recoil = Math.max(0, this.recoil - dt * 16);
    if (this.missileFlash > 0) this.missileFlash -= dt;
    for (let i = 0; i < 4; i++) {
      if (this.clawFlash[i] > 0) this.clawFlash[i] = Math.max(0, this.clawFlash[i] - dt);
    }

    const enraged = this.hp < this.maxHp * 0.5;
    if (enraged && !this.enragedAnnounced) {
      this.enragedAnnounced = true;
      world.addFloatingText(this.x - 16, this.y - 46, 'KRAKEN OVERDRIVE!', '#ff5ec4', 1.15);
    }

    // Vent industrial reactor steam puffs from Kraken-09's top smokestacks
    if (Math.random() < 0.25) {
      world.spawnSmoke(this.x + 28, this.y - 34, -28, -28, 3.8, true);
    }
    if (this.hp < this.maxHp * 0.45 && Math.random() < 0.38) {
      world.spawnSmoke(this.x + 14, this.y - 18, -42, -16, 5.2);
    }

    this.stateTimer -= dt;

    if (this.state === 'enter') {
      this.x += (366 - this.x) * Math.min(1, dt * 3.0);
      this.y += (120 - this.y) * Math.min(1, dt * 2.5);
      if (this.stateTimer <= 0) {
        this.state = 'whip';
        this.stateTimer = 3.0;
        this.whipCd = 0.22;
        this.whipTick = 0;
      }
    } else if (this.state === 'whip') {
      // Hovering figure-8 sway while whipping 2 curling plasma bullet-tentacles from the live claw tips!
      const tx = 362 + Math.sin(this.age * 1.3) * 20;
      const ty = 118 + Math.sin(this.age * 1.8) * 26;
      this.x += (tx - this.x) * Math.min(1, dt * 2.6);
      this.y += (ty - this.y) * Math.min(1, dt * 2.6);

      this.whipCd -= dt;
      if (this.whipCd <= 0) {
        this.whipCd = enraged ? 0.21 : 0.25;
        this.whipTick++;
        const wave = Math.sin(this.whipTick * 0.48) * 0.56;
        const spd = enraged ? 132 : 122;
        for (let k = 0; k < 2; k++) {
          const clawIdx = k === 0 ? 0 : 2;
          const tip = this.getClawTip(clawIdx);
          const shotColor = k === 0 ? 'magenta' : 'cyan';
          this.clawFlash[clawIdx] = 0.14;
          this.clawColor[clawIdx] = shotColor;
          const baseAng = Math.PI + (k === 0 ? 0.16 : -0.16) + (k === 0 ? wave : -wave);
          world.spawnEnemyBullet(
            tip.x,
            tip.y,
            Math.cos(baseAng) * spd,
            Math.sin(baseAng) * spd,
            shotColor,
            3.5
          );
        }
      }

      if (this.stateTimer <= 0) {
        this.cycleCount++;
        if (enraged || this.cycleCount % 2 === 1) {
          const chargeDur = enraged ? 0.96 : 1.05;
          this.state = 'beam_charge';
          this.stateTimer = chargeDur;
          this.beamSweepDir = this.cycleCount % 4 < 2 ? 1 : -1;
          audio.playSiegeCharge?.(chargeDur);
          world.addFloatingText(
            this.x - 18,
            this.y - 44,
            this.beamSweepDir > 0 ? 'CORE BEAM · SWEEP UP!' : 'CORE BEAM · SWEEP DOWN!',
            '#ff70cc',
            1.0
          );
        } else {
          this.state = 'lash';
          this.stateTimer = 2.6;
          this.lashCd = 0.45;
          this.lashCount = 0;
          this.lashLocked = false;
        }
      }
    } else if (this.state === 'beam_charge') {
      // Lock altitude while charging central cannon mouth so dodging is fair!
      this.x += (380 - this.x) * Math.min(1, dt * 3.8);
      if (this.stateTimer <= 0) {
        this.state = 'beam_fire';
        this.beamDuration = 1.25;
        this.stateTimer = this.beamDuration;
        this.beamSweep = 0;
        this.recoil = 6.5;
        audio.playSiegeFire?.(this.beamDuration);
        world.addShake(8.5, -1, 0);
        world.triggerFlash(0.22, '#ff99dc');
      }
    } else if (this.state === 'beam_fire') {
      // Fires straight horizontal first (matching charge sightline — zero snap!), then sweeps smoothly up OR down leaving the opposite half safe!
      const elapsed = Math.max(0, this.beamDuration - this.stateTimer);
      const frac = clamp(elapsed / this.beamDuration, 0, 1);
      const sweepFrac = clamp((frac - 0.16) / 0.84, 0, 1);
      const sweepDir = this.beamSweepDir || 1;
      this.beamSweep = sweepFrac * SWEEP_ANGLE * sweepDir;

      const muzzle = this.getHardpoint(-24, -4);
      const muzzleX = muzzle.x;
      const muzzleY = muzzle.y;
      collideBeam(world, this, muzzleX, muzzleY, 24, this.beamSweep);

      if (this.stateTimer <= 0) {
        this.beamSweep = 0;
        this.state = 'lash';
        this.stateTimer = 2.6;
        this.lashCd = 0.55;
        this.lashCount = 0;
        this.lashLocked = false;
      }
    } else if (this.state === 'lash') {
      const tx = 354 + Math.sin(this.age * 1.8) * 26;
      const ty = 114 + Math.cos(this.age * 1.5) * 24;
      this.x += (tx - this.x) * Math.min(1, dt * 2.8);
      this.y += (ty - this.y) * Math.min(1, dt * 2.8);

      this.lashCd -= dt;
      if (!this.lashLocked && this.lashCount < (enraged ? 3 : 2) && this.lashCd <= 0.32) {
        this.lashLocked = true;
        audio.playMissileLock?.();
      }
      if (this.lashCd <= 0) {
        this.lashCd = enraged ? 0.68 : 0.82;
        this.lashCount++;
        this.lashLocked = false;
        // Alternating wide 5-way claw plasma spread from its 4 hand-drawn magenta claws + homing seekers!
        const clawIdx = this.lashCount % this.clawTips.length;
        const tip = this.getClawTip(clawIdx);
        this.clawFlash[clawIdx] = 0.18;
        this.clawColor[clawIdx] = 'magenta';
        const aim = Math.atan2(world.player.y - tip.y, world.player.x - tip.x);
        for (const off of [-0.36, -0.18, 0, 0.18, 0.36]) {
          world.spawnEnemyBullet(tip.x, tip.y, Math.cos(aim + off) * 134, Math.sin(aim + off) * 134, 'magenta', 3.5);
        }
        if (this.lashCount <= (enraged ? 3 : 2) && countActiveMissiles(world) < 4) {
          this.missileFlash = 0.18;
          const pod = this.getHardpoint(-10, -26);
          world.enemies.push(new EnemyHomingMissile(pod.x, pod.y, Math.PI + 0.55));
          world.spawnSmoke(pod.x, pod.y, -20, -22, 4.0, true);
          audio.playMissileLaunch();
        }
      }

      if (this.stateTimer <= 0) {
        this.state = 'whip';
        this.stateTimer = 3.0;
        this.whipCd = 0.24;
        this.whipTick = 0;
      }
    }
  }

  render(ctx, world) {
    const spr = world.sprites.bossKrakenCore;
    if (!spr) return;
    const sw = spr.width * 0.5;
    const sh = spr.height * 0.5;
    const pose = this.getPose();
    const rx = Math.round(pose.rx);
    const ry = Math.round(pose.ry);
    const muzzle = this.getHardpoint(-24, -4);
    const muzzleX = muzzle.x;
    const muzzleY = muzzle.y;

    // Central plasma cannon telegraph / sweeping beam
    if (this.state === 'beam_charge') {
      const frac = 1 - clamp(this.stateTimer / 1.05, 0, 1);
      drawSweepWarning(ctx, muzzleX, muzzleY, SWEEP_ANGLE * (this.beamSweepDir || 1), frac, this.age, HYDRA_MAGENTA_PALETTE);
      drawSoftBeamCharge(ctx, muzzleX, muzzleY, frac, this.stateTimer <= 0.4, this.age, HYDRA_MAGENTA_PALETTE);
    } else if (this.state === 'beam_fire') {
      const beamH = beamHeight(this, 24);
      drawSoftPlasmaBeam(ctx, muzzleX, muzzleY, beamH, this.age, HYDRA_MAGENTA_PALETTE, this.beamSweep);
    }

    // Fluid 16-bit Neo-Geo raster-strip tentacle wave animation + subtle breathing dome!
    const isWhip = this.state === 'whip' || this.state === 'lash';
    ctx.save();
    ctx.translate(rx, ry);
    ctx.rotate(pose.sway);

    drawKrakenAnimated(ctx, spr, sw, sh, this.age, isWhip);

    // Glowing amber cyclops visor flare (intensifies during beam charge!)
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const eyePulse = this.state === 'beam_charge' ? 1.15 : 0.55 + 0.35 * Math.sin(this.age * 10);
    const eg = ctx.createRadialGradient(-8, -14, 1, -8, -14, 9 * eyePulse);
    eg.addColorStop(0, '#ffffff');
    eg.addColorStop(0.5, 'rgba(255, 165, 45, 0.78)');
    eg.addColorStop(1, 'rgba(255, 80, 10, 0)');
    ctx.fillStyle = eg;
    ctx.beginPath();
    ctx.arc(-8, -14, 9 * eyePulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (this.hitFlash > 0) {
      const wm = world.sprites.whiteMasks?.bossKrakenCore || spr;
      ctx.save();
      ctx.globalAlpha = 0.8;
      drawKrakenAnimated(ctx, wm, sw, sh, this.age, isWhip);
      ctx.restore();
    }

    // Per-claw pre-fire plasma charge swell & bright discharge flash synced to exact waving claws!
    if (this.clawTips && this.clawTips.length === 4) {
      const nextLashIdx = (this.lashCount + 1) % 4;
      const lashCharge =
        this.state === 'lash' && this.lashCd > 0 && this.lashCd <= 0.32 ? 1 - clamp(this.lashCd / 0.32, 0, 1) : 0;
      for (let i = 0; i < 4; i++) {
        const tip = this.clawTips[i];
        const cy = tip.oy + krakenTentacleWaveY(tip.u, this.age, isWhip);
        const flashFrac = this.clawFlash[i] > 0 ? clamp(this.clawFlash[i] / 0.18, 0, 1) : 0;
        let chargeFrac = 0;
        let color = this.clawColor[i] || 'magenta';
        if (this.state === 'whip' && (i === 0 || i === 2)) {
          chargeFrac = 0.42 + 0.2 * Math.sin(this.age * 20 + i);
          if (flashFrac <= 0) color = i === 0 ? 'magenta' : 'cyan';
        } else if (this.state === 'lash' && i === nextLashIdx && lashCharge > 0) {
          chargeFrac = lashCharge;
          if (flashFrac <= 0) color = 'magenta';
        } else if (isWhip) {
          chargeFrac = 0.22 + 0.12 * Math.sin(this.age * 16 + i);
        }
        drawPlasmaMuzzleFlare(ctx, tip.ox, cy, chargeFrac, flashFrac, color, 5.4);
      }
    }

    // Dorsal seeker launcher lock-on glint & launch flash
    const dorsalLock =
      this.state === 'lash' && this.lashLocked && this.lashCd > 0 && this.lashCd <= 0.32
        ? 1 - clamp(this.lashCd / 0.32, 0, 1)
        : 0;
    const mFlash = this.missileFlash > 0 ? clamp(this.missileFlash / 0.18, 0, 1) : 0;
    if (dorsalLock > 0 || mFlash > 0) {
      drawPlasmaMuzzleFlare(ctx, -10, -26, dorsalLock * 0.75, mFlash, mFlash > 0 ? 'amber' : 'crimson', 5.0);
    }
    ctx.restore();
  }
}

// =========================================================
// STAGE 3 FINAL BOSS DUEL: VALKYRIE-X & HYDRA CORE WALL
// High-speed aerial mech-vs-mech duel in front of the stationary
// colossal Hydra Core Wall: Valkyrie-X fights with twin-rail
// rifle bursts, seeker missiles & Phase 2 Rail-Laser while the
// Hydra Core Wall's 4 giant magenta claws fire curling tendril waves!
// =========================================================

// 16-bit Neo-Geo raster-strip wave displacement for the Hydra Core Wall's 4 giant tentacles (0 at wall socket, fluid wave at claws!)
function hydraWallWaveY(u, isLower, time, firing, damp = 1.0) {
  if (u >= 0.50) return 0;
  const t = clamp((0.50 - u) / 0.50, 0, 1);
  const amp = (firing ? 10.5 : 6.0) * damp * Math.pow(t, 1.35);
  const freq = firing ? 6.8 : 3.2;
  const phase = isLower ? 2.15 : 0.0;
  return Math.sin(time * freq - t * 3.8 + phase) * amp;
}

// Exact pixel-measured cutout & severed-stump coordinates (in normalized tight-crop u,v) for each of the 4 Hydra Core claws
const HYDRA_CLAW_CUTOUTS = [
  { u: 0.228, v: 0.152, ru: 0.092, rv: 0.105, stumpU: 0.324, stumpV: 0.125, lower: false }, // 0: Top claw
  { u: 0.072, v: 0.355, ru: 0.088, rv: 0.105, stumpU: 0.164, stumpV: 0.351, lower: false }, // 1: Upper-mid claw
  { u: 0.168, v: 0.648, ru: 0.088, rv: 0.108, stumpU: 0.260, stumpV: 0.587, lower: true },  // 2: Lower-mid claw
  { u: 0.245, v: 0.872, ru: 0.090, rv: 0.105, stumpU: 0.339, stumpV: 0.903, lower: true },  // 3: Bottom claw
];

// Shared pixel-aligned layout for the right-anchored Hydra Core Wall (704x396 native -> 632x396 tight-cropped)
function computeHydraWallLayout(world, progress, time = 0, firing = false, upperDamp = 1.0, lowerDamp = 1.0, customSpr = null) {
  const spr = customSpr || (world && world.sprites ? world.sprites.bossHydraWall : null);
  if (!spr || progress <= 0) return null;
  const wallW = spr.width * 0.5;
  const wallH = spr.height * 0.5;
  // Smooth cubic ease-out slide into the right edge of the Inner Reactor Chamber
  const ease = 1 - Math.pow(1 - clamp(progress, 0, 1), 3);
  const targetX = WIDTH - wallW + 38; // Tuck extra outer piping flush off right edge
  const wallX = Math.round(targetX + (1 - ease) * (wallW + 24));
  const wallY = Math.round(20 + (TRAIN_DECK_Y - 18 - wallH) * 0.5);
  const claws = [
    { x: wallX + wallW * 0.223, y: wallY + wallH * 0.155 + hydraWallWaveY(0.223, false, time, firing, upperDamp) }, // Top claw
    { x: wallX + wallW * 0.067, y: wallY + wallH * 0.355 + hydraWallWaveY(0.067, false, time, firing, upperDamp) }, // Upper-mid claw
    { x: wallX + wallW * 0.162, y: wallY + wallH * 0.650 + hydraWallWaveY(0.162, true, time, firing, lowerDamp) }, // Lower-mid claw
    { x: wallX + wallW * 0.240, y: wallY + wallH * 0.875 + hydraWallWaveY(0.240, true, time, firing, lowerDamp) }, // Bottom claw
  ];
  const stumps = HYDRA_CLAW_CUTOUTS.map((c) => ({
    x: wallX + wallW * c.stumpU,
    y: wallY + wallH * c.stumpV + hydraWallWaveY(c.stumpU, c.lower, time, firing, c.lower ? lowerDamp : upperDamp),
  }));
  const core = { x: wallX + wallW * 0.670, y: wallY + wallH * 0.505 };
  return { spr, wallX, wallY, wallW, wallH, claws, stumps, core, ease, upperDamp, lowerDamp };
}

// Helper to draw the Hydra Core Wall with rigid reactor bulkhead (u >= 0.50) & fluidly undulating upper/lower tentacle pairs!
function drawHydraWallAnimated(ctx, wall, time, firing) {
  const img = wall.spr;
  const srcW = img.width;
  const srcH = img.height;
  const anchorU = 0.50;
  const halfH = srcH * 0.5;
  const logicalHalfH = wall.wallH * 0.5;
  const wx = Math.round(wall.wallX);
  const wy = Math.round(wall.wallY);
  const stripPx = 2;

  // 1. Rigid bolted armored reactor bulkhead & molten core eye (u >= 0.50)
  const sxAnchor = Math.floor(srcW * anchorU);
  ctx.drawImage(
    img,
    sxAnchor,
    0,
    srcW - sxAnchor,
    srcH,
    wx + wall.wallW * anchorU,
    wy,
    wall.wallW * (1 - anchorU),
    wall.wallH
  );

  // 2. Undulating upper tentacle pair (v < 0.50) & counter-phased lower tentacle pair (v >= 0.50)
  const tentEndX = wall.wallW * anchorU;
  for (let lx = 0; lx < tentEndX; lx += stripPx) {
    const w = Math.min(stripPx, tentEndX - lx);
    const u = (lx + w * 0.5) / wall.wallW;
    const sx = (lx / wall.wallW) * srcW;
    const sStripW = (w / wall.wallW) * srcW;
    const dyTop = hydraWallWaveY(u, false, time, firing, wall.upperDamp ?? 1.0);
    const dyBot = hydraWallWaveY(u, true, time, firing, wall.lowerDamp ?? 1.0);

    // Upper pair
    ctx.drawImage(img, sx, 0, sStripW, halfH, wx + lx, wy + dyTop, w, logicalHalfH);
    // Lower pair
    ctx.drawImage(img, sx, halfH, sStripW, srcH - halfH, wx + lx, wy + logicalHalfH + dyBot, w, logicalHalfH);
  }
}

class ValkyrieXHydraBoss {
  constructor(director = null) {
    this.director = director;
    this.name = 'FINAL BOSS: VALKYRIE-X (ACE)';
    this.x = WIDTH + 80;
    this.y = 116;
    this.targetX = 312;
    this.targetY = 116;
    this.hp = 3000;
    this.maxHp = 3000;
    this.radius = 34;
    this.age = 0;
    this.hitFlash = 0;
    this.phase = 1;
    this.dyingTimer = 0;
    this.dyingBlastCd = 0;
    this.dead = false;

    this.state = 'enter'; // 'enter' | 'rifle_dash' | 'tentacle_whip' | 'beam_charge' | 'beam_fire'
    this.stateTimer = 1.65;
    this.rifleCd = 0.35;
    this.rifleTilt = 0;
    this.dashIndex = 0;
    this.dashLocked = false;
    this.whipCd = 0.2;
    this.whipStep = 0;
    this.dashCd = 1.5;
    this.recoil = 0;
    this.muzzleFlash = 0;
    this.missileFlash = 0;
    this.beamDuration = 1.05;
    this.lockedBeamY = null;
    this.afterimages = [];
    this.afterimageCd = 0;
    this.squashX = 1.0;
    this.squashY = 1.0;
    this.dashBurst = 0;
    this.visorGlint = 0;
  }

  getPose() {
    const dyVel = this.targetY - this.y;
    return {
      rx: this.x + this.recoil,
      ry: this.y + Math.sin(this.age * 6.0) * 1.8,
      bankTilt: this.state === 'rifle_dash' ? this.rifleTilt
        : this.state === 'beam_charge' || this.state === 'beam_fire' ? 0
        : clamp(dyVel * 0.0042, -0.2, 0.2) + this.recoil * 0.012,
    };
  }

  getHardpoint(ox, oy) {
    const pose = this.getPose();
    return transformHardpoint(pose.rx, pose.ry, ox, oy, pose.bankTilt, this.squashX, this.squashY);
  }

  getHpRatio() {
    return clamp(this.hp / this.maxHp, 0, 1);
  }

  getHudHealthRatio() {
    return this.getHpRatio();
  }

  hitTest(x, y, r) {
    if (this.dyingTimer > 0) return false;
    return Math.abs(x - this.x) <= 34 + r && Math.abs(y - this.y) <= 30 + r;
  }

  takeDamage(dmg, world) {
    if (this.dead || this.dyingTimer > 0) return;
    this.hp -= dmg;
    this.hitFlash = 0.07;

    if (this.phase === 1 && this.hp <= this.maxHp * 0.5) {
      this.phase = 2;
      audio.playArmorBreak();
      world.triggerHitstop(3);
      world.triggerFlash(0.45, '#ff8040');
      world.cancelEnemyBullets(60);
      world.showBanner('VALKYRIE OVERDRIVE!', 'HYDRA TENTACLES & RAIL-LASER UNLEASHED!', 2.6);
      this.state = 'beam_charge';
      this.stateTimer = 1.02;
      this.lockedBeamY = clamp(world.player.y, 52, TRAIN_DECK_Y - 34);
      audio.playSiegeCharge?.(1.02);
    }

    if (this.hp <= 0) {
      this.hp = 0;
      this.dyingTimer = 1.55;
      this.dyingBlastCd = 0.08;
      world.enemyBullets.length = 0;
      for (const e of world.enemies) {
        if (e instanceof EnemyHomingMissile && !e.dead) {
          e.dead = true;
          world.spawnExplosion(e.x, e.y, 8, false);
        }
      }
      world.triggerHitstop(3);
      world.triggerFlash(0.42, '#ffffff');
      audio.playArmorBreak();
      world.showBanner('VALKYRIE-X DOWN!', 'HYDRA CORE SHIELD FAILING!', 2.2);
    }
  }

  update(dt, world) {
    this.age += dt;
    if (this.hitFlash > 0) this.hitFlash -= dt;
    if (this.recoil > 0) this.recoil = Math.max(0, this.recoil - dt * 18);
    if (this.muzzleFlash > 0) this.muzzleFlash -= dt;
    if (this.missileFlash > 0) this.missileFlash -= dt;

    for (let i = this.afterimages.length - 1; i >= 0; i--) {
      this.afterimages[i].life -= dt;
      if (this.afterimages[i].life <= 0) this.afterimages.splice(i, 1);
    }

    if (this.dyingTimer > 0) {
      this.dyingTimer -= dt;
      this.y += 12 * dt;
      this.dyingBlastCd -= dt;
      if (this.director) this.director.hydraWallFiring = false;
      if (this.dyingBlastCd <= 0) {
        this.dyingBlastCd = 0.18;
        world.spawnExplosion(
          this.x + (Math.random() - 0.5) * 72,
          this.y + (Math.random() - 0.5) * 52,
          13,
          false
        );
      }
      if (this.dyingTimer <= 0) {
        this.dead = true;
        world.cancelEnemyBullets(100);
        world.spawnExplosion(this.x, this.y, 30, true);
        world.registerKill(this.x, this.y, 12000, 'ACE DOWN!');
        if (this.director?.onValkyrieDefeated) {
          this.director.onValkyrieDefeated(world);
        }
      }
      return;
    }

    if (this.director) {
      this.director.hydraWallFiring = this.state === 'tentacle_whip';
    }

    // Spring squash-and-stretch smoothly back to 1.0 + decay dash burst & cockpit visor glint
    const spring = Math.min(1, dt * 11.5);
    this.squashX += (1.0 - this.squashX) * spring;
    this.squashY += (1.0 - this.squashY) * spring;
    if (this.dashBurst > 0) this.dashBurst = Math.max(0, this.dashBurst - dt);
    if (this.visorGlint > 0) this.visorGlint = Math.max(0, this.visorGlint - dt);

    // Thruster afterimages (inheriting live bankTilt!) + jet-dash speed streaks during high-speed rival dashes
    this.afterimageCd -= dt;
    const distToTarget = Math.hypot(this.targetX - this.x, this.targetY - this.y);
    const livePose = this.getPose();
    if (distToTarget > 18 && this.afterimageCd <= 0) {
      this.afterimageCd = 0.05;
      this.afterimages.push({ x: livePose.rx, y: livePose.ry, tilt: livePose.bankTilt, life: 0.24, maxLife: 0.24 });
    }
    if ((distToTarget > 24 || this.dashBurst > 0) && Math.random() < 0.55) {
      const bell = this.getHardpoint(29, Math.random() < 0.5 ? -12 : -1);
      world.particles.push({
        x: bell.x,
        y: bell.y + (Math.random() - 0.5) * 6,
        vx: 135 + Math.random() * 65,
        vy: (Math.random() - 0.5) * 18,
        size: 1.6,
        color: this.phase === 2 ? '#ffaa44' : '#ff8844',
        life: 0.16,
        maxLife: 0.16,
      });
    }

    // Smooth agile rival ace flight movement in front of the Hydra Core Wall
    const moveSpd = this.state === 'beam_charge' || this.state === 'beam_fire' ? 7.5 : this.phase === 2 ? 4.8 : 3.8;
    this.x += (this.targetX - this.x) * Math.min(1, dt * moveSpd);
    this.y += (this.targetY - this.y) * Math.min(1, dt * moveSpd);

    this.stateTimer -= dt;

    if (this.state === 'enter') {
      this.targetX = 308;
      this.targetY = 116;
      if (this.stateTimer <= 0) {
        this.state = 'rifle_dash';
        this.stateTimer = 3.2;
        this.rifleCd = 0.35;
        this.dashCd = 1.25;
      }
    } else if (this.state === 'rifle_dash') {
      // Athletic mech-vs-mech aerial repositioning + twin-rail rifle bursts + seeker missile
      this.dashCd -= dt;
      const angle = Math.atan2(this.y + 4 - world.player.y, Math.max(60, this.x - world.player.x));
      this.rifleTilt += (clamp(angle, -0.45, 0.45) - this.rifleTilt) * Math.min(1, dt * 11);
      if (this.dashCd <= 0.32 && !this.dashLocked && this.dashCd <= this.stateTimer && countActiveMissiles(world) < 2) {
        this.dashLocked = true;
        audio.playMissileLock?.();
      }
      if (this.dashCd <= 0) {
        this.dashCd = this.phase === 2 ? 1.15 : 1.45;
        const high = this.dashIndex++ % 2 === 0;
        this.targetX = high ? 286 : 328;
        this.targetY = clamp(world.player.y + (high ? -56 : 56), 52, TRAIN_DECK_Y - 38);
        // Snappy rival ace jet-dash stretch, thruster surge & amber cockpit lock-on glint!
        this.squashX = 1.0;
        this.squashY = 0.90;
        this.dashBurst = 0.30;
        this.visorGlint = 0.28;
        if (this.dashLocked && countActiveMissiles(world) < 2) {
          this.missileFlash = 0.18;
          const pod = this.getHardpoint(14, -19);
          world.enemies.push(new EnemyHomingMissile(pod.x, pod.y, Math.PI + 0.55 + this.rifleTilt));
          world.spawnSmoke(pod.x, pod.y, -14, -22, 4.0, true);
          world.spawnSmoke(pod.x + 2, pod.y - 2, -8, -14, 3.0, false);
          audio.playMissileLaunch();
        }
        this.dashLocked = false;
      }

      this.rifleCd -= dt;
      if (this.rifleCd <= 0) {
        this.rifleCd = this.phase === 2 ? 0.58 : 0.72;
        this.recoil = 4.6;
        this.muzzleFlash = 0.12;
        this.squashX = 0.93;
        this.squashY = 1.0;
        const muzzle = this.getHardpoint(-40, 4);
        const breach = this.getHardpoint(-12, 4);
        // The entire rig pitches before release. Spacing along the barrel
        // axis creates a three-round burst with one committed dodge lane.
        const aim = Math.PI + this.rifleTilt;
        for (const speed of [135, 155, 178]) {
          world.spawnEnemyBullet(
            muzzle.x,
            muzzle.y,
            Math.cos(aim) * speed,
            Math.sin(aim) * speed,
            'tracer',
            3.5
          );
        }
        world.spawnSparks(muzzle.x, muzzle.y, 3, PALETTE.y3, -75, (Math.random() - 0.5) * 35);
        if (world.casings) {
          for (let k = 0; k < 3; k++) {
            world.casings.push({
              x: breach.x,
              y: breach.y,
              vx: 28 + Math.random() * 26,
              vy: -44 - Math.random() * 24,
              rot: Math.random() * 6,
              vrot: 11 + Math.random() * 7,
              life: 0.72,
            });
          }
        }
      }

      if (this.stateTimer <= 0) {
        this.state = 'tentacle_whip';
        this.stateTimer = this.phase === 2 ? 3.2 : 2.9;
        this.whipCd = 0.22;
        this.whipStep = 0;
        this.targetX = 312;
        this.targetY = 116;
      }
    } else if (this.state === 'tentacle_whip') {
      // Valkyrie-X flanks smoothly while the colossal Hydra Core Wall's 4 magenta claws unleash curling tendril ribbons!
      this.targetX = 304 + Math.cos(this.age * 1.4) * 22;
      this.targetY = 116 + Math.sin(this.age * 1.8) * 34;
      this.whipCd -= dt;
      if (this.whipCd <= 0) {
        this.whipCd = this.phase === 2 ? 0.21 : 0.25;
        this.whipStep++;
        const wall = this.director?.getHydraWallLayout?.(world);
        if (wall) this.director.fireHydraRibbon(world, wall, this.whipStep, this.phase === 2);
      }

      if (this.stateTimer <= 0) {
        if (this.phase === 2) {
          this.state = 'beam_charge';
          this.stateTimer = 0.98;
          this.lockedBeamY = clamp(world.player.y, 52, TRAIN_DECK_Y - 34);
          this.targetX = 328;
          this.targetY = this.lockedBeamY;
          this.dashBurst = 0.34;
          this.visorGlint = 0.95;
          audio.playSiegeCharge?.(0.98);
          world.addFloatingText(this.x - 24, this.y - 36, 'RAIL-LASER DUEL!', '#ffaa33', 1.0);
        } else {
          this.state = 'rifle_dash';
          this.stateTimer = 3.2;
          this.rifleCd = 0.45;
          this.dashCd = 0.35;
        }
      }
    } else if (this.state === 'beam_charge') {
      this.targetX = 328;
      if (this.lockedBeamY !== null) this.targetY = this.lockedBeamY;
      if (this.stateTimer <= 0) {
        this.state = 'beam_fire';
        this.beamDuration = 0.95;
        this.stateTimer = this.beamDuration;
        this.recoil = 7.0;
        this.squashX = 0.86;
        this.squashY = 1.0;
        audio.playSiegeFire?.(this.beamDuration);
        world.addShake(9.0, -1, 0);
        world.triggerFlash(0.24, '#ffd080');
      }
    } else if (this.state === 'beam_fire') {
      const muzzle = this.getHardpoint(-40, 4);
      const muzzleX = muzzle.x;
      const muzzleY = muzzle.y;
      collideBeam(world, this, muzzleX, muzzleY, 24);

      if (this.stateTimer <= 0) {
        this.lockedBeamY = null;
        this.state = 'rifle_dash';
        this.stateTimer = 3.0;
        this.rifleCd = 0.5;
        this.dashCd = 0.4;
      }
    }
  }

  render(ctx, world) {
    const spr = world.sprites.bossValkyrieHydra;
    if (!spr) return;
    const sw = spr.width * 0.5;
    const sh = spr.height * 0.5;
    const pose = this.getPose();
    const rx = Math.round(pose.rx);
    const ry = Math.round(pose.ry);
    const muzzle = this.getHardpoint(-40, 4);
    const muzzleX = muzzle.x;
    const muzzleY = muzzle.y;

    // Rival jet-dash afterimages (matching exact live bankTilt!)
    for (const a of this.afterimages) {
      const alpha = (a.life / a.maxLife) * 0.44;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.globalCompositeOperation = 'lighter';
      ctx.translate(Math.round(a.x), Math.round(a.y));
      ctx.rotate(a.tilt || 0);
      ctx.drawImage(spr, Math.round(-sw / 2), Math.round(-sh / 2), sw, sh);
      ctx.restore();
    }

    // Phase 2 Rival Charged Rail-Laser Telegraph / Beam from twin-rail rifle muzzle
    if (this.dyingTimer <= 0 && this.state === 'beam_charge') {
      const frac = 1 - clamp(this.stateTimer / 1.0, 0, 1);
      drawSoftBeamCharge(ctx, muzzleX, muzzleY, frac, this.stateTimer <= 0.38, this.age, SIEGE_AMBER_PALETTE);
    } else if (this.dyingTimer <= 0 && this.state === 'beam_fire') {
      const beamH = beamHeight(this, 24);
      drawSoftPlasmaBeam(ctx, muzzleX, muzzleY, beamH, this.age, SIEGE_AMBER_PALETTE, 0);
    }

    // Overdrive aura ring in Phase 2
    if (this.phase === 2 && this.dyingTimer <= 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const aura = ctx.createRadialGradient(rx, ry, 6, rx, ry, 42);
      aura.addColorStop(0, 'rgba(255, 160, 60, 0.28)');
      aura.addColorStop(0.55, 'rgba(255, 60, 130, 0.16)');
      aura.addColorStop(1, 'rgba(255, 40, 100, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(rx, ry, 42, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Clean whole-sprite piloted Valkyrie-X rendering with banking, hover bob, elastic squash/stretch & surging dual thrusters
    const distToTarget = Math.hypot(this.targetX - this.x, this.targetY - this.y);
    const thrustSurge = clamp(this.dashBurst / 0.30, 0, 1) * 0.55 + clamp((distToTarget - 14) / 48, 0, 1) * 0.35;
    ctx.save();
    ctx.translate(rx, ry);
    ctx.rotate(pose.bankTilt);
    ctx.scale(this.squashX, this.squashY);

    // Dual animated jetpack thruster flames aligned to her twin rear thruster bells (surging on dashes!)
    const tSpr = world.sprites.fxThrusterOrange;
    if (tSpr && this.dyingTimer <= 0) {
      for (const [tx, ty, ang, baseSc] of [[28, -12, -0.18, 0.44], [27, -1, 0.18, 0.44]]) {
        const sc = baseSc * (1 + thrustSurge) * (0.86 + 0.22 * Math.sin(this.age * 48 + ty));
        const tw = Math.round(tSpr.width * 0.5 * sc);
        const th = Math.round(tSpr.height * 0.5 * sc);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.translate(tx, ty);
        ctx.rotate(ang);
        ctx.scale(-1, Math.floor(this.age * 30 + ty) % 2 === 0 ? 1 : -1);
        ctx.drawImage(tSpr, -tw, Math.round(-th / 2), tw, th);
        ctx.restore();
      }
    }

    ctx.drawImage(spr, Math.round(-sw / 2), Math.round(-sh / 2), sw, sh);

    // Amber cockpit visor glint (subtle breathing sheen, flaring into a sharp lock-on glint on dashes & Rail-Laser charge!)
    if (this.dyingTimer <= 0) {
      const glintFrac = this.state === 'beam_charge'
        ? 0.55 + 0.45 * Math.sin(this.age * 28)
        : clamp(this.visorGlint / 0.28, 0, 1);
      const baseSheen = 0.22 + 0.12 * Math.sin(this.age * 7.0);
      drawPlasmaMuzzleFlare(ctx, -4, -10, baseSheen, glintFrac * 0.72, 'amber', 4.6);
    }

    if (this.hitFlash > 0) {
      const wm = world.sprites.whiteMasks?.bossValkyrieHydra || spr;
      ctx.save();
      ctx.globalAlpha = 0.8;
      ctx.drawImage(wm, Math.round(-sw / 2), Math.round(-sh / 2), sw, sh);
      ctx.restore();
    }

    // Twin-rail rifle ballistic muzzle flash aligned to the exact rotated barrel tip!
    if (this.muzzleFlash > 0) {
      drawBallisticMuzzleFlash(ctx, world, -40, 4, clamp(this.muzzleFlash / 0.12, 0, 1), 0.44);
    }

    if (this.dashLocked && this.state === 'rifle_dash') {
      drawPlasmaMuzzleFlare(ctx, 14, -19, 1 - clamp(this.dashCd / 0.32, 0, 1), 0, 'crimson', 5.2);
    }
    // Shoulder seeker missile pod launch flash!
    if (this.missileFlash > 0) {
      drawPlasmaMuzzleFlare(ctx, 14, -19, 0, clamp(this.missileFlash / 0.18, 0, 1), 'amber', 5.2);
    }
    ctx.restore();
  }
}

// =========================================================
// STAGE 3 FINAL BOSS (STAGE 2/2): HYDRA REACTOR CORE WALL
// Invulnerable behind an energy barrier while Valkyrie-X lives;
// once Valkyrie-X falls, the shield shatters and the exposed
// molten reactor eye & 4 giant tentacles unleash the final clash!
// =========================================================

class HydraCoreWallBoss {
  constructor(director) {
    this.director = director;
    this.name = 'FINAL BOSS: HYDRA CORE';
    this.x = WIDTH - 64;
    this.y = 120;
    this.hp = 3800;
    this.maxHp = 3800;
    this.radius = 34;
    this.age = 0;
    this.phase = 1;
    this.shielded = true;
    this.untargetable = true;
    this.shieldFlash = 0;
    this.shieldSfxCd = 0;
    this.shieldHintCd = 0;
    this.shieldShatterTimer = 0;
    this.hitFlash = 0;
    this.dyingTimer = 0;
    this.dyingBlastCd = 0;
    this.dead = false;

    this.state = 'standby'; // 'standby' | 'claw_whip' | 'seeker_salvo' | 'beam_charge' | 'beam_fire'
    this.stateTimer = 0.85;
    this.whipCd = 0.22;
    this.whipStep = 0;
    this.salvoCd = 0.45;
    this.salvoCount = 0;
    this.beamDuration = 1.35;
    this.beamSweep = 0;
    this.beamSweepDir = 1;
    this.cycleCount = 0;

    // 4 independently destructible tentacle claws (active in Stage 2/2 once core shield shatters!)
    this.claws = [0, 1, 2, 3].map((idx) => ({
      idx,
      hp: 550,
      maxHp: 550,
      alive: true,
      hitFlash: 0,
      smokeCd: 0.12 + idx * 0.05,
      x: this.x - 120,
      y: 60 + idx * 42,
      stumpX: this.x - 96,
      stumpY: 60 + idx * 42,
    }));
  }

  getAliveClawCount() {
    let n = 0;
    for (const c of this.claws) if (c.alive) n++;
    return n;
  }

  getTargetPoints() {
    if (this.shielded || this.dead || this.dyingTimer > 0) return [];
    const pts = [{ x: this.x, y: this.y }];
    for (const c of this.claws) {
      if (c.alive) pts.push({ x: c.x, y: c.y });
    }
    return pts;
  }

  getHpRatio() {
    return clamp(this.hp / this.maxHp, 0, 1);
  }

  getHudHealthRatio() {
    return this.getHpRatio();
  }

  unlockCore(world) {
    if (!this.shielded) return;
    this.shielded = false;
    this.untargetable = false;
    this.shieldShatterTimer = 0.7;
    this.state = 'standby';
    this.stateTimer = 0.9;
    this.cycleCount = 0;
    world.activeBoss = this;
    world.cancelEnemyBullets(65);
    world.triggerHitstop(3);
    world.triggerFlash(0.42, '#70f5ff');
    audio.playArmorBreak();
    const wall = this.director?.getHydraWallLayout?.(world);
    if (wall) {
      world.spawnSparks(wall.core.x - 12, wall.core.y, 18, PALETTE.c2, -110, 0);
      world.spawnExplosion(wall.core.x - 10, wall.core.y, 18, false, false);
    }
    world.showBanner('CORE SHIELD SHATTERED!', 'STAGE 2/2 // DESTROY THE HYDRA CORE!', 2.8);
  }

  hitTest(x, y, r) {
    if (this.dead || this.dyingTimer > 0) return false;
    const hitR = this.shielded ? 36 : 34;
    if (Math.hypot(x - this.x, y - this.y) <= hitR + r) return true;
    // Once unshielded (Stage 2/2), all 4 tentacle claws can be attacked & severed!
    if (!this.shielded) {
      for (const c of this.claws) {
        if (c.alive && Math.hypot(x - c.x, y - c.y) <= 18 + r) return true;
      }
    }
    return false;
  }

  breakClaw(world, claw) {
    claw.hp = 0;
    claw.alive = false;
    const debris = this.director.severHydraClaw(world, claw.idx);
    if (debris) {
      world.spawnDebrisSprite(debris, claw.x, claw.y, -72 - Math.random() * 35, claw.idx < 2 ? -95 : -45, 0.5);
    }
    world.spawnExplosion(claw.x, claw.y, 20, true, false);
    world.spawnSparks(claw.stumpX, claw.stumpY, 12, PALETTE.c2, -80, (Math.random() - 0.5) * 90);
  }

  takeDamage(dmg, world, heavy = false, hx = null, hy = null) {
    if (this.dead || this.dyingTimer > 0) return;

    if (this.shielded) {
      // Energy dome blocks ALL damage until Valkyrie-X is defeated!
      this.shieldFlash = 0.16;
      const sx = hx !== null ? hx : this.x - 28;
      const sy = hy !== null ? hy : this.y;
      world.spawnSparks(sx, sy, 4, PALETTE.c2, -85, (Math.random() - 0.5) * 45);
      if (this.shieldSfxCd <= 0) {
        this.shieldSfxCd = 0.13;
        audio.playShieldDeflect?.();
      }
      if (this.shieldHintCd <= 0) {
        this.shieldHintCd = 1.8;
        world.addFloatingText(this.x - 36, this.y - 42, 'SHIELDED! KILL VALKYRIE-X!', '#70f0ff', 0.95);
      }
      return;
    }

    // Check if the shot hit one of the 4 alive tentacle claws!
    if (hx !== null && hy !== null) {
      let hitClaw = null;
      let bestDist = 28;
      for (const c of this.claws) {
        if (!c.alive) continue;
        const d = Math.hypot(hx - c.x, hy - c.y);
        if (d < bestDist) {
          bestDist = d;
          hitClaw = c;
        }
      }
      if (hitClaw) {
        hitClaw.hp -= dmg;
        hitClaw.hitFlash = 0.09;
        // Bleed 15% structural damage into the core so breaking claws still progresses the main bar!
        this.hp = Math.max(1, this.hp - dmg * 0.15);
        if (hitClaw.hp <= 0) {
          this.breakClaw(world, hitClaw);
          audio.playArmorBreak();
          world.triggerHitstop(2);
          world.triggerFlash(0.22, '#ff80d0');
          world.partBreaks = (world.partBreaks || 0) + 1;
          world.registerKill(hitClaw.x, hitClaw.y, 2500, 'CLAW SEVERED!');
          // If all 4 claws are destroyed, trigger desperate Core Meltdown immediately!
          if (this.getAliveClawCount() === 0 && this.phase === 1) {
            this.phase = 2;
            world.cancelEnemyBullets(60);
            world.showBanner('ALL CLAWS SEVERED!', 'HYDRA CORE DESPERATE MELTDOWN!', 2.6);
            this.state = 'beam_charge';
            this.stateTimer = 0.95;
            audio.playSiegeCharge?.(0.95);
          }
        }
        return;
      }
    }

    this.hp -= dmg;
    this.hitFlash = 0.08;

    if (this.phase === 1 && this.hp <= this.maxHp * 0.5) {
      this.phase = 2;
      audio.playArmorBreak();
      world.triggerHitstop(3);
      world.triggerFlash(0.45, '#ff60b0');
      world.cancelEnemyBullets(60);
      world.showBanner('HYDRA CORE MELTDOWN!', 'REACTOR BEAM & FULL TENTACLE ASSAULT!', 2.6);
      this.state = 'beam_charge';
      this.stateTimer = 1.05;
      audio.playSiegeCharge?.(1.05);
    }

    if (this.hp <= 0) {
      this.hp = 0;
      this.dyingTimer = 2.2;
      this.dyingBlastCd = 0.08;
      if (this.director) this.director.hydraWallFiring = false;
      world.enemyBullets.length = 0;
      for (const e of world.enemies) {
        if (e instanceof EnemyHomingMissile && !e.dead) {
          e.dead = true;
          world.spawnExplosion(e.x, e.y, 8, false);
        }
      }
      world.triggerHitstop(4);
      world.triggerFlash(0.5, '#ffffff');
      audio.playArmorBreak();
      world.showBanner('HYDRA CORE DESTROYED!', 'REACTOR CITADEL LIBERATED!', 3.0);
    }
  }

  update(dt, world) {
    this.age += dt;
    if (this.hitFlash > 0) this.hitFlash -= dt;
    if (this.shieldFlash > 0) this.shieldFlash -= dt;
    if (this.shieldSfxCd > 0) this.shieldSfxCd -= dt;
    if (this.shieldHintCd > 0) this.shieldHintCd -= dt;
    if (this.shieldShatterTimer > 0) this.shieldShatterTimer = Math.max(0, this.shieldShatterTimer - dt);

    const wall = this.director?.getHydraWallLayout?.(world);
    if (wall) {
      this.x = wall.core.x;
      this.y = wall.core.y;
      for (let i = 0; i < this.claws.length; i++) {
        const c = this.claws[i];
        if (c.hitFlash > 0) c.hitFlash -= dt;
        if (wall.claws[i]) {
          c.x = wall.claws[i].x;
          c.y = wall.claws[i].y;
        }
        if (wall.stumps && wall.stumps[i]) {
          c.stumpX = wall.stumps[i].x;
          c.stumpY = wall.stumps[i].y;
        }
        // Severed mechanical stump vents dark smoke & electrical sparks!
        if (!c.alive && this.dyingTimer <= 0) {
          c.smokeCd -= dt;
          if (c.smokeCd <= 0) {
            c.smokeCd = 0.16 + Math.random() * 0.12;
            world.spawnSmoke(c.stumpX, c.stumpY, -18, -18, 3.6, false);
            if (Math.random() < 0.42) {
              world.spawnSparks(c.stumpX, c.stumpY, 2, PALETTE.c2, -40, (Math.random() - 0.5) * 45);
            }
          }
        }
      }
    }

    if (this.dyingTimer > 0) {
      this.dyingTimer -= dt;
      // Blow the outer couplings, then the two inner ones. Only claws
      // actually destroyed by the player earn part breaks and bonus points.
      for (const c of this.claws) {
        if (c.alive && this.dyingTimer <= 2.02 - [0, 2, 3, 1][c.idx] * 0.33) this.breakClaw(world, c);
      }
      this.dyingBlastCd -= dt;
      if (this.director) this.director.hydraWallFiring = false;
      if (this.dyingBlastCd <= 0) {
        this.dyingBlastCd = 0.14;
        world.spawnExplosion(
          this.x + (Math.random() - 0.5) * 90,
          this.y + (Math.random() - 0.5) * 140,
          16,
          false
        );
      }
      if (this.dyingTimer <= 0) {
        this.dead = true;
        world.cancelEnemyBullets(100);
        world.triggerFlash(0.42, '#fff4bc');
        world.addShake(9.5, -1, 0);
        world.spawnSparks(this.x - 8, this.y, 26, PALETTE.y3, -140, -30);
        world.spawnExplosion(this.x, this.y, 34, true);
        world.registerKill(this.x, this.y, 25000, 'HYDRA CORE DESTROYED!');
        world.clearTime = world.stageTime;
        world.victoryDelay = 1.8;
        world.player.invulnTimer = Math.max(world.player.invulnTimer, 2.2);
      }
      return;
    }

    // While shielded, Valkyrie-X directs the Hydra Wall's support volleys
    if (this.shielded) return;

    this.stateTimer -= dt;
    const enraged = this.phase === 2;

    if (this.state === 'standby') {
      if (this.director) this.director.hydraWallFiring = false;
      if (this.stateTimer <= 0) {
        this.state = 'claw_whip';
        this.stateTimer = enraged ? 3.2 : 2.9;
        this.whipCd = 0.22;
        this.whipStep = 0;
      }
    } else if (this.state === 'claw_whip') {
      const aliveCount = this.getAliveClawCount();
      if (this.director) this.director.hydraWallFiring = aliveCount > 0;
      this.whipCd -= dt;
      if (this.whipCd <= 0) {
        this.whipCd = aliveCount === 0 ? 0.38 : enraged ? 0.19 : 0.23;
        this.whipStep++;
        if (wall && !this.director.fireHydraRibbon(world, wall, this.whipStep, enraged)) {
          // A destroyed pair opens a longer breather between the eye's fans.
          const aim = Math.atan2(world.player.y - this.y, world.player.x - (this.x - 16));
          const spread = aliveCount === 0 ? [-0.42, -0.21, 0, 0.21, 0.42] : [-0.22, 0, 0.22];
          const speed = enraged ? 140 : 130;
          for (const off of spread) {
            world.spawnEnemyBullet(
              this.x - 16, this.y,
              Math.cos(aim + off) * speed, Math.sin(aim + off) * speed,
              this.whipStep % 2 === 0 ? 'magenta' : 'cyan', 3.5
            );
          }
          this.whipCd = Math.max(this.whipCd, 0.46);
        }
      }
      if (this.stateTimer <= 0) {
        this.cycleCount++;
        if (aliveCount === 0 || enraged || this.cycleCount % 2 === 1) {
          const chargeDur = aliveCount === 0 ? 0.9 : enraged ? 0.98 : 1.08;
          this.state = 'beam_charge';
          this.stateTimer = chargeDur;
          this.beamSweepDir = this.cycleCount % 4 < 2 ? 1 : -1;
          if (this.director) this.director.hydraWallFiring = false;
          audio.playSiegeCharge?.(chargeDur);
          world.addFloatingText(
            this.x - 42,
            this.y - 44,
            this.beamSweepDir > 0 ? 'CORE BEAM · SWEEP UP!' : 'CORE BEAM · SWEEP DOWN!',
            '#ffaa33',
            1.05
          );
        } else {
          this.state = 'seeker_salvo';
          this.stateTimer = 2.6;
          this.salvoCd = 0.42;
          this.salvoCount = 0;
        }
      }
    } else if (this.state === 'seeker_salvo') {
      const aliveCount = this.getAliveClawCount();
      if (aliveCount === 0) {
        this.state = 'claw_whip';
        this.stateTimer = 2.2;
        this.whipCd = 0.25;
        return;
      }
      if (this.director) this.director.hydraWallFiring = true;
      this.salvoCd -= dt;
      if (this.salvoCd > 0 && this.salvoCd <= 0.34 && wall && wall.claws.length === 4) {
        const chargeFrac = 1 - clamp(this.salvoCd / 0.34, 0, 1);
        const nextInnerIdx = (this.salvoCount + 1) % 2 === 0 ? 1 : 2;
        const nextOuterIdx = (this.salvoCount + 1) % 2 === 0 ? 0 : 3;
        if (this.claws[nextInnerIdx].alive) {
          this.director?.setHydraClawCharge?.(nextInnerIdx, chargeFrac, 'cyan');
        }
        if (this.claws[nextOuterIdx].alive && countActiveMissiles(world) < 3) {
          this.director?.setHydraClawCharge?.(nextOuterIdx, chargeFrac * 0.85, 'crimson');
        }
      }
      if (this.salvoCd <= 0 && wall && wall.claws.length === 4) {
        this.salvoCd = enraged ? 0.72 : 0.88;
        this.salvoCount++;
        // Inner claws fire aimed 3-way rotating oval plasma discs ('spinner') — if alive!
        const prefInner = this.salvoCount % 2 === 0 ? 1 : 2;
        const innerIdx = this.claws[prefInner].alive ? prefInner : this.claws[3 - prefInner].alive ? 3 - prefInner : -1;
        if (innerIdx !== -1) {
          const innerTip = wall.claws[innerIdx];
          this.director?.triggerHydraClawFlash?.(innerIdx, 'cyan', 0.2);
          const aim = Math.atan2(world.player.y - innerTip.y, world.player.x - innerTip.x);
          for (const off of [-0.26, 0, 0.26]) {
            world.spawnEnemyBullet(innerTip.x, innerTip.y, Math.cos(aim + off) * 124, Math.sin(aim + off) * 124, 'spinner', 4.0);
          }
        }
        // Outer claws launch shootable crimson homing seekers (capped at 3 active!) — if alive!
        const prefOuter = this.salvoCount % 2 === 0 ? 0 : 3;
        const outerIdx = this.claws[prefOuter].alive ? prefOuter : this.claws[3 - prefOuter].alive ? 3 - prefOuter : -1;
        if (outerIdx !== -1 && countActiveMissiles(world) < 3) {
          const outerTip = wall.claws[outerIdx];
          this.director?.triggerHydraClawFlash?.(outerIdx, 'amber', 0.2);
          audio.playMissileLock?.();
          world.enemies.push(new EnemyHomingMissile(outerTip.x, outerTip.y, Math.PI + (outerIdx === 0 ? 0.35 : -0.35)));
          world.spawnSmoke(outerTip.x, outerTip.y, -22, outerIdx === 0 ? -16 : 16, 4.2, true);
          audio.playMissileLaunch();
        }
      }
      if (this.stateTimer <= 0) {
        this.state = 'claw_whip';
        this.stateTimer = enraged ? 3.2 : 2.9;
        this.whipCd = 0.24;
        this.whipStep = 0;
      }
    } else if (this.state === 'beam_charge') {
      if (this.director) this.director.hydraWallFiring = false;
      if (this.stateTimer <= 0) {
        this.state = 'beam_fire';
        this.beamDuration = 1.35;
        this.stateTimer = this.beamDuration;
        this.beamSweep = 0;
        audio.playSiegeFire?.(this.beamDuration);
        world.addShake(9.5, -1, 0);
        world.triggerFlash(0.26, '#ffd080');
      }
    } else if (this.state === 'beam_fire') {
      if (this.director) this.director.hydraWallFiring = true;
      // Fires straight horizontal first (matching the charge telegraph — zero snap!), then sweeps cleanly UP or DOWN so the opposite half stays safe!
      const elapsed = Math.max(0, this.beamDuration - this.stateTimer);
      const frac = clamp(elapsed / this.beamDuration, 0, 1);
      const sweepFrac = clamp((frac - 0.16) / 0.84, 0, 1);
      const sweepDir = this.beamSweepDir || 1;
      this.beamSweep = sweepFrac * SWEEP_ANGLE * sweepDir;

      const muzzleX = this.x - 16;
      const muzzleY = this.y;
      collideBeam(world, this, muzzleX, muzzleY, 28, this.beamSweep);

      if (this.stateTimer <= 0) {
        this.beamSweep = 0;
        this.state = 'seeker_salvo';
        this.stateTimer = 2.6;
        this.salvoCd = 0.5;
        this.salvoCount = 0;
      }
    }
  }

  render(ctx, world) {
    const wall = this.director?.getHydraWallLayout?.(world);
    if (!wall || this.dyingTimer > 0) return;
    const cx = wall.core.x;
    const cy = wall.core.y;

    // 1. Invulnerable Energy Shield Dome over the molten reactor eye while Valkyrie-X is alive!
    if (this.shielded && wall.ease > 0.25) {
      const pulse = 0.78 + 0.22 * Math.sin(this.age * 7.5);
      const flashBoost = this.shieldFlash > 0 ? clamp(this.shieldFlash / 0.16, 0, 1) : 0;
      const r = 36;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      // Soft feathered energy dome tint
      const sg = ctx.createRadialGradient(cx - 4, cy, 4, cx, cy, r);
      sg.addColorStop(0, `rgba(120, 240, 255, ${(0.08 + flashBoost * 0.35).toFixed(3)})`);
      sg.addColorStop(0.68, `rgba(70, 215, 255, ${(0.20 * pulse + flashBoost * 0.35).toFixed(3)})`);
      sg.addColorStop(0.92, `rgba(255, 95, 210, ${(0.34 * pulse + flashBoost * 0.42).toFixed(3)})`);
      sg.addColorStop(1, 'rgba(80, 220, 255, 0)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();

      // Rotating segmented barrier arcs along the front hemisphere
      ctx.lineWidth = 2.0 + flashBoost * 1.4;
      ctx.strokeStyle = flashBoost > 0.2
        ? `rgba(255, 255, 255, ${(0.75 + flashBoost * 0.25).toFixed(3)})`
        : `rgba(120, 245, 255, ${(0.65 * pulse).toFixed(3)})`;
      const rot = this.age * 1.4;
      for (let i = 0; i < 3; i++) {
        const a0 = rot + i * ((Math.PI * 2) / 3);
        ctx.beginPath();
        ctx.arc(cx, cy, r - 3, a0, a0 + 1.25);
        ctx.stroke();
      }

      // Inner counter-rotating magenta hex-ring arc
      ctx.lineWidth = 1.3;
      ctx.strokeStyle = `rgba(255, 95, 200, ${(0.52 * pulse + flashBoost * 0.35).toFixed(3)})`;
      for (let i = 0; i < 3; i++) {
        const a0 = -rot * 1.3 + i * ((Math.PI * 2) / 3);
        ctx.beginPath();
        ctx.arc(cx, cy, r - 9, a0, a0 + 1.05);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 2. Expanding shield-shatter shockwave ring when Valkyrie-X falls!
    if (this.shieldShatterTimer > 0) {
      const frac = 1 - clamp(this.shieldShatterTimer / 0.7, 0, 1);
      const sr = 34 + frac * 78;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = `rgba(140, 250, 255, ${((1 - frac) * 0.9).toFixed(3)})`;
      ctx.lineWidth = Math.max(1, 5 * (1 - frac));
      ctx.beginPath();
      ctx.arc(cx, cy, sr, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 3. Exposed Core Hit-Flash flare (crisp feedback when damaging the molten reactor eye!)
    if (!this.shielded && this.hitFlash > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const hg = ctx.createRadialGradient(cx, cy, 2, cx, cy, 34);
      hg.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
      hg.addColorStop(0.55, 'rgba(255, 210, 120, 0.58)');
      hg.addColorStop(1, 'rgba(255, 110, 40, 0)');
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.arc(cx, cy, 34, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 3.5 Per-claw hit-flash, mini part-HP bars (when damaged), & charred/sparking stumps (when severed!)
    if (!this.shielded && this.dyingTimer <= 0) {
      for (const c of this.claws) {
        if (c.alive) {
          if (c.hitFlash > 0) {
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            const fg = ctx.createRadialGradient(c.x, c.y, 1, c.x, c.y, 17);
            fg.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
            fg.addColorStop(0.55, 'rgba(255, 110, 210, 0.55)');
            fg.addColorStop(1, 'rgba(255, 40, 140, 0)');
            ctx.fillStyle = fg;
            ctx.beginPath();
            ctx.arc(c.x, c.y, 17, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
          // Subtle mini HP bar right above damaged claws
          if (c.hp < c.maxHp) {
            const bw = 22;
            const bx = Math.round(c.x - bw / 2);
            const by = Math.round(c.y - 16);
            ctx.fillStyle = 'rgba(10, 8, 16, 0.78)';
            ctx.fillRect(bx - 1, by - 1, bw + 2, 4);
            ctx.fillStyle = '#ff48b0';
            ctx.fillRect(bx, by, Math.max(1, Math.round(bw * (c.hp / c.maxHp))), 2);
          }
        } else {
          // Severed mechanical stump: dark scorch glow + flickering electrical short-circuit arcs right at the break!
          ctx.save();
          const sx = c.stumpX;
          const sy = c.stumpY;
          const dg = ctx.createRadialGradient(sx, sy, 1, sx, sy, 9);
          dg.addColorStop(0, 'rgba(14, 10, 18, 0.85)');
          dg.addColorStop(1, 'rgba(24, 16, 26, 0)');
          ctx.fillStyle = dg;
          ctx.beginPath();
          ctx.arc(sx, sy, 9, 0, Math.PI * 2);
          ctx.fill();
          if (Math.sin(this.age * 30 + c.idx * 2.1) > 0.35) {
            ctx.globalCompositeOperation = 'lighter';
            const ag = ctx.createRadialGradient(sx - 2, sy, 1, sx - 2, sy, 8);
            ag.addColorStop(0, '#ffffff');
            ag.addColorStop(0.5, 'rgba(90, 235, 255, 0.82)');
            ag.addColorStop(1, 'rgba(40, 160, 255, 0)');
            ctx.fillStyle = ag;
            ctx.beginPath();
            ctx.arc(sx - 2, sy, 8, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }
      }
    }

    // 4. Sweeping Molten Core Mega-Beam (Stage 2/2!)
    const muzzleX = cx - 16;
    const muzzleY = cy;
    if (this.state === 'beam_charge') {
      const frac = 1 - clamp(this.stateTimer / 1.05, 0, 1);
      drawSweepWarning(ctx, muzzleX, muzzleY, SWEEP_ANGLE * (this.beamSweepDir || 1), frac, this.age, SIEGE_AMBER_PALETTE);
      drawSoftBeamCharge(ctx, muzzleX, muzzleY, frac, this.stateTimer <= 0.4, this.age, SIEGE_AMBER_PALETTE);
    } else if (this.state === 'beam_fire') {
      const beamH = beamHeight(this, 28);
      drawSoftPlasmaBeam(ctx, muzzleX, muzzleY, beamH, this.age, SIEGE_AMBER_PALETTE, this.beamSweep);
    }
  }
}

// =========================================================
// STAGE 3 DIRECTOR: "REACTOR CITADEL"
// =========================================================

// A turbine is built once at the same 2x density as the game. Its pressure
// housing stays bolted to the wall while the impeller spins behind the ribs.
const FURNACE = ['#491526', '#a52b21', '#f45826', '#ffb24e', '245,67,18'];
const COOLANT = ['#14204d', '#174374', '#158097', '#63d4cb', '15,150,224'];
const BREACH = ['#42103a', '#8d1b52', '#dc345b', '#ff8869', '225,24,98'];

function machinePlate(w, h, paint) {
  const canvas = document.createElement('canvas');
  canvas.width = w * 2;
  canvas.height = h * 2;
  const g = canvas.getContext('2d');
  g.scale(2, 2);
  g.translate(w / 2, h / 2);
  paint(g);
  return canvas;
}

function heatBloom(g, x, y, radius, rgb, alpha) {
  const glow = g.createRadialGradient(x, y, 0, x, y, radius);
  glow.addColorStop(0, 'rgba(' + rgb + ',' + alpha + ')');
  glow.addColorStop(1, 'rgba(' + rgb + ',0)');
  g.fillStyle = glow;
  g.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

function buildTurbine(colors, sprites) {
  const [coal, red, hot, light] = colors;
  const steel = '#30283b', black = '#0c0c19', edge = '#654454';
  const circumference = Math.PI * 2;
  const blade = (g, fill, points) => {
    g.fillStyle = fill;
    g.beginPath();
    g.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) g.lineTo(points[i], points[i + 1]);
    g.closePath();
    g.fill();
  };
  const ring = (g, r, width, color) => {
    g.beginPath();
    g.arc(0, 0, r, 0, circumference);
    g.lineWidth = width;
    g.strokeStyle = color;
    g.stroke();
  };
  const impeller = machinePlate(202, 202, (g) => {
    const furnace = g.createRadialGradient(0, 0, 22, 0, 0, 100);
    furnace.addColorStop(0, coal);
    furnace.addColorStop(0.29, red);
    furnace.addColorStop(0.82, hot);
    furnace.addColorStop(1, coal);
    g.fillStyle = furnace;
    g.beginPath();
    g.arc(0, 0, 98, 0, circumference);
    g.fill();
    for (let i = 0; i < 28; i++) {
      g.rotate(circumference / 28);
      blade(g, black, [21,-4, 52,-2, 77,6, 95,21, 89,32, 66,17, 43,6, 21,4]);
      blade(g, coal, [47,1, 75,7, 90,20, 88,23, 70,11]);
      blade(g, light, [62,1, 77,5, 93,18, 91,18, 75,6]);
      blade(g, red, [45,4, 64,8, 68,11, 52,7]);
    }
    ring(g, 78, 1, red);
    ring(g, 49, 1, black);
    ring(g, 47, 1, hot);
  });
  const stator = machinePlate(276, 276, (g) => {
    // Offset cast-iron ribs, stacked bearing races, bolted segmented shroud.
    for (const [r, w, col] of [[104,26,black],[115,2,steel],[108,9,coal],[106,1,edge],
        [99,2,steel],[94,2,hot],[91,2,black],[85,0.8,red],[63,4,black],[61,1,hot]]) {
      ring(g, r, w, col);
    }
    for (let i = 0; i < 16; i++) {
      g.rotate(circumference / 16);
      blade(g, black, [88,-12, 119,-21, 127,-16, 127,11, 113,15, 91,8]);
      blade(g, steel, [93,-10, 114,-16, 121,-14, 121,7, 115,11, 95,7]);
      blade(g, edge, [93,-10, 114,-16, 121,-14, 115,-14, 94,-8]);
      blade(g, '#191728', [102,-7, 119,-11, 119,4, 112,7, 102,4]);
      blade(g, i % 4 === 0 ? light : red, [95,-7, 98,-8, 98,5, 95,4]);
      for (let j = 0; j < 4; j++) {
        blade(g, '#493142', [104+j*3,-5, 105+j*3,-5, 105+j*3,4, 104+j*3,4]);
      }
      if (i % 2 === 0) {
        blade(g, black, [23,-5, 67,-7, 86,-10, 98,-7, 98,7, 65,4, 20,5]);
        blade(g, steel, [38,-3, 89,-7, 89,3, 36,1]);
        blade(g, red, [35,-4, 86,-8, 82,-6, 36,-3]);
        blade(g, black, [44,-2, 85,-4, 85,1, 44,0]);
        blade(g, hot, [73,-3, 84,-3, 84,-2, 73,-2]);
      }
    }
    ring(g, 22, 42, black);
    ring(g, 39, 2, red);
    ring(g, 35, 4, steel);
    ring(g, 29, 3, edge);
    ring(g, 26, 2, coal);
    ring(g, 22, 3, hot);
    ring(g, 19, 1, light);
    for (let i = 0; i < 12; i++) {
      g.rotate(circumference / 12);
      blade(g, black, [23,-3, 33,-5, 37,-3, 37,3, 23,3]);
      blade(g, steel, [26,-2, 34,-3, 34,2, 26,2]);
      blade(g, red, [30,-1, 32,-1, 32,1, 30,1]);
    }
    // The factory's own steel, bolts and paint wear show through the frame.
    // Shade the metal now so there is no compositing cost during play.
    const wall = sprites?.bossHydraWall;
    if (wall) {
      g.save();
      g.globalCompositeOperation = 'source-atop';
      g.globalAlpha = 0.45;
      for (let i = 0; i < 16; i++) {
        g.rotate(circumference / 16);
        g.drawImage(wall, wall.width - 77, 0, 74, 86, 92, -21, 37, 43);
        if (i % 2 === 0) g.drawImage(wall, wall.width - 121, 224, 118, 24, 33, -7, 59, 12);
      }
      g.globalAlpha = 0.25;
      g.drawImage(wall, wall.width - 180, 6, 170, 170, -42.5, -42.5, 85, 85);
      g.restore();
    }
    for (let i = 0; i < 16; i++) {
      g.rotate(circumference / 16);
      for (const dy of [-12, 7]) {
        g.fillStyle = black;
        g.fillRect(114, dy, 3, 3);
        g.fillStyle = '#826757';
        g.fillRect(114.5, dy, 2, 1);
      }
      blade(g, '#826757', [120,-13, 121,-13, 121,5, 120,7]);
      blade(g, red, [90,-9, 92,-10, 92,7, 90,7]);
    }
    // Central stack of partially open louvers.
    for (let i = -3; i <= 3; i++) {
      const d = Math.round(Math.sqrt(16 - i * i) * 4);
      const y = i * 4;
      blade(g, i < 0 ? red : hot, [-d,y, d,y, d-1,y+2, -d+1,y+2]);
      blade(g, edge, [-d,y+2, d,y+2, d-1,y+3, -d+1,y+3]);
      g.fillStyle = light;
      g.fillRect(-d + 2, y + 1, d * 1.4, 0.5);
    }
  });
  return { impeller, stator };
}

// Foreshadow Kraken in the coolant vaults. These silhouettes hang *behind*
// the glass, with hoses, moving caustics and a cold light from the footplate.
function buildIncubator(sprites) {
  return machinePlate(154, 238, (g) => {
    const glass = g.createLinearGradient(-62, 0, 62, 0);
    for (const [position, color] of [
      [0, '#071626'], [0.04, '#1a6580'], [0.1, '#082338'], [0.4, '#13455a'],
      [0.64, '#124157'], [0.9, '#0a2137'], [0.97, '#1f6986'], [1, '#050e21'],
    ]) glass.addColorStop(position, color);
    g.fillStyle = glass;
    g.fillRect(-62, -89, 124, 178);
    heatBloom(g, 0, 69, 115, '17,171,184', 0.83);
    const bg = sprites?.bgReactorCitadel;
    const collar = sprites?.citadelCeiling;
    for (const sign of [-1, 1]) {
      g.save();
      g.scale(sign, sign);
      if (bg) g.drawImage(bg, 330, 0, 30, 500, -77, -116, 15, 232);
      if (collar) g.drawImage(collar, 6, 0, 300, collar.height, -75, -103, 150, collar.height / 2);
      g.fillStyle = '#061220';
      g.fillRect(-65, -84, 130, 7);
      g.fillStyle = '#36798a';
      g.fillRect(-61, -80, 122, 1);
      for (let i = -4; i <= 4; i++) {
        g.fillStyle = i % 2 ? '#61d3c8' : '#187e96';
        g.fillRect(i * 13 - 4, -80, 8, 1);
      }
      g.restore();
    }
  });
}

function drawIncubators(ctx, director, world) {
  if (!director.incubator) director.incubator = buildIncubator(world.sprites);
  const specimen = world.sprites?.bossKrakenCore;
  const spacing = 235;
  const distance = director.hallDistance;
  for (let x = 92 - distance % spacing; x < WIDTH + 85; x += spacing) {
    if (x < -85) continue;
    const slot = Math.round((x + distance - 92) / spacing);
    const occupied = specimen && slot % 3 !== 0;
    const t = director.hydraWallTime + slot * 1.7;
    ctx.save();
    ctx.translate(Math.round(x), 118);
    ctx.drawImage(director.incubator, -77, -119, 154, 238);
    for (let j = 0; j < 5; j++) {
      const d = (j - 2) * 21;
      ctx.beginPath();
      ctx.moveTo(d, -78);
      const endX = occupied ? 2 : d * 0.77 + Math.sin(t + j) * 6;
      const endY = occupied ? 7 : -31 + Math.sin(t + j * 2) * 13;
      ctx.bezierCurveTo(d * 1.3, -34, d * 0.42, -48 + Math.sin(t) * 4, endX, endY);
      ctx.lineWidth = j % 2 ? 5 : 3;
      ctx.strokeStyle = '#071e2c';
      ctx.stroke();
      ctx.lineWidth = 0.6;
      ctx.strokeStyle = '#337081';
      ctx.stroke();
      if (!occupied) {
        ctx.fillStyle = '#0b1527';
        ctx.fillRect(Math.round(endX) - 3, Math.round(endY) - 2, 6, 7);
        ctx.fillStyle = '#335069';
        ctx.fillRect(Math.round(endX) - 2, Math.round(endY), 4, 1);
      }
    }
    if (occupied) {
      ctx.save();
      ctx.translate(0, Math.round(Math.sin(t * 1.6) * 5));
      if (slot % 2) ctx.scale(-1, 1);
      ctx.globalCompositeOperation = 'multiply';
      ctx.drawImage(specimen, -specimen.width / 4, -specimen.height / 4, specimen.width / 2, specimen.height / 2);
      ctx.restore();
    }
    ctx.globalCompositeOperation = 'lighter';
    heatBloom(ctx, 0, 68, 70, '16,152,160', 0.5 + 0.14 * Math.cos(t * 3));
    ctx.strokeStyle = '#56c6d7';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    for (let j = 0; j < 32; j++) {
      const age = (t * (0.18 + j % 5 * 0.026) + j * 0.41) % 1;
      const bx = (j * 37) % 106 - 53 + Math.sin(j * 1.7 + age * 12) * 4;
      const by = 72 - age * 142;
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + 0.5, by - 1.3);
    }
    ctx.globalAlpha = 0.52;
    ctx.stroke();
    const shine = ctx.createLinearGradient(0, -74, 0, 80);
    shine.addColorStop(0, '#185565');
    shine.addColorStop(0.46, '#051525');
    shine.addColorStop(1, '#38aebb');
    ctx.fillStyle = shine;
    ctx.fillRect(-50, -76, 4, 152);
    ctx.fillRect(-44, -76, 1, 152);
    ctx.fillRect(44, -76, 2, 152);
    ctx.restore();
  }
}

function drawPressureHall(ctx, director, world) {
  // The doorway travels between the distant machinery and the fast deck.
  // Centre the lab entrance on the sector banner. Clear the exit before lockdown.
  const t = world.stageTime;
  const entering = t < 55;
  const elapsed = t - (entering ? 36.2 : 68.4);
  if (!(elapsed >= 0 && elapsed <= 3.6)) {
    drawHallSection(ctx, director, world, director.phase);
    return;
  }
  const x = Math.round(WIDTH + 48 - elapsed * 160);
  const before = entering ? 1 : 2;
  for (const [left, right, phase] of [[0, x, before], [x, WIDTH, before + 1]]) {
    if (right <= left) continue;
    ctx.save();
    ctx.beginPath();
    ctx.rect(left, 0, right - left, HEIGHT);
    ctx.clip();
    drawHallSection(ctx, director, world, phase);
    ctx.restore();
  }

  ctx.save();
  ctx.translate(x, 0);
  const shade = ctx.createLinearGradient(-48, 0, 48, 0);
  shade.addColorStop(0, 'rgba(4,7,20,0)');
  shade.addColorStop(.5, '#040714');
  shade.addColorStop(1, 'rgba(4,7,20,0)');
  ctx.fillStyle = shade;
  ctx.fillRect(-48, 0, 96, HEIGHT);
  ctx.fillStyle = '#0a0c1b';
  ctx.fillRect(-17, 0, 34, HEIGHT);
  const wall = world.sprites?.bgReactorCitadel;
  if (wall) ctx.drawImage(wall, 319, 0, 72, 540, -13, 0, 26, HEIGHT);
  for (const side of [-1, 1]) {
    const palette = side === -1 ? (entering ? FURNACE : COOLANT) : (entering ? COOLANT : BREACH);
    ctx.fillStyle = palette[0];
    ctx.fillRect(side * 15 - 1, 0, 2, HEIGHT);
    for (let y = 34; y < TRAIN_DECK_Y; y += 42) {
      ctx.fillStyle = '#101426';
      ctx.fillRect(side * 11 - 6, y, 12, 19);
      ctx.fillStyle = palette[2];
      ctx.fillRect(side * 12 - 1, y + 3, 2, 12);
      heatBloom(ctx, side * 12, y + 9, 14, palette[4], .45);
    }
  }
  ctx.restore();
}

// Conduits and sparks share the same shift in temperature as the turbines.
const hallTints = Array.from({ length: 65 }, (_, step) =>
  FURNACE.slice(0, 4).map((hex, i) => {
    const channels = [1, 3, 5].map(k => {
      const a = parseInt(hex.slice(k, k + 2), 16);
      const b = parseInt(BREACH[i].slice(k, k + 2), 16);
      return Math.round(a + (b - a) * step / 64);
    });
    return 'rgb(' + channels.join(',') + ')';
  })
);

function drawHallSection(ctx, director, world, phase) {
  const time = director.hydraWallTime;
  const boss = director.hydraCoreBoss;
  const cold = phase === 3 ? 1 : phase === 4 ? 1 - director.reactorBlend
    : phase === 5 ? director.shieldLight : 0;
  const colors = phase === 2 ? COOLANT : hallTints[Math.round(cold * 64)];
  const rgb = phase === 2 ? COOLANT[4]
    : [245 - 20 * cold, 67 - 43 * cold, 18 + 80 * cold].map(Math.round).join(',');
  // Reuse both sets of blades while the shield lighting ramps up or down.
  if (phase !== 2) {
    if (cold < 1) director.hotTurbine ??= buildTurbine(FURNACE, world.sprites);
    if (cold > 0) director.breachTurbine ??= buildTurbine(BREACH, world.sprites);
  }
  const previous = cold > 0 && cold < 1 ? director.breachTurbine : null;
  const blend = 1 - cold;
  const pressure = Math.pow(Math.max(0, Math.cos(time * (boss?.phase === 2 ? 5.4 : 2.8))), 3);
  const travelling = director.hallDistance;
  const fallout = boss?.dead ? 1 : boss?.dyingTimer > 0 ? 1 - boss.dyingTimer / 2.2 : 0;

  ctx.save();
  // Cool ambient light separates the dark steel from the hot blast furnaces.
  const fog = ctx.createLinearGradient(0, 18, 0, HEIGHT);
  fog.addColorStop(0, 'rgba(8,14,34,0.55)');
  fog.addColorStop(0.45, 'rgba(25,24,52,0.32)');
  fog.addColorStop(1, 'rgba(' + rgb + ',0.48)');
  ctx.fillStyle = fog;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  const pitch = 410;
  const y = 117;
  const x0 = 316 - (travelling % pitch);
  // Fade the rear plant into silhouette as the Hydra bulkhead takes over.
  const light = (1 - fallout) * (1 - director.hydraWallProgress * 0.65);
  if (phase === 2) {
    drawIncubators(ctx, director, world);
  } else {
    for (let x = x0 - pitch; x < WIDTH + 160; x += pitch) {
      const { impeller, stator } = cold === 1 ? director.breachTurbine : director.hotTurbine;
      if (x < -160) continue;
      ctx.save();
      ctx.translate(Math.round(x), y);
      heatBloom(ctx, 0, 0, 158, rgb, 0.39 * light);
      ctx.save();
      ctx.rotate(director.turbineAngle);
      ctx.globalAlpha = 0.44 + 0.40 * light;
      if (previous) {
        ctx.drawImage(previous.impeller, -101, -101, 202, 202);
        ctx.globalAlpha *= blend;
      }
      ctx.drawImage(impeller, -101, -101, 202, 202);
      ctx.restore();
      if (previous) {
        ctx.drawImage(previous.stator, -138, -138, 276, 276);
        ctx.globalAlpha = blend;
      }
      ctx.drawImage(stator, -138, -138, 276, 276);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'lighter';
      heatBloom(ctx, 0, 0, 108, rgb, (0.31 + 0.3 * pressure) * light);
      heatBloom(ctx, 0, 0, 27, rgb, (0.42 + 0.44 * pressure) * light);
      heatBloom(ctx, -9, 85, 86, rgb, (0.42 + 0.13 * pressure) * light);
      ctx.restore();
    }
  }
  ctx.fillStyle = 'rgba(8,9,26,' + (0.24 + (1 - light) * 0.48) + ')';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // Scavenge a full-height service column from the native background. Twin
  // conduits hang from the flange and carry a moving pulse of coolant.
  const bg = world.sprites?.bgReactorCitadel;
  const module = 328;
  for (let x = 56 - Math.round(director.scrollMid % module); x < WIDTH + 116; x += module) {
    for (let i = 0; i < 3; i++) {
      const d = i * 9;
      ctx.beginPath();
      ctx.moveTo(x - 122 + d, 4);
      ctx.bezierCurveTo(x - 97, 73 + d, x - 44, 43 + d, x + 4, 16 + d);
      ctx.lineWidth = i === 0 ? 7 : 3;
      ctx.strokeStyle = '#0b0b16';
      ctx.stroke();
      ctx.lineWidth = i === 0 ? 1.6 : 0.7;
      ctx.strokeStyle = i === 2 ? colors[0] : '#3d3040';
      ctx.stroke();
    }
    if (bg) ctx.drawImage(bg, 319, 0, 72, 540, x - 18, 0, 36, 270);
    const top = 56 + Math.sin(time * 2.8 + x * 0.001) * 18;
    const conduit = ctx.createLinearGradient(0, 44, 0, 204);
    conduit.addColorStop(0, colors[0]);
    conduit.addColorStop((top + 22) / 160, colors[2]);
    conduit.addColorStop((top + 42) / 160, colors[0]);
    conduit.addColorStop(1, colors[1]);
    ctx.fillStyle = conduit;
    ctx.fillRect(x - 8, 47, 1, 110);
    ctx.fillRect(x - 6, 47, 0.5, 110);
    for (const cy of [47, 158, 182]) {
      ctx.fillStyle = '#11111d';
      ctx.fillRect(x - 13, cy - 3, 14, 6);
      ctx.fillStyle = '#584250';
      ctx.fillRect(x - 13, cy - 3, 14, 0.5);
      ctx.fillStyle = colors[2];
      ctx.fillRect(x - 11, cy - 1, 4, 1);
      ctx.fillRect(x - 6, cy - 1, 2, 1);
      ctx.globalCompositeOperation = 'lighter';
      heatBloom(ctx, x - 8, cy, 10, rgb, 0.56 * light);
      ctx.globalCompositeOperation = 'source-over';
    }
  }

  // Glowing pits are visible between the cross braces of the deck.
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 6; i++) {
    const x = i * 132 - (Math.round(director.scrollMid) % 132);
    heatBloom(ctx, x, 245, 79, rgb, (0.53 + pressure * 0.24) * light);
  }
  // Embers stay tiny and travel against the scroll, well below bullet values.
  ctx.lineWidth = 0.7;
  for (let i = 0; i < 42; i++) {
    const age = (i * 0.618 + time * (0.21 + (i % 7) * 0.027)) % 1;
    const x = ((i * 71 + 1600 - (travelling * 1.8) % 530 - age * 70) % 530) - 25;
    const y = 230 - age * (72 + (i * 29) % 116);
    ctx.globalAlpha = (1 - age) * 0.8 * light;
    ctx.strokeStyle = colors[i % 2 + 2];
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 1.2, y + 0.5 + (i % 3));
    ctx.stroke();
  }
  ctx.restore();
}

// A pressure lock separates both boss arenas from the moving plant. The
// warning also stands down the preceding formation so the entry stays clear.
function approachLock(stage, world, at, name, hint) {
  if (world.stageTime < at - 1.9 || stage.arrivalAt >= at) return;
  signalArrival(stage, world, at, name, hint);
  world.clearRegularEnemiesForBoss();
  for (const enemy of world.enemies) {
    if (enemy.retreating) enemy.noBodyDamage = true;
  }
  world.cancelEnemyBullets(25);
}

function drawPressureLock(ctx, stage, world) {
  const left = stage.arrivalAt - world.stageTime;
  if (!(left > -0.65 && left < 1.75)) return;
  const closed = clamp(Math.min((1.75 - left) / 1.4, (left + 0.65) / 0.65), 0, 1);
  const offset = Math.round(108 * closed * closed * (3 - 2 * closed));
  if (!stage.shutter) stage.shutter = machinePlate(WIDTH, 108, (g) => {
    g.translate(-WIDTH / 2, -54);
    const wall = world.sprites?.bgReactorCitadel;
    g.fillStyle = '#10131d';
    g.fillRect(0, 0, WIDTH, 108);
    for (let x = 0; x < WIDTH; x += 120) {
      if (wall) g.drawImage(wall, 137, 128, 240, 184, x, 0, 120, 92);
      g.fillStyle = '#090c17';
      g.fillRect(x, 0, 2, 92);
      g.fillStyle = '#473445';
      g.fillRect(x + 2, 0, 1, 92);
    }
    const steel = g.createLinearGradient(0, 0, 0, 108);
    steel.addColorStop(0, '#17192dc9');
    steel.addColorStop(0.7, '#17142130');
    steel.addColorStop(0.82, '#82252c8a');
    steel.addColorStop(0.84, '#2f1929');
    steel.addColorStop(0.98, '#090917');
    g.fillStyle = steel;
    g.fillRect(0, 0, WIDTH, 108);
    for (let x = -12; x < WIDTH; x += 14) {
      g.fillStyle = '#a86a28';
      g.beginPath();
      g.moveTo(x, 103);
      g.lineTo(x + 7, 95);
      g.lineTo(x + 14, 95);
      g.lineTo(x + 7, 103);
      g.fill();
    }
    g.fillStyle = '#845145';
    g.fillRect(0, 91, WIDTH, 1);
    g.fillStyle = '#c13b29';
    g.fillRect(0, 106, WIDTH, 1);
  });
  ctx.save();
  ctx.translate(WIDTH / 2, 117);
  for (let i = 0; i < 2; i++) {
    ctx.rotate(Math.PI);
    ctx.drawImage(stage.shutter, -WIDTH / 2, offset - 216, WIDTH, 108);
    for (let x = -180; x < WIDTH / 2; x += 120) {
      heatBloom(ctx, x, offset - 110, 42, '255,50,10', 0.65);
    }
  }
  ctx.restore();
}

// Times are local to each sector. The first pass teaches one formation at a
// time. In the coolant hall the serpents reflect each other across a gap,
// then the last run combines that pattern with pressure from the gantries.
const CONDUIT = [
  [0.35, 'flight', 142, -1, 4],
  [2.9, 'serpent', 84, 35],
  [4.65, 'pod'],
  [6.8, 'flight', 148, -1, 3],
  [9.1, 'wheel', 108, 6],
  [12.9, 'turret'],
  [14.7, 'serpent', 80, 34],
  [17.5, 'carrier', 128],
  [20.2, 'flight', 75, 1, 4],
  [22.8, 'pod'],
  [24.0, 'serpent', 144, -31],
  [26.4, 'wheel', 96, 5],
  [29.4, 'turret'],
  [31.6, 'flight', 90, 1, 4],
  [34.0, 'serpent', 123, 44],
];
const COOLING_HALL = [
  [0.35, 'split', 18],
  [3.3, 'flight', 119, -1, 3],
  [5.8, 'pod'],
  [7.0, 'carrier', 138],
  [10.4, 'wheel', 91, 6],
  [13.6, 'turret'],
  [15.1, 'serpent', 77, 31],
  [16.5, 'serpent', 133, -43],
  [19.4, 'flight', 118, 1, 4],
  [21.3, 'pod'],
  [22.6, 'carrier', 144],
  [25.6, 'wheel', 92, 6],
  [28.1, 'turret'],
  [29.5, 'split', -20],
];
const INNER_REACTOR = [
  [0.6, 'wheel', 110, 6],
  [3.35, 'turret'],
  [4.5, 'flight', 84, 1, 4],
  [6.3, 'pod'],
  [7.8, 'serpent', 136, -42],
  [10.1, 'carrier', 94],
  [12.8, 'flight', 149, -1, 4],
  [15.0, 'wheel', 102, 6],
  [17.7, 'turret'],
  [19.4, 'pod'],
  [21.2, 'split', 22],
];

export class Stage3Director {
  constructor() {
    this.stageNum = 3;
    this.stageTitle = 'STAGE 3 · REACTOR CITADEL';
    this.scrollFar = 0;
    this.scrollMid = 0;
    this.hallDistance = 0;
    this.scrollTrain = 0;
    this.scrollScale = 1.0;
    this.hydraWallProgress = 0;
    this.hydraWallFiring = false;
    this.hydraWallTime = 0;
    this.turbineAngle = 0;
    this.reactorBlend = 0;
    this.shieldLight = 0;
    this.hydraClawFlash = [0, 0, 0, 0];
    this.hydraClawCharge = [0, 0, 0, 0];
    this.hydraClawColor = ['magenta', 'magenta', 'magenta', 'magenta'];

    this.phase = 0;
    this.nextFormation = 0;
    this.supplyTimer = 13.5;
    this.wheelSpinToggle = 1;
    this.krakenSpawned = false;
    this.krakenDefeated = false;
    this.valkyrieSpawned = false;
    this.hydraCoreBoss = null;
    this.hydraWallCanvas = null;
    this.sectionName = 'CONDUIT BREACH';
  }

  _ensureHydraWallCanvas(world) {
    if (this.hydraWallCanvas) return this.hydraWallCanvas;
    const src = world && world.sprites ? world.sprites.bossHydraWall : null;
    if (!src) return null;
    const c = document.createElement('canvas');
    c.width = src.width;
    c.height = src.height;
    c.getContext('2d').drawImage(src, 0, 0);
    this.hydraWallCanvas = c;
    return c;
  }

  severHydraClaw(world, idx) {
    const cut = HYDRA_CLAW_CUTOUTS[idx];
    const canvas = this._ensureHydraWallCanvas(world);
    if (!cut || !canvas) return null;
    const sw = canvas.width;
    const sh = canvas.height;
    const cx = cut.u * sw;
    const cy = cut.v * sh;
    const rx = cut.ru * sw;
    const ry = cut.rv * sh;

    // 1. Copy the claw pixels out into a small debris sprite so it flies spinning off the tentacle!
    const x0 = Math.max(0, Math.floor(cx - rx));
    const y0 = Math.max(0, Math.floor(cy - ry));
    const cw = Math.min(sw - x0, Math.ceil(rx * 2));
    const ch = Math.min(sh - y0, Math.ceil(ry * 2));
    const debris = document.createElement('canvas');
    debris.width = Math.max(1, cw);
    debris.height = Math.max(1, ch);
    debris.getContext('2d').drawImage(canvas, x0, y0, cw, ch, 0, 0, cw, ch);

    // 2. Physically erase the claw tip off the Hydra Wall canvas leaving a crisp severed mechanical stump!
    const ctx = canvas.getContext('2d');
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    return debris;
  }

  getHydraWallLayout(world) {
    let upperDamp = 1.0;
    let lowerDamp = 1.0;
    if (this.hydraCoreBoss && this.hydraCoreBoss.claws) {
      const c = this.hydraCoreBoss.claws;
      if (!c[0].alive && !c[1].alive) upperDamp = 0.22;
      else if (!c[0].alive || !c[1].alive) upperDamp = 0.65;
      if (!c[2].alive && !c[3].alive) lowerDamp = 0.22;
      else if (!c[2].alive || !c[3].alive) lowerDamp = 0.65;
    }
    const wallSpr = this.hydraWallCanvas || (world && world.sprites ? world.sprites.bossHydraWall : null);
    return computeHydraWallLayout(
      world,
      this.hydraWallProgress,
      this.hydraWallTime,
      this.hydraWallFiring,
      upperDamp,
      lowerDamp,
      wallSpr
    );
  }

  // Opposite claws have different reaches. Synchronize their arrival at
  // the rear flight lane so two colored ribbons frame one moving opening.
  fireHydraRibbon(world, wall, step, enraged) {
    const inner = step % 2 === 1;
    const first = inner ? 1 : 0;
    const travel = enraged ? 1.15 : 1.36;
    const middle = 117 + Math.sin((step - 1) * 0.46) * (enraged ? 49 : 42);
    const gap = inner ? (enraged ? 32 : 36) : 53;
    let fired = false;
    for (const i of [first, 3 - first]) {
      if (!this.hydraCoreBoss.claws[i].alive) continue;
      const tip = wall.claws[i];
      const targetY = middle + (i < 2 ? -gap : gap);
      const color = i < 2 ? 'magenta' : 'cyan';
      this.triggerHydraClawFlash(i, color, 0.16);
      world.spawnEnemyBullet(tip.x, tip.y, (82 - tip.x) / travel, (targetY - tip.y) / travel, color, 3.5);
      fired = true;
    }
    return fired;
  }

  triggerHydraClawFlash(idx, color = 'magenta', dur = 0.18) {
    if (idx < 0 || idx > 3) return;
    this.hydraClawFlash[idx] = Math.max(this.hydraClawFlash[idx], dur);
    this.hydraClawColor[idx] = color;
  }

  setHydraClawCharge(idx, frac, color = 'magenta') {
    if (idx < 0 || idx > 3) return;
    this.hydraClawCharge[idx] = Math.max(this.hydraClawCharge[idx], clamp(frac, 0, 1));
    if (this.hydraClawFlash[idx] <= 0) this.hydraClawColor[idx] = color;
  }

  onValkyrieDefeated(world) {
    this.sectionName = 'HYDRA CORE MELTDOWN';
    if (this.hydraCoreBoss && !this.hydraCoreBoss.dead) {
      this.hydraCoreBoss.unlockCore(world);
    }
  }

  spawnHydraWheel(world, count = 6, targetX = 352, targetY = 108, radius = 48) {
    const spinDir = this.wheelSpinToggle;
    this.wheelSpinToggle *= -1;
    const hub = {
      startX: targetX + 44,
      startY: -radius - 26,
      x: targetX + 44,
      y: -radius - 26,
      targetX,
      targetY,
      radius,
      angle: 0,
      spinSpeed: spinDir * 2.0,
      age: 0,
      lastTick: -1,
      globalFireCd: 0.44,
      aliveCount: count,
      bonusAwarded: false,
    };
    for (let i = 0; i < count; i++) {
      world.enemies.push(new HydraWheelDrone(hub, i, count));
    }
  }

  runFormations(world, script, elapsed) {
    while (this.nextFormation < script.length && elapsed >= script[this.nextFormation][0]) {
      const [, type, y, direction, count] = script[this.nextFormation++];
      switch (type) {
        case 'flight':
          for (let i = 0; i < count; i++) {
            const drone = new HydraSentinelDrone(WIDTH + 26 + i * 38, y, direction);
            drone.swimDelay = i * 0.26;
            drone.fireCd = 1.05 + i * 0.39;
            world.enemies.push(drone);
          }
          break;
        case 'split':
          // Even at maximum compression the two 15px heads leave at
          // least 30px of negative space. Stagger their shots by half a beat.
          const lower = new ConduitTentacleSerpent(168, -y);
          lower.fireCd += 0.65;
          world.enemies.push(new ConduitTentacleSerpent(64, y), lower);
          break;
        case 'serpent':
          world.enemies.push(new ConduitTentacleSerpent(y, direction));
          break;
        case 'wheel':
          this.spawnHydraWheel(world, direction, 358, y, 49);
          break;
        case 'turret':
          world.enemies.push(new CitadelWhipTurret(WIDTH + 28));
          break;
        case 'pod':
          world.enemies.push(new CeilingSeekerPod(WIDTH + 30));
          break;
        case 'carrier':
          world.enemies.push(new MaelstromDiscCarrier(y));
          break;
      }
    }
  }

  update(dt, world) {
    if (world.hitstop > 0) return;
    this.hydraWallTime += dt;
    // Preserve the blade positions as the machinery reverses after Kraken.
    if (this.phase === 4) this.reactorBlend = Math.min(1, this.reactorBlend + dt / 2);
    if (this.phase === 5) {
      this.shieldLight = clamp(this.shieldLight + (this.hydraCoreBoss?.shielded ? dt : -dt) / 1.6, 0, 1);
    }
    const spin = this.phase >= 4 ? .28 - .74 * this.reactorBlend : .28;
    this.turbineAngle += spin * dt;
    for (let i = 0; i < 4; i++) {
      if (this.hydraClawFlash[i] > 0) this.hydraClawFlash[i] = Math.max(0, this.hydraClawFlash[i] - dt);
      if (this.hydraClawCharge[i] > 0) this.hydraClawCharge[i] = Math.max(0, this.hydraClawCharge[i] - dt * 5.0);
    }
    // In Phase 5 (Final Boss Chamber), smoothly brake the entire corridor to a dead stop & slide in the Hydra Core Wall!
    if (this.phase === 5) {
      this.scrollScale = Math.max(0, this.scrollScale - dt * 0.68);
      this.hydraWallProgress = Math.min(1, this.hydraWallProgress + dt * 0.65);
    }

    this.scrollFar = (this.scrollFar + 22 * dt * this.scrollScale) % (WIDTH * 2);
    this.hallDistance += 39 * dt * this.scrollScale;
    this.scrollMid += 105 * dt * this.scrollScale;
    // Ceiling and floor tiles have different lengths. Each wraps its own
    // offset at draw time so the ceiling never jumps when the deck loops.
    this.scrollTrain += 245 * dt * this.scrollScale;

    if (world.stageClear || world.gameOver || this.hydraCoreBoss?.dyingTimer > 0 || this.hydraCoreBoss?.dead) return;

    // Periodic Floating Supply Crates
    this.supplyTimer -= dt;
    if (this.supplyTimer <= 0) {
      this.supplyTimer = 14.5 + Math.random() * 3.5;
      // Razorwing has three armor at full health. Reserve repair drops for
      // actual damage until the primary weapon is fully upgraded.
      const { hp, maxHp, weaponLevel } = world.player;
      const damaged = hp < maxHp;
      const critical = hp <= 1 || hp <= maxHp * 0.4;
      const repair = damaged && (critical || (hp <= 3 && Math.random() < 0.7));
      const dropType = weaponLevel === 3 || repair ? 'health' : 'power';
      world.enemies.push(new FloatingSupplyCrate(WIDTH + 22, 54 + Math.random() * 124, dropType));
    }

    const t = world.stageTime;

    // PHASE 1: 0:00–0:38 (CONDUIT BREACH)
    if (t < 38) {
      if (this.phase !== 1) {
        this.phase = 1;
        this.sectionName = 'CONDUIT BREACH';
        world.showBanner('STAGE 3: REACTOR CITADEL', 'SECTOR 1 // CONDUIT BREACH', 2.8);
      }
      this.runFormations(world, CONDUIT, t);
      return;
    }

    // PHASE 2: 0:38–1:12 (TENDRIL CORRIDOR)
    approachLock(this, world, 72, 'KRAKEN-09', 'WEAVE BETWEEN THE TENTACLES');
    if (t < 72) {
      if (this.phase !== 2) {
        this.phase = 2;
        this.nextFormation = 0;
        this.sectionName = 'TENDRIL CORRIDOR';
        world.showBanner('SECTOR 2 // TENDRIL CORRIDOR', 'BREAK LIT LINKS TO CANCEL NEARBY SHOTS', 2.5);
      }
      this.runFormations(world, COOLING_HALL, t - 38);
      return;
    }

    // PHASE 3: MID-BOSS — KRAKEN-09 SIEGE OCTOPOD
    if (!this.krakenDefeated) {
      if (this.phase !== 3) {
        this.phase = 3;
        this.sectionName = 'KRAKEN INTERCEPT';
      }
      if (!this.krakenSpawned) {
        this.krakenSpawned = true;
        const mb = new Kraken09MidBoss();
        world.enemies.push(mb);
        world.activeBoss = mb;
      } else if (!world.activeBoss || world.activeBoss.dead) {
        this.krakenDefeated = true;
        world.activeBoss = null;
        world.stageTime = Math.max(world.stageTime, 102);
        this.innerStart = world.stageTime;
      }
      return;
    }

    // PHASE 4: 1:42–2:08 (INNER REACTOR APPROACH)
    approachLock(this, world, this.innerStart + 26, 'VALKYRIE-X & HYDRA CORE', 'DEFEAT VALKYRIE-X TO DROP THE SHIELD');
    if (t < this.innerStart + 26) {
      if (this.phase !== 4) {
        this.phase = 4;
        this.sectionName = 'INNER REACTOR';
        this.nextFormation = 0;
        world.showBanner('SECTOR 4 // INNER REACTOR', 'FINAL DUEL INBOUND — HOLD FAST!', 2.5);
      }
      this.runFormations(world, INNER_REACTOR, t - this.innerStart);
      return;
    }

    // PHASE 5: 2-STAGE FINAL BOSS — STAGE 1/2 VALKYRIE-X (ACE) -> STAGE 2/2 HYDRA REACTOR CORE
    if (this.phase !== 5) {
      this.phase = 5;
      this.sectionName = 'RIVAL ACE DUEL';
      audio.setMusicMode('boss');
    }
    if (!this.valkyrieSpawned) {
      this.valkyrieSpawned = true;
      const coreBoss = new HydraCoreWallBoss(this);
      this.hydraCoreBoss = coreBoss;
      world.enemies.push(coreBoss);
      const boss = new ValkyrieXHydraBoss(this);
      world.enemies.push(boss);
      world.activeBoss = boss;
    }
  }

  renderBackground(ctx, world) {
    // 1. Hand-Drawn Stage 3 Cavernous Reactor Citadel Backdrop (seamless mirror-scroll!)
    if (world.sprites && world.sprites.bgReactorCitadel) {
      const bg = world.sprites.bgReactorCitadel;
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
      ctx.fillStyle = '#120d16';
      ctx.fillRect(0, 0, WIDTH, HEIGHT);
    }

    drawPressureHall(ctx, this, world);
    drawPressureLock(ctx, this, world);
    // Cool only the distant scenery under the mech. Keep the Hydra, shots
    // and pickups at full brightness even when they cross the player.
    if (world.player) {
      ctx.save();
      heatBloom(ctx, world.player.x, world.player.y, 106, '5,10,27', 0.74);
      ctx.restore();
    }

    // 2.5 Colossal right-anchored Hydra Core Wall inside the stationary Inner Reactor Chamber (Phase 5!)
    // Drawn BEFORE the floor & ceiling gantries so its armored bulkhead tucks seamlessly into the chamber framing!
    const wall = this.getHydraWallLayout(world);
    if (wall) {
      const core = this.hydraCoreBoss;
      const collapse = core?.dead ? 1 : core?.dyingTimer > 0 ? 1 - core.dyingTimer / 2.2 : 0;
      ctx.save();
      ctx.globalAlpha = 1 - 0.58 * collapse;
      drawHydraWallAnimated(ctx, wall, this.hydraWallTime, this.hydraWallFiring);
      ctx.restore();
      if (core?.dead) {
        // Cool the incandescent eye to a burnt-out socket after the final flash.
        heatBloom(ctx, wall.core.x, wall.core.y, 52, '4,4,12', 1);
        heatBloom(ctx, wall.core.x, wall.core.y, 32, '4,4,12', 1);
      } else if (collapse > 0) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        heatBloom(ctx, wall.core.x, wall.core.y, 62 + collapse * 140, '255,54,8', 0.35 + collapse * 0.5);
        drawPlasmaMuzzleFlare(ctx, wall.core.x, wall.core.y, collapse, collapse * collapse, 'amber', 21);
        ctx.restore();
      }
      ctx.save();
      ctx.globalAlpha = 1 - collapse;

      // Pulsing molten amber-magenta reactor core eye glow
      ctx.globalCompositeOperation = 'lighter';
      const meltdown = core?.phase === 2;
      const corePulse = 0.72 + 0.28 * Math.sin(this.hydraWallTime * (meltdown ? 10.4 : 5.2));
      if (meltdown) heatBloom(ctx, wall.core.x, wall.core.y, 114, '255,52,6', 0.45 * corePulse);
      const coreRad = (this.hydraWallFiring ? 34 : 26) * corePulse;
      const cg = ctx.createRadialGradient(wall.core.x, wall.core.y, 2, wall.core.x, wall.core.y, coreRad);
      cg.addColorStop(0, 'rgba(255, 245, 210, 0.52)');
      cg.addColorStop(0.45, 'rgba(255, 110, 45, 0.34)');
      cg.addColorStop(0.8, 'rgba(255, 40, 140, 0.16)');
      cg.addColorStop(1, 'rgba(255, 20, 100, 0)');
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.arc(wall.core.x, wall.core.y, coreRad, 0, Math.PI * 2);
      ctx.fill();

      // Per-claw plasma charge swell & discharge flashes synced to all 4 waving Hydra Core claws!
      const clawHum = this.hydraWallFiring ? 0.38 + 0.2 * Math.sin(this.hydraWallTime * 22) : 0;
      for (let i = 0; i < wall.claws.length; i++) {
        if (this.hydraCoreBoss && this.hydraCoreBoss.claws && !this.hydraCoreBoss.claws[i].alive) continue;
        const claw = wall.claws[i];
        const flashFrac = this.hydraClawFlash[i] > 0 ? clamp(this.hydraClawFlash[i] / 0.18, 0, 1) : 0;
        const chargeFrac = Math.max(clawHum, this.hydraClawCharge[i] || 0);
        if (chargeFrac > 0 || flashFrac > 0) {
          const color = flashFrac > 0 || this.hydraClawCharge[i] > 0 ? this.hydraClawColor[i] || 'magenta' : 'magenta';
          drawPlasmaMuzzleFlare(ctx, claw.x, claw.y, chargeFrac, flashFrac, color, 6.2);
        }
      }
      ctx.restore();
    }

    // 3. Grounded Reactor Citadel Gantry Deck along TRAIN_DECK_Y!
    if (world.sprites && world.sprites.citadelDeck) {
      const deck = world.sprites.citadelDeck;
      const dw = deck.width * 0.5;
      const dh = deck.height * 0.5;
      const step = Math.max(64, dw - 2);
      const scroll = Math.floor(this.scrollTrain) % step;
      const dy = Math.round(TRAIN_DECK_Y - 2);
      for (let x = -scroll - step; x < WIDTH + step; x += step) {
        ctx.drawImage(deck, Math.round(x), dy, Math.round(dw), Math.round(dh));
      }
    }

    // 4. Armored Reactor Citadel Ceiling Gantry scrolling in lockstep along the top edge (y = 0..22)!
    if (world.sprites && world.sprites.citadelCeiling) {
      const ceil = world.sprites.citadelCeiling;
      const cw = ceil.width * 0.5;
      const ch = ceil.height * 0.5;
      const step = Math.max(64, cw - 2);
      const scroll = Math.floor(this.scrollTrain) % step;
      for (let x = -scroll - step; x < WIDTH + step; x += step) {
        ctx.drawImage(ceil, Math.round(x), 0, Math.round(cw), Math.round(ch));
      }
    }
  }

  renderLightingOverlay(ctx, world) {
    drawArrival(ctx, this, world);
    // Subtle crimson-amber industrial reactor ceiling vignette (keeps enemy bullets razor-sharp!)
    const g = ctx.createLinearGradient(0, 0, 0, HEIGHT);
    g.addColorStop(0, 'rgba(22, 6, 18, 0.24)');
    g.addColorStop(0.25, 'rgba(0, 0, 0, 0)');
    g.addColorStop(0.85, 'rgba(0, 0, 0, 0)');
    g.addColorStop(1, 'rgba(42, 10, 8, 0.18)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
  }
}
