import { PALETTE } from './sprites.js';
import { audio } from './audio.js';
import { armorPlate, drawArmor, drawFocus, drawHazard, drawImpact, drawRail, drawTracer, drawWave, glow } from './combatFx.js';

export const WIDTH = 480;
export const HEIGHT = 270;
export const TRAIN_DECK_Y = 216;

export const MECH_ROSTER = [
  {
    id: 'vanguard',
    code: 'MK-IV',
    name: 'VANGUARD',
    role: 'ASSAULT // BALANCED',
    maxHp: 5,
    speed: 172,
    accel: 28,
    mainGun: 'gatling',
    mainGunName: 'VULCAN GATLING',
    shoulder: 'missiles',
    shoulderName: 'LOCK-ON MISSILES',
    attackMult: 1.0,
    rateMult: 1.0,
    shoulderMaxCd: 3.4,
    lockoutDuration: 1.01,
    specialId: 'nova',
    specialName: 'THERMAL NOVA',
    specialDesc: 'RADIAL SHOCKWAVE ERASES BULLETS & BLASTS ALL NEARBY FOES',
    accent: '#f7c625',
    jetColor: '#ff6a1a',
    stats: { armor: 3, speed: 3, attack: 3 },
  },
  {
    id: 'razorwing',
    code: 'VX-09',
    name: 'RAZORWING',
    role: 'INTERCEPTOR // HIGH-SPEED DPS',
    maxHp: 3,
    speed: 226,
    accel: 38,
    mainGun: 'plasma',
    mainGunName: 'TWIN PULSE PLASMA',
    shoulder: 'railgun',
    shoulderName: 'BLITZ RAIL-LANCE',
    attackMult: 1.25,
    rateMult: 1.06,
    shoulderMaxCd: 2.9,
    lockoutDuration: 0.68,
    specialId: 'overdrive',
    specialName: 'HYPER OVERDRIVE',
    specialDesc: 'PULSE CLEAR + 4.5s ZERO-LOCKOUT QUAD-STREAM OVERDRIVE',
    accent: '#00e5ff',
    jetColor: '#00f5ff',
    stats: { armor: 2, speed: 5, attack: 4 },
  },
  {
    id: 'juggernaut',
    code: 'HV-88',
    name: 'JUGGERNAUT',
    role: 'SIEGE TITAN // HEAVY ARMOR',
    maxHp: 7,
    speed: 122,
    accel: 19,
    mainGun: 'scattergun',
    mainGunName: 'HEAVY FLAK CANNON',
    shoulder: 'grenade',
    shoulderName: 'SIEGE MORTAR',
    attackMult: 1.28,
    rateMult: 0.85,
    shoulderMaxCd: 3.5,
    lockoutDuration: 0.94,
    specialId: 'megaBeam',
    specialName: 'SOLAR OBLITERATOR',
    specialDesc: '1.3s SCREEN-WIDE MOLTEN MEGA-BEAM VAPORIZES BULLETS & BOSSES',
    accent: '#ff6a1a',
    jetColor: '#ff9429',
    stats: { armor: 5, speed: 2, attack: 5 },
  },
];

export function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

export function distSq(ax, ay, bx, by) {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

export class GameWorld {
  constructor(sprites, loadout, stageNum = 1) {
    this.sprites = sprites;
    this.loadout = { ...loadout };
    this.stageNum = stageNum;
    // Both Stage 1 (Armored Train) and Stage 2 (Elevated Orbital Skyway Deck) ground the bipedal mech on TRAIN_DECK_Y!
    this.isSkyStage = false;
    this.floorY = TRAIN_DECK_Y - 19;

    this.player = new Player(this, loadout);
    this.playerBullets = [];
    this.enemyBullets = [];
    this.enemies = [];
    this.particles = [];
    this.casings = [];
    this.afterimages = [];
    this.shockwaves = [];
    this.floatingTexts = [];
    this.grazeMarks = [];
    this.threat = 0;
    this.hitMarks = [];
    this.railBeams = [];
    this.pickups = [];
    this.explosionSprites = [];
    this.hitSplashes = [];
    this.cancelCount = 0;
    this.cancelPoints = 0;
    this.cancelTimer = 0;
    this.scorchMarks = [];
    this.shrapnel = [];

    // Juice & timing (Steve Swink Game Feel: spring camera lead + directional recoil shake + scaled hitstop)
    this.hitstop = 0;
    this.shakeMag = 0;
    this.shakeDirX = 0;
    this.shakeDirY = 0;
    this.shakePhase = 0;
    this.camLeadX = 0;
    this.camLeadY = 0;
    this.flashAlpha = 0;
    this.flashColor = '#ffffff';
    this.damageVignette = 0;

    // Scoring & progression
    this.score = 0;
    this.chain = 1;
    this.chainTimer = 0;
    this.maxChain = 1;
    this.hitsTaken = 0;
    this.grazeCount = 0;
    this.partBreaks = 0;
    this.bulletsErased = 0;
    this.stageTime = 0;
    this.clearTime = 0;
    this.victoryDelay = 0;
    this.stageClear = false;
    this.gameOver = false;

    // Atmosphere
    this.tunnelDarkness = 0; // 0..1 controlled by stage1.js
    this.bannerText = '';
    this.bannerSub = '';
    this.bannerTimer = 0;
    this.activeBoss = null;
  }

  triggerHitstop(frames = 2) {
    this.hitstop = Math.max(this.hitstop, frames / 60);
  }

  addShake(mag, dx = 0, dy = 0) {
    const scaled = mag * 1.15;
    if (scaled >= this.shakeMag) {
      this.shakeMag = Math.min(15, scaled);
      this.shakeDirX = dx;
      this.shakeDirY = dy;
    }
  }

  triggerFlash(alpha = 0.5, color = '#ffffff') {
    this.flashAlpha = Math.max(this.flashAlpha, alpha);
    this.flashColor = color;
  }

  showBanner(title, sub = '', duration = 2.6) {
    this.bannerText = title;
    this.bannerSub = sub;
    this.bannerTimer = duration;
  }

  addScore(basePoints, x = null, y = null, label = null, color = PALETTE.y2, useMultiplier = true) {
    const redMult = this.player.isRedZone() ? 2 : 1;
    const mult = useMultiplier ? this.chain * redMult : 1;
    const pts = Math.round(basePoints * mult);
    this.score += pts;
    if (x !== null && y !== null) {
      const text = label ? `${label} +${pts}` : `+${pts}`;
      this.addFloatingText(x, y, text, color, label ? 1.15 : 0.75);
    }
    return pts;
  }

  registerKill(x, y, basePoints, label = null) {
    this.addScore(basePoints, x, y, label, PALETTE.y3, true);
    this.chain = Math.min(8, this.chain + 1);
    this.maxChain = Math.max(this.maxChain, this.chain);
    this.chainTimer = 2.0;
    // Reward aggressive kills across all 3 mechs with +6% Reactor Heat so Vanguard & Razorwing reach Overheat reliably!
    if (this.player && !this.player.isDying) {
      this.player.addHeat(6);
    }
    this.triggerHitstop(1); // Subtle 1-frame kinesthetic snap on every kill
    audio.playChainKill(this.chain);
  }

  clearRegularEnemiesForBoss() {
    // When a Mid-Boss or Final Boss enters, clear lingering regular enemies & turrets out of the arena!
    // Ground/ceiling mounted units scroll briskly off-left at deck speed; flyers break off & retreat off-screen.
    for (const e of this.enemies) {
      if (e.dead || e === this.activeBoss || typeof e.getHudHealthRatio === 'function') continue;
      if (e.constructor?.name === 'FloatingSupplyCrate') continue;
      e.retreating = true;
      e.isDeckMounted =
        e.constructor?.name === 'RailTurret' ||
        e.constructor?.name === 'ShieldWalker' ||
        e.constructor?.name === 'CargoCrate' ||
        e.constructor?.name === 'SkywayMissileTurret' ||
        e.constructor?.name === 'CitadelWhipTurret' ||
        e.constructor?.name === 'CeilingSeekerPod' ||
        e.y >= TRAIN_DECK_Y - 36 ||
        e.y <= 44;
    }
  }

  impact(x, y, size, tone = 'brass', angle = 0) {
    const life = size > 10 ? 0.18 : 0.115;
    if (this.hitSplashes.length >= 36) this.hitSplashes.shift();
    this.hitSplashes.push({ x, y, size, tone, angle, life, maxLife: life });
  }

  eraseBullet(i, tone, bonus = 50) {
    const b = this.enemyBullets[i];
    const points = bonus * this.chain;
    this.score += points;
    this.bulletsErased++;
    this.cancelCount++;
    this.cancelPoints += points;
    this.cancelTimer = 0.88;
    this.impact(b.x, b.y, 5, tone, b.age * 3);
    this.enemyBullets.splice(i, 1);
  }

  cancelEnemyBullets(bonusPerBullet = 50) {
    for (let i = this.enemyBullets.length - 1; i >= 0; i--) {
      this.eraseBullet(i, 'ice', bonusPerBullet);
    }
  }

  addFloatingText(x, y, text, color = '#ffffff', life = 0.9) {
    // Make room for successive kills and part breaks in the same small area.
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const other = this.floatingTexts[i];
      if (Math.abs(other.x - x) > 2.15 * (text.length + other.text.length)) continue;
      if (Math.abs(other.y - y) < 10) y = other.y < 58 ? other.y + 12 : other.y - 12;
    }
    this.floatingTexts.push({
      x,
      y,
      vy: -42,
      text,
      color,
      life,
      maxLife: life,
    });
  }

  spawnCasing(x, y) {
    this.casings.push({
      x,
      y,
      vx: -35 - Math.random() * 55,
      vy: -55 - Math.random() * 45,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 22,
      life: 1.4,
      bounced: false,
    });
  }

  spawnExplosion(x, y, count = 14, heavy = false, onDeck = false) {
    audio.playExplosion(heavy);
    this.impact(x, y, heavy ? 26 : 16, 'brass', 0.25 * Math.sin(this.stageTime * 54));
    if (heavy) {
      this.addShake(8.0, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2);
      this.triggerHitstop(2);
      this.triggerFlash(0.14, '#fff5cc');
    } else {
      this.addShake(3.4, (Math.random() - 0.5) * 1.4, (Math.random() - 0.5) * 1.4);
    }

    const isDeckBlast = !this.isSkyStage && (onDeck || y >= TRAIN_DECK_Y - 26);

    // Permanence (Vlambeer): stamp persistent scorch crater only when exploding right on the train roof!
    if (isDeckBlast) {
      this.scorchMarks.push({
        x,
        w: heavy ? 30 + Math.random() * 14 : 18 + Math.random() * 10,
        glow: 1.0,
      });
    }

    // Permanence (Vlambeer): flying dark steel shrapnel chunks that bounce off the train deck!
    const chunkCount = heavy ? 6 : 3;
    for (let k = 0; k < chunkCount; k++) {
      this.shrapnel.push({
        x: x + (Math.random() - 0.5) * 10,
        y: y + (Math.random() - 0.5) * 10,
        vx: -40 + (Math.random() - 0.5) * 180,
        vy: -70 - Math.random() * 110,
        size: heavy ? 3 + Math.random() * 2.5 : 2 + Math.random() * 2,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 18,
        bounces: 0,
        life: 1.4 + Math.random() * 0.5,
      });
    }

    // Authentic Metal Slug fiery explosions (pure fireball / burst / nova — no out-of-place blue lightning on steel bosses!)
    const primaryPool = ['fireball', 'burst', 'nova'];
    const bursts = heavy ? 3 : 1;
    for (let b = 0; b < bursts; b++) {
      const ox = b === 0 ? 0 : (Math.random() - 0.5) * (heavy ? 26 : 12);
      const oy = b === 0 ? 0 : (Math.random() - 0.5) * (heavy ? 20 : 10);
      const style =
        heavy && b === 0
          ? 'nova'
          : primaryPool[(Math.floor(Math.random() * primaryPool.length) + b) % primaryPool.length];
      this.explosionSprites.push({
        x: x + ox,
        y: y + oy,
        age: -b * (heavy ? 0.06 : 0.05),
        duration: heavy ? 0.48 + Math.random() * 0.1 : 0.36 + Math.random() * 0.08,
        scale: heavy ? 0.76 + Math.random() * 0.24 : 0.62 + Math.random() * 0.16,
        rot: Math.random() * Math.PI * 2,
        flipX: Math.random() < 0.5 ? -1 : 1,
        flipY: Math.random() < 0.5 ? -1 : 1,
        style,
        useRingMid: Math.random() < 0.55,
        isPillar: false,
      });
    }

    // Upright Metal Slug Blast Pillar ONLY on actual train-deck explosions (never mid-air flying enemies!)
    if (isDeckBlast && (heavy || Math.random() < 0.35)) {
      this.explosionSprites.push({
        x: x + (Math.random() - 0.5) * 8,
        y: TRAIN_DECK_Y - (heavy ? 26 : 20),
        age: -0.02,
        duration: heavy ? 0.52 : 0.4,
        scale: heavy ? 0.88 : 0.62,
        rot: 0,
        flipX: Math.random() < 0.5 ? -1 : 1,
        flipY: 1,
        style: 'pillar',
        useRingMid: false,
        isPillar: true,
      });
    }

    // Crisp pixel embers & flying debris sparks (no smooth circles!)
    const sparkCount = Math.min(count, heavy ? 16 : 8);
    for (let i = 0; i < sparkCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (heavy ? 45 : 30) + Math.random() * (heavy ? 145 : 90);
      this.particles.push({
        x: x + (Math.random() - 0.5) * 8,
        y: y + (Math.random() - 0.5) * 8,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 12,
        size: 1.5 + Math.random() * 2,
        color: i % 3 === 0 ? PALETTE.f3 : i % 2 === 0 ? PALETTE.f2 : PALETTE.f1,
        life: 0.22 + Math.random() * 0.26,
        maxLife: 0.48,
        additive: true,
        drag: 0.92,
        gravity: 95,
      });
    }
  }

  spawnSparks(x, y, count = 6, color = PALETTE.y3, baseVx = 0, baseVy = 0) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 40 + Math.random() * 110;
      this.particles.push({
        x,
        y,
        vx: baseVx + Math.cos(a) * spd,
        vy: baseVy + Math.sin(a) * spd,
        size: 1.5 + Math.random() * 1.5,
        color: i % 2 === 0 ? color : '#ffffff',
        life: 0.15 + Math.random() * 0.16,
        maxLife: 0.3,
        additive: true,
        drag: 0.93,
        gravity: 90,
      });
    }
  }

  spawnSmoke(x, y, vx = -40, vy = -22, size = 5, bright = false) {
    this.particles.push({
      x: x + (Math.random() - 0.5) * (bright ? 2 : 4),
      y: y + (Math.random() - 0.5) * (bright ? 2 : 4),
      vx: vx + (Math.random() - 0.5) * (bright ? 10 : 16),
      vy: vy + (Math.random() - 0.5) * (bright ? 10 : 12),
      size,
      isSmoke: !bright,
      isWhiteSmoke: bright,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 2.4,
      color: bright ? '#eef4ff' : Math.random() < 0.4 ? PALETTE.g1 : PALETTE.g2,
      life: bright ? 0.34 + Math.random() * 0.16 : 0.45 + Math.random() * 0.3,
      maxLife: bright ? 0.5 : 0.75,
      additive: false,
      drag: bright ? 0.94 : 0.97,
      gravity: bright ? -6 : -14,
    });
  }

  spawnEnemyBullet(x, y, vx, vy, style = 'cyan', radius = 3.5, gravity = 0) {
    this.enemyBullets.push({
      x,
      y,
      vx,
      vy,
      style, // 'cyan', 'magenta', 'flame', 'orb', 'tracer'
      radius,
      gravity,
      grazed: false,
      age: 0,
    });
  }

  spawnPickup(x, y, type = 'health') {
    this.pickups.push({
      x,
      y,
      vx: -32,
      vy: -38,
      type, // 'health' | 'power'
      age: 0,
      life: 11.0,
    });
  }

  spawnDebrisSprite(sprite, x, y, vx = -30, vy = -85, scale = 1) {
    this.particles.push({
      x,
      y,
      vx,
      vy,
      sprite,
      scale,
      rot: 0,
      vrot: (Math.random() < 0.5 ? -1 : 1) * (4 + Math.random() * 4),
      life: 1.6,
      maxLife: 1.6,
      additive: false,
      drag: 0.99,
      gravity: 220,
      isDebris: true,
    });
  }

  update(dt, input) {
    // Input buffering stays responsive even during hitstop frames!
    if (!this.gameOver && !this.player.isDying) {
      if (input.overheatPressed) this.player.overheatBuffer = 0.13;
      if (input.shoulder) this.player.shoulderBuffer = 0.11;
    }

    // Freeze only the requested duration, even when a display frame straddles
    // the end of hitstop. Weapon cooldowns run through the pause.
    if (this.hitstop > 0) {
      const frozen = Math.min(dt, this.hitstop);
      this.hitstop -= frozen;
      if (this.hitstop < 1e-7) this.hitstop = 0;
      if (!this.player.isDying) {
        this.player.primaryCd = Math.max(0, this.player.primaryCd - frozen);
        this.player.shoulderCd = Math.max(0, this.player.shoulderCd - frozen);
      }
      this.shakePhase += frozen * 75;
      this.shakeMag = Math.max(0, this.shakeMag - frozen * 16);
      dt -= frozen;
      if (dt < 1e-7) return;
    }

    if (!this.stageClear && !this.gameOver && this.victoryDelay <= 0) {
      this.stageTime += dt;
    }

    if (this.victoryDelay > 0) {
      this.victoryDelay -= dt;
      if (this.victoryDelay <= 0) {
        this.victoryDelay = 0;
        this.stageClear = true;
      }
    }

    if (this.cancelTimer > 0) {
      this.cancelTimer -= dt;
      if (this.cancelTimer <= 0) this.cancelCount = this.cancelPoints = 0;
    }
    if (this.bannerTimer > 0) this.bannerTimer -= dt;
    if (this.flashAlpha > 0) this.flashAlpha = Math.max(0, this.flashAlpha - dt * 2.8);
    if (this.damageVignette > 0) this.damageVignette = Math.max(0, this.damageVignette - dt * 2.2);
    if (this.shakeMag > 0) {
      this.shakePhase += dt * 75;
      this.shakeMag = Math.max(0, this.shakeMag - dt * 26);
    }

    // Smooth camera lead responding to player velocity (Swink spatial elasticity)
    if (!this.gameOver) {
      const targetLeadX = clamp(-this.player.vx * 0.032, -8, 8);
      const targetLeadY = clamp(-this.player.vy * 0.022, -5, 5);
      const camEase = 1 - Math.exp(-7 * dt);
      this.camLeadX += (targetLeadX - this.camLeadX) * camEase;
      this.camLeadY += (targetLeadY - this.camLeadY) * camEase;
    }

    // Kill chain decay
    if (this.chainTimer > 0) {
      this.chainTimer -= dt;
      if (this.chainTimer <= 0) {
        this.chain = 1;
        this.chainTimer = 0;
      }
    }

    // Update Player
    if (!this.gameOver) {
      this.player.update(dt, input);
    }

    // Update Railgun beams
    for (let i = this.railBeams.length - 1; i >= 0; i--) {
      const rb = this.railBeams[i];
      rb.life -= dt;
      if (rb.life <= 0) this.railBeams.splice(i, 1);
    }

    // Update Shockwaves (including Thermal Vent bullet-erasing wave)
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.r += sw.speed * dt;
      sw.life -= dt;
      if (sw.isThermal) {
        const r2 = sw.r * sw.r;
        // Erase enemy bullets inside expanding shockwave -> 50 bonus pts scaled by kill chain
        for (let j = this.enemyBullets.length - 1; j >= 0; j--) {
          const b = this.enemyBullets[j];
          if (distSq(sw.x, sw.y, b.x, b.y) <= r2) {
            this.eraseBullet(j, sw.isCyan ? 'ice' : 'brass');
          }
        }
        // Heavy AoE damage once per enemy/part
        for (const e of this.enemies) {
          if (e.dead || sw.hitSet.has(e)) continue;
          if (distSq(sw.x, sw.y, e.x, e.y) <= (sw.r + (e.radius || 16)) ** 2) {
            sw.hitSet.add(e);
            e.takeDamage(140, this, true, sw.x, sw.y);
          }
        }
      }
      if (sw.life <= 0 || sw.r >= sw.maxR) {
        this.shockwaves.splice(i, 1);
      }
    }

    // Update Graze & Hit Impact Visual Marks
    for (let i = this.grazeMarks.length - 1; i >= 0; i--) {
      this.grazeMarks[i].life -= dt;
      if (this.grazeMarks[i].life <= 0) this.grazeMarks.splice(i, 1);
    }
    for (let i = this.hitMarks.length - 1; i >= 0; i--) {
      this.hitMarks[i].life -= dt;
      if (this.hitMarks[i].life <= 0) this.hitMarks.splice(i, 1);
    }

    // Update Player Bullets
    for (let i = this.playerBullets.length - 1; i >= 0; i--) {
      const b = this.playerBullets[i];
      b.age += dt;
      if (b.homing) {
        // Lock-on missile guidance: straight rail-clear ejection for 0.12s before homing booster kicks in!
        const railClear = b.railClear ?? 0.12;
        if (b.age >= railClear) {
          let target = null;
          let bestD2 = Infinity;
          for (const e of this.enemies) {
            if (e.dead || e.untargetable) continue;
            const pts = e.getTargetPoints ? e.getTargetPoints() : [{ x: e.x, y: e.y }];
            for (const pt of pts) {
              const d2 = distSq(b.x, b.y, pt.x, pt.y);
              if (d2 < bestD2) {
                bestD2 = d2;
                target = pt;
              }
            }
          }
          if (target) {
            const desired = Math.atan2(target.y - b.y, target.x - b.x);
            const cur = Math.atan2(b.vy, b.vx);
            let diff = desired - cur;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            const turn = clamp(diff, -8.8 * dt, 8.8 * dt);
            const spd = Math.min(395, Math.hypot(b.vx, b.vy) + 360 * dt);
            const na = cur + turn;
            b.vx = Math.cos(na) * spd;
            b.vy = Math.sin(na) * spd;
          }
        } else {
          // Straight tube-clear acceleration along the shoulder pod axis
          const cur = Math.atan2(b.vy, b.vx);
          const spd = Math.hypot(b.vx, b.vy) + 180 * dt;
          b.vx = Math.cos(cur) * spd;
          b.vy = Math.sin(cur) * spd;
        }
        if (!b.trail) b.trail = [];
        b.trail.push({ x: b.x, y: b.y });
        if (b.trail.length > 10) b.trail.shift();
        if (Math.random() < 0.7) {
          const cur = Math.atan2(b.vy, b.vx);
          this.spawnSmoke(b.x - Math.cos(cur) * 5, b.y - Math.sin(cur) * 5, -Math.cos(cur) * 24, -Math.sin(cur) * 24, 3.2, true);
        }
      }

      if (b.gravity) {
        b.vy += b.gravity * dt;
        if (Math.random() < 0.55) {
          this.spawnSmoke(b.x - 4, b.y, -26, -8, 3.0, true);
        }
      }

      const startX = b.x;
      const startY = b.y;
      b.x += b.vx * dt;
      b.y += b.vy * dt;

      // A multi-lane volley fans out after leaving the same physical barrel.
      if (b.lane && b.age - dt < 0.075) {
        b.y += b.lane * Math.min(dt, 0.075 - b.age + dt) / 0.075;
      }

      // Helper for arcing Siege Grenade AoE bullet-erasing detonation!
      const detonateGrenade = (gx, gy) => {
        const blastR = b.aoeRadius || 62;
        this.spawnExplosion(gx, gy, 18, true);
        this.shockwaves.push({ x: gx, y: gy, r: 4, maxR: blastR, life: 0.2, speed: blastR * 5 });
        // Erase all enemy bullets within blast radius for bonus score!
        for (let j = this.enemyBullets.length - 1; j >= 0; j--) {
          const eb = this.enemyBullets[j];
          if (distSq(gx, gy, eb.x, eb.y) <= blastR * blastR) {
            this.eraseBullet(j, 'brass');
          }
        }
        // Deal heavy AoE damage to all enemies in blast radius!
        let hitAny = false;
        for (const en of this.enemies) {
          if (en.dead) continue;
          if (distSq(gx, gy, en.x, en.y) <= (blastR + (en.radius || 16)) ** 2) {
            en.takeDamage(b.damage, this, true, gx, gy);
            if (b.heatOnHit && !hitAny) {
              this.player.addHeat(b.heatOnHit);
              hitAny = true;
            }
          }
        }
      };

      // Siege grenades detonate dramatically when slamming into the speeding train roof (or lower cloud deck in Stage 2)!
      const grenadeFloor = this.isSkyStage ? HEIGHT - 12 : TRAIN_DECK_Y - 4;
      if (b.kind === 'grenade' && b.y >= grenadeFloor) {
        detonateGrenade(b.x, grenadeFloor);
        this.playerBullets.splice(i, 1);
        continue;
      }

      if (b.x < -30 || b.x > WIDTH + 40 || b.y < -60 || b.y > HEIGHT + 30 || b.age > b.maxAge) {
        this.playerBullets.splice(i, 1);
        continue;
      }

      // Check along the trajectory in travel order. Low frame rates must not
      // let a fast tracer jump over a narrow target or a destructible part.
      let consumed = false;
      const dx = b.x - startX;
      const dy = b.y - startY;
      const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 9));
      for (let j = 1; j <= steps && !consumed; j++) {
        const x = startX + dx * j / steps;
        const y = startY + dy * j / steps;
        for (const e of this.enemies) {
          if (e.dead || b.hitSet?.has(e) || !e.hitTest?.(x, y, b.radius)) continue;
          if (b.kind === 'grenade') {
            detonateGrenade(x, y);
            consumed = true;
            break;
          }
          e.takeDamage(b.damage, this, b.heavy, x, y);
          if (b.heatOnHit) this.player.addHeat(b.heatOnHit);
          this.impact(x, y, b.heavy ? 12 : 7, b.kind === 'plasma' ? 'ice' : 'brass', Math.atan2(b.vy, b.vx) - 0.18);
          this.spawnSparks(x, y, b.heavy ? 5 : 3, b.color, b.pierce ? 56 : -55, -12);
          audio.playHit();
          if (b.pierce) {
            if (!b.hitSet) b.hitSet = new Set();
            b.hitSet.add(e);
          } else {
            consumed = true;
            break;
          }
        }
      }
      if (consumed) {
        this.playerBullets.splice(i, 1);
      }
    }

    // Update Enemies
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.retreating) {
        // Deck/ceiling mounted units stay bolted and scroll briskly off-left at deck speed; flyers peel off-screen!
        if (e.isDeckMounted) {
          e.x -= 240 * dt;
        } else {
          const dx = -215 * dt;
          const dy = (e.y < HEIGHT * 0.45 ? -75 : 55) * dt;
          e.x += dx;
          e.y += dy;
          if (e.segments) {
            for (const seg of e.segments) {
              seg.x += dx;
              seg.y += dy;
            }
          }
          if (e.trail) {
            for (const pt of e.trail) {
              pt.x += dx;
              pt.y += dy;
            }
          }
        }
        if (e.hitFlash > 0) e.hitFlash -= dt;
        if (e.x < -90 || e.y < -80 || e.y > HEIGHT + 80) {
          e.dead = true;
        }
      } else {
        e.update(dt, this);
      }
      if (e.dead) {
        if (this.activeBoss === e) this.activeBoss = null;
        this.enemies.splice(i, 1);
      }
    }

    // Update Enemy Bullets + Graze & Player Hit Detection
    // Honest 22x22px torso hurtbox + 0.72x bullet core so torso hits register cleanly while wingtips/feet stay fair
    const p = this.player;
    const hurtHalfW = 11;
    const hurtHalfH = 11;
    const grazePad = 9;
    this.threat = Math.max(0, this.threat - dt * 6);

    for (let i = this.enemyBullets.length - 1; i >= 0; i--) {
      const b = this.enemyBullets[i];
      b.age += dt;
      if (b.gravity) b.vy += b.gravity * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;

      if (b.y >= TRAIN_DECK_Y + 2 && b.vy > 0) {
        this.spawnSparks(b.x, TRAIN_DECK_Y, 2, b.style === 'cyan' || b.style === 'spinner' ? PALETTE.c2 : PALETTE.f2, -28, -32);
        this.enemyBullets.splice(i, 1);
        continue;
      }

      if (b.x < -24 || b.x > WIDTH + 24 || b.y < -24 || b.y > HEIGHT + 24 || b.age > 8) {
        this.enemyBullets.splice(i, 1);
        continue;
      }

      if (!this.gameOver && !p.isDying) {
        const dx = Math.abs(b.x - p.x);
        const dy = Math.abs(b.y - p.y);
        this.threat = Math.max(this.threat, (50 - Math.max(dx, dy)) / 30);
        const br = b.radius * 0.72; // Crisp inner bullet core
        const isHit = dx <= hurtHalfW + br && dy <= hurtHalfH + br;
        const isGraze = dx <= hurtHalfW + grazePad + b.radius && dy <= hurtHalfH + grazePad + b.radius;

        if (isHit) {
          if (p.invulnTimer <= 0) {
            p.takeHit(b.x, b.y, 'bullet');
            this.enemyBullets.splice(i, 1);
            continue;
          }
          b.grazed = true;
        } else if (!b.grazed && isGraze && p.invulnTimer <= 0) {
          // Pay out at closest approach. Merely entering the graze band on a
          // collision course used to give the player a graze and a hit together.
          const separating = (b.x - p.x) * (b.vx - p.vx) + (b.y - p.y) * (b.vy - p.vy);
          if (separating >= 0) {
            b.grazed = true;
            p.onGraze(b.x, b.y);
          }
        }
      }
    }

    // Enemy & train-roof obstacle contact check
    if (!this.gameOver && !p.isDying && p.invulnTimer <= 0) {
      for (const e of this.enemies) {
        if (e.dead || e.noBodyDamage) continue;
        if (e.hitTest && e.hitTest(p.x, p.y, 6)) {
          p.takeHit((p.x + e.x) * 0.5, (p.y + e.y) * 0.5, e.breakOnRam ? 'crate' : 'collision');
          if (e.breakOnRam && e.takeDamage) {
            e.takeDamage(999, this);
          }
          break;
        }
      }
    }

    // Update Brass Shell Casings
    for (let i = this.casings.length - 1; i >= 0; i--) {
      const c = this.casings[i];
      c.vy += 310 * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.rot += c.vrot * dt;
      c.life -= dt;
      if (c.y >= TRAIN_DECK_Y - 1 && !c.bounced) {
        c.y = TRAIN_DECK_Y - 1;
        c.vy = -c.vy * 0.42;
        c.vx -= 60; // swept backward by speeding train roof
        c.bounced = true;
      }
      if (c.life <= 0 || c.x < -10) {
        this.casings.splice(i, 1);
      }
    }

    // Update Afterimages
    for (let i = this.afterimages.length - 1; i >= 0; i--) {
      const a = this.afterimages[i];
      a.life -= dt;
      if (a.life <= 0) this.afterimages.splice(i, 1);
    }

    // Update Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      pt.vy += pt.gravity * dt;
      const damp = Math.pow(pt.drag, dt * 60);
      pt.vx *= damp;
      pt.vy *= damp;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      if (pt.isDebris) {
        pt.rot += pt.vrot * dt;
        if (Math.random() < 0.45) {
          this.spawnSparks(pt.x, pt.y, 1, PALETTE.f2);
        }
      }
    }

    // Update Floating Pickups (Health Recovery & Weapon Power-Ups) with soft magnet pull
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pk = this.pickups[i];
      pk.age += dt;
      pk.life -= dt;

      // Gentle float + hover bob
      pk.vy += (-Math.sin(pk.age * 4) * 18 - pk.vy) * Math.min(1, dt * 3);
      pk.vx += (-36 - pk.vx) * Math.min(1, dt * 2);

      // Magnetic pull toward player when close
      if (!this.gameOver && !p.isDying) {
        const dx = p.x - pk.x;
        const dy = p.y - pk.y;
        const d = Math.hypot(dx, dy);
        if (d < 78 && d > 1) {
          const pull = (1 - d / 78) * 320;
          pk.vx += (dx / d) * pull * dt * 8;
          pk.vy += (dy / d) * pull * dt * 8;
        }
        if (d < 22) {
          p.collectPickup(pk.type);
          this.pickups.splice(i, 1);
          continue;
        }
      }

      pk.x += pk.vx * dt;
      pk.y = clamp(pk.y + pk.vy * dt, 26, TRAIN_DECK_Y - 16);

      if (pk.life <= 0 || pk.x < -24) {
        this.pickups.splice(i, 1);
      }
    }

    // Cap active particles cleanly so massive boss detonations + bullet clears never dip framerate
    if (this.particles.length > 120) {
      this.particles.splice(0, this.particles.length - 120);
    }

    // Update Hit Splashes, Train Scorch Marks & Bouncing Shrapnel Chunks (Vlambeer permanence!)
    for (let i = this.hitSplashes.length - 1; i >= 0; i--) {
      this.hitSplashes[i].life -= dt;
      if (this.hitSplashes[i].life <= 0) this.hitSplashes.splice(i, 1);
    }

    for (let i = this.scorchMarks.length - 1; i >= 0; i--) {
      const sc = this.scorchMarks[i];
      sc.x -= 235 * dt; // Locked to the speeding train car roof!
      sc.glow = Math.max(0, sc.glow - dt * 0.9);
      if (sc.x + sc.w < -20) this.scorchMarks.splice(i, 1);
    }

    for (let i = this.shrapnel.length - 1; i >= 0; i--) {
      const sh = this.shrapnel[i];
      sh.vy += 340 * dt;
      sh.x += sh.vx * dt;
      sh.y += sh.vy * dt;
      sh.rot += sh.vrot * dt;
      sh.life -= dt;
      if (sh.y >= TRAIN_DECK_Y - 1) {
        sh.y = TRAIN_DECK_Y - 1;
        if (sh.bounces < 2) {
          sh.vy = -Math.abs(sh.vy) * 0.45;
          sh.vx -= 75;
          sh.bounces++;
          this.spawnSparks(sh.x, TRAIN_DECK_Y - 1, 2, PALETTE.f2, -60, -25);
        } else {
          sh.vy = 0;
          sh.vx = -235; // Rides backward on the speeding train roof!
          sh.vrot = 0;
        }
      }
      if (sh.life <= 0 || sh.x < -20) this.shrapnel.splice(i, 1);
    }

    // Update Metal Slug Sprite Explosions
    for (let i = this.explosionSprites.length - 1; i >= 0; i--) {
      const ex = this.explosionSprites[i];
      ex.age += dt;
      ex.y -= 10 * dt; // Slight upward billow
      if (ex.age >= ex.duration) {
        this.explosionSprites.splice(i, 1);
      }
    }

    // Update Floating Texts
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.y += ft.vy * dt;
      ft.vy *= Math.pow(0.92, dt * 60);
      ft.life -= dt;
      if (ft.life <= 0) this.floatingTexts.splice(i, 1);
    }
  }

  renderEntities(ctx) {
    // 0. Soft Feathered Soot Fades & Ember Glow on the Deck (no hard oval edge)
    for (const sc of this.scorchMarks) {
      const cx = Math.round(sc.x);
      const rx = Math.max(8, sc.w * 0.55);
      ctx.save();
      ctx.translate(cx, TRAIN_DECK_Y);
      ctx.scale(1, 0.24);
      const sootGrad = ctx.createRadialGradient(0, 0, 1, 0, 0, rx);
      sootGrad.addColorStop(0, 'rgba(10, 10, 14, 0.52)');
      sootGrad.addColorStop(0.5, 'rgba(10, 10, 14, 0.22)');
      sootGrad.addColorStop(1, 'rgba(10, 10, 14, 0)');
      ctx.fillStyle = sootGrad;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      if (sc.glow > 0.05) {
        ctx.globalCompositeOperation = 'lighter';
        const emberR = Math.max(4, rx * 0.65);
        const emberGrad = ctx.createRadialGradient(0, 0, 0.5, 0, 0, emberR);
        emberGrad.addColorStop(0, `rgba(255, 130, 35, ${(sc.glow * 0.55).toFixed(3)})`);
        emberGrad.addColorStop(0.55, `rgba(255, 85, 15, ${(sc.glow * 0.2).toFixed(3)})`);
        emberGrad.addColorStop(1, 'rgba(255, 60, 10, 0)');
        ctx.fillStyle = emberGrad;
        ctx.beginPath();
        ctx.arc(0, 0, emberR, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 1. Afterimages (crisp tinted mech ghost)
    for (const a of this.afterimages) {
      const alpha = (a.life / a.maxLife) * 0.55;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.globalCompositeOperation = 'lighter';
      const spr = this.sprites.mechs?.[a.mechId || this.player.mechId]?.body || this.sprites.playerMech;
      if (spr) {
        const mw = spr.width * 0.5;
        const mh = spr.height * 0.5;
        ctx.drawImage(spr, Math.round(a.x - mw / 2), Math.round(a.y - mh / 2), mw, mh);
      } else {
        ctx.fillStyle = a.color;
        ctx.fillRect(Math.round(a.x - 10), Math.round(a.y - 12), 20, 24);
      }
      ctx.restore();
    }

    // Keep small craft distinct from lit machinery. Lay shadows first so
    // overlapping formations never darken another enemy's sprite.
    for (const e of this.enemies) {
      if (e.radius > 0 && e.radius <= 24 && e.x > -32 && e.x < WIDTH + 32) {
        glow(ctx, 'shade', e.x, e.y, e.radius * 2.2, e.radius * 1.55, 0.16);
      }
    }
    // 2. Enemies
    for (const e of this.enemies) {
      e.render(ctx, this);
    }

    // 3. Player (hidden once final core detonation blows it apart)
    if (!this.gameOver && !this.player.detonated) {
      this.player.render(ctx);
    }

    // 4. Brass Shell Casings
    ctx.fillStyle = PALETTE.y2;
    for (const c of this.casings) {
      ctx.save();
      ctx.translate(Math.round(c.x), Math.round(c.y));
      ctx.rotate(c.rot);
      ctx.fillStyle = PALETTE.y2;
      ctx.fillRect(-2, -1, 4, 2);
      ctx.fillStyle = PALETTE.y3;
      ctx.fillRect(-1, -1, 2, 1);
      ctx.restore();
    }

    // 4b. Bouncing Dark Steel Shrapnel Shards (jagged triangular metal splinters, never blocky squares!)
    for (const sh of this.shrapnel) {
      const s = sh.size;
      ctx.save();
      ctx.translate(Math.round(sh.x), Math.round(sh.y));
      ctx.rotate(sh.rot);
      ctx.fillStyle = PALETTE.g0;
      ctx.beginPath();
      ctx.moveTo(-s * 0.65, -s * 0.35);
      ctx.lineTo(s * 0.7, 0);
      ctx.lineTo(-s * 0.25, s * 0.5);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = PALETTE.g3;
      ctx.beginPath();
      ctx.moveTo(-s * 0.35, -s * 0.2);
      ctx.lineTo(s * 0.45, 0);
      ctx.lineTo(-s * 0.1, s * 0.22);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    for (const rb of this.railBeams) drawRail(ctx, rb, WIDTH);

    // 6. Player Bullets (semi-transparent 0.82 alpha so player fire NEVER hides enemy bullets!)
    ctx.save();
    ctx.globalAlpha = 0.82;
    for (const b of this.playerBullets) {
      ctx.save();
      if (b.kind === 'plasma') {
        const ang = Math.atan2(b.vy, b.vx);
        const pspr = this.sprites.playerPlasma;
        ctx.translate(Math.round(b.x), Math.round(b.y));
        ctx.rotate(ang);
        ctx.globalCompositeOperation = 'lighter';
        // Smooth launch scale-in on the first 40ms so plasma lances emerge cleanly from the muzzle!
        const emerge = clamp(b.age / 0.04, 0.35, 1);
        if (pspr) {
          const pw = pspr.width * 0.5 * emerge;
          const ph = pspr.height * 0.5 * (0.75 + 0.25 * emerge);
          glow(ctx, 'ice', -pw * 0.53, 0, pw * 0.95, b.hot ? 5 : 3.8, 0.62);
          // Draw crisp hand-drawn pixel-art plasma lance slightly ahead of center so spearhead leads!
          ctx.drawImage(pspr, Math.round(-pw * 0.62), Math.round(-ph * 0.5), pw, ph);
        } else {
          ctx.fillStyle = PALETTE.c2;
          ctx.fillRect(-10 * emerge, -2, 20 * emerge, 4);
        }
      } else if (b.kind === 'grenade') {
        const ang = Math.atan2(b.vy, b.vx);
        const gspr = this.sprites.playerGrenade;
        ctx.translate(Math.round(b.x), Math.round(b.y));
        ctx.rotate(ang);
        if (gspr) {
          const gw = gspr.width * 0.5;
          const gh = gspr.height * 0.5;
          ctx.drawImage(gspr, Math.round(-gw / 2), Math.round(-gh / 2), gw, gh);
        } else {
          ctx.fillStyle = PALETTE.f2;
          ctx.fillRect(-6, -4, 12, 8);
        }
      } else if (b.kind === 'missile') {
        // Clean Macross-style bright white-cream rocket exhaust contrail ribbon!
        if (b.trail && b.trail.length > 1) {
          ctx.save();
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          for (let ti = 1; ti < b.trail.length; ti++) {
            const frac = ti / b.trail.length;
            ctx.strokeStyle = `rgba(240, 246, 255, ${(frac * 0.65).toFixed(3)})`;
            ctx.lineWidth = 1.2 + frac * 2.4;
            ctx.beginPath();
            ctx.moveTo(b.trail[ti - 1].x, b.trail[ti - 1].y);
            ctx.lineTo(b.trail[ti].x, b.trail[ti].y);
            ctx.stroke();
          }
          ctx.restore();
        }
        const ang = Math.atan2(b.vy, b.vx);
        const mspr = this.sprites.playerMissile;
        ctx.translate(Math.round(b.x), Math.round(b.y));
        ctx.rotate(ang);
        if (mspr) {
          const mw = mspr.width * 0.5;
          if (b.age >= b.railClear) {
            glow(ctx, 'brass', -mw * 0.5, 0, 8, 4, 0.95);
            glow(ctx, 'brass', -mw * 0.7, 0, 10, 2, 0.76);
          }
          const mh = mspr.height * 0.5;
          ctx.drawImage(mspr, Math.round(-mw / 2), Math.round(-mh / 2), mw, mh);
        } else {
          ctx.fillStyle = PALETTE.g4;
          ctx.fillRect(-6, -2.5, 9, 5);
        }
      } else {
        drawTracer(ctx, b);
      }
      ctx.restore();
    }
    ctx.restore();

    // 7. Non-additive particles (crisp pixel smoke & sheared debris — zero smooth circles!)
    for (const pt of this.particles) {
      if (pt.additive) continue;
      if (pt.isDebris && pt.sprite) {
        const sc = pt.scale || 1;
        const dw = pt.sprite.width * sc;
        const dh = pt.sprite.height * sc;
        ctx.save();
        ctx.translate(Math.round(pt.x), Math.round(pt.y));
        ctx.rotate(pt.rot);
        ctx.drawImage(pt.sprite, -dw / 2, -dh / 2, dw, dh);
        ctx.restore();
      } else if (pt.isWhiteSmoke) {
        // Pre-baked soft bright whitish rocket/steam vapor wisp (zero per-frame gradient allocation!)
        const alpha = clamp(pt.life / pt.maxLife, 0, 1);
        const diam = Math.max(4, Math.round(pt.size * 2 * (0.65 + 1.15 * (1 - alpha))));
        const wspr = this.sprites.fxWhiteSmoke;
        if (wspr) {
          ctx.save();
          ctx.globalAlpha = alpha * 0.9;
          ctx.drawImage(wspr, Math.round(pt.x - diam / 2), Math.round(pt.y - diam / 2), diam, diam);
          ctx.restore();
        }
      } else if (pt.isSmoke && this.sprites.explosionSmoke) {
        const alpha = clamp(pt.life / pt.maxLife, 0, 1);
        const s = Math.round(pt.size * (2.1 + 1.5 * (1 - alpha)));
        ctx.save();
        ctx.globalAlpha = alpha * 0.68;
        ctx.translate(Math.round(pt.x), Math.round(pt.y));
        ctx.rotate(pt.rot || 0);
        ctx.drawImage(this.sprites.explosionSmoke, Math.round(-s / 2), Math.round(-s / 2), s, s);
        ctx.restore();
      } else {
        const alpha = clamp(pt.life / pt.maxLife, 0, 1);
        ctx.save();
        ctx.globalAlpha = alpha * 0.72;
        ctx.fillStyle = pt.color;
        const r = Math.max(1, pt.size * 0.45 * (0.7 + 0.5 * (1 - alpha)));
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // 7b. Authentic 8-Sprite Metal Slug Explosions (Pillar, Nova, Electric, Burst, Plasma, Fireball, Ring, Smoke!)
    for (const ex of this.explosionSprites) {
      if (ex.age < 0) continue;
      const t = clamp(ex.age / ex.duration, 0, 1);

      let spr = this.sprites.explosionFireball;
      if (ex.isPillar) {
        spr = t < 0.68 ? this.sprites.explosionPillar : this.sprites.explosionSmoke;
      } else if (t < 0.36) {
        spr =
          ex.style === 'burst'
            ? this.sprites.explosionBurst
            : ex.style === 'plasma'
              ? this.sprites.explosionPlasma
              : ex.style === 'nova'
                ? this.sprites.explosionNova
                : ex.style === 'electric'
                  ? this.sprites.explosionElectric
                  : this.sprites.explosionFireball;
      } else if (t < 0.68) {
        spr = ex.useRingMid ? this.sprites.explosionRing : this.sprites.explosionFireball;
      } else {
        spr = this.sprites.explosionSmoke;
      }
      if (!spr) continue;

      // Pop up fast, expand gently, fade cleanly at the end
      const popScale = t < 0.16 ? 0.55 + (t / 0.16) * 0.45 : 1.0 + (t - 0.16) * 0.28;
      const w = Math.floor(spr.width * 0.5 * Math.min(1, ex.scale * popScale));
      const h = Math.floor(spr.height * 0.5 * Math.min(1, ex.scale * popScale));
      const alpha = t > 0.74 ? clamp((1 - t) / 0.26, 0, 1) : 1;

      // Briefly soften explosions closest to the player so the few pixels around your hurtbox stay readable!
      let proxAlpha = 1.0;
      let nearPlayer = false;
      if (!this.gameOver && !this.player.isDying) {
        const pd = Math.hypot(ex.x - this.player.x, ex.y - this.player.y);
        if (pd < 58) {
          nearPlayer = true;
          proxAlpha = clamp(0.26 + (pd / 58) * 0.74, 0.26, 1.0);
        }
      }

      ctx.save();
      ctx.globalAlpha = alpha * proxAlpha;
      ctx.translate(Math.round(ex.x), Math.round(ex.y));
      ctx.rotate(ex.rot);
      ctx.scale(ex.flipX || 1, ex.flipY || 1);
      ctx.drawImage(spr, Math.round(-w / 2), Math.round(-h / 2), Math.round(w), Math.round(h));
      // Carry the ignition through the expanding ring, then let the center cool to smoke.
      if (!ex.isPillar && ex.useRingMid && t >= 0.36 && t < 0.68) {
        const heat = 0.55 + 0.45 * (0.68 - t) / 0.32;
        const d = Math.round(Math.min(w, h) * (0.4 + 0.26 * heat));
        const core = this.sprites.explosionFireball;
        ctx.globalAlpha *= Math.min(1, heat * 1.65);
        if (core) ctx.drawImage(core, -d / 2, -d / 2, d, d);
        ctx.globalCompositeOperation = 'lighter';
        glow(ctx, 'brass', 0, 0, d * 0.9, d * 0.85, heat);
        glow(ctx, 'brass', 0, 0, d * 1.25, d * 0.14, heat);
      }
      // Brief white-hot ignition punch on first 16% of blast (muted right over the player for clean bullet read)
      if (t < 0.16 && !nearPlayer) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = (1 - t / 0.16) * 0.8;
        ctx.drawImage(spr, Math.round(-w / 2), Math.round(-h / 2), Math.round(w), Math.round(h));
      }
      ctx.restore();
    }

    // 8. Additive pixel sparks, hand-drawn steam wisps & plasma embers
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const pt of this.particles) {
      if (!pt.additive) continue;
      const alpha = clamp(pt.life / pt.maxLife, 0, 1);
      // Soften bright additive particles directly overlapping the player's hurtbox
      let pProx = 1.0;
      if (!this.gameOver && !this.player.isDying) {
        const pd = Math.hypot(pt.x - this.player.x, pt.y - this.player.y);
        if (pd < 24) pProx = 0.45 + (pd / 24) * 0.55;
      }
      if (pt.sprite) {
        const s = Math.min(pt.sprite.width / 2, pt.sprite.height / 2, Math.max(4, Math.round(pt.size * (0.75 + 0.55 * (1 - alpha)))));
        ctx.save();
        ctx.globalAlpha = alpha * (pt.alphaScale || 0.7) * pProx;
        ctx.translate(Math.round(pt.x), Math.round(pt.y));
        ctx.rotate(pt.rot || 0);
        ctx.drawImage(pt.sprite, Math.round(-s / 2), Math.round(-s / 2), s, s);
        ctx.restore();
      } else {
        // Fast single-pass glowing velocity-stretched sparks (train-roof grinding sparks, hit & graze sparks!)
        const spd = Math.hypot(pt.vx || 0, pt.vy || 0);
        const r = Math.max(0.8, (pt.size || 1.8) * 0.55 * alpha + 0.45);
        ctx.globalAlpha = alpha * 0.85 * pProx;
        if (spd > 28) {
          const tailScale = clamp(spd * 0.022, 2.2, 6.2) * alpha;
          const nx = (pt.vx || 0) / spd;
          const ny = (pt.vy || 0) / spd;
          ctx.lineCap = 'round';
          ctx.strokeStyle = pt.color;
          ctx.lineWidth = r * 1.45;
          ctx.beginPath();
          ctx.moveTo(pt.x - nx * tailScale, pt.y - ny * tailScale);
          ctx.lineTo(pt.x, pt.y);
          ctx.stroke();
        } else {
          ctx.fillStyle = pt.color;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, r * 1.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.restore();

    for (const hs of this.hitSplashes) drawImpact(ctx, hs);
    for (const sw of this.shockwaves) drawWave(ctx, sw, this.sprites);

    // 10b. Floating Health & Weapon Power-Up Pickups (clean sprite-pulsing + pixel sparkles, ZERO circles!)
    const nowSec = this.stageTime;
    for (const pk of this.pickups) {
      const px = Math.round(pk.x);
      const py = Math.round(pk.y + Math.sin(nowSec * 9 + pk.age * 5) * 3.0);
      const isHp = pk.type === 'health';
      const spr = isHp ? this.sprites.pickupRepair : this.sprites.pickupPower;
      const pulseAlpha = 0.18 + 0.42 * (0.5 + 0.5 * Math.sin(nowSec * 12 + pk.age * 6));
      const sparkleCol = isHp ? '#88ffbb' : '#fff5b8';

      if (spr) {
        const sw = spr.width * 0.5;
        const sh = spr.height * 0.5;
        const dx = Math.round(px - sw / 2);
        const dy = Math.round(py - sh / 2);
        ctx.drawImage(spr, dx, dy, sw, sh);
        // Clean sprite-shaped bright pulse directly on the item (no circular blob!)
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = pulseAlpha;
        ctx.drawImage(spr, dx, dy, sw, sh);
        ctx.restore();
      }

      // Tiny crisp pixel sparkles orbiting the canister
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let s = 0; s < 3; s++) {
        const ang = nowSec * 4.5 + (s * Math.PI * 2) / 3;
        const sx = px + Math.cos(ang) * 14;
        const sy = py + Math.sin(ang) * 10;
        const tone = isHp ? 'mint' : 'brass';
        glow(ctx, tone, sx, sy, 3.2, 0.85, 1);
        glow(ctx, tone, sx, sy, 0.85, 3.2, 1);
      }
      ctx.restore();

      // Crisp micro-tag below pickup so it screams "COLLECT!"
      ctx.save();
      ctx.font = 'bold 6px monospace';
      ctx.textAlign = 'center';
      const tag = isHp ? '+1 ARMOR' : 'PWR UP';
      ctx.fillStyle = '#000000';
      ctx.fillText(tag, px + 0.5, py + 17.5);
      ctx.fillStyle = sparkleCol;
      ctx.fillText(tag, px, py + 17);
      ctx.restore();
    }

    if (this.cancelTimer > 0 && this.cancelCount > 1) {
      ctx.save();
      ctx.font = 'bold 7px monospace';
      ctx.textAlign = 'center';
      ctx.globalAlpha = Math.min(1, this.cancelTimer * 4);
      const label = 'CANCEL ×' + this.cancelCount + '  +' + this.cancelPoints;
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#071321';
      ctx.strokeText(label, WIDTH / 2, TRAIN_DECK_Y + 14);
      ctx.fillStyle = '#a1fff1';
      ctx.fillText(label, WIDTH / 2, TRAIN_DECK_Y + 14);
      ctx.restore();
    }

    // 11. Floating Score / Callout Text (clamped inside viewport & below top HUD band so popups never clip!)
    ctx.font = 'bold 7px monospace';
    ctx.textAlign = 'center';
    for (const ft of this.floatingTexts) {
      const alpha = clamp(ft.life / 0.3, 0, 1);
      const halfW = ctx.measureText(ft.text).width * 0.5;
      const drawX = Math.round(clamp(ft.x, halfW + 4, WIDTH - halfW - 4));
      const drawY = Math.round(clamp(ft.y, 44, HEIGHT - 8));
      ctx.save();
      ctx.globalAlpha = alpha;
      // Crisp 1px dark outline for high contrast over both bright beams and dark factory backgrounds
      ctx.fillStyle = '#07090f';
      ctx.fillText(ft.text, drawX - 1, drawY);
      ctx.fillText(ft.text, drawX + 1, drawY);
      ctx.fillText(ft.text, drawX, drawY - 1);
      ctx.fillText(ft.text, drawX, drawY + 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, drawX, drawY);
      ctx.restore();
    }
  }

  // Strict STG Layer Priority (shmups.system11.org): Boss weak-point aiming HUD sits above
  // beams & explosions, and Enemy Bullets + Focus Hitbox sit on the absolute topmost layer!
  renderTopBulletLayer(ctx) {
    if (this.activeBoss && !this.activeBoss.dead && this.activeBoss.renderWeakpointHud) {
      this.activeBoss.renderWeakpointHud(ctx);
    }

    const p = this.player;
    if (!this.gameOver) drawFocus(ctx, p, this.threat);

    // 1. Hand-drawn Pixel-Art Green Graze Crosshair + combined GRAZE xN counter, and Hand-Drawn Hit Impact Crosshairs!
    const grazeSpr = this.sprites.fxGrazeRing;
    for (const g of this.grazeMarks) {
      const t = 1 - g.life / g.maxLife;
      const alpha = Math.max(0, 1 - t);
      const sz = Math.round(12 + t * 10);
      if (grazeSpr) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, alpha * 1.15);
        ctx.drawImage(grazeSpr, Math.round(g.x - sz / 2), Math.round(g.y - sz / 2), sz, sz);
        ctx.restore();
      }
    }

    // Combined rapid-graze counter (GRAZE / GRAZE x2 / GRAZE x3...) in crisp emerald green
    if (p && !this.gameOver && !p.isDying && p.grazeBurstTimer > 0 && p.grazeBurstCount > 0) {
      const fade = Math.min(1, p.grazeBurstTimer / 0.25);
      const label = (p.grazeBurstCount > 1 ? 'GRAZE ×' + p.grazeBurstCount : 'GRAZE') + ' +' + p.grazePoints;
      const gx = clamp(Math.round(p.x), 42, WIDTH - 42);
      const gy = Math.round(p.y + (p.y < 88 ? 45 : 35));
      ctx.save();
      ctx.globalAlpha = fade;
      ctx.font = 'bold 6.5px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#07090f';
      ctx.fillText(label, gx - 1, gy);
      ctx.fillText(label, gx + 1, gy);
      ctx.fillText(label, gx, gy - 1);
      ctx.fillText(label, gx, gy + 1);
      ctx.fillStyle = '#6effa8';
      ctx.fillText(label, gx, gy);
      ctx.restore();
    }

    for (const h of this.hitMarks) {
      const t = 1 - h.life / h.maxLife;
      const alpha = Math.max(0, 1 - t);
      const hx = Math.round(h.x);
      const hy = Math.round(h.y);
      const sz = Math.round(16 + t * 11);
      const ringSpr = h.isCrate ? this.sprites.fxCrateRing : this.sprites.fxHitRing;
      if (ringSpr) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, alpha * 1.2);
        ctx.drawImage(ringSpr, Math.round(hx - sz / 2), Math.round(hy - sz / 2), sz, sz);
        ctx.restore();
      }
    }

    // One status slot keeps the playfield clear when multiple thresholds are crossed at once.
    if (!this.gameOver && !p.isDying) {
      const touch = typeof document !== 'undefined' && document.body?.classList.contains('is-touch');
      const ready = p.isOverheatReady();
      const firstFlight = this.stageTime >= 0.45 && this.stageTime < 4.5 && !p.hasFlownUp;
      let cue = '';
      let color = p.mech.accent;
      if (p.specialCueTimer > 0) {
        cue = p.mech.specialName;
      } else if (ready && (!p.hasFiredOverheatOnce || p.readyCueTimer > 0)) {
        const short = p.mech.specialId === 'overdrive' ? 'OVERDRIVE' : p.mech.specialId === 'megaBeam' ? 'BEAM' : 'NOVA';
        cue = touch ? 'TAP OVERHEAT' : (this.usingPad ? '[LB] ' : '[SPACE] ') + short;
      } else if (p.redZoneCueTimer > 0 && p.isRedZone()) {
        cue = 'RED ZONE  ×2';
        color = '#ff9d2e';
      } else if (firstFlight) {
        cue = touch ? '▲ DRAG TO AIM' : '▲ FLY UP TO AIM';
        color = PALETTE.c2;
      }
      if (cue) {
        const cx = clamp(Math.round(p.x), 44, WIDTH - 44);
        const cy = Math.round(p.y < 88 ? p.y + 34 : p.y - 36);
        ctx.save();
        ctx.font = 'bold 6.5px monospace';
        ctx.textAlign = 'center';
        const w = Math.ceil(ctx.measureText(cue).width / 2) + 6;
        ctx.translate(cx, cy);
        if (!ready && p.redZoneCueTimer > 0 && p.isRedZone()) {
          ctx.globalAlpha *= Math.min(1, p.redZoneCueTimer / 0.14);
        }
        if (p.specialCueTimer > 0) ctx.globalAlpha = Math.min(1, p.specialCueTimer * 5);
        ctx.fillStyle = '#070b16e8';
        ctx.strokeStyle = color;
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(-w + 3, -8);
        ctx.lineTo(w, -8);
        ctx.lineTo(w, 0);
        ctx.lineTo(w - 3, 3);
        ctx.lineTo(-w, 3);
        ctx.lineTo(-w, -5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = p.specialCueTimer > 0 ? color : '#faffff';
        ctx.fillText(cue, 0, 0);
        ctx.restore();
      }
    }

    // Resolve hostile projectiles last, including above combat callouts and the brightest specials.
    for (const b of this.enemyBullets) {
      ctx.save();
      drawHazard(ctx, b, this.sprites);
      ctx.restore();
    }
  }
}

export class Player {
  constructor(world, mechSpec) {
    this.world = world;
    this.mech = mechSpec || MECH_ROSTER[0];
    this.mechId = this.mech.id;
    this.loadout = this.mech;

    this.x = 76;
    this.y = world.isSkyStage ? 132 : TRAIN_DECK_Y - 14;
    this.vx = 0;
    this.vy = 0;

    this.hp = this.mech.maxHp;
    this.maxHp = this.mech.maxHp;
    this.weaponLevel = 1; // Upgrades up to LV3 via floating Weapon Power-Up crates!
    this.invulnTimer = 1.8;
    this.hasFlownUp = Boolean(world.isSkyStage);
    this.hitFlashTimer = 0;
    this.isDying = false;
    this.dyingTimer = 0;
    this.dyingBlastCd = 0;
    this.detonated = false;

    // Heat system (0..100 — locks at 100% OVERHEAT READY until player triggers their Mech Special!)
    this.heat = 0;
    this.coolDelayTimer = 0;
    this.lockoutTimer = 0;
    this.lockoutDuration = this.mech.lockoutDuration;
    this.overheatReadyNotified = false;
    this.hasFiredOverheatOnce = false;
    this.readyCueTimer = 0;
    this.specialCueTimer = 0;
    this.redZoneCueTimer = 0;
    this.grazeFlashTimer = 0;
    this.grazeBurstCount = 0;
    this.grazePoints = 0;
    this.grazeBurstTimer = 0;

    // Special Overheat active states
    this.overdriveTimer = 0; // Razorwing: 4.5s Hyper Overdrive
    this.overdriveDuration = 4.5;
    this.afterimageCd = 0;
    this.megaBeamTimer = 0; // Juggernaut: 1.3s Solar Obliterator Mega-Beam
    this.megaBeamDuration = 1.3;
    this.megaBeamTickCd = 0;

    // Weapon cooldowns & animation
    this.primaryCd = 0;
    this.shoulderCd = 0;
    this.shoulderMaxCd = this.mech.shoulderMaxCd;
    this.recoil = 0;
    this.muzzleFlash = 0;

    // Input Buffering (Swink real-time control forgiveness)
    this.overheatBuffer = 0;
    this.shoulderBuffer = 0;

    // Bullet Graze micro-speed boost
    this.grazeSpeedTimer = 0;

    // Multi-part sprite animation state
    this.legCycle = 0;
    this.torsoTilt = 0;
    this.shoulderRecoil = 0;
    this.squashX = 1;
    this.squashY = 1;
    this.wasOnDeck = true;
  }

  isRedZone() {
    return (this.heat >= 80 && this.lockoutTimer <= 0) || this.overdriveTimer > 0;
  }

  isOverheatReady() {
    return this.heat >= 100 && this.lockoutTimer <= 0 && this.overdriveTimer <= 0 && this.megaBeamTimer <= 0;
  }

  addHeat(amount) {
    if (this.lockoutTimer > 0 || this.overdriveTimer > 0 || this.megaBeamTimer > 0) return;
    const prev = this.heat;
    this.heat = Math.min(100, this.heat + amount * 1.2);
    this.coolDelayTimer = this.mechId === 'juggernaut' ? 0.72 : 0.55;
    if (this.heat >= 80 && prev < 80) {
      this.redZoneCueTimer = 0.4;
    }
    if (this.heat >= 100 && prev < 100) {
      this.overheatReadyNotified = true;
      this.redZoneCueTimer = 0;
      this.readyCueTimer = 1.6;
      audio.playConfirm();
      this.world.spawnSparks(this.x, this.y, 14, this.mech.accent);
    }
  }

  triggerThermalVent() {
    this.heat = 100;
    this.overheatReadyNotified = false;
    this.redZoneCueTimer = 0;
    this.hasFiredOverheatOnce = true;
    this.readyCueTimer = 0;
    this.specialCueTimer = 1.1;

    if (this.mech.specialId === 'overdrive') {
      // VX-09 RAZORWING: HYPER OVERDRIVE — bullet-clearing pulse + 4.5s zero-lockout overdrive!
      this.overdriveTimer = this.overdriveDuration;
      this.invulnTimer = Math.max(this.invulnTimer, 0.55);
      this.squashX = 1.26;
      this.squashY = 0.78;
      audio.playThermalVent();
      this.world.triggerHitstop(3);
      this.world.addShake(8, 1, 0);
      this.world.triggerFlash(0.35, '#bffaff');

      this.world.shockwaves.push({
        x: this.x,
        y: this.y,
        r: 8,
        maxR: 150,
        speed: 620,
        color: PALETTE.c2,
        life: 0.36,
        maxLife: 0.36,
        isThermal: true,
        isCyan: true,
        hitSet: new Set(),
      });
      this.world.spawnSparks(this.x, this.y, 26, PALETTE.c2);
      return;
    }

    if (this.mech.specialId === 'megaBeam') {
      // HV-88 JUGGERNAUT: SOLAR OBLITERATOR — 1.3s screen-wide 2x HD molten plasma mega-beam!
      this.megaBeamTimer = this.megaBeamDuration;
      this.megaBeamTickCd = 0;
      this.invulnTimer = Math.max(this.invulnTimer, 0.55);
      this.squashX = 0.82;
      this.squashY = 1.2;
      this.vx -= 55;
      audio.playSolarFlamethrower(this.megaBeamDuration);
      this.world.triggerHitstop(4);
      this.world.addShake(11, -1, 0);
      this.world.triggerFlash(0.38, '#ffe0a3');
      const muzzle = this.gunPosition();
      this.world.spawnSparks(muzzle.x, muzzle.y, 26, PALETTE.f2);
      return;
    }

    // MK-IV VANGUARD: THERMAL NOVA — classic massive radial shockwave erasing bullets & blasting enemies!
    this.lockoutTimer = this.lockoutDuration;
    this.invulnTimer = Math.max(this.invulnTimer, 0.45);
    this.squashX = 1.24;
    this.squashY = 0.8;
    audio.playThermalVent();
    this.world.triggerHitstop(4);
    this.world.addShake(11, 0, 0);
    this.world.triggerFlash(0.42, '#fff3c4');

    this.world.shockwaves.push({
      x: this.x,
      y: this.y,
      r: 8,
      maxR: 255,
      speed: 560,
      color: PALETTE.f2,
      life: 0.48,
      maxLife: 0.48,
      isThermal: true,
      hitSet: new Set(),
    });

    // Burst of clean bright cooling steam + sparks around the Thermal Nova shockwave (no ugly black explosion smoke on the player!)
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.random() * 0.4;
      this.world.spawnSmoke(this.x + Math.cos(a) * 10, this.y + Math.sin(a) * 10, Math.cos(a) * 45 - 20, Math.sin(a) * 45 - 15, 5.5, true);
    }
    this.world.spawnSparks(this.x, this.y, 28, PALETTE.f2);
  }

  collectPickup(type) {
    audio.playPickup(type);
    if (type === 'health') {
      if (this.hp < this.maxHp) {
        this.hp = Math.min(this.maxHp, this.hp + 1);
        this.world.spawnSparks(this.x, this.y, 14, '#00ff88');
        this.world.addFloatingText(this.x, this.y - 22, '+1 ARMOR!', '#00ff88', 1.2);
      } else {
        this.world.addScore(1500, this.x, this.y - 22, 'FULL ARMOR BONUS', '#00ff88', false);
        this.world.spawnSparks(this.x, this.y, 14, '#00ff88');
      }
    } else {
      if (this.weaponLevel < 3) {
        this.weaponLevel += 1;
        this.world.spawnSparks(this.x, this.y, 18, PALETTE.y3);
        this.world.addFloatingText(this.x, this.y - 22, `WEAPON LV ${this.weaponLevel}!`, PALETTE.y3, 1.35);
      } else {
        this.world.addScore(2000, this.x, this.y - 22, 'MAX POWER BONUS', PALETTE.y3, false);
        this.world.spawnSparks(this.x, this.y, 18, PALETTE.y3);
      }
    }
  }

  onGraze(bx, by) {
    this.world.grazeCount++;
    const points = 25 * this.world.chain * (this.isRedZone() ? 2 : 1);
    this.world.score += points;
    this.grazePoints = this.grazeBurstTimer > 0 ? this.grazePoints + points : points;
    if (this.world.chain > 1) this.world.chainTimer = Math.max(0.75, this.world.chainTimer);
    // Grazing cools heat below 100%, but never accidentally un-charges a locked 100% Overheat!
    if (this.lockoutTimer <= 0 && this.overdriveTimer <= 0 && this.megaBeamTimer <= 0 && this.heat < 100) {
      this.heat = Math.max(0, this.heat - 8);
    }
    this.grazeSpeedTimer = 0.38;
    this.grazeFlashTimer = 0.24;
    this.grazeBurstCount = this.grazeBurstTimer > 0 ? this.grazeBurstCount + 1 : 1;
    this.grazeBurstTimer = 0.65;
    audio.playGraze();
    // Directional graze spark streak away from bullet + crisp cyan graze ring at exact near-miss point
    const gx = (this.x + bx) * 0.5;
    const gy = (this.y + by) * 0.5;
    const dx = this.x - bx;
    const dy = this.y - by;
    const len = Math.max(1, Math.hypot(dx, dy));
    this.world.impact(gx, gy, 7, 'mint', Math.atan2(dy, dx));
    this.world.addShake(0.8, dx / len, dy / len);
    this.world.spawnSparks(gx, gy, 5, '#00ff88', (dx / len) * 65, (dy / len) * 65);
    this.world.grazeMarks.push({ x: gx, y: gy, rot: Math.random() * Math.PI * 2, life: 0.28, maxLife: 0.28 });
  }

  takeHit(hitX = this.x, hitY = this.y, reason = 'bullet') {
    if (this.invulnTimer > 0 || this.isDying) return;
    this.hp -= 1;
    this.grazeBurstTimer = 0;
    this.grazeSpeedTimer = 0;
    this.grazeFlashTimer = 0;
    this.world.grazeMarks.length = 0;
    this.world.hitsTaken += 1;
    this.world.chain = 1;
    this.world.chainTimer = 0;
    this.invulnTimer = 0.9;
    if (this.mechId === 'juggernaut' && this.hp > 0) {
      this.addHeat(10);
    }

    const isCrate = reason === 'crate';
    const isCollision = reason === 'collision';

    // Visceral physical knockback + squash jolt + pure white sprite flash + color-coded impact marker
    this.vx = -145;
    this.vy = -48;
    this.squashX = 0.76;
    this.squashY = 1.26;
    this.hitFlashTimer = 0.061;
    this.world.damageVignette = 1.0;
    this.world.hitMarks.push({
      x: hitX,
      y: hitY,
      rot: Math.random() * Math.PI * 2,
      isCrate,
      life: 0.36,
      maxLife: 0.36,
    });

    audio.playPlayerHit();
    this.world.triggerHitstop(2);
    this.world.addShake(10, -1, 0);
    this.world.triggerFlash(0.32, isCrate ? PALETTE.f2 : PALETTE.m2);
    this.world.spawnSparks(this.x, this.y, 16, isCrate ? PALETTE.y2 : PALETTE.m2, -45, -20);
    this.world.spawnSparks(this.x, this.y, 8, PALETTE.y3, -30, -35);
    // Distinct cause-of-damage callout cleanly below the mech (replaces any prior damage label so back-to-back hits never stack!)
    this.world.floatingTexts = this.world.floatingTexts.filter(
      (ft) => ft.text !== 'BULLET HIT!' && ft.text !== 'CRATE IMPACT!' && ft.text !== 'COLLISION!'
    );
    const dmgLabel = isCrate ? 'CRATE IMPACT!' : isCollision ? 'COLLISION!' : 'BULLET HIT!';
    const dmgColor = isCrate ? '#ffca57' : '#ff77a8';
    if (this.hp > 0) this.world.addFloatingText(this.x, this.y + 35, dmgLabel, dmgColor, 0.76);

    if (this.hp <= 0) {
      // Trigger dramatic 1.85s chain-explosion meltdown before Game Over screen!
      this.isDying = true;
      this.hitFlashTimer = 0; // Keep mech & fiery explosions 100% clear (no white washout)
      this.dyingTimer = 1.85;
      this.dyingBlastCd = 0.05;
      this.detonated = false;
      this.vx = -55;
      this.vy = -45;
      audio.playArmorBreak();
      this.world.triggerHitstop(4);
      this.world.addShake(11, -1, 0);
      this.world.addFloatingText(this.x, this.y - 24, 'CRITICAL MELTDOWN!', PALETTE.f2, 1.2);
    }
  }

  update(dt, input) {
    // Dramatic multi-stage death explosion sequence before Game Over
    if (this.isDying) {
      this.dyingTimer -= dt;
      if (!this.detonated) {
        // Stagger & tumble with rapid chain explosions across the chassis
        this.vy += 120 * dt;
        this.x = clamp(this.x + this.vx * dt, 22, WIDTH - 24);
        this.y = clamp(this.y + this.vy * dt, 34, TRAIN_DECK_Y - 19);
        this.torsoTilt += dt * 2.2;

        this.dyingBlastCd -= dt;
        if (this.dyingBlastCd <= 0) {
          this.dyingBlastCd = 0.14;
          const ox = (Math.random() - 0.5) * 32;
          const oy = (Math.random() - 0.5) * 28;
          this.world.spawnExplosion(this.x + ox, this.y + oy, 14, false);
          this.world.spawnSparks(this.x + ox, this.y + oy, 8, PALETTE.f2);
          this.world.spawnSmoke(this.x, this.y, -45, -28, 6);
        }

        // Final massive core detonation at 0.75s remaining
        if (this.dyingTimer <= 0.75) {
          this.detonated = true;
          this.world.triggerHitstop(3);
          this.world.addShake(14, 0, 0);
          this.world.triggerFlash(0.28, '#ffd480');
          audio.playThermalVent();

          // Multi-layered fireball detonation (no reused Overheat shockwave ring!)
          this.world.spawnExplosion(this.x, this.y, 34, true);
          this.world.spawnExplosion(this.x - 14, this.y - 8, 18, false);
          this.world.spawnExplosion(this.x + 14, this.y + 6, 18, false);

          // Blow the active mech's articulated armor parts apart as spinning sparking debris!
          const parts = this.world.sprites.mechs?.[this.mechId]?.parts || this.world.sprites.playerParts;
          if (parts) {
            this.world.spawnDebrisSprite(parts.torso, this.x, this.y - 6, -35, -145, 0.5);
            this.world.spawnDebrisSprite(parts.gunArm, this.x + 10, this.y, 85, -125, 0.5);
            this.world.spawnDebrisSprite(parts.frontLeg, this.x + 4, this.y + 10, 45, -95, 0.5);
            this.world.spawnDebrisSprite(parts.backLeg, this.x - 6, this.y + 10, -75, -105, 0.5);
          }
        }
      }

      if (this.dyingTimer <= 0) {
        this.world.gameOver = true;
      }
      return;
    }
    if (this.invulnTimer > 0) this.invulnTimer -= dt;
    if (this.hitFlashTimer > 0) this.hitFlashTimer -= dt;
    const cooling = this.primaryCd > 0;
    if (cooling) this.primaryCd -= dt;
    if (this.shoulderCd > 0) this.shoulderCd -= dt;
    if (this.overheatBuffer > 0) this.overheatBuffer -= dt;
    if (this.shoulderBuffer > 0) this.shoulderBuffer -= dt;
    if (this.grazeSpeedTimer > 0) this.grazeSpeedTimer -= dt;
    if (this.grazeFlashTimer > 0) this.grazeFlashTimer -= dt;
    if (this.grazeBurstTimer > 0) {
      this.grazeBurstTimer -= dt;
      if (this.grazeBurstTimer <= 0) this.grazeBurstCount = 0;
    }
    if (this.redZoneCueTimer > 0) this.redZoneCueTimer -= dt;
    if (this.readyCueTimer > 0) this.readyCueTimer -= dt;
    if (this.specialCueTimer > 0) this.specialCueTimer -= dt;
    if (this.muzzleFlash > 0) this.muzzleFlash -= dt;
    if (this.recoil > 0) this.recoil = Math.max(0, this.recoil - dt * 32);
    if (this.shoulderRecoil > 0) this.shoulderRecoil = Math.max(0, this.shoulderRecoil - dt * 24);
    // Spring squash & stretch smoothly back to 1.0
    const sqEase = 1 - Math.exp(-16 * dt);
    this.squashX += (1 - this.squashX) * sqEase;
    this.squashY += (1 - this.squashY) * sqEase;

    // Input direction
    let ix = 0;
    let iy = 0;
    if (input.left) ix -= 1;
    if (input.right) ix += 1;
    if (input.up) iy -= 1;
    if (input.down) iy += 1;
    const mag = Math.hypot(ix, iy);
    if (mag > 0) {
      ix /= mag;
      iy /= mag;
    }

    // Player-triggered OVERHEAT BLAST (Shift or Space) when meter is charged to 100%!
    if ((input.overheatPressed || this.overheatBuffer > 0) && this.isOverheatReady()) {
      this.overheatBuffer = 0;
      this.triggerThermalVent();
    }

    // Movement physics: Keyboard asymmetric Swink envelope OR smooth 1:1 mobile touch-drag!
    let baseSpeed = this.mech.speed;
    if (this.overdriveTimer > 0) baseSpeed *= 1.18;
    if (this.megaBeamTimer > 0) baseSpeed *= 0.55;
    if (this.grazeSpeedTimer > 0) baseSpeed *= 1.28;

    if (input.touchActive && (Math.abs(input.touchDx) > 0.01 || Math.abs(input.touchDy) > 0.01)) {
      const maxStep = baseSpeed * 1.55 * dt;
      const rawDx = input.touchDx;
      const rawDy = input.touchDy;
      const stepDist = Math.hypot(rawDx, rawDy);
      const scale = stepDist > maxStep && stepDist > 0 ? maxStep / stepDist : 1;
      const dx = rawDx * scale;
      const dy = rawDy * scale;
      this.vx = clamp(dx / Math.max(0.008, dt), -baseSpeed * 1.3, baseSpeed * 1.3);
      this.vy = clamp(dy / Math.max(0.008, dt), -baseSpeed * 1.3, baseSpeed * 1.3);
      const maxY = this.world.floorY || TRAIN_DECK_Y - 19;
      this.x = clamp(this.x + dx, 22, WIDTH - 24);
      this.y = clamp(this.y + dy, 46, maxY);
    } else {
      const targetVx = ix * baseSpeed;
      const targetVy = iy * baseSpeed;

      // Fast attack when accelerating, extra-snappy counter-thrust on reversal, weighty glide on release
      const accel = this.mech.accel;
      const rateX = ix === 0 ? 17 : ix * this.vx < 0 ? accel * 1.55 : accel;
      const rateY = iy === 0 ? 17 : iy * this.vy < 0 ? accel * 1.55 : accel;
      this.vx += (targetVx - this.vx) * (1 - Math.exp(-rateX * dt));
      this.vy += (targetVy - this.vy) * (1 - Math.exp(-rateY * dt));
      const maxY = this.world.floorY || TRAIN_DECK_Y - 19;
      this.x = clamp(this.x + this.vx * dt, 22, WIDTH - 24);
      this.y = clamp(this.y + this.vy * dt, 46, maxY);
    }
    if (this.y < TRAIN_DECK_Y - 34) {
      this.hasFlownUp = true;
    }

    // Subtle cyan speed-streak particle while graze micro-boost is active
    if (this.grazeSpeedTimer > 0 && Math.random() < 0.45) {
      this.world.particles.push({
        x: this.x - 10,
        y: this.y + (Math.random() - 0.5) * 18,
        vx: -130,
        vy: 0,
        size: 1.5,
        color: PALETTE.c2,
        life: 0.12,
        maxLife: 0.12,
        additive: true,
        drag: 0.96,
        gravity: 0,
      });
    }

    if (this.heat > 58 && this.lockoutTimer <= 0 && Math.random() < dt * (this.isOverheatReady() ? 12 : 6)) {
      this.world.spawnSmoke(this.x - 12, this.y - 8, -50, -28, 3.5, true);
    }

    // Articulated leg stride vs hover + tactile landing squash & liftoff spark burst
    const onDeck = this.y >= TRAIN_DECK_Y - 22;
    if (onDeck && !this.wasOnDeck) {
      const weight = this.mechId === 'juggernaut' ? 1.5 : this.mechId === 'razorwing' ? 0.7 : 1;
      const impact = weight * clamp(this.vy / this.mech.speed, 0.4, 1);
      this.squashX = 1;
      this.squashY = 1 - 0.16 * impact;
      this.world.addShake(1.4 * impact, 0, 1);
      this.world.spawnSparks(this.x, TRAIN_DECK_Y - 1, Math.round(7 * weight), PALETTE.y2, -65, -28 * weight);
    } else if (!onDeck && this.wasOnDeck) {
      // Hover thruster liftoff stretch & deck sparks
      this.squashX = 0.88;
      this.squashY = 1.14;
      this.world.spawnSparks(this.x - 4, TRAIN_DECK_Y - 1, 6, this.mech.jetColor, -55, -18);
    }
    this.wasOnDeck = onDeck;
    if (onDeck) {
      const stride = this.mechId === 'juggernaut' ? 10 : this.mechId === 'razorwing' ? 15 : 12.5;
      this.legCycle += dt * (stride + (this.vx / 160) * 4.5);
      if (Math.random() < 0.25) {
        this.world.particles.push({
          x: this.x - 4,
          y: TRAIN_DECK_Y - 1,
          vx: -90 - Math.random() * 40,
          vy: -12 - Math.random() * 20,
          size: 1.5,
          color: PALETTE.y2,
          life: 0.14,
          maxLife: 0.14,
          additive: true,
          drag: 0.95,
          gravity: 80,
        });
      }
    }

    // Smooth torso tilt
    const targetTilt = clamp(this.vx * 0.0012 + this.vy * 0.0005, -0.22, 0.24);
    this.torsoTilt += (targetTilt - this.torsoTilt) * (1 - Math.exp(-16 * dt));

    // Heat cooling, Special Overheat states & Thermal Vent lockout drain
    // IMPORTANT: Once heat reaches 100%, it STAYS CHARGED until the player triggers their Overheat Special!
    if (this.overdriveTimer > 0) {
      // VX-09 RAZORWING: Hyper Overdrive active — drain heat smoothly with cyan afterimages!
      this.overdriveTimer -= dt;
      this.heat = Math.max(0, (this.overdriveTimer / this.overdriveDuration) * 100);
      this.afterimageCd -= dt;
      if (this.afterimageCd <= 0) {
        this.afterimageCd = 0.045;
        this.world.afterimages.push({
          x: this.x,
          y: this.y,
          mechId: this.mechId,
          color: PALETTE.c2,
          life: 0.2,
          maxLife: 0.2,
        });
      }
      if (this.overdriveTimer <= 0) {
        this.overdriveTimer = 0;
        this.heat = 0;
      }
    } else if (this.megaBeamTimer > 0) {
      // HV-88 JUGGERNAUT: Solar Obliterator Mega-Beam active — continuous lane vaporizer!
      this.megaBeamTimer -= dt;
      this.heat = Math.max(0, (this.megaBeamTimer / this.megaBeamDuration) * 100);
      this.world.addShake(1.8, -1, (Math.random() - 0.5) * 0.6);

      const { x: beamX, y: beamY } = this.gunPosition();
      const beamHalfH = 20;

      // Vaporize every enemy bullet in the beam corridor for bonus score!
      for (let i = this.world.enemyBullets.length - 1; i >= 0; i--) {
        const eb = this.world.enemyBullets[i];
        if (eb.x >= beamX - 8 && Math.abs(eb.y - beamY) <= beamHalfH + eb.radius) {
          this.world.eraseBullet(i, 'brass');
        }
      }

      // Deal rapid continuous heavy damage to all enemies in the beam!
      this.megaBeamTickCd -= dt;
      if (this.megaBeamTickCd <= 0) {
        this.megaBeamTickCd += 0.08;
        const tickDmg = 14 * (1 + (this.weaponLevel - 1) * 0.14);
        for (const e of this.world.enemies) {
          if (e.dead) continue;
          for (let sx = beamX; sx <= WIDTH; sx += 16) {
            if (e.hitTest && e.hitTest(sx, beamY, beamHalfH)) {
              e.takeDamage(tickDmg, this.world, true, sx, beamY);
              this.world.impact(sx, beamY, 17, 'brass', this.megaBeamTimer * 9);
              this.world.spawnSparks(sx, beamY + (Math.random() - 0.5) * 18, 4, PALETTE.f2);
              break;
            }
          }
        }
      }

      if (this.megaBeamTimer <= 0) {
        this.megaBeamTimer = 0;
        this.lockoutTimer = 0.56;
      }
    } else if (this.lockoutTimer > 0) {
      this.lockoutTimer -= dt;
      // The beam consumed its charge already. Only the nova vents from 100%.
      this.heat = this.mech.specialId === 'megaBeam' ? 0 : Math.max(0, (this.lockoutTimer / this.lockoutDuration) * 100);
      if (Math.random() < 0.7) {
        this.world.spawnSmoke(this.x - 4, this.y - 6, -45, -35, 5.2, true);
      }
      if (this.lockoutTimer <= 0) {
        this.lockoutTimer = 0;
        this.heat = 0;
      }
    } else if (this.heat < 100) {
      if (this.coolDelayTimer > 0) {
        this.coolDelayTimer -= dt;
      } else if (this.heat > 0) {
        const passiveRate = this.mechId === 'juggernaut' ? 12 : 18;
        this.heat = Math.max(0, this.heat - passiveRate * dt);
      }
    }

    // Weapons (disabled during Thermal Vent lockout or Solar Obliterator beam)
    if (this.lockoutTimer <= 0 && this.megaBeamTimer <= 0) {
      if (input.fire && this.primaryCd <= 0) {
        // Carry the fraction of the frame left after a cooldown expires. A
        // sustained burst now fires the same number of rounds at 30 and 120 Hz.
        const remainder = cooling ? this.primaryCd : 0;
        this.firePrimary();
        this.primaryCd += remainder;
      }
      if ((input.shoulder || this.shoulderBuffer > 0) && this.shoulderCd <= 0) {
        this.shoulderBuffer = 0;
        this.fireShoulder();
      }
    }
  }

  // Simulation and drawing share the articulated torso pose, including recoil.
  rigPose() {
    const t = this.world.stageTime;
    const razor = this.mechId === 'razorwing';
    const siege = this.mechId === 'juggernaut';
    const deck = !this.world.isSkyStage && this.y >= TRAIN_DECK_Y - 22;
    const stride = deck ? -Math.abs(Math.sin(this.legCycle)) * 2.5 : Math.sin(t * 8) * 1.5;
    const breath = Math.sin(t * (razor ? 10 : siege ? 6 : 7)) * 0.9;
    const tilt = this.torsoTilt * (razor ? 1.15 : siege ? 0.55 : 1);
    return {
      y: Math.round(Math.round(this.y) + stride),
      breath: Math.round(breath),
      tilt,
      kick: -this.recoil * 1.1,
      rise: -this.recoil * (siege ? 0.25 : 0.14),
    };
  }

  torsoPoint(x, y, pose = this.rigPose()) {
    const c = Math.cos(pose.tilt);
    const s = Math.sin(pose.tilt);
    return {
      x: Math.round(this.x) + (c * x - s * y) * Math.min(1, this.squashX),
      y: pose.y + (pose.breath + s * x + c * y) * Math.min(1, this.squashY),
    };
  }

  gunPosition() {
    const pose = this.rigPose();
    const razor = this.mechId === 'razorwing';
    const siege = this.mechId === 'juggernaut';
    return this.torsoPoint((razor ? 18 : siege ? 26 : 22) + pose.kick, (razor ? -2 : siege ? 3 : 0) + pose.rise, pose);
  }

  mortarPose() {
    const pitch = -0.62 * Math.min(1, this.shoulderRecoil / 3.2);
    const length = 27 - this.shoulderRecoil * 0.6;
    return { pitch, x: -8 + length * Math.cos(pitch), y: -20 + length * Math.sin(pitch) };
  }

  firePrimary() {
    const red = this.isRedZone();
    const od = this.overdriveTimer > 0;
    const rateMult = this.mech.rateMult * (od ? 1.55 : red ? 1.35 : 1.0);
    const dmgMult = this.mech.attackMult * (od ? 1.35 : red ? 1.25 : 1.0) * (1 + (this.weaponLevel - 1) * 0.14);
    const { x: mx, y: my } = this.gunPosition();
    const lv = this.weaponLevel;

    if (this.loadout.mainGun === 'gatling') {
      this.primaryCd = 0.082 / rateMult;
      this.recoil = 3.2;
      this.muzzleFlash = 0.045;
      const offsets = lv === 1 ? [[0, 0]] : lv === 2 ? [[-4, -0.02], [4, 0.02]] : [[-5, -0.07], [0, 0], [5, 0.07]];
      for (const [oy, ang] of offsets) {
        const spread = ang + (Math.random() - 0.5) * 0.05;
        this.world.playerBullets.push({
          x: mx,
          y: my,
          lane: oy,
          vx: Math.cos(spread) * 515,
          vy: Math.sin(spread) * 515,
          damage: (lv === 1 ? 9 : lv === 2 ? 7.5 : 6.8) * dmgMult,
          heatOnHit: lv === 1 ? 2.3 : lv === 2 ? 1.65 : 1.25,
          radius: 3,
          kind: 'gatling',
          hot: red,
          color: PALETTE.y3,
          age: 0,
          maxAge: 1.2,
        });
      }
      const breech = this.torsoPoint(7, -1);
      this.world.spawnCasing(breech.x, breech.y);
      // Vlambeer micro-screenshake on rapid primary fire!
      this.world.addShake(1.05, -1, (Math.random() - 0.5) * 0.4);
      audio.playGatling(red);
    } else if (this.loadout.mainGun === 'scattergun') {
      this.primaryCd = 0.32 / rateMult;
      this.recoil = 6.0;
      this.muzzleFlash = 0.075;
      const angles =
        lv === 1
          ? [-0.24, -0.12, 0, 0.12, 0.24]
          : lv === 2
            ? [-0.3, -0.2, -0.1, 0, 0.1, 0.2, 0.3]
            : [-0.34, -0.25, -0.17, -0.08, 0, 0.08, 0.17, 0.25, 0.34];
      for (const a of angles) {
        const spd = 415 + Math.random() * 45;
        this.world.playerBullets.push({
          x: mx,
          y: my,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          damage: 9.5 * dmgMult,
          heatOnHit: lv === 1 ? 2.8 : lv === 2 ? 2.3 : 1.9,
          radius: 3.5,
          kind: 'scatter',
          hot: red,
          color: PALETTE.f2,
          heavy: false,
          age: 0,
          maxAge: 0.64,
        });
      }
      const breech = this.torsoPoint(9, 3);
      this.world.spawnCasing(breech.x, breech.y);
      this.world.spawnCasing(breech.x, breech.y);
      // Physical Newtonian shotgun recoil kickback!
      this.vx -= 44;
      this.squashX = 0.92;
      this.squashY = 1.07;
      this.world.addShake(2.9, -1, 0);
      audio.playScattergun(red);
    } else if (this.loadout.mainGun === 'plasma') {
      this.primaryCd = 0.27 / rateMult;
      this.recoil = 5.0;
      this.muzzleFlash = 0.07;
      const lanes =
        od
          ? [[-9, -0.08], [-3, -0.02], [3, 0.02], [9, 0.08]]
          : lv === 1
            ? [[0, 0]]
            : lv === 2
              ? [[-5, 0], [5, 0]]
              : [[-7, -0.06], [0, 0], [7, 0.06]];
      for (const [oy, ang] of lanes) {
        this.world.playerBullets.push({
          x: mx,
          y: my,
          lane: oy,
          vx: Math.cos(ang) * 465,
          vy: Math.sin(ang) * 465,
          damage: (lv === 1 ? 28 : lv === 2 ? 21 : 18) * dmgMult,
          heatOnHit: lv === 1 ? 8.0 : lv === 2 ? 5.5 : 4.2,
          radius: 5.5,
          kind: 'plasma',
          hot: red,
          pierce: true,
          heavy: true,
          color: PALETTE.c2,
          age: 0,
          maxAge: 1.4,
        });
      }
      this.world.addShake(2.4, -1, 0);
      audio.playPlasma(red);
    }
  }

  fireShoulder() {
    const red = this.isRedZone();
    const od = this.overdriveTimer > 0;
    const dmgMult = this.mech.attackMult * (od ? 1.35 : red ? 1.25 : 1.0);
    this.shoulderCd = od ? this.shoulderMaxCd * 0.6 : this.shoulderMaxCd;
    this.shoulderRecoil = 5.5;

    if (this.loadout.shoulder === 'missiles') {
      // The four ports form one vertical bank. Each booster clears its tube
      // horizontally before the guidance system steers into the target.
      const pose = this.rigPose();
      const podX = 8 - this.shoulderRecoil;
      const podY = -23;
      for (let idx = 0; idx < 4; idx++) {
        const a = pose.tilt;
        const { x: tx, y: ty } = this.torsoPoint(podX, podY + (idx - 1.5) * 2.55, pose);
        this.world.playerBullets.push({
          x: tx,
          y: ty,
          vx: Math.cos(a) * (105 + idx * 14),
          vy: Math.sin(a) * (105 + idx * 14),
          damage: 26 * dmgMult,
          heatOnHit: 7.5,
          radius: 4.5,
          kind: 'missile',
          homing: true,
          railClear: 0.11 + idx * 0.025,
          heavy: true,
          color: PALETTE.f1,
          age: 0,
          maxAge: 3.0,
        });
      }
      const port = this.torsoPoint(podX, podY, pose);
      this.world.spawnSmoke(port.x - 4, port.y + 2, -38, 12, 4.4, true);
      this.world.spawnSparks(port.x, port.y, 5, PALETTE.f1, -40, 14);
      audio.playMissileLaunch();
      this.world.addShake(3.0, -1, 0);
    } else if (this.loadout.shoulder === 'railgun') {
      // Instant piercing high-energy railgun beam across screen
      const { x: beamX, y: beamY } = this.torsoPoint(15, -9);
      this.world.railBeams.push({
        x: beamX,
        y: beamY,
        life: 0.22,
        maxLife: 0.22,
      });

      let hitHeavy = false;
      let pierceHits = 0;
      for (const e of this.world.enemies) {
        if (e.dead) continue;
        // Sample along horizontal rail line
        for (let sx = beamX; sx <= WIDTH; sx += 12) {
          if (e.hitTest && e.hitTest(sx, beamY, 9)) {
            e.takeDamage(95 * dmgMult, this.world, true, sx, beamY);
            const railFirst = this.mechId === 'juggernaut' ? 28 : 20;
            const railExtra = this.mechId === 'juggernaut' ? 11 : 9;
            this.addHeat(pierceHits === 0 ? railFirst : railExtra);
            pierceHits++;
            this.world.impact(sx, beamY, 16, 'ice');
            this.world.spawnSparks(sx, beamY, 8, PALETTE.c2, 75);
            hitHeavy = true;
            break;
          }
        }
      }
      if (hitHeavy) this.world.triggerHitstop(3);
      // Heavy electromagnetic railgun recoil impulse!
      this.vx -= 68;
      this.squashX = 0.88;
      this.squashY = 1.12;
      audio.playRailgun();
      this.world.addShake(6.5, -1, 0);
    } else if (this.loadout.shoulder === 'grenade') {
      // HV-88 JUGGERNAUT: SIEGE MORTAR — lobs 2 heavy arcing incendiary grenades (mid + far arc)!
      const arcs = [
        { vx: 215, vy: -165 },
        { vx: 305, vy: -215 },
      ];
      const barrel = this.mortarPose();
      const muzzle = this.torsoPoint(barrel.x, barrel.y);
      for (const arc of arcs) {
        this.world.playerBullets.push({
          x: muzzle.x,
          y: muzzle.y,
          vx: arc.vx + (Math.random() - 0.5) * 14,
          vy: arc.vy,
          gravity: 390,
          damage: 46 * dmgMult,
          heatOnHit: 16,
          aoeRadius: 52,
          radius: 7,
          kind: 'grenade',
          heavy: true,
          color: PALETTE.f2,
          age: 0,
          maxAge: 2.8,
        });
      }
      this.vx -= 34;
      this.squashX = 0.9;
      this.squashY = 1.1;
      this.world.spawnSparks(muzzle.x, muzzle.y, 8, PALETTE.y3, 55, -75);
      audio.playGrenadeLaunch();
      this.world.addShake(3.6, -1, 0.25);
    }
  }

  render(ctx) {
    const sprites = this.world.sprites;
    const px = Math.round(this.x);
    const py = Math.round(this.y);

    // A translucent pulse leaves the torso visible throughout damage recovery.
    const phasing = this.hitFlashTimer <= 0 && this.invulnTimer > 0 && Math.floor(this.invulnTimer * 15) % 2 === 0;

    const onDeck = !this.world.isSkyStage && this.y >= TRAIN_DECK_Y - 22;
    const pose = this.rigPose();

    const deckDist = Math.max(0, TRAIN_DECK_Y - (this.y + 19));
    if (!this.world.isSkyStage && deckDist < 55) {
      glow(ctx, 'shade', px, TRAIN_DECK_Y, 24, 3.4, 0.56 * (1 - deckDist / 55));
    }

    // Separate the silhouette from bright skies. The backlight changes with reactor state.
    const tone = this.mechId === 'razorwing' ? 'ice' : 'brass';
    const ready = this.isOverheatReady();
    const intensity = ready ? 0.66 + 0.14 * Math.sin(this.world.stageTime * 10) : this.isRedZone() ? 0.54 : 0.24;
    glow(ctx, 'shade', px, py, 31, 30, 0.12);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    glow(ctx, tone, px, py - 2, 33, 32, intensity);
    if (ready) glow(ctx, tone, px - 4, py - 6, 36, 3.2, 0.56);
    ctx.restore();

    // 2. Player Mech Rig (hand-drawn pixel-art thruster plume anchored directly inside each mech's nozzle!)
    const nowT = this.world.stageTime;
    const flicker = Math.floor(nowT * 32) % 2 === 0 ? 1.0 : 0.78;
    const boost = this.overdriveTimer > 0 || this.grazeSpeedTimer > 0;
    const thrustScale = (boost ? 1 : onDeck ? 0.63 : 0.9 + this.vx * 0.00075) * flicker;
    const flipFlameY = Math.floor(nowT * 24) % 2 === 0 ? 1 : -1;
    const thrusterSpr =
      this.mechId === 'razorwing' ? sprites.fxThrusterCyan : sprites.fxThrusterOrange;

    const drawAttachedThruster = (nozzleX, nozzleY) => {
      if (!thrusterSpr) return;
      const tw = Math.floor(thrusterSpr.width * 0.5 * Math.min(1, thrustScale));
      const th = Math.floor(thrusterSpr.height * 0.5 * Math.min(1, 0.75 + thrustScale * 0.25));
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.translate(nozzleX + 3, nozzleY);
      ctx.rotate(clamp(this.vy / this.mech.speed, -1, 1) * 0.26);
      const tone = this.grazeSpeedTimer > 0 ? 'mint' : this.mechId === 'razorwing' ? 'ice' : 'brass';
      glow(ctx, tone, -tw * 0.33, 0, tw * 0.96, 10, boost ? 0.78 : 0.48);
      if (boost || this.isOverheatReady()) {
        glow(ctx, tone, -tw, 0, 37, 2.25, 0.78);
        glow(ctx, tone, -tw * 0.8, 3, 27, 1.2, 0.62);
        glow(ctx, tone, -tw * 0.94, -3, 32, 1.2, 0.62);
      }
      ctx.scale(1, flipFlameY);
      ctx.drawImage(thrusterSpr, -tw, Math.round(-th / 2), tw, th);
      ctx.restore();
    };

    const drawMuzzleFlash = (fx, fy, isCyan, scale = 1.0) => {
      const spr = isCyan ? sprites.fxThrusterCyan : sprites.fxMuzzleFlash;
      if (!spr) return;
      const mwF = Math.floor(spr.width * 0.5 * scale);
      const mhF = Math.floor(spr.height * 0.5 * scale);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.translate(fx, fy);

      // Soft radial optical bleed spilling back over the gun barrel & forward into the shot origin
      const bleedR = Math.round(16 * scale);
      const bleed = ctx.createRadialGradient(2, 0, 1, 2, 0, bleedR);
      if (isCyan) {
        bleed.addColorStop(0, 'rgba(220, 255, 255, 0.85)');
        bleed.addColorStop(0.4, 'rgba(0, 229, 255, 0.45)');
        bleed.addColorStop(1, 'rgba(0, 229, 255, 0)');
      } else {
        bleed.addColorStop(0, 'rgba(255, 250, 215, 0.88)');
        bleed.addColorStop(0.4, 'rgba(255, 145, 35, 0.45)');
        bleed.addColorStop(1, 'rgba(255, 90, 15, 0)');
      }
      ctx.fillStyle = bleed;
      ctx.beginPath();
      ctx.arc(2, 0, bleedR, 0, Math.PI * 2);
      ctx.fill();

      ctx.scale(isCyan ? -1 : 1, Math.floor(nowT * 40) % 2 === 0 ? 1 : -1);
      ctx.drawImage(spr, isCyan ? -mwF + 4 : -4, Math.round(-mhF / 2), mwF, mhF);
      ctx.restore();
    };

    const customMechSpr = this.mechId !== 'vanguard' ? sprites.mechs?.[this.mechId] : null;
    const parts = sprites.playerParts;
    const mw = customMechSpr?.body
      ? customMechSpr.body.width * 0.5
      : sprites.playerMech
        ? sprites.playerMech.width * 0.5
        : 48;
    const mh = customMechSpr?.body
      ? customMechSpr.body.height * 0.5
      : sprites.playerMech
        ? sprites.playerMech.height * 0.5
        : 44;

    ctx.save();
    if (phasing) ctx.globalAlpha = 0.8;
    ctx.translate(px, pose.y);
    ctx.scale(Math.min(1, this.squashX), Math.min(1, this.squashY));

    if (customMechSpr && customMechSpr.parts) {
      const mParts = customMechSpr.parts;
      const mWhite = customMechSpr.whiteParts;
      const whiteFlash = this.hitFlashTimer > 0 && mWhite;
      const isRazor = this.mechId === 'razorwing';

      const drawPart = (normalSpr, whiteSpr, dx, dy, dw, dh) => {
        drawArmor(ctx, normalSpr, dx, dy, dw, dh, isRazor);
        if (whiteFlash && whiteSpr) {
          ctx.save();
          ctx.globalAlpha = 0.62;
          ctx.drawImage(whiteSpr, dx, dy, dw, dh);
          ctx.restore();
        }
      };

      // --- Articulated Legs (full scissor stride on train roof vs swept-back hover tuck!) ---
      const legSin = Math.sin(this.legCycle);
      const legCos = Math.cos(this.legCycle);
      const strideAmp = isRazor ? 5.2 : 3.6;
      const rotAmp = isRazor ? 0.28 : 0.18;
      const backLegX = onDeck ? legSin * strideAmp : isRazor ? -4.5 : -2.5;
      const backLegY = onDeck ? Math.min(0, legCos * 2.8) : -1.0;
      const backRot = onDeck ? legSin * rotAmp : isRazor ? 0.34 : 0.18;

      const frontLegX = onDeck ? -legSin * strideAmp : isRazor ? -2.0 : -1.0;
      const frontLegY = onDeck ? Math.min(0, -legCos * 2.8) : 0.5;
      const frontRot = onDeck ? -legSin * rotAmp : isRazor ? 0.26 : 0.14;

      const blW = mParts.backLeg.width * 0.5;
      const blH = mParts.backLeg.height * 0.5;
      const flW = mParts.frontLeg.width * 0.5;
      const flH = mParts.frontLeg.height * 0.5;

      // Back leg
      ctx.save();
      ctx.translate((isRazor ? mw * 0.08 : -mw * 0.24) + backLegX, (isRazor ? mh * 0.06 : mh * 0.14) + backLegY);
      ctx.rotate(backRot);
      drawPart(mParts.backLeg, mWhite?.backLeg, -blW * 0.5, 0, blW, blH);
      ctx.restore();

      // Front leg
      ctx.save();
      ctx.translate((isRazor ? -mw * 0.14 : mw * 0.14) + frontLegX, (isRazor ? mh * 0.06 : mh * 0.14) + frontLegY);
      ctx.rotate(frontRot);
      drawPart(mParts.frontLeg, mWhite?.frontLeg, -flW * 0.5, 0, flW, flH);
      ctx.restore();

      // --- Tilting Upper Torso + Attached Rear Thruster + Recoiling Weapon Arm ---
      ctx.save();
      ctx.translate(0, pose.breath);
      ctx.rotate(pose.tilt);

      // Anchor thruster flame directly inside rear vernier nozzle (behind torso so it never detaches!)
      drawAttachedThruster(isRazor ? -15 : -20, isRazor ? -11 : -7);

      const tW = mParts.torso.width * 0.5;
      const tH = mParts.torso.height * 0.5;
      const tX = Math.round(-mw / 2);
      const tY = Math.round(-mh / 2);
      // Elevate the actual siege barrel around its trunnion during mortar fire.
      const elevated = !isRazor && this.shoulderRecoil > 0;
      if (elevated) {
        const barrel = this.mortarPose();
        // Include the two-pixel padding when slicing the articulated plate.
        const tube = armorPlate(whiteFlash ? mWhite.torso : mParts.torso);
        ctx.save();
        ctx.translate(-8, -20);
        ctx.rotate(barrel.pitch);
        ctx.translate(8 - this.shoulderRecoil * 0.6, 20);
        ctx.drawImage(tube, 40, 0, tube.width - 40, 20, tX + 19, tY - 1, tW - 18, 10);
        if (this.shoulderRecoil > 3.6) drawMuzzleFlash(19, -20, false, 0.8);
        ctx.restore();
        ctx.drawImage(tube, 0, 0, 40, 20, tX - 1, tY - 1, 20, 10);
        ctx.drawImage(tube, 0, 20, tube.width, tube.height - 20, tX - 1, tY + 9, tW + 2, tH - 8);
      } else {
        drawPart(mParts.torso, mWhite?.torso, tX, tY, tW, tH);
      }

      // Independent recoiling weapon arm
      const gunRecoilX = pose.kick;
      const gunJitterY = pose.rise;
      const gW = mParts.gunArm.width * 0.5;
      const gH = mParts.gunArm.height * 0.5;
      const gX = Math.round(-mw / 2 + mw * (isRazor ? 0.44 : 0.62) + gunRecoilX);
      const gY = Math.round(-mh / 2 + mh * (isRazor ? 0.38 : 0.46) + gunJitterY);
      drawPart(mParts.gunArm, mWhite?.gunArm, gX, gY, gW, gH);

      // Red Zone / Overdrive glow pass
      if (!whiteFlash && (this.isRedZone() || this.overdriveTimer > 0)) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = (this.overdriveTimer > 0 ? 0.42 : 0.28) + 0.11 * Math.sin(nowT * 14);
        if (!elevated) ctx.drawImage(mParts.torso, tX, tY, tW, tH);
        ctx.drawImage(mParts.gunArm, gX, gY, gW, gH);
        ctx.restore();
      }

      // Hand-drawn Metal Slug pixel-art muzzle flash at barrel tip
      if (this.muzzleFlash > 0) {
        const fx = Math.round((isRazor ? 18 : 26) + gunRecoilX);
        const fy = Math.round((isRazor ? -2 : 3) + gunJitterY);
        drawMuzzleFlash(fx, fy, isRazor, isRazor ? 0.6 : 1);
      }

      ctx.restore();
    } else if (parts) {
      drawAttachedThruster(-16, -4);
      const whiteFlash = this.hitFlashTimer > 0 && sprites.playerWhite;
      const white = sprites.playerWhite;

      // --- Articulated Legs (scissor stride on train roof vs swept-back hover tuck!) ---
      const legSin = Math.sin(this.legCycle);
      const legCos = Math.cos(this.legCycle);
      const backLegX = onDeck ? legSin * 4.5 : -3.5;
      const backLegY = onDeck ? Math.min(0, legCos * 3.0) : -1.0;
      const backRot = onDeck ? legSin * 0.24 : 0.28;

      const frontLegX = onDeck ? -legSin * 4.5 : -1.5;
      const frontLegY = onDeck ? Math.min(0, -legCos * 3.0) : 0.5;
      const frontRot = onDeck ? -legSin * 0.24 : 0.22;

      const drawWithWhiteFlash = (normalSpr, whiteSpr, dx, dy, dw, dh) => {
        drawArmor(ctx, normalSpr, dx, dy, dw, dh);
        if (whiteFlash && whiteSpr) {
          ctx.save();
          ctx.globalAlpha = 0.62;
          ctx.drawImage(whiteSpr, dx, dy, dw, dh);
          ctx.restore();
        }
      };

      // Back leg
      ctx.save();
      ctx.translate(-mw * 0.24 + backLegX, mh * 0.08 + backLegY);
      ctx.rotate(backRot);
      drawWithWhiteFlash(parts.backLeg, white?.backLeg, -parts.backLeg.width * 0.25, 0, parts.backLeg.width * 0.5, parts.backLeg.height * 0.5);
      ctx.restore();

      // Front leg
      ctx.save();
      ctx.translate(mw * 0.08 + frontLegX, mh * 0.08 + frontLegY);
      ctx.rotate(frontRot);
      drawWithWhiteFlash(parts.frontLeg, white?.frontLeg, -parts.frontLeg.width * 0.25, 0, parts.frontLeg.width * 0.5, parts.frontLeg.height * 0.5);
      ctx.restore();

      // --- Tilting Upper Torso + Shoulder Rig ---
      ctx.save();
      ctx.translate(0, pose.breath);
      ctx.rotate(pose.tilt);

      // Recoiling Metal Slug Shoulder Missile Pod
      const shoulderSpr = sprites.shoulderMissiles;
      const shoulderWhite = white?.shoulderMissiles;
      if (shoulderSpr) {
        const sw = shoulderSpr.width * 0.5;
        const sh = shoulderSpr.height * 0.5;
        drawWithWhiteFlash(shoulderSpr, shoulderWhite, Math.round(-14 - this.shoulderRecoil), -29, sw, sh);
      }

      // Upper Torso Chassis
      const tw = parts.torso.width * 0.5;
      const th = parts.torso.height * 0.5;
      drawWithWhiteFlash(parts.torso, white?.torso, Math.round(-mw / 2), Math.round(-mh / 2), tw, th);

      // Crisp pixel-art cyan cockpit visor glint (no smooth circle!)
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(0, 245, 255, ${0.35 + 0.22 * Math.sin(nowT * 10)})`;
      ctx.fillRect(1, -9, 5, 3);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(2, -8, 3, 1);
      ctx.restore();

      // --- Independent Recoiling Vulcan Weapon Arm ---
      const gunRecoilX = pose.kick;
      const gunJitterY = pose.rise;
      const activeGunSpr = parts.gunArm;
      const activeGunWhite = white?.gunArm;
      const gw = activeGunSpr.width * 0.5;
      const gh = activeGunSpr.height * 0.5;
      const gx = Math.round(-mw / 2 + mw * 0.54 + gunRecoilX);
      const gy = Math.round(-mh / 2 + mh * 0.36 + gunJitterY);
      drawWithWhiteFlash(activeGunSpr, activeGunWhite, gx, gy, gw, gh);

      // Isolate the hot armor pass so the muzzle flash has its own opacity.
      if (!whiteFlash && this.isRedZone()) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.28 + 0.11 * Math.sin(nowT * 14);
        ctx.drawImage(parts.torso, Math.round(-mw / 2), Math.round(-mh / 2), tw, th);
        ctx.drawImage(activeGunSpr, gx, gy, gw, gh);
        ctx.restore();
      }

      // Hand-drawn Metal Slug pixel-art muzzle flash at barrel tip
      if (this.muzzleFlash > 0) {
        const fx = Math.round(22 + gunRecoilX);
        const fy = Math.round(gunJitterY);
        drawMuzzleFlash(fx, fy, false, 0.78);
      }

      ctx.restore();
    } else if (sprites.playerMech) {
      ctx.drawImage(sprites.playerMech, Math.round(-mw / 2), Math.round(-mh / 2), mw, mh);
    }

    ctx.restore();

    // 4. HV-88 JUGGERNAUT Special Overheat: Hand-Drawn 2x HD SOLAR OBLITERATOR MEGA-BEAM!
    if (this.megaBeamTimer > 0) {
      const ratio = clamp(this.megaBeamTimer / this.megaBeamDuration, 0, 1);
      const scaleY = Math.min(1, ratio * 4.0) * (0.93 + 0.07 * Math.sin(nowT * 55));
      const { x: beamX, y: beamY } = this.gunPosition();
      const beamSpr = sprites.fxSolarBeam;

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      if (beamSpr) {
        const bw = beamSpr.width * 0.5;
        const bh = Math.max(10, Math.round(beamSpr.height * 0.5 * scaleY));
        const flipY = Math.floor(nowT * 26) % 2 === 0 ? 1 : -1;
        ctx.save();
        ctx.translate(beamX, beamY);
        ctx.scale(1, flipY);
        ctx.drawImage(beamSpr, 0, Math.round(-bh / 2), bw, bh);
        // Second crisp hot-core pass for intense white-gold radiance
        ctx.globalAlpha = 0.45 + 0.2 * Math.sin(nowT * 42);
        ctx.drawImage(beamSpr, 0, Math.round(-bh * 0.36), bw, Math.round(bh * 0.72));
        ctx.restore();
      }
      // Warm optical muzzle bloom bridging the Juggernaut reactor cannon seamlessly into the beam!
      const beamBloomR = Math.round(38 * scaleY);
      const beamBloom = ctx.createRadialGradient(beamX - 2, beamY, 3, beamX - 2, beamY, beamBloomR);
      beamBloom.addColorStop(0, 'rgba(255, 255, 240, 0.95)');
      beamBloom.addColorStop(0.35, 'rgba(255, 210, 90, 0.65)');
      beamBloom.addColorStop(0.7, 'rgba(255, 110, 25, 0.28)');
      beamBloom.addColorStop(1, 'rgba(255, 90, 15, 0)');
      ctx.fillStyle = beamBloom;
      ctx.beginPath();
      ctx.arc(beamX - 2, beamY, beamBloomR, 0, Math.PI * 2);
      ctx.fill();

      // Hand-drawn explosion sprite muzzle flare at reactor cannon origin!
      const flareSpr = sprites.explosionNova || sprites.explosionFireball;
      if (flareSpr) {
        const fSz = Math.min(flareSpr.width / 2, flareSpr.height / 2, Math.round(56 * scaleY));
        ctx.drawImage(flareSpr, Math.round(beamX - fSz * 0.42), Math.round(beamY - fSz * 0.5), fSz, fSz);
      }
      ctx.restore();
    }
  }
}
