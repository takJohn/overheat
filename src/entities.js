import { PALETTE } from './sprites.js';
import { audio } from './audio.js';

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
    specialDesc: 'PULSE CLEAR + 4.5s ZERO-LOCKOUT TRIPLE-STREAM OVERDRIVE',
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
    this.hitMarks = [];
    this.railBeams = [];
    this.pickups = [];
    this.explosionSprites = [];
    this.hitSplashes = [];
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
    this.hitstop = Math.max(this.hitstop, (frames * 1.15) / 60);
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

  cancelEnemyBullets(bonusPerBullet = 50) {
    // Classic CAVE / Treasure bullet-cancel: converts all active enemy bullets into score sparks!
    let count = 0;
    for (let i = this.enemyBullets.length - 1; i >= 0; i--) {
      const b = this.enemyBullets[i];
      this.score += bonusPerBullet * this.chain;
      if (count < 24) {
        this.spawnSparks(b.x, b.y, 1, PALETTE.c2);
      }
      count++;
    }
    this.enemyBullets.length = 0;
    if (count > 0) {
      this.addFloatingText(WIDTH / 2, 74, `BULLET CANCEL x${count}!`, PALETTE.c2, 1.15);
    }
  }

  addFloatingText(x, y, text, color = '#ffffff', life = 0.9) {
    this.floatingTexts.push({
      x,
      y,
      vy: -26,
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

    // Hitstop freezes combat simulation for crisp impact weight
    if (this.hitstop > 0) {
      this.hitstop -= dt;
      // Keep weapon cooldowns ticking during hitstop so taking a hit never causes a dropped-fire pause
      if (this.player && !this.player.isDying) {
        if (this.player.primaryCd > 0) this.player.primaryCd = Math.max(0, this.player.primaryCd - dt);
        if (this.player.shoulderCd > 0) this.player.shoulderCd = Math.max(0, this.player.shoulderCd - dt);
      }
      this.shakePhase += dt * 75;
      this.shakeMag = Math.max(0, this.shakeMag - dt * 16);
      return;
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
            const pts = 50 * this.chain;
            this.score += pts;
            this.spawnSparks(b.x, b.y, 3, PALETTE.c2);
            this.enemyBullets.splice(j, 1);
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

      b.x += b.vx * dt;
      b.y += b.vy * dt;

      // Helper for arcing Siege Grenade AoE bullet-erasing detonation!
      const detonateGrenade = (gx, gy) => {
        const blastR = b.aoeRadius || 62;
        this.spawnExplosion(gx, gy, 18, true);
        // Erase all enemy bullets within blast radius for bonus score!
        for (let j = this.enemyBullets.length - 1; j >= 0; j--) {
          const eb = this.enemyBullets[j];
          if (distSq(gx, gy, eb.x, eb.y) <= blastR * blastR) {
            this.enemyBullets.splice(j, 1);
            this.bulletsErased++;
            this.score += 50 * this.chain;
            this.spawnSparks(eb.x, eb.y, 3, PALETTE.y3);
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

      // Check collision with enemies
      let consumed = false;
      for (const e of this.enemies) {
        if (e.dead) continue;
        if (b.pierce && b.hitSet && b.hitSet.has(e)) continue;
        if (e.hitTest && e.hitTest(b.x, b.y, b.radius)) {
          if (b.kind === 'grenade') {
            detonateGrenade(b.x, b.y);
            consumed = true;
            break;
          }
          e.takeDamage(b.damage, this, b.heavy, b.x, b.y);
          if (b.heatOnHit) {
            this.player.addHeat(b.heatOnHit);
          }
          // Crisp 2-frame Vlambeer armor impact splash right at the hit point!
          this.hitSplashes.push({
            x: b.x,
            y: b.y,
            size: b.heavy ? 9 : 6,
            color: b.color || PALETTE.y3,
            life: 0.055,
            maxLife: 0.055,
          });
          this.spawnSparks(b.x, b.y, b.heavy ? 7 : 4, b.color);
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
        const br = b.radius * 0.72; // Crisp inner bullet core
        const isHit = dx <= hurtHalfW + br && dy <= hurtHalfH + br;
        const isGraze = dx <= hurtHalfW + grazePad + b.radius && dy <= hurtHalfH + grazePad + b.radius;

        if (isHit) {
          if (p.invulnTimer <= 0) {
            p.takeHit(b.x, b.y, 'bullet');
            this.enemyBullets.splice(i, 1);
            continue;
          }
        } else if (!b.grazed && isGraze) {
          b.grazed = true;
          p.onGraze(b.x, b.y);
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

    // 5. Railgun Beams (with optical muzzle bloom + tapered origin so the laser bleeds cleanly out of the barrel!)
    for (const rb of this.railBeams) {
      const t = rb.life / rb.maxLife;
      const rx = Math.round(rb.x);
      const ry = Math.round(rb.y);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      // Soft additive electric blue-cyan muzzle light bleed back over the gun barrel
      const bloomR = 14 + 14 * t;
      const bloom = ctx.createRadialGradient(rx, ry, 1, rx, ry, bloomR);
      bloom.addColorStop(0, `rgba(255, 255, 255, ${(0.95 * t).toFixed(3)})`);
      bloom.addColorStop(0.35, `rgba(0, 235, 255, ${(0.75 * t).toFixed(3)})`);
      bloom.addColorStop(0.7, `rgba(30, 140, 255, ${(0.35 * t).toFixed(3)})`);
      bloom.addColorStop(1, 'rgba(0, 180, 255, 0)');
      ctx.fillStyle = bloom;
      ctx.beginPath();
      ctx.arc(rx, ry, bloomR, 0, Math.PI * 2);
      ctx.fill();

      // Tapered outer electric-blue plasma envelope starting smoothly from barrel tip (rx - 4)
      const halfOuter = Math.max(1, 6.5 * t);
      const outerGrad = ctx.createLinearGradient(rx - 4, ry, rx + 26, ry);
      outerGrad.addColorStop(0, 'rgba(0, 229, 255, 0)');
      outerGrad.addColorStop(0.35, `rgba(0, 200, 255, ${(0.78 * t).toFixed(3)})`);
      outerGrad.addColorStop(1, `rgba(40, 155, 255, ${(0.75 * t).toFixed(3)})`);
      ctx.fillStyle = outerGrad;
      ctx.beginPath();
      ctx.moveTo(rx - 4, ry);
      ctx.lineTo(rx + 12, ry - halfOuter);
      ctx.lineTo(WIDTH, ry - halfOuter);
      ctx.lineTo(WIDTH, ry + halfOuter);
      ctx.lineTo(rx + 12, ry + halfOuter);
      ctx.closePath();
      ctx.fill();

      // Razor-hot white-cyan core with soft fade-in at the muzzle
      const halfCore = Math.max(0.8, 2.2 * t);
      const coreGrad = ctx.createLinearGradient(rx - 2, ry, rx + 18, ry);
      coreGrad.addColorStop(0, 'rgba(220, 252, 255, 0)');
      coreGrad.addColorStop(0.3, `rgba(235, 254, 255, ${t.toFixed(3)})`);
      coreGrad.addColorStop(1, `rgba(255, 255, 255, ${t.toFixed(3)})`);
      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.moveTo(rx - 2, ry);
      ctx.lineTo(rx + 8, ry - halfCore);
      ctx.lineTo(WIDTH, ry - halfCore);
      ctx.lineTo(WIDTH, ry + halfCore);
      ctx.lineTo(rx + 8, ry + halfCore);
      ctx.closePath();
      ctx.fill();

      ctx.restore();
    }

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
          // Soft trailing cyan bleed behind the bolt
          const tailGrad = ctx.createLinearGradient(-pw * 0.95, 0, pw * 0.2, 0);
          tailGrad.addColorStop(0, 'rgba(0, 229, 255, 0)');
          tailGrad.addColorStop(0.6, 'rgba(0, 229, 255, 0.32)');
          tailGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
          ctx.fillStyle = tailGrad;
          ctx.fillRect(-pw * 0.95, -3, pw * 1.15, 6);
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
          const mh = mspr.height * 0.5;
          ctx.drawImage(mspr, Math.round(-mw / 2), Math.round(-mh / 2), mw, mh);
        } else {
          ctx.fillStyle = PALETTE.g4;
          ctx.fillRect(-6, -2.5, 9, 5);
        }
      } else if (b.kind === 'scatter') {
        // Hand-drawn 2x HD incendiary flak orb sprite (replaces stacked rectangles!)
        const fspr = this.sprites.bulletFlame;
        if (fspr) {
          const ang = Math.atan2(b.vy, b.vx);
          ctx.translate(Math.round(b.x), Math.round(b.y));
          ctx.rotate(ang);
          ctx.globalCompositeOperation = 'lighter';
          ctx.drawImage(fspr, -6, -6, 12, 12);
        } else {
          ctx.fillStyle = PALETTE.f2;
          ctx.fillRect(Math.round(b.x - 4), Math.round(b.y - 2), 8, 4);
        }
      } else {
        // Chunky Gatling heavy tracer slug with tapered glowing tail (no hard rectangular cutoff!)
        const bx = Math.round(b.x);
        const by = Math.round(b.y);
        const emerge = clamp(b.age / 0.032, 0.45, 1);
        const tailLen = Math.round(13 * emerge);
        const tailGrad = ctx.createLinearGradient(bx - tailLen, by, bx + 6, by);
        tailGrad.addColorStop(0, 'rgba(255, 106, 26, 0)');
        tailGrad.addColorStop(0.35, 'rgba(255, 122, 26, 0.85)');
        tailGrad.addColorStop(0.75, 'rgba(255, 232, 120, 0.95)');
        tailGrad.addColorStop(1, '#ffffff');
        ctx.fillStyle = tailGrad;
        ctx.fillRect(bx - tailLen, by - 2.1, tailLen + 6, 4.2);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(bx - Math.round(3 * emerge), by - 0.9, Math.round(8 * emerge), 1.8);
      }
      ctx.restore();
    }
    ctx.restore();

    // 6b. Hand-Drawn Pixel-Art Enemy Impact Crosshair right where your shots connect!
    const enemyHitSpr = this.sprites.fxEnemyHitCrosshair;
    ctx.save();
    for (const hs of this.hitSplashes) {
      const t = clamp(hs.life / hs.maxLife, 0, 1);
      const hx = Math.round(hs.x);
      const hy = Math.round(hs.y);
      if (enemyHitSpr) {
        const sz = Math.round((hs.size * 2.1 + 4) * (0.75 + 0.35 * (1 - t)));
        ctx.save();
        ctx.globalAlpha = Math.min(1, t * 1.4);
        ctx.drawImage(enemyHitSpr, Math.round(hx - sz / 2), Math.round(hy - sz / 2), sz, sz);
        ctx.restore();
      } else {
        const s = Math.round(hs.size * (0.7 + 0.5 * (1 - t)));
        ctx.fillStyle = hs.color;
        ctx.fillRect(hx - s, hy - 1.5, s * 2, 3);
        ctx.fillRect(hx - 1.5, hy - s, 3, s * 2);
      }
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
      const w = spr.width * 0.5 * ex.scale * popScale;
      const h = spr.height * 0.5 * ex.scale * popScale;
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
        const s = Math.max(4, Math.round(pt.size * (0.75 + 0.55 * (1 - alpha))));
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

    // 9. Hand-Drawn Pixel-Art Overheat Shockwave Ring (cyan-blue for Razorwing, fiery gold-orange for Vanguard!)
    for (const sw of this.shockwaves) {
      const waveSpr = sw.isCyan
        ? this.sprites.fxOverheatWaveCyan || this.sprites.fxOverheatWave
        : this.sprites.fxOverheatWave;
      const alpha = clamp(sw.life / sw.maxLife, 0, 1);
      if (waveSpr) {
        const diam = sw.r * 2.15;
        ctx.save();
        ctx.globalAlpha = clamp(alpha * 1.35, 0, 1);
        ctx.translate(Math.round(sw.x), Math.round(sw.y));
        ctx.rotate((1 - alpha) * (sw.isThermal ? 1.8 : 0.9));
        ctx.drawImage(waveSpr, Math.round(-diam / 2), Math.round(-diam / 2), Math.round(diam), Math.round(diam));
        if (sw.isThermal && alpha > 0.35) {
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = (alpha - 0.35) * 0.9;
          ctx.drawImage(waveSpr, Math.round(-diam / 2), Math.round(-diam / 2), Math.round(diam), Math.round(diam));
        }
        ctx.restore();
      }
    }

    // 10b. Floating Health & Weapon Power-Up Pickups (clean sprite-pulsing + pixel sparkles, ZERO circles!)
    const nowSec = performance.now() * 0.001;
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
        ctx.fillStyle = sparkleCol;
        ctx.beginPath();
        ctx.arc(sx, sy, 1.3, 0, Math.PI * 2);
        ctx.fill();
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

    // 11. Floating Score / Callout Text (clamped inside viewport & below top HUD band so popups never clip!)
    ctx.font = 'bold 7px monospace';
    ctx.textAlign = 'center';
    for (const ft of this.floatingTexts) {
      const alpha = clamp(ft.life / ft.maxLife, 0, 1);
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

    const nowSec = performance.now() * 0.001;
    const p = this.player;
    const beamActive = p && p.megaBeamTimer > 0;

    // 1. Hand-drawn Pixel-Art Green Graze Crosshair + combined GRAZE xN counter, and Hand-Drawn Hit Impact Crosshairs!
    const grazeSpr = this.sprites.fxGrazeRing;
    for (const g of this.grazeMarks) {
      const t = 1 - g.life / g.maxLife;
      const alpha = Math.max(0, 1 - t);
      const sz = Math.round(16 + t * 14);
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
      const label = p.grazeBurstCount > 1 ? `GRAZE x${p.grazeBurstCount}` : 'GRAZE';
      const gx = clamp(Math.round(p.x), 36, WIDTH - 36);
      const gy = Math.max(44, Math.round(p.y - 22));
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
      const sz = Math.round(20 + t * 18);
      const ringSpr = h.isCrate ? this.sprites.fxCrateRing : this.sprites.fxHitRing;
      if (ringSpr) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, alpha * 1.2);
        ctx.drawImage(ringSpr, Math.round(hx - sz / 2), Math.round(hy - sz / 2), sz, sz);
        ctx.restore();
      }
    }

    // 3. Enemy Bullets (always on top of beams & explosions, with dark rim during Solar Obliterator!)
    for (const b of this.enemyBullets) {
      const bx = b.x;
      const by = b.y;
      const spr =
        b.style === 'cyan'
          ? this.sprites.bulletCyan
          : b.style === 'flame'
            ? this.sprites.bulletFlame
            : this.sprites.bulletMagenta;

      // Soft tapered diamond glint on bullet spawn (no rigid square cross!)
      if (b.age < 0.11) {
        const st = 1 - b.age / 0.11;
        const gSize = b.radius * 2.1 * st + 2;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = st * 0.85;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(bx, by - gSize);
        ctx.lineTo(bx + 1.4, by - 1.4);
        ctx.lineTo(bx + gSize, by);
        ctx.lineTo(bx + 1.4, by + 1.4);
        ctx.lineTo(bx, by + gSize);
        ctx.lineTo(bx - 1.4, by + 1.4);
        ctx.lineTo(bx - gSize, by);
        ctx.lineTo(bx - 1.4, by - 1.4);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      if (b.style === 'tracer') {
        // High-visibility enemy ballistic tracer slug (Vanguard gatling style in bright glowing crimson-amber!)
        const ang = Math.atan2(b.vy, b.vx);
        const emerge = clamp(b.age / 0.032, 0.5, 1);
        const tailLen = Math.round(16 * emerge);
        ctx.save();
        ctx.translate(Math.round(bx), Math.round(by));
        ctx.rotate(ang);

        // Subtle dark contrast backing during Solar Obliterator mega-beam
        if (beamActive) {
          ctx.fillStyle = 'rgba(6, 8, 16, 0.78)';
          ctx.beginPath();
          ctx.ellipse(0, 0, tailLen * 0.65, 4.6, 0, 0, Math.PI * 2);
          ctx.fill();
        }

        // Bright additive crimson-orange outer bloom so bullets pop effortlessly against any background!
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const bloom = ctx.createRadialGradient(1, 0, 1, 1, 0, 11);
        bloom.addColorStop(0, 'rgba(255, 210, 130, 0.78)');
        bloom.addColorStop(0.45, 'rgba(255, 65, 85, 0.45)');
        bloom.addColorStop(1, 'rgba(255, 35, 65, 0)');
        ctx.fillStyle = bloom;
        ctx.beginPath();
        ctx.arc(1, 0, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Tapered fiery crimson-red -> bright gold-amber -> white-hot tracer slug
        const tailGrad = ctx.createLinearGradient(-tailLen, 0, 6, 0);
        tailGrad.addColorStop(0, 'rgba(255, 40, 75, 0)');
        tailGrad.addColorStop(0.32, 'rgba(255, 65, 95, 0.92)');
        tailGrad.addColorStop(0.72, 'rgba(255, 195, 105, 0.98)');
        tailGrad.addColorStop(1, '#ffffff');
        ctx.fillStyle = tailGrad;
        ctx.beginPath();
        ctx.moveTo(-tailLen, 0);
        ctx.lineTo(2.5, -3.0);
        ctx.arc(2.5, 0, 3.0, -Math.PI / 2, Math.PI / 2);
        ctx.closePath();
        ctx.fill();

        // Crisp blazing white-hot inner core
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.ellipse(1.5, 0, Math.max(3.2, 5.2 * emerge), 1.45, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (b.style === 'spinner') {
        // Rapidly rotating oval plasma-disc using the hand-drawn bulletCyan sprite (zero flat procedural ovals!)
        const spin = b.age * 15.5;
        const cspr = this.sprites.bulletCyan;
        if (cspr) {
          const pulseScale = 1 + 0.1 * Math.sin(nowSec * 18 + b.age * 14);
          const w = cspr.width * 0.5 * pulseScale;
          const h = cspr.height * 0.5 * pulseScale;
          ctx.save();
          ctx.translate(Math.round(bx), Math.round(by));
          if (beamActive) {
            ctx.fillStyle = 'rgba(6, 8, 16, 0.78)';
            ctx.beginPath();
            ctx.arc(0, 0, Math.max(w, h) * 0.72, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.rotate(spin);
          ctx.scale(1.68, 0.76);
          ctx.drawImage(cspr, Math.round(-w / 2), Math.round(-h / 2), Math.round(w), Math.round(h));
          // Matching bright additive sprite pulse identical to the orb bullets
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = 0.28 + 0.25 * (0.5 + 0.5 * Math.sin(nowSec * 22 + b.age * 14));
          ctx.drawImage(cspr, Math.round(-w / 2), Math.round(-h / 2), Math.round(w), Math.round(h));
          ctx.restore();
        }
      } else if (spr) {
        const pulseScale = 1 + 0.12 * Math.sin(nowSec * 18 + b.age * 14);
        const w = spr.width * 0.5 * pulseScale;
        const h = spr.height * 0.5 * pulseScale;
        ctx.save();
        ctx.translate(Math.round(bx), Math.round(by));
        // Dark contrast halo so still-dangerous bullets stay razor-sharp over Solar Obliterator's bright glow
        if (beamActive) {
          ctx.fillStyle = 'rgba(6, 8, 16, 0.78)';
          ctx.beginPath();
          ctx.arc(0, 0, Math.max(w, h) * 0.56, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.rotate(b.age * (b.style === 'flame' ? 6 : 3.5));
        ctx.drawImage(spr, Math.round(-w / 2), Math.round(-h / 2), Math.round(w), Math.round(h));
        // Clean sprite-shaped bright energy pulse directly on the bullet sprite
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.22 + 0.25 * (0.5 + 0.5 * Math.sin(nowSec * 22 + b.age * 14));
        ctx.drawImage(spr, Math.round(-w / 2), Math.round(-h / 2), Math.round(w), Math.round(h));
        ctx.restore();
      }
    }

    // 4. Diegetic on-mech threshold cues (80% RED ZONE & 100% OVERHEAT READY — compact so callouts never crowd!)
    if (!this.gameOver && !p.isDying && p.isOverheatReady() && !p.hasFiredOverheatOnce) {
      const pulse = 0.65 + 0.35 * Math.sin(nowSec * 14);
      const shortName =
        p.mech.specialId === 'overdrive' ? 'OVERDRIVE' : p.mech.specialId === 'megaBeam' ? 'BEAM' : 'NOVA';
      const label = `SPACE: ${shortName}`;
      const cx = clamp(Math.round(p.x), 48, WIDTH - 48);
      const cy = Math.max(32, Math.round(p.y - 35));
      ctx.save();
      ctx.font = 'bold 6.5px monospace';
      ctx.textAlign = 'center';
      const tw = ctx.measureText(label).width + 8;
      ctx.fillStyle = `rgba(10, 12, 22, ${0.88 * pulse + 0.1})`;
      ctx.fillRect(Math.round(cx - tw / 2), cy - 8, Math.round(tw), 11);
      ctx.strokeStyle = p.mech.accent;
      ctx.lineWidth = 1;
      ctx.strokeRect(Math.round(cx - tw / 2) + 0.5, cy - 7.5, Math.round(tw) - 1, 10);
      // Small downward pointer toward the mech
      ctx.fillStyle = p.mech.accent;
      ctx.fillRect(cx - 2, cy + 3, 4, 2);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(label, cx, cy);
      ctx.restore();
    } else if (!this.gameOver && !p.isDying && p.redZoneCueTimer > 0 && p.isRedZone()) {
      const fade = Math.min(1, p.redZoneCueTimer * 2.5);
      const label = 'RED ZONE 2X';
      const cx = clamp(Math.round(p.x), 48, WIDTH - 48);
      const cy = Math.max(32, Math.round(p.y - 35));
      ctx.save();
      ctx.globalAlpha = fade;
      ctx.font = 'bold 6.5px monospace';
      ctx.textAlign = 'center';
      const tw = ctx.measureText(label).width + 8;
      ctx.fillStyle = 'rgba(18, 12, 8, 0.88)';
      ctx.fillRect(Math.round(cx - tw / 2), cy - 8, Math.round(tw), 11);
      ctx.strokeStyle = '#ff9d2e';
      ctx.lineWidth = 1;
      ctx.strokeRect(Math.round(cx - tw / 2) + 0.5, cy - 7.5, Math.round(tw) - 1, 10);
      ctx.fillStyle = '#ff9d2e';
      ctx.fillRect(cx - 2, cy + 3, 4, 2);
      ctx.fillStyle = '#fff2a6';
      ctx.fillText(label, cx, cy);
      ctx.restore();
    } else if (!this.gameOver && !p.isDying && this.stageTime >= 0.45 && this.stageTime < 4.5 && !p.hasFlownUp) {
      const pulse = 0.72 + 0.28 * Math.sin(nowSec * 10);
      const label = '▲ FLY UP TO AIM';
      const cx = clamp(Math.round(p.x), 48, WIDTH - 48);
      const cy = Math.max(32, Math.round(p.y - 35));
      ctx.save();
      ctx.globalAlpha = pulse;
      ctx.font = 'bold 6.5px monospace';
      ctx.textAlign = 'center';
      const tw = ctx.measureText(label).width + 8;
      ctx.fillStyle = 'rgba(10, 14, 26, 0.88)';
      ctx.fillRect(Math.round(cx - tw / 2), cy - 8, Math.round(tw), 11);
      ctx.strokeStyle = '#00e5ff';
      ctx.lineWidth = 1;
      ctx.strokeRect(Math.round(cx - tw / 2) + 0.5, cy - 7.5, Math.round(tw) - 1, 10);
      ctx.fillStyle = '#00e5ff';
      ctx.fillRect(cx - 2, cy + 3, 4, 2);
      ctx.fillStyle = '#eef8ff';
      ctx.fillText(label, cx, cy);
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
    this.hasSeenRedZoneCue = false;
    this.redZoneCueTimer = 0;
    this.grazeFlashTimer = 0;
    this.grazeBurstCount = 0;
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
      this.redZoneCueTimer = 1.65;
      if (!this.hasSeenRedZoneCue) {
        this.hasSeenRedZoneCue = true;
        this.world.addFloatingText(this.x, this.y - 24, 'RED ZONE! 2X SCORE', PALETTE.y3, 1.3);
      }
    }
    if (this.heat >= 100 && prev < 100) {
      this.overheatReadyNotified = true;
      this.redZoneCueTimer = 0;
      // Clear any fading RED ZONE callout so READY! never overlaps it
      this.world.floatingTexts = this.world.floatingTexts.filter((ft) => !ft.text.includes('RED ZONE'));
      audio.playConfirm();
      this.world.addFloatingText(this.x, this.y - 24, `${this.mech.specialName} READY!`, this.mech.accent, 1.35);
      this.world.spawnSparks(this.x, this.y, 14, this.mech.accent);
    }
  }

  triggerThermalVent() {
    this.heat = 100;
    this.overheatReadyNotified = false;
    this.redZoneCueTimer = 0;
    this.hasFiredOverheatOnce = true;
    // Clear any lingering READY! / RED ZONE text immediately so the special activation callout is crisp and solo
    this.world.floatingTexts = this.world.floatingTexts.filter(
      (ft) => !ft.text.includes('READY!') && !ft.text.includes('RED ZONE')
    );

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
      this.world.addFloatingText(this.x, this.y - 26, 'HYPER OVERDRIVE!', PALETTE.c2, 1.4);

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
      this.world.addFloatingText(this.x, this.y - 28, 'SOLAR OBLITERATOR!', PALETTE.f2, 1.45);
      this.world.spawnSparks(this.x + 22, this.y - 2, 26, PALETTE.f2);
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
    this.world.addFloatingText(this.x, this.y - 24, 'THERMAL NOVA!', PALETTE.f3, 1.35);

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
        this.heat = Math.max(0, this.heat - 30);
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
    this.world.score += 25 * this.world.chain;
    // Grazing cools heat below 100%, but never accidentally un-charges a locked 100% Overheat!
    if (this.lockoutTimer <= 0 && this.heat < 100) {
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
    this.world.addShake(1.6, dx / len, dy / len);
    this.world.spawnSparks(gx, gy, 7, '#00ff88', (dx / len) * 65, (dy / len) * 65);
    this.world.grazeMarks.push({ x: gx, y: gy, rot: Math.random() * Math.PI * 2, life: 0.28, maxLife: 0.28 });
  }

  takeHit(hitX = this.x, hitY = this.y, reason = 'bullet') {
    if (this.invulnTimer > 0 || this.isDying) return;
    this.hp -= 1;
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
    this.hitFlashTimer = 0.085;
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
    this.world.addFloatingText(this.x, this.y + 24, dmgLabel, dmgColor, 1.15);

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
    if (this.primaryCd > 0) this.primaryCd -= dt;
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

    // Articulated leg stride vs hover + tactile landing squash & liftoff spark burst
    const onDeck = this.y >= TRAIN_DECK_Y - 22;
    if (onDeck && !this.wasOnDeck) {
      this.squashX = 1.18;
      this.squashY = 0.84;
      this.world.addShake(1.4, 0, 1);
      this.world.spawnSparks(this.x, TRAIN_DECK_Y - 1, 7, PALETTE.y2, -65, -28);
    } else if (!onDeck && this.wasOnDeck) {
      // Hover thruster liftoff stretch & deck sparks
      this.squashX = 0.88;
      this.squashY = 1.14;
      this.world.spawnSparks(this.x - 4, TRAIN_DECK_Y - 1, 6, this.mech.jetColor, -55, -18);
    }
    this.wasOnDeck = onDeck;
    if (onDeck) {
      this.legCycle += dt * (12.5 + (this.vx / 160) * 4.5);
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
      this.world.addShake(3.0, -1, (Math.random() - 0.5) * 0.6);

      const beamX = this.x + 22;
      const beamY = this.y - 2;
      const beamHalfH = 20;

      // Vaporize every enemy bullet in the beam corridor for bonus score!
      for (let i = this.world.enemyBullets.length - 1; i >= 0; i--) {
        const eb = this.world.enemyBullets[i];
        if (eb.x >= beamX - 8 && Math.abs(eb.y - beamY) <= beamHalfH + eb.radius) {
          this.world.enemyBullets.splice(i, 1);
          this.world.bulletsErased++;
          this.world.score += 50 * this.world.chain;
          this.world.spawnSparks(eb.x, eb.y, 3, PALETTE.y3);
        }
      }

      // Deal rapid continuous heavy damage to all enemies in the beam!
      this.megaBeamTickCd -= dt;
      if (this.megaBeamTickCd <= 0) {
        this.megaBeamTickCd = 0.08;
        const tickDmg = 14 * (1 + (this.weaponLevel - 1) * 0.14);
        for (const e of this.world.enemies) {
          if (e.dead) continue;
          for (let sx = beamX; sx <= WIDTH; sx += 16) {
            if (e.hitTest && e.hitTest(sx, beamY, beamHalfH)) {
              e.takeDamage(tickDmg, this.world, true, sx, beamY);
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
      this.heat = Math.max(0, (this.lockoutTimer / this.lockoutDuration) * 100);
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
        this.firePrimary();
      }
      if ((input.shoulder || this.shoulderBuffer > 0) && this.shoulderCd <= 0) {
        this.shoulderBuffer = 0;
        this.fireShoulder();
      }
    }
  }

  firePrimary() {
    const red = this.isRedZone();
    const od = this.overdriveTimer > 0;
    const rateMult = this.mech.rateMult * (od ? 1.55 : red ? 1.35 : 1.0);
    const dmgMult = this.mech.attackMult * (od ? 1.35 : red ? 1.25 : 1.0) * (1 + (this.weaponLevel - 1) * 0.14);
    const mx = this.x + 22;
    const my = this.y + 2;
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
          y: my + oy + (Math.random() - 0.5) * 1.5,
          vx: Math.cos(spread) * 515,
          vy: Math.sin(spread) * 515,
          damage: (lv === 1 ? 9 : lv === 2 ? 7.5 : 6.8) * dmgMult,
          heatOnHit: lv === 1 ? 2.3 : lv === 2 ? 1.65 : 1.25,
          radius: 3,
          kind: 'gatling',
          color: PALETTE.y3,
          age: 0,
          maxAge: 1.2,
        });
      }
      this.world.spawnCasing(this.x + 2, this.y - 1);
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
          color: PALETTE.f2,
          heavy: false,
          age: 0,
          maxAge: 0.64,
        });
      }
      this.world.spawnCasing(this.x + 1, this.y - 1);
      this.world.spawnCasing(this.x + 3, this.y - 2);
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
          x: mx + 2,
          y: my + oy,
          vx: Math.cos(ang) * 465,
          vy: Math.sin(ang) * 465,
          damage: (lv === 1 ? 28 : lv === 2 ? 21 : 18) * dmgMult,
          heatOnHit: lv === 1 ? 8.0 : lv === 2 ? 5.5 : 4.2,
          radius: 5.5,
          kind: 'plasma',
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
      // Launch all 4 seeker missiles forward-upward straight out of the shoulder pod tubes!
      const launchAngles = [-0.66, -0.46, -0.26, -0.06];
      const podX = this.x + 8;
      const podY = this.y - 14;
      launchAngles.forEach((a, idx) => {
        const tx = podX + (idx % 2) * 3;
        const ty = podY + (idx < 2 ? -2 : 2);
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
      });
      this.world.spawnSmoke(podX - 4, podY + 2, -38, 12, 4.4, true);
      this.world.spawnSparks(podX + 2, podY, 5, PALETTE.f1, -40, 14);
      audio.playMissileLaunch();
      this.world.addShake(3.0, -1, 0);
    } else if (this.loadout.shoulder === 'railgun') {
      // Instant piercing high-energy railgun beam across screen
      const beamY = this.y - 8;
      const beamX = this.x + 12;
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
            this.world.spawnSparks(sx, beamY, 10, PALETTE.c2);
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
      for (const arc of arcs) {
        this.world.playerBullets.push({
          x: this.x + 8,
          y: this.y - 16,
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
      this.world.spawnSparks(this.x + 12, this.y - 18, 8, PALETTE.y3, 55, -75);
      audio.playGrenadeLaunch();
      this.world.addShake(3.6, -1, 0.25);
    }
  }

  render(ctx) {
    const sprites = this.world.sprites;
    const px = Math.round(this.x);
    const py = Math.round(this.y);

    // Blink during invulnerability frames (ONLY after the bright white hit-flash completes!)
    if (
      this.hitFlashTimer <= 0 &&
      this.invulnTimer > 0 &&
      Math.floor(this.invulnTimer * 24) % 2 === 0
    ) {
      return;
    }

    const onDeck = !this.world.isSkyStage && this.y >= TRAIN_DECK_Y - 22;
    const strideBob = onDeck ? -Math.abs(Math.sin(this.legCycle)) * 2.5 : Math.sin(performance.now() * 0.008) * 1.5;

    // 0. Soft grounded oval contact shadow on the train roof (Stage 1 only)
    const deckDist = Math.max(0, TRAIN_DECK_Y - (this.y + 19));
    if (!this.world.isSkyStage && deckDist < 55) {
      const sAlpha = clamp(0.42 * (1 - deckDist / 55), 0, 0.42);
      const sW = Math.max(6, 19 * (1 - deckDist / 90));
      ctx.fillStyle = `rgba(0, 0, 0, ${sAlpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(px, TRAIN_DECK_Y, sW, 2.3, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // 0b. Subtle atmospheric backlit silhouette rim so the mech always pops off the dark twilight canyon at rest!
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const rimGrad = ctx.createRadialGradient(px, py - 2, 4, px, py - 2, 32);
    const rimRgb =
      this.mechId === 'razorwing'
        ? '0, 229, 255'
        : this.mechId === 'juggernaut'
          ? '255, 148, 41'
          : '247, 198, 37';
    rimGrad.addColorStop(0, `rgba(${rimRgb}, 0.24)`);
    rimGrad.addColorStop(0.55, `rgba(${rimRgb}, 0.09)`);
    rimGrad.addColorStop(1, `rgba(${rimRgb}, 0)`);
    ctx.fillStyle = rimGrad;
    ctx.beginPath();
    ctx.arc(px, py - 2, 32, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 1. Diegetic Hand-Drawn Reactor Steam & Plasma Wisps (no floating square blocks!)
    if (this.heat > 58 && this.lockoutTimer <= 0 && Math.random() < (this.isOverheatReady() ? 0.26 : this.isRedZone() ? 0.18 : 0.1)) {
      const ready = this.isOverheatReady();
      const useWisp = ready && Math.random() < 0.45;
      const wispSpr =
        this.mechId === 'razorwing'
          ? sprites.bulletCyan || sprites.explosionSmoke
          : sprites.bulletFlame || sprites.explosionSmoke;
      this.world.particles.push({
        x: this.x - 6 + (Math.random() - 0.5) * 16,
        y: this.y - 6 + (Math.random() - 0.5) * 12,
        vx: -34 + (Math.random() - 0.5) * 14,
        vy: -22 - Math.random() * 20,
        size: useWisp ? 8 + Math.random() * 4 : 11 + Math.random() * 5,
        sprite: useWisp ? wispSpr : sprites.explosionSmoke,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 3.0,
        alphaScale: useWisp ? 0.65 : ready ? 0.42 : 0.3,
        color: PALETTE.f2,
        life: 0.32 + Math.random() * 0.18,
        maxLife: 0.5,
        additive: true,
        drag: 0.95,
        gravity: -16,
      });
    }

    // 2. Player Mech Rig (hand-drawn pixel-art thruster plume anchored directly inside each mech's nozzle!)
    const nowT = performance.now() * 0.001;
    const flicker = Math.floor(nowT * 32) % 2 === 0 ? 1.0 : 0.78;
    const thrustScale =
      (this.overdriveTimer > 0 ? 1.35 : this.isOverheatReady() ? 1.15 : onDeck ? 0.62 : 0.92) * flicker;
    const flipFlameY = Math.floor(nowT * 24) % 2 === 0 ? 1 : -1;
    const thrusterSpr =
      this.mechId === 'razorwing' ? sprites.fxThrusterCyan : sprites.fxThrusterOrange;

    const drawAttachedThruster = (nozzleX, nozzleY) => {
      if (!thrusterSpr) return;
      const tw = Math.round(thrusterSpr.width * 0.5 * thrustScale);
      const th = Math.round(thrusterSpr.height * 0.5 * (0.75 + thrustScale * 0.25));
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.translate(nozzleX + 3, nozzleY);
      ctx.scale(1, flipFlameY);
      ctx.drawImage(thrusterSpr, -tw, Math.round(-th / 2), tw, th);
      ctx.restore();
    };

    const drawMuzzleFlash = (fx, fy, isCyan, scale = 1.0) => {
      const spr = isCyan ? sprites.fxThrusterCyan : sprites.fxMuzzleFlash;
      if (!spr) return;
      const mwF = Math.round(spr.width * 0.5 * scale);
      const mhF = Math.round(spr.height * 0.5 * scale);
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
    ctx.translate(px, Math.round(py + strideBob));
    ctx.scale(this.squashX, this.squashY);

    if (customMechSpr && customMechSpr.parts) {
      const mParts = customMechSpr.parts;
      const mWhite = customMechSpr.whiteParts;
      const whiteFlash = this.hitFlashTimer > 0 && mWhite;
      const isRazor = this.mechId === 'razorwing';

      const drawPart = (normalSpr, whiteSpr, dx, dy, dw, dh) => {
        ctx.drawImage(normalSpr, dx, dy, dw, dh);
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
      const breathBob = Math.sin(nowT * (isRazor ? 10 : 6)) * 0.9;
      ctx.save();
      ctx.translate(0, Math.round(breathBob));
      ctx.rotate(this.torsoTilt * (isRazor ? 1.15 : 0.55));

      // Anchor thruster flame directly inside rear vernier nozzle (behind torso so it never detaches!)
      drawAttachedThruster(isRazor ? -15 : -20, isRazor ? -11 : -7);

      const tW = mParts.torso.width * 0.5;
      const tH = mParts.torso.height * 0.5;
      const tX = Math.round(-mw / 2);
      const tY = Math.round(-mh / 2);
      drawPart(mParts.torso, mWhite?.torso, tX, tY, tW, tH);

      // Independent recoiling weapon arm
      const gunRecoilX = -this.recoil * 1.1;
      const gunJitterY = this.recoil > 0.5 ? (Math.random() - 0.5) * 1.4 : 0;
      const gW = mParts.gunArm.width * 0.5;
      const gH = mParts.gunArm.height * 0.5;
      const gX = Math.round(-mw / 2 + mw * (isRazor ? 0.44 : 0.62) + gunRecoilX);
      const gY = Math.round(-mh / 2 + mh * (isRazor ? 0.38 : 0.46) + gunJitterY);
      drawPart(mParts.gunArm, mWhite?.gunArm, gX, gY, gW, gH);

      // Red Zone / Overdrive glow pass
      if (!whiteFlash && (this.isRedZone() || this.overdriveTimer > 0)) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = (this.overdriveTimer > 0 ? 0.42 : 0.28) + 0.16 * Math.sin(nowT * 30);
        ctx.drawImage(mParts.torso, tX, tY, tW, tH);
        ctx.drawImage(mParts.gunArm, gX, gY, gW, gH);
        ctx.restore();
      }

      // Hand-drawn Metal Slug pixel-art muzzle flash at barrel tip
      if (this.muzzleFlash > 0) {
        const fx = Math.round((isRazor ? 24 : 26) + gunRecoilX);
        const fy = Math.round((isRazor ? 0 : 4) + gunJitterY);
        drawMuzzleFlash(fx, fy, isRazor, isRazor ? 0.62 : 1.05);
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
        ctx.drawImage(normalSpr, dx, dy, dw, dh);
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
      const breathBob = Math.sin(nowT * 7) * 0.8;
      ctx.save();
      ctx.translate(0, breathBob);
      ctx.rotate(this.torsoTilt);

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
      const gunRecoilX = -this.recoil * 1.15;
      const gunJitterY = this.recoil > 0.5 ? (Math.random() - 0.5) * 1.6 : 0;
      const activeGunSpr = parts.gunArm;
      const activeGunWhite = white?.gunArm;
      const gw = activeGunSpr.width * 0.5;
      const gh = activeGunSpr.height * 0.5;
      const gx = Math.round(-mw / 2 + mw * 0.54 + gunRecoilX);
      const gy = Math.round(-mh / 2 + mh * 0.36 + gunJitterY);
      drawWithWhiteFlash(activeGunSpr, activeGunWhite, gx, gy, gw, gh);

      // White-hot Red Zone rim glow (only when not flashing pure white from damage)
      if (!whiteFlash && this.isRedZone()) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.28 + 0.16 * Math.sin(nowT * 30);
        ctx.drawImage(parts.torso, Math.round(-mw / 2), Math.round(-mh / 2), tw, th);
        ctx.drawImage(activeGunSpr, gx, gy, gw, gh);
      }

      // Hand-drawn Metal Slug pixel-art muzzle flash at barrel tip
      if (this.muzzleFlash > 0) {
        const fx = Math.round(23 + gunRecoilX);
        const fy = Math.round(2 + gunJitterY);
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
      const scaleY = Math.min(1, ratio * 4.0) * (0.94 + 0.08 * Math.sin(nowT * 55));
      const beamX = px + 20;
      const beamY = py - 2;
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
        const fSz = Math.round(56 * scaleY);
        ctx.drawImage(flareSpr, Math.round(beamX - fSz * 0.42), Math.round(beamY - fSz * 0.5), fSz, fSz);
      }
      ctx.restore();
    }
  }
}
