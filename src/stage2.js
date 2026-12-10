import { PALETTE } from './sprites.js';
import { WIDTH, HEIGHT, TRAIN_DECK_Y, clamp } from './entities.js';
import { FloatingSupplyCrate } from './stage1.js';
import { audio } from './audio.js';

// =========================================================
// STAGE 2 ENEMIES — HIGH-TECH GUNDAM / MACROSS SKY FORCE
// =========================================================

class SkyStrikerJet {
  constructor(x, y, swoopDir = 1) {
    this.x = x;
    this.y = y;
    this.baseY = y;
    this.swoopDir = swoopDir;
    this.hp = 36;
    this.maxHp = 36;
    this.radius = 12;
    this.age = 0;
    this.fireCd = 0.55 + Math.random() * 0.45;
    this.hitFlash = 0;
    this.vy = 0;
    this.dead = false;
  }

  hitTest(x, y, r) {
    return Math.abs(x - this.x) <= 16 + r && Math.abs(y - this.y) <= 10 + r;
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

    const prevY = this.y;
    // Fast agile variable-fighter sweep with brief mid-screen attack curve
    const spd = this.x > 330 ? 155 : this.x > 190 ? 96 : 165;
    this.x -= spd * dt;
    this.y = clamp(this.baseY + Math.sin(this.age * 3.2) * 34 * this.swoopDir, 34, TRAIN_DECK_Y - 28);
    this.vy = (this.y - prevY) / Math.max(0.001, dt);

    this.fireCd -= dt;
    if (this.fireCd <= 0 && this.x > world.player.x + 28 && this.x < WIDTH - 14) {
      this.fireCd = 1.25;
      const ang = Math.atan2(world.player.y - this.y, world.player.x - this.x);
      for (const off of [-0.09, 0.09]) {
        world.spawnEnemyBullet(
          this.x - 14,
          this.y + 1,
          Math.cos(ang + off) * 138,
          Math.sin(ang + off) * 138,
          'magenta',
          3.3
        );
      }
    }

    if (this.x < -38) this.dead = true;
  }

  render(ctx, world) {
    const spr = world.sprites.enemySkystriker;
    if (!spr) return;
    const sw = spr.width * 0.5;
    const sh = spr.height * 0.5;
    const pitch = clamp(-this.vy * 0.0024, -0.32, 0.32);

    ctx.save();
    ctx.translate(Math.round(this.x), Math.round(this.y));
    ctx.rotate(pitch);

    const tSpr = world.sprites.fxThrusterCyan;
    if (tSpr) {
      const sc = 0.52 + 0.14 * Math.sin(this.age * 48);
      const tw = Math.round(tSpr.width * 0.5 * sc);
      const th = Math.round(tSpr.height * 0.5 * sc);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.translate(Math.round(sw * 0.42), 1);
      ctx.scale(-1, Math.floor(this.age * 28) % 2 === 0 ? 1 : -1);
      ctx.drawImage(tSpr, -tw, Math.round(-th / 2), tw, th);
      ctx.restore();
    }

    ctx.drawImage(spr, Math.round(-sw / 2), Math.round(-sh / 2), sw, sh);
    if (this.hitFlash > 0) {
      const wm = world.sprites.whiteMasks?.enemySkystriker || spr;
      ctx.save();
      ctx.globalAlpha = 0.85;
      ctx.drawImage(wm, Math.round(-sw / 2), Math.round(-sh / 2), sw, sh);
      ctx.restore();
    }
    ctx.restore();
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

    this.x -= 64 * dt;
    this.y = this.baseY + Math.sin(this.age * 2.6) * 8;

    const hasPartner = this.partner && !this.partner.dead;
    if (this.isLeader && hasPartner) {
      this.beamTimer -= dt;
      if (this.beamState === 'idle' && this.beamTimer <= 0 && this.x < WIDTH - 36 && this.x > 60) {
        this.beamState = 'charge';
        this.beamTimer = 0.78;
      } else if (this.beamState === 'charge' && this.beamTimer <= 0) {
        this.beamState = 'fire';
        this.beamTimer = 0.95;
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
          this.beamTimer = 1.4;
        }
      }
    } else {
      // Solo fallback: fire aimed cyan funnel bolts
      this.beamState = 'idle';
      this.fireCd -= dt;
      if (this.fireCd <= 0 && this.x > world.player.x + 20 && this.x < WIDTH - 14) {
        this.fireCd = 1.45;
        const ang = Math.atan2(world.player.y - this.y, world.player.x - this.x);
        world.spawnEnemyBullet(this.x - 10, this.y, Math.cos(ang) * 124, Math.sin(ang) * 124, 'cyan', 3.4);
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
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = `rgba(255, 60, 145, ${(0.35 + pulse * 0.45).toFixed(3)})`;
        ctx.lineWidth = 1.2;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(bx, y1);
        ctx.lineTo(bx, y2);
        ctx.stroke();
        ctx.setLineDash([]);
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
        ctx.restore();
      }
    }

    const spr = world.sprites.enemyLaserDrone;
    if (!spr) return;
    const sw = spr.width * 0.5;
    const sh = spr.height * 0.5;
    const dx = Math.round(this.x - sw / 2);
    const dy = Math.round(this.y - sh / 2);
    ctx.drawImage(spr, dx, dy, sw, sh);

    if (this.hitFlash > 0) {
      const wm = world.sprites.whiteMasks?.enemyLaserDrone || spr;
      ctx.save();
      ctx.globalAlpha = 0.85;
      ctx.drawImage(wm, dx, dy, sw, sh);
      ctx.restore();
    }
  }
}

class SkyPlatformTurret {
  constructor(x, y = TRAIN_DECK_Y - 20) {
    this.x = x;
    this.y = y;
    this.baseY = y;
    this.hp = 92;
    this.maxHp = 92;
    this.radius = 22;
    this.age = 0;
    this.fireCd = 0.9;
    this.hitFlash = 0;
    this.recoil = 0;
    this.dead = false;
  }

  hitTest(x, y, r) {
    return Math.abs(x - this.x) <= 28 + r && Math.abs(y - this.y) <= 16 + r;
  }

  takeDamage(dmg, world) {
    this.hp -= dmg;
    this.hitFlash = 0.08;
    if (this.hp <= 0 && !this.dead) {
      this.dead = true;
      world.spawnExplosion(this.x, this.y, 18, true);
      world.registerKill(this.x, this.y, 450, 'SKY PLATFORM');
    }
  }

  update(dt, world) {
    this.age += dt;
    if (this.hitFlash > 0) this.hitFlash -= dt;
    if (this.recoil > 0) this.recoil = Math.max(0, this.recoil - dt * 18);

    this.x -= 48 * dt;
    this.y = this.baseY + Math.sin(this.age * 2.2) * 4;

    this.fireCd -= dt;
    if (this.fireCd <= 0 && this.x > 30 && this.x < WIDTH - 16) {
      this.fireCd = 1.65;
      this.recoil = 4.5;
      const ang = Math.atan2(world.player.y - (this.y - 10), world.player.x - (this.x - 12));
      for (const off of [-0.18, 0, 0.18]) {
        world.spawnEnemyBullet(
          this.x - 16,
          this.y - 12,
          Math.cos(ang + off) * 126,
          Math.sin(ang + off) * 126,
          'cyan',
          3.4
        );
      }
    }

    if (this.hp < this.maxHp * 0.45 && Math.random() < 0.28) {
      world.spawnSmoke(this.x + 6, this.y - 4, -40, -18, 4.5);
    }

    if (this.x < -54) this.dead = true;
  }

  render(ctx, world) {
    const spr = world.sprites.skyPlatform;
    if (!spr) return;
    const sw = spr.width * 0.5;
    const sh = spr.height * 0.5;
    const dx = Math.round(this.x - sw / 2 + this.recoil * 0.5);
    const dy = Math.round(this.y - sh / 2);

    ctx.drawImage(spr, dx, dy, sw, sh);
    if (this.hitFlash > 0) {
      const wm = world.sprites.whiteMasks?.skyPlatform || spr;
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

class EnemyHomingMissile {
  constructor(x, y, initAngle = Math.PI) {
    this.x = x;
    this.y = y;
    this.vx = Math.cos(initAngle) * 110;
    this.vy = Math.sin(initAngle) * 110;
    this.hp = 12;
    this.maxHp = 12;
    this.radius = 7;
    this.age = 0;
    this.maxAge = 3.8;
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

    // Smoothly steer toward the player for the first 2.4s, then fly straight so it's dodgeable AND shootable!
    const p = world.player;
    if (this.age < 2.4 && !world.gameOver && !p.isDying) {
      const desired = Math.atan2(p.y - this.y, p.x - this.x);
      const cur = Math.atan2(this.vy, this.vx);
      let diff = desired - cur;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const turn = clamp(diff, -2.5 * dt, 2.5 * dt);
      const spd = Math.min(188, Math.hypot(this.vx, this.vy) + 75 * dt);
      const na = cur + turn;
      this.vx = Math.cos(na) * spd;
      this.vy = Math.sin(na) * spd;
    }

    this.x += this.vx * dt;
    this.y += this.vy * dt;

    this.trail.push({ x: this.x, y: this.y });
    if (this.trail.length > 9) this.trail.shift();
    if (Math.random() < 0.5) {
      world.spawnSmoke(this.x, this.y, -18, 0, 2.5, true);
    }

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
    // Crisp glowing crimson-white contrail so incoming homing missiles are unmistakable!
    if (this.trail.length > 1) {
      ctx.save();
      ctx.lineCap = 'round';
      for (let i = 1; i < this.trail.length; i++) {
        const frac = i / this.trail.length;
        ctx.strokeStyle = `rgba(255, 130, 175, ${(frac * 0.72).toFixed(3)})`;
        ctx.lineWidth = 1.1 + frac * 2.2;
        ctx.beginPath();
        ctx.moveTo(this.trail[i - 1].x, this.trail[i - 1].y);
        ctx.lineTo(this.trail[i].x, this.trail[i].y);
        ctx.stroke();
      }
      ctx.restore();
    }

    const spr = world.sprites.enemyMissile || world.sprites.playerMissile;
    const ang = Math.atan2(this.vy, this.vx);
    ctx.save();
    ctx.translate(Math.round(this.x), Math.round(this.y));
    ctx.rotate(ang);
    if (spr) {
      const mw = spr.width * 0.5;
      const mh = spr.height * 0.5;
      ctx.drawImage(spr, Math.round(-mw / 2), Math.round(-mh / 2), mw, mh);
    }
    ctx.restore();
  }
}

// =========================================================
// STAGE 2 MID-BOSS: VIPER-09 MISSILE CARRIER
// Heavy aerial stealth frigate firing volleys of shootable
// crimson homing missiles & sweeping cyan flak spreads!
// =========================================================

class ViperCarrierMidBoss {
  constructor() {
    this.name = 'MID-BOSS: VIPER-09 CARRIER';
    this.x = WIDTH + 68;
    this.y = 128;
    this.hp = 1480;
    this.maxHp = 1480;
    this.radius = 28;
    this.age = 0;
    this.hitFlash = 0;
    this.dead = false;

    this.state = 'enter'; // 'enter' | 'salvo' | 'flak'
    this.stateTimer = 1.2;
    this.salvoCd = 0.35;
    this.salvoCount = 0;
    this.fireCd = 0.5;
    this.recoil = 0;
  }

  getHpRatio() {
    return clamp(this.hp / this.maxHp, 0, 1);
  }

  getHudHealthRatio() {
    return this.getHpRatio();
  }

  hitTest(x, y, r) {
    return Math.abs(x - this.x) <= 34 + r && Math.abs(y - this.y) <= 24 + r;
  }

  takeDamage(dmg, world) {
    if (this.dead) return;
    this.hp -= dmg;
    this.hitFlash = 0.07;
    if (this.hp <= 0) {
      this.dead = true;
      audio.playArmorBreak();
      world.triggerHitstop(3);
      world.triggerFlash(0.36, '#ff9070');
      world.spawnExplosion(this.x, this.y, 26, true);
      world.cancelEnemyBullets(75);
      // Clear any remaining enemy homing missiles on carrier destruction
      for (const e of world.enemies) {
        if (e instanceof EnemyHomingMissile && !e.dead) {
          e.dead = true;
          world.spawnExplosion(e.x, e.y, 8, false);
        }
      }
      world.registerKill(this.x, this.y - 14, 6500, 'VIPER-09 DOWN!');
    }
  }

  update(dt, world) {
    this.age += dt;
    if (this.hitFlash > 0) this.hitFlash -= dt;
    if (this.recoil > 0) this.recoil = Math.max(0, this.recoil - dt * 18);

    if (this.hp < this.maxHp * 0.45 && Math.random() < 0.35) {
      world.spawnSmoke(this.x + 12, this.y - 6, -40, -18, 5);
    }

    this.stateTimer -= dt;

    if (this.state === 'enter') {
      this.x += (380 - this.x) * Math.min(1, dt * 3.8);
      this.y += (128 - this.y) * Math.min(1, dt * 3.2);
      if (this.stateTimer <= 0) {
        this.state = 'salvo';
        this.stateTimer = 2.6;
        this.salvoCd = 0.25;
        this.salvoCount = 0;
      }
    } else if (this.state === 'salvo') {
      // Hover & bank vertically while launching staggered shootable homing missiles from top/bottom pods!
      const targetX = 376 + Math.sin(this.age * 1.6) * 24;
      const targetY = 128 + Math.sin(this.age * 1.35) * 62;
      this.x += (targetX - this.x) * Math.min(1, dt * 3.0);
      this.y += (targetY - this.y) * Math.min(1, dt * 2.8);

      const enraged = this.hp < this.maxHp * 0.5;
      const maxSalvo = enraged ? 4 : 3;
      this.salvoCd -= dt;
      if (this.salvoCd <= 0 && this.salvoCount < maxSalvo) {
        this.salvoCd = enraged ? 0.38 : 0.48;
        const fromTop = this.salvoCount % 2 === 0;
        const my = this.y + (fromTop ? -22 : 22);
        const launchAng = Math.PI + (fromTop ? -0.58 : 0.58);
        world.enemies.push(new EnemyHomingMissile(this.x - 10, my, launchAng));
        world.spawnSmoke(this.x - 12, my, -30, fromTop ? -20 : 20, 4, true);
        this.recoil = 3.5;
        audio.playMissileLaunch();
        this.salvoCount++;
      }

      if (this.stateTimer <= 0) {
        this.state = 'flak';
        this.stateTimer = 2.4;
        this.fireCd = 0.35;
      }
    } else if (this.state === 'flak') {
      // Strafe toward player's altitude and fire aimed cyan flak spreads!
      const targetX = 352 + Math.sin(this.age * 2.1) * 22;
      const targetY = clamp(world.player.y + Math.sin(this.age * 2.8) * 36, 52, HEIGHT - 52);
      this.x += (targetX - this.x) * Math.min(1, dt * 3.2);
      this.y += (targetY - this.y) * Math.min(1, dt * 2.6);

      this.fireCd -= dt;
      if (this.fireCd <= 0) {
        this.fireCd = 0.68;
        this.recoil = 4.0;
        const ang = Math.atan2(world.player.y - this.y, world.player.x - (this.x - 32));
        for (const off of [-0.24, -0.08, 0.08, 0.24]) {
          world.spawnEnemyBullet(
            this.x - 34,
            this.y + 2,
            Math.cos(ang + off) * 134,
            Math.sin(ang + off) * 134,
            'cyan',
            3.5
          );
        }
      }

      if (this.stateTimer <= 0) {
        this.state = 'salvo';
        this.stateTimer = 2.7;
        this.salvoCd = 0.3;
        this.salvoCount = 0;
      }
    }
  }

  render(ctx, world) {
    const spr = world.sprites.bossViper;
    if (!spr) return;
    const sw = spr.width * 0.5;
    const sh = spr.height * 0.5;
    const rx = Math.round(this.x + this.recoil);
    const ry = Math.round(this.y + Math.sin(this.age * 6) * 2);

    // Twin rear thruster flames
    const tSpr = world.sprites.fxThrusterOrange;
    if (tSpr) {
      const sc = 0.72 + 0.14 * Math.sin(this.age * 40);
      const tw = Math.round(tSpr.width * 0.5 * sc);
      const th = Math.round(tSpr.height * 0.5 * sc);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const oy of [-8, 10]) {
        ctx.save();
        ctx.translate(rx + Math.round(sw * 0.42), ry + oy);
        ctx.scale(-1, Math.floor(this.age * 26) % 2 === 0 ? 1 : -1);
        ctx.drawImage(tSpr, -tw, Math.round(-th / 2), tw, th);
        ctx.restore();
      }
      ctx.restore();
    }

    ctx.drawImage(spr, Math.round(rx - sw / 2), Math.round(ry - sh / 2), sw, sh);
    if (this.hitFlash > 0) {
      const wm = world.sprites.whiteMasks?.bossViper || spr;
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
    this.upperHp = 620;
    this.upperMaxHp = 620;
    this.upperAlive = true;
    this.upperFlash = 0;

    this.lowerHp = 620;
    this.lowerMaxHp = 620;
    this.lowerAlive = true;
    this.lowerFlash = 0;

    // Phase 2: Twin Synchronized Bow Plasma Cores
    this.phase = 1;
    this.coreHp = 960;
    this.coreMaxHp = 960;
    this.coreFlash = 0;

    this.age = 0;
    this.upperCd = 1.1;
    this.lowerCd = 1.5;
    this.coreCd = 0.25;
    this.beamState = 'idle'; // 'idle' | 'charge' | 'fire'
    this.beamTimer = 3.8;
    this.spiralAngle = 0;
    this.armorFeedbackCd = 0;
    this.dyingTimer = 0;
    this.dyingBlastCd = 0;
    this.dead = false;
  }

  getUpperPos() {
    return { x: this.x + 12, y: this.y - 26 };
  }

  getLowerPos() {
    return { x: this.x + 12, y: this.y + 34 };
  }

  getCorePos() {
    return { x: this.x - 54, y: this.y + 2 };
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
    return Math.abs(x - this.x) <= 84 + r && Math.abs(y - this.y) <= 50 + r;
  }

  takeDamage(dmg, world, heavy = false, hx = null, hy = null) {
    if (this.dead || this.dyingTimer > 0) return;

    if (this.phase === 1) {
      let hitPart = false;
      if (this.upperAlive) {
        const u = this.getUpperPos();
        if (hx === null || (Math.abs(hx - u.x) <= 28 && Math.abs(hy - u.y) <= 22)) {
          this.upperHp -= dmg;
          this.upperFlash = 0.08;
          hitPart = true;
          if (this.upperHp <= 0) {
            this.upperAlive = false;
            world.partBreaks++;
            audio.playArmorBreak();
            world.triggerHitstop(3);
            world.spawnExplosion(u.x, u.y, 20, true);
            world.registerKill(u.x, u.y - 10, 3500, 'UPPER TURBINE DESTROYED!');
          }
        }
      }
      if (!hitPart && this.lowerAlive) {
        const l = this.getLowerPos();
        if (hx === null || (Math.abs(hx - l.x) <= 28 && Math.abs(hy - l.y) <= 22)) {
          this.lowerHp -= dmg;
          this.lowerFlash = 0.08;
          hitPart = true;
          if (this.lowerHp <= 0) {
            this.lowerAlive = false;
            world.partBreaks++;
            audio.playArmorBreak();
            world.triggerHitstop(3);
            world.spawnExplosion(l.x, l.y, 20, true);
            world.registerKill(l.x, l.y - 10, 3500, 'LOWER TURBINE DESTROYED!');
          }
        }
      }

      if (!hitPart && hx !== null && hy !== null) {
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
      }
    } else {
      const c = this.getCorePos();
      const hitCore = hx === null || (Math.abs(hx - c.x) <= 32 && Math.abs(hy - c.y) <= 28);
      if (hitCore) {
        this.coreHp -= dmg;
        this.coreFlash = 0.08;
        if (this.coreHp <= 0) {
          this.coreHp = 0;
          this.dyingTimer = 2.0;
          this.beamState = 'idle';
          audio.playArmorBreak();
          world.cancelEnemyBullets(100);
        }
      } else if (hx !== null && hy !== null) {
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
    if (this.upperFlash > 0) this.upperFlash -= dt;
    if (this.lowerFlash > 0) this.lowerFlash -= dt;
    if (this.coreFlash > 0) this.coreFlash -= dt;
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

    // Majestic aerial hovering sway
    const targetX = 376 + Math.sin(this.age * 0.9) * 14;
    const targetY = 136 + Math.sin(this.age * 1.15) * 26;
    this.x += (targetX - this.x) * Math.min(1, dt * 2.2);
    this.y += (targetY - this.y) * Math.min(1, dt * 2.4);

    if (!this.upperAlive && Math.random() < 0.4) {
      const u = this.getUpperPos();
      world.spawnSmoke(u.x, u.y, -55, -18, 5);
    }
    if (!this.lowerAlive && Math.random() < 0.4) {
      const l = this.getLowerPos();
      world.spawnSmoke(l.x, l.y, -55, -12, 5);
    }

    if (this.phase === 1) {
      if (this.upperAlive) {
        this.upperCd -= dt;
        if (this.upperCd <= 0) {
          this.upperCd = 1.05;
          const u = this.getUpperPos();
          const aim = Math.atan2(world.player.y - u.y, world.player.x - u.x);
          for (let i = -2; i <= 2; i++) {
            const a = aim + i * 0.14;
            world.spawnEnemyBullet(u.x - 16, u.y, Math.cos(a) * 124, Math.sin(a) * 124, 'cyan', 3.4);
          }
        }
      }
      if (this.lowerAlive) {
        this.lowerCd -= dt;
        if (this.lowerCd <= 0) {
          this.lowerCd = 1.65;
          const l = this.getLowerPos();
          const aim = Math.atan2(world.player.y - l.y, world.player.x - l.x);
          for (let i = -1; i <= 1; i++) {
            const a = aim + i * 0.2;
            world.spawnEnemyBullet(l.x - 16, l.y, Math.cos(a) * 136, Math.sin(a) * 136, 'magenta', 3.6);
          }
          // Launch a shootable homing missile from the lower pod every other salvo!
          if (Math.random() < 0.55) {
            world.enemies.push(new EnemyHomingMissile(l.x - 12, l.y + 8, Math.PI + 0.45));
          }
        }
      }
    } else {
      // Phase 2: Rotating dual-core plasma spiral + telegraphed Bow Plasma Mega-Beam!
      this.coreCd -= dt;
      if (this.coreCd <= 0 && this.beamState !== 'fire') {
        this.coreCd = 0.2;
        this.spiralAngle += 0.34;
        const c = this.getCorePos();
        for (let k = 0; k < 2; k++) {
          const a = Math.PI + Math.sin(this.spiralAngle + k * Math.PI) * 0.92;
          world.spawnEnemyBullet(
            c.x - 8,
            c.y,
            Math.cos(a) * 116,
            Math.sin(a) * 116,
            k === 0 ? 'magenta' : 'cyan',
            3.5
          );
        }
      }

      this.beamTimer -= dt;
      if (this.beamState === 'idle' && this.beamTimer <= 0) {
        this.beamState = 'charge';
        this.beamTimer = 0.95;
        audio.playWarning();
      } else if (this.beamState === 'charge' && this.beamTimer <= 0) {
        this.beamState = 'fire';
        this.beamTimer = 0.85;
        audio.playRailgun();
        world.addShake(8.5, -1, 0);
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
          this.beamTimer = 3.6;
        }
      }
    }
  }

  render(ctx, world) {
    const spr = world.sprites.bossDreadnought;
    if (!spr) return;
    const sw = spr.width * 0.5;
    const sh = spr.height * 0.5;
    const rx = Math.round(this.x);
    const ry = Math.round(this.y);

    // Phase 2 Bow Plasma Mega-Beam telegraph / fire
    if (this.phase === 2 && this.dyingTimer <= 0) {
      const c = this.getCorePos();
      const bx = Math.round(c.x - 16);
      const by = Math.round(c.y);
      if (this.beamState === 'charge') {
        const frac = 1 - clamp(this.beamTimer / 0.95, 0, 1);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = `rgba(0, 235, 255, ${(0.35 + frac * 0.55).toFixed(3)})`;
        ctx.lineWidth = this.beamTimer < 0.4 ? 2.6 : 1.4;
        ctx.setLineDash(this.beamTimer < 0.4 ? [] : [6, 5]);
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(0, by);
        ctx.stroke();
        ctx.setLineDash([]);
        const cr = 8 + frac * 18;
        const g = ctx.createRadialGradient(bx, by, 1, bx, by, cr);
        g.addColorStop(0, '#ffffff');
        g.addColorStop(0.45, 'rgba(0, 229, 255, 0.88)');
        g.addColorStop(1, 'rgba(0, 140, 255, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(bx, by, cr, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (this.beamState === 'fire') {
        const ratio = clamp(this.beamTimer / 0.85, 0, 1);
        const bh = Math.max(6, Math.round(28 * Math.min(1, ratio * 3.5)));
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = 'rgba(0, 200, 255, 0.62)';
        ctx.fillRect(0, Math.round(by - bh * 0.65), bx, Math.round(bh * 1.3));
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, Math.round(by - bh * 0.2), bx, Math.max(3, Math.round(bh * 0.4)));
        ctx.restore();
      }
    }

    // Rear dreadnought engine thrusters
    const tSpr = world.sprites.fxThrusterOrange;
    if (tSpr) {
      const sc = 0.85 + 0.14 * Math.sin(this.age * 36);
      const tw = Math.round(tSpr.width * 0.5 * sc);
      const th = Math.round(tSpr.height * 0.5 * sc);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const oy of [-12, 12]) {
        ctx.save();
        ctx.translate(rx + Math.round(sw * 0.45), ry + oy);
        ctx.scale(-1, Math.floor(this.age * 24) % 2 === 0 ? 1 : -1);
        ctx.drawImage(tSpr, -tw, Math.round(-th / 2), tw, th);
        ctx.restore();
      }
      ctx.restore();
    }

    ctx.drawImage(spr, Math.round(rx - sw / 2), Math.round(ry - sh / 2), sw, sh);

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
    this.waveTimer = 0.9;
    this.platformTimer = 4.5;
    this.supplyTimer = 13.0;
    this.stormFlash = 0;
    this.stormCd = 4.0;
    this.valkyrieSpawned = false;
    this.valkyrieDefeated = false;
    this.dreadnoughtSpawned = false;
    this.sectionName = 'CLOUDLINE BREACH';
  }

  spawnLaserPair(world, x, yTop, yBot) {
    const bot = new AegisLaserDrone(x, yBot, null);
    const top = new AegisLaserDrone(x, yTop, bot);
    bot.partner = top;
    bot.isLeader = false;
    world.enemies.push(top, bot);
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
      this.waveTimer -= dt;
      if (this.waveTimer <= 0) {
        this.waveTimer = 2.5;
        if (t > 10 && Math.random() < 0.38) {
          const yTop = 54 + Math.random() * 48;
          this.spawnLaserPair(world, WIDTH + 24, yTop, Math.min(HEIGHT - 42, yTop + 105));
        } else {
          const yBase = 58 + Math.random() * 125;
          const dir = yBase < HEIGHT * 0.5 ? 1 : -1;
          for (let i = 0; i < 3; i++) {
            world.enemies.push(new SkyStrikerJet(WIDTH + 20 + i * 32, clamp(yBase + (i - 1) * 20, 38, HEIGHT - 38), dir));
          }
        }
      }
      this.platformTimer -= dt;
      if (this.platformTimer <= 0) {
        this.platformTimer = 6.5 + Math.random() * 2.5;
        world.enemies.push(new SkyPlatformTurret(WIDTH + 34, TRAIN_DECK_Y - 22));
      }
      return;
    }

    // PHASE 2: 0:40–1:16 (ORBITAL APPROACH)
    if (t < 76) {
      if (this.phase !== 2) {
        this.phase = 2;
        this.sectionName = 'ORBITAL APPROACH';
        world.showBanner('SECTOR 2 // ORBITAL APPROACH', 'BREAK AEGIS LASER GATES!', 2.5);
      }
      if (t < 73.5) {
        this.waveTimer -= dt;
        if (this.waveTimer <= 0) {
          this.waveTimer = 2.6;
          const roll = Math.random();
          if (roll < 0.45) {
            const yTop = 48 + Math.random() * 46;
            this.spawnLaserPair(world, WIDTH + 24, yTop, Math.min(HEIGHT - 38, yTop + 112));
          } else {
            const yBase = 54 + Math.random() * 130;
            for (let i = 0; i < 4; i++) {
              world.enemies.push(new SkyStrikerJet(WIDTH + 20 + i * 28, clamp(yBase + (i - 1.5) * 18, 36, HEIGHT - 36), i % 2 === 0 ? 1 : -1));
            }
          }
        }
        this.platformTimer -= dt;
        if (this.platformTimer <= 0) {
          this.platformTimer = 6.0 + Math.random() * 2.0;
          world.enemies.push(new SkyPlatformTurret(WIDTH + 34, TRAIN_DECK_Y - 22));
        }
      }
      return;
    }

    // PHASE 3: MID-BOSS — VIPER-09 MISSILE CARRIER
    if (!this.valkyrieDefeated) {
      if (this.phase !== 3) {
        this.phase = 3;
        this.sectionName = 'MISSILE INTERCEPT';
        audio.playWarning();
        audio.setMusicMode('midboss');
        world.showBanner('WARNING // MISSILE CARRIER', 'VIPER-09 — SHOOT DOWN HOMING MISSILES!', 2.8);
      }
      if (!this.valkyrieSpawned) {
        this.valkyrieSpawned = true;
        const mb = new ViperCarrierMidBoss();
        world.enemies.push(mb);
        world.activeBoss = mb;
      } else if (world.activeBoss && world.activeBoss.dead) {
        this.valkyrieDefeated = true;
        world.activeBoss = null;
        world.stageTime = Math.max(world.stageTime, 108);
        audio.setMusicMode('stage');
      }
      return;
    }

    // PHASE 4: 1:48–2:16 (STORM CORRIDOR)
    if (t < 136) {
      if (this.phase !== 4) {
        this.phase = 4;
        this.sectionName = 'STORM CORRIDOR';
        this.waveTimer = 0.5;
        world.showBanner('SECTOR 4 // STORM CORRIDOR', 'HIGH-ALTITUDE INTERCEPT!', 2.6);
      }
      this.waveTimer -= dt;
      if (this.waveTimer <= 0) {
        this.waveTimer = 2.15;
        if (Math.random() < 0.45) {
          const yTop = 48 + Math.random() * 44;
          this.spawnLaserPair(world, WIDTH + 24, yTop, Math.min(HEIGHT - 36, yTop + 115));
          world.enemies.push(new SkyStrikerJet(WIDTH + 54, yTop + 56, 1));
        } else {
          for (let i = 0; i < 4; i++) {
            world.enemies.push(new SkyStrikerJet(WIDTH + 20 + i * 26, 52 + i * 44, i % 2 === 0 ? 1 : -1));
          }
        }
      }
      return;
    }

    // PHASE 5: FINAL BOSS — AETHER DREADNOUGHT
    if (this.phase !== 5) {
      this.phase = 5;
      this.sectionName = 'SKY FORTRESS';
      audio.playWarning();
      audio.setMusicMode('boss');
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

    // 2. Subtle high-altitude twilight contrast veil + storm lightning flashes
    ctx.fillStyle = 'rgba(12, 14, 34, 0.24)';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    if (this.stormFlash > 0.01) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(180, 220, 255, ${this.stormFlash.toFixed(3)})`;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);
      ctx.restore();
    }

    // 3. Soft high-altitude wind wisps rushing across the open sky (zero per-frame gradients!)
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.lineWidth = 1.1;
    ctx.strokeStyle = 'rgba(200, 225, 255, 0.14)';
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
