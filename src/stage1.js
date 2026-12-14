import { glow } from './combatFx.js';
import { renderTrack, renderYard } from './stage1Scenery.js';
import { PALETTE } from './sprites.js';
import { WIDTH, HEIGHT, TRAIN_DECK_Y, clamp } from './entities.js';
import { audio } from './audio.js';

// =========================================================
// ENEMY CLASSES
// =========================================================

// Muzzle coordinates in the local frame of the final, cropped sprites.
const droneEmitter = { x: -15.5, y: 6.5 };
const interceptorEmitter = { x: -18.5, y: 6.5 };
const walkerBarrel = { x: -4.5, y: -20.5 };

function hardpoint(x, y, angle, local) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return [x + local.x * cos - local.y * sin, y + local.x * sin + local.y * cos];
}

function emitterLight(ctx, point, color, charge, flash) {
  if (charge <= 0 && flash <= 0) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const r = flash > 0 ? 6 + flash * 7 : 4 + charge * 5;
  const brightness = flash > 0 ? flash : .45 + charge * .55;
  glow(ctx, color, point.x, point.y, r, r, brightness);
  glow(ctx, color, point.x, point.y, r * .42, r * .42, brightness);
  ctx.restore();
}

class ScoutDrone {
  constructor(x, y, variant = 'sine') {
    this.x = x;
    this.y = y;
    this.baseY = y;
    this.variant = variant;
    this.hp = variant === 'swooper' ? 28 : 22;
    this.maxHp = this.hp;
    this.radius = 9;
    this.age = 0;
    this.fireCd = 0.7 + Math.random() * 0.6;
    this.hitFlash = 0;
    this.recoil = 0;
    this.muzzleFlash = 0;
    this.vy = 0;
    this.dead = false;
  }

  hitTest(x, y, r) {
    if (this.untargetable) return false;
    const dx = x - this.x;
    const dy = y - this.y;
    return dx * dx + dy * dy <= (this.radius + r) ** 2;
  }

  takeDamage(dmg, world) {
    this.hp -= dmg;
    this.hitFlash = 0.08;
    this.x += 3.2; // Kinetic bullet impact flinch!
    if (this.hp <= 0 && !this.dead) {
      this.dead = true;
      world.spawnExplosion(this.x, this.y, 12, false);
      world.registerKill(this.x, this.y, this.variant === 'swooper' ? 200 : 150);
    }
  }

  update(dt, world) {
    this.age += dt;
    if (this.hitFlash > 0) this.hitFlash -= dt;
    if (this.recoil > 0) this.recoil = Math.max(0, this.recoil - dt * 22);
    if (this.muzzleFlash > 0) this.muzzleFlash = Math.max(0, this.muzzleFlash - dt);

    const prevY = this.y;
    if (this.formation) {
      // Accelerate into view, brake into firing range, then break past the mech.
      const { delay, path, lane } = this.formation;
      const u = this.age - delay;
      const speed = u < .58 ? 175 : u < 2.5 ? 77 : 148;
      this.x -= speed * dt;
      this.y = clamp(path(Math.max(0, u), lane), 39, 192);
      this.untargetable = this.x > WIDTH - 7;
    } else if (this.variant === 'swooper') {
      this.x -= 135 * dt;
      this.y = this.baseY + Math.sin(this.age * 4.2) * 32;
    } else {
      this.x -= 78 * dt;
      this.y = this.baseY + Math.sin(this.age * 2.8) * 18;
    }
    this.vy = (this.y - prevY) / Math.max(0.001, dt);

    this.fireCd -= dt;
    if (this.fireCd <= 0 && this.x > world.player.x + 56 && this.x < WIDTH - 14) {
      this.fireCd = this.formation ? Infinity : this.variant === 'swooper' ? 1.25 : 1.55;
      this.recoil = 3.5;
      this.muzzleFlash = 0.12;
      // Align shot spawn to the exact chin emitter barrel tip (matching bob & pitch)
      const bob = Math.sin(this.age * 10) * 1.5;
      const pitch = clamp(-this.vy * 0.0022, -0.26, 0.26);
      const [mx, my] = hardpoint(Math.round(this.x + this.recoil), Math.round(this.y + bob), pitch, droneEmitter);
      const ang = Math.atan2(world.player.y - my, world.player.x - mx);
      const spd = 112;
      world.spawnEnemyBullet(
        mx,
        my,
        Math.cos(ang) * spd,
        Math.sin(ang) * spd,
        this.variant === 'swooper' ? 'cyan' : 'magenta',
        3.2
      );
    }

    if (this.x < -30) this.dead = true;
  }

  render(ctx, world) {
    const spr = world.sprites.scoutDrone;
    if (!spr) return;
    const sw = spr.width * 0.5;
    const sh = spr.height * 0.5;
    const bob = Math.sin(this.age * 10) * 1.5;
    const pitch = clamp(-this.vy * 0.0022, -0.26, 0.26);
    const rx = Math.round(this.x + this.recoil);
    const ry = Math.round(this.y + bob);

    ctx.save();
    ctx.translate(rx, ry);
    ctx.rotate(pitch);

    // Hand-drawn pixel-art thruster flame behind drone (flipped right for left-facing enemy!)
    const tSpr = this.variant === 'swooper' ? world.sprites.fxThrusterCyan : world.sprites.fxThrusterOrange;
    if (tSpr) {
      const sc = 0.45 + 0.12 * Math.sin(this.age * 45);
      const tw = Math.round(tSpr.width * 0.5 * sc);
      const th = Math.round(tSpr.height * 0.5 * sc);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.translate(Math.round(sw * 0.36), 0);
      ctx.scale(-1, Math.floor(this.age * 24) % 2 === 0 ? 1 : -1);
      ctx.drawImage(tSpr, -tw, Math.round(-th / 2), tw, th);
      ctx.restore();
    }

    ctx.drawImage(spr, Math.round(-sw / 2), Math.round(-sh / 2), sw, sh);

    // Pre-fire plasma emitter charge glow & release flash right on the chin emitter tip
    const isCyan = this.variant === 'swooper';
    const inFireZone = this.x > world.player.x + 56 && this.x < WIDTH - 14;
    const charge = inFireZone ? clamp(1 - this.fireCd / .28, 0, 1) : 0;
    emitterLight(ctx, droneEmitter, isCyan ? 'ice' : 'pink', charge, this.muzzleFlash / .12);

    if (this.hitFlash > 0) {
      const wm = world.sprites.whiteMasks?.scoutDrone || spr;
      ctx.save();
      ctx.globalAlpha = 0.85;
      ctx.drawImage(wm, Math.round(-sw / 2), Math.round(-sh / 2), sw, sh);
      ctx.restore();
    }
    ctx.restore();
  }
}

class CargoCrate {
  constructor(x) {
    this.x = x;
    this.y = TRAIN_DECK_Y - 11;
    this.hp = 45;
    this.maxHp = 45;
    this.radius = 12;
    this.hitFlash = 0;
    this.dead = false;
    this.breakOnRam = true; // Solid obstacle on train roof — ramming shatters it for 1 armor plate!
  }

  hitTest(x, y, r) {
    return Math.abs(x - this.x) <= 12 + r && Math.abs(y - this.y) <= 11 + r;
  }

  takeDamage(dmg, world) {
    this.hp -= dmg;
    this.hitFlash = 0.07;
    if (this.hp <= 0 && !this.dead) {
      this.dead = true;
      world.spawnExplosion(this.x, this.y, 16, false);
      world.spawnSparks(this.x, this.y, 10, PALETTE.y2);
      world.registerKill(this.x, this.y, 300, 'CRATE');
    }
  }

  update(dt) {
    if (this.hitFlash > 0) this.hitFlash -= dt;
    this.x -= TRAIN_SPEED * dt;
    if (this.x < -30) this.dead = true;
  }

  render(ctx, world) {
    const spr = world.sprites.crateCargo || world.sprites.crateIntact;
    const isHiRes = Boolean(world.sprites.crateCargo);
    const sw = isHiRes ? spr.width * 0.5 : spr.width;
    const sh = isHiRes ? spr.height * 0.5 : spr.height;
    const dx = Math.round(this.x - sw / 2);
    const dy = Math.round(TRAIN_DECK_Y - sh + 1);

    ctx.drawImage(spr, dx, dy, sw, sh);

    // Subtle soft sprite-shaped rim highlight so cargo crates pop off the dark skyline (no rigid box outline!)
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.14;
    ctx.drawImage(spr, dx, dy, sw, sh);
    ctx.restore();

    // Smoke & sparks when heavily damaged
    if (this.hp < this.maxHp * 0.55 && Math.random() < 0.2) {
      world.spawnSmoke(this.x, dy + 4, -40, -18, 4);
    }

    if (this.hitFlash > 0) {
      const wm = world.sprites.whiteMasks?.crateCargo || spr;
      ctx.save();
      ctx.globalAlpha = 0.82;
      ctx.drawImage(wm, dx, dy, sw, sh);
      ctx.restore();
    }
  }
}

// Airborne Floating Supply Crate (drops Health Recovery or Weapon Power-Up when shot open!)
export class FloatingSupplyCrate {
  constructor(x, y, dropType = 'power') {
    this.x = x;
    this.y = y;
    this.baseY = y;
    this.dropType = dropType; // 'health' | 'power'
    this.hp = 26;
    this.maxHp = 26;
    this.radius = 13;
    this.age = 0;
    this.hitFlash = 0;
    this.dead = false;
    this.noBodyDamage = true;
  }

  hitTest(x, y, r) {
    return Math.abs(x - this.x) <= 13 + r && Math.abs(y - this.y) <= 12 + r;
  }

  takeDamage(dmg, world) {
    this.hp -= dmg;
    this.hitFlash = 0.08;
    if (this.hp <= 0 && !this.dead) {
      this.dead = true;
      world.spawnExplosion(this.x, this.y, 14, false);
      world.spawnSparks(this.x, this.y, 12, this.dropType === 'health' ? '#00ff88' : PALETTE.y3);
      world.spawnPickup(this.x, this.y, this.dropType);
    }
  }

  update(dt) {
    this.age += dt;
    if (this.hitFlash > 0) this.hitFlash -= dt;
    this.x -= 48 * dt;
    this.y = this.baseY + Math.sin(this.age * 3.0) * 14;
    if (this.x < -30) this.dead = true;
  }

  render(ctx, world) {
    const isHp = this.dropType === 'health';
    const spr = isHp ? world.sprites.crateRepair : world.sprites.cratePower;
    if (!spr) return;
    const sw = spr.width * 0.5;
    const sh = spr.height * 0.5;
    const rx = Math.round(this.x);
    const ry = Math.round(this.y);

    // Hand-drawn pixel-art anti-grav thruster flames beneath the supply pod nozzles
    const accent = isHp ? '#00ff88' : '#ffd43b';
    const tSpr = isHp ? world.sprites.fxThrusterCyan : world.sprites.fxThrusterOrange;
    if (tSpr) {
      const sc = 0.42 + 0.1 * Math.sin(this.age * 36);
      const tw = Math.round(tSpr.width * 0.5 * sc);
      const th = Math.round(tSpr.height * 0.5 * sc);
      const jy = Math.round(ry + sh * 0.36);
      const flipX = Math.floor(this.age * 24) % 2 === 0 ? 1 : -1;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const ox of [-5, 5]) {
        ctx.save();
        ctx.translate(rx + ox, jy);
        ctx.rotate(-Math.PI / 2);
        ctx.scale(1, flipX);
        ctx.drawImage(tSpr, -tw, Math.round(-th / 2), tw, th);
        ctx.restore();
      }
      ctx.restore();
    }

    // High-detail Metal Slug Supply Pod sprite (2x HD) with clean sprite-pulsing (no circle halo!)
    const dx = Math.round(rx - sw / 2);
    const dy = Math.round(ry - sh / 2);
    ctx.drawImage(spr, dx, dy, sw, sh);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.14 + 0.3 * (0.5 + 0.5 * Math.sin(this.age * 10));
    ctx.drawImage(spr, dx, dy, sw, sh);
    ctx.restore();

    // Crisp pixel L-corner target brackets around supply pod
    const pad = 2;
    const bl = 5;
    ctx.fillStyle = accent;
    // Top-left
    ctx.fillRect(dx - pad, dy - pad, bl, 1);
    ctx.fillRect(dx - pad, dy - pad, 1, bl);
    // Top-right
    ctx.fillRect(dx + sw + pad - bl, dy - pad, bl, 1);
    ctx.fillRect(dx + sw + pad - 1, dy - pad, 1, bl);
    // Bottom-left
    ctx.fillRect(dx - pad, dy + sh + pad - 1, bl, 1);
    ctx.fillRect(dx - pad, dy + sh + pad - bl, 1, bl);
    // Bottom-right
    ctx.fillRect(dx + sw + pad - bl, dy + sh + pad - 1, bl, 1);
    ctx.fillRect(dx + sw + pad - 1, dy + sh + pad - bl, 1, bl);

    // Crisp floating supply callout tag above pod
    ctx.save();
    ctx.font = 'bold 6px monospace';
    ctx.textAlign = 'center';
    const label = isHp ? '+ REPAIR' : '★ POWER UP';
    ctx.fillStyle = '#000000';
    ctx.fillText(label, rx + 0.5, Math.round(ry - sh / 2 - 5.5));
    ctx.fillStyle = accent;
    ctx.fillText(label, rx, Math.round(ry - sh / 2 - 6));
    ctx.restore();

    if (this.hitFlash > 0) {
      const wm = (isHp ? world.sprites.whiteMasks?.crateRepair : world.sprites.whiteMasks?.cratePower) || spr;
      ctx.save();
      ctx.globalAlpha = 0.82;
      ctx.drawImage(wm, Math.round(rx - sw / 2), Math.round(ry - sh / 2), sw, sh);
      ctx.restore();
    }
  }
}

// A volley sweeps one shot at a time. The pivot and barrel length are measured
// on the cropped sprites below, and shared by physics, flash and recoil.
class SweepingMount {
  constructor(length, delay) {
    this.length = length;
    this.pitch = 0;
    this.delay = delay;
    this.round = 0;
    this.angles = [];
    this.kick = 0;
    this.flash = 0;
    this.charge = 0;
  }

  update(dt, world, x, y, pattern, age) {
    this.kick = Math.max(0, this.kick - 32 * dt);
    this.flash = Math.max(0, this.flash - dt);
    this.delay -= dt;
    if (x < world.player.x + 72 || x > WIDTH - 12) {
      this.angles.length = 0;
      this.delay = Math.max(.28, this.delay);
      this.charge = 0;
      return;
    }
    if (this.angles.length === 0 && this.delay <= .29) {
      const aim = Math.atan2(y - world.player.y, x - world.player.x);
      const alternate = this.round++ % 2 === 1;
      if (pattern === 'gunship') {
        const center = clamp(aim, -.48, .43);
        this.angles = alternate ? [-.65, -.35, -.05, .25, .55] : [center - .17, center, center + .17];
        this.rest = alternate ? 1.22 : 1.06;
      } else if (pattern === 'fan') {
        const center = clamp(aim, .41, .87);
        this.angles = [-.4, -.2, 0, .2, .4].map(a => center + a);
        this.rest = .94;
      } else if (pattern === 'ring') {
        this.angles = [.02, .26, .5, .74, .98, 1.22];
        if (alternate) this.angles.reverse();
        this.rest = 1.19;
      } else {
        const sweep = .51 + Math.sin(age * 2.4) * .24;
        this.angles = [sweep, sweep + .18];
        this.rest = .37;
      }
    }
    if (this.angles.length === 0) return;
    const target = this.angles[0];
    this.pitch += clamp(target - this.pitch, -dt * 5.4, dt * 5.4);
    this.charge = clamp(1 - this.delay / .29, 0, 1);
    if (this.delay > 0 || Math.abs(target - this.pitch) > .001) return;
    this.kick = 2.6;
    this.flash = .085;
    this.charge = 0;
    const dx = -Math.cos(this.pitch);
    const dy = -Math.sin(this.pitch);
    const mx = x + dx * (this.length - this.kick);
    const my = y + dy * (this.length - this.kick);
    world.spawnEnemyBullet(mx, my, dx * 120, dy * 120, 'tracer', 3.4);
    world.spawnSmoke(mx, my, dx * 26, dy * 22 - 10, 3, true);
    world.casings.push({
      x, y, vx: 32 + Math.random() * 22, vy: -44 - Math.random() * 24,
      rot: Math.random() * 6, vrot: 10 + Math.random() * 7, life: .72,
    });
    this.angles.shift();
    this.delay = this.angles.length ? .089 : this.rest;
  }

  render(c, sprites, x, y, sprite, cropY, width, height, pivotY) {
    c.save();
    c.translate(x, y);
    c.rotate(this.pitch);
    c.translate(this.kick, 0);
    c.drawImage(sprite, 0, cropY, width, height, -this.length, -pivotY, width / 2, height / 2);
    c.globalCompositeOperation = 'lighter';
    if (this.charge > 0) glow(c, 'brass', -this.length, 0, 7, 5, .8 * this.charge);
    if (this.flash > 0) {
      c.globalAlpha = this.flash / .085;
      c.translate(-this.length, 0);
      c.scale(-1, this.round % 2 ? 1 : -1);
      glow(c, 'brass', 0, 0, 12, 9, .95);
      const mf = sprites.fxMuzzleFlash;
      if (mf) c.drawImage(mf, -3, -mf.height * .21, mf.width * .42, mf.height * .42);
    }
    c.restore();
  }
}

class RailTurret {
  constructor(x, pattern = 'fan') {
    this.x = x;
    this.y = TRAIN_DECK_Y - 16;
    this.hp = 90;
    this.maxHp = 90;
    this.radius = 16;
    this.pattern = pattern; // 'fan' | 'ring' | 'spiral'
    this.age = 0;
    this.mount = new SweepingMount(23, .93);
    this.hitFlash = 0;
    this.dead = false;
  }

  hitTest(x, y, r) {
    return Math.abs(x - this.x) <= 13 + r && Math.abs(y - this.y) <= 11 + r;
  }

  takeDamage(dmg, world) {
    this.hp -= dmg;
    this.hitFlash = 0.08;
    if (this.hp <= 0 && !this.dead) {
      this.dead = true;
      world.spawnExplosion(this.x, this.y, 20, true);
      world.registerKill(this.x, this.y, 450, 'TURRET');
    }
  }

  update(dt, world) {
    this.age += dt;
    if (this.hitFlash > 0) this.hitFlash -= dt;
    const spd = this.x > 330 ? 68 : this.x > 160 ? 28 : 52;
    this.x -= spd * dt;
    this.mount.update(dt, world, Math.round(this.x) + 4, TRAIN_DECK_Y - 12, this.pattern, this.age);
    if (this.x < -32) this.dead = true;
  }

  render(ctx, world) {
    const spr = world.sprites.railTurret;
    if (!spr) return;
    const x = Math.round(this.x);
    const body = this.hitFlash > 0 ? world.sprites.whiteMasks?.railTurret || spr : spr;
    // The bottom 18 pixels form the stationary rail carriage.
    ctx.drawImage(body, 0, 34, 76, 18, x - 19, TRAIN_DECK_Y - 8, 38, 9);
    this.mount.render(ctx, world.sprites, x + 4, TRAIN_DECK_Y - 12, body, 0, 76, 35, 13);
  }
}

class TunnelMine {
  constructor(x, y, vx, vy, homing = true) {
    this.homing = homing;
    this.x = x;
    this.y = y;
    this.vx = vx;
    this.vy = vy;
    this.hp = 18;
    this.maxHp = 18;
    this.radius = 8;
    this.age = Math.random() * 2;
    this.hitFlash = 0;
    this.dead = false;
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
      world.registerKill(this.x, this.y, 175);
    }
  }

  update(dt, world) {
    this.age += dt;
    if (this.hitFlash > 0) this.hitFlash -= dt;
    // Gently home toward player altitude
    const dy = world.player.y - this.y;
    if (this.homing) this.vy += clamp(dy * 1.4, -70, 70) * dt;
    this.vy *= Math.pow(0.96, dt * 60);
    this.x += this.vx * dt;
    this.y = clamp(this.y + this.vy * dt, 24, TRAIN_DECK_Y - 12);

    if (this.x < -24) this.dead = true;
  }

  render(ctx, world) {
    const spr = world.sprites.tunnelMine;
    if (!spr) return;
    const sw = spr.width * 0.5;
    const sh = spr.height * 0.5;
    const rx = Math.round(this.x);
    const ry = Math.round(this.y);

    ctx.save();
    ctx.translate(rx, ry);
    ctx.rotate(this.age * 1.4);
    ctx.drawImage(spr, Math.round(-sw / 2), Math.round(-sh / 2), sw, sh);
    if (this.hitFlash > 0) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.7;
      ctx.drawImage(spr, Math.round(-sw / 2), Math.round(-sh / 2), sw, sh);
    }
    ctx.restore();

    // A shared beat makes a row read as one obstacle. Keep the lamp lit
    // between flashes and the glint level while the casing rotates.
    const phase = (world.stageTime * 1.6) % 1;
    const blink = 1 - clamp((Math.abs(phase - 0.5) - 0.09) / 0.16, 0, 1);
    ctx.save();
    ctx.translate(rx, ry);
    ctx.fillStyle = '#ff1833';
    ctx.beginPath();
    ctx.arc(0, 0, 2.75, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = 'lighter';
    glow(ctx, 'red', 0, 0, 10, 10, 0.36 + 0.64 * blink);
    if (blink > 0) glow(ctx, 'red', 0, 0, 14, 2, blink);
    ctx.fillStyle = '#fff0aa';
    ctx.globalAlpha = 0.14 + 0.86 * blink;
    ctx.beginPath();
    ctx.arc(0, 0, 1.65, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

// =========================================================
// NEW ENEMY TYPES: HEAVY GUNSHIP, SHIELD WALKER, INTERCEPTOR
// =========================================================

class HeavyGunship {
  constructor(y = 72) {
    this.x = WIDTH + 44;
    this.y = y;
    this.baseY = y;
    this.targetX = 355 + Math.random() * 55;
    this.hp = 120;
    this.maxHp = 120;
    this.radius = 24;
    this.age = 0;
    this.mount = new SweepingMount(26, 1.1);
    this.hitFlash = 0;
    this.dead = false;
  }

  hitTest(x, y, r) {
    return Math.abs(x - this.x) <= 28 + r && Math.abs(y - this.y) <= 17 + r;
  }

  takeDamage(dmg, world) {
    this.hp -= dmg;
    this.hitFlash = 0.08;
    this.x += 2.2; // Heavy armor impact recoil
    if (this.hp <= 0 && !this.dead) {
      this.dead = true;
      world.triggerHitstop(3);
      world.spawnExplosion(this.x, this.y, 28, true);
      world.registerKill(this.x, this.y, 600, 'HOVER-MECH DOWN!');
    }
  }

  update(dt, world) {
    this.age += dt;
    if (this.hitFlash > 0) this.hitFlash -= dt;
    if (this.drop && this.age < 1.15) {
      const u = this.age / 1.15;
      this.x = this.targetX + (1 - u) ** 2 * 69;
      this.y = -28 + (this.baseY + 37) * (1 - (1 - u) ** 3);
    } else if (this.age < (this.drop ? 6.4 : 9.5)) {
      this.x += (this.targetX - this.x) * Math.min(1, dt * 2.6);
      this.y = this.baseY + Math.sin(this.age * 2.1) * 14;
    } else {
      this.x -= 95 * dt;
    }

    if (this.hp < this.maxHp * 0.5 && Math.random() < 0.4) {
      world.spawnSmoke(this.x + 12, this.y - 4, -40, -18, 5);
    }

    const { px, py } = this.pose();
    this.mount.update(dt, world, px, py, 'gunship', this.age);
    if (this.x < -50) this.dead = true;
  }

  pose() {
    const tilt = Math.cos(this.age * 2.1) * .08;
    const x = Math.round(this.x);
    const y = Math.round(this.y);
    return {
      x, y, tilt,
      px: x - 5 * Math.cos(tilt) - 13.5 * Math.sin(tilt),
      py: y - 5 * Math.sin(tilt) + 13.5 * Math.cos(tilt),
    };
  }

  render(ctx, world) {
    const spr = world.sprites.heavyGunship;
    if (!spr) return;
    const sw = spr.width * .5;
    const { x: rx, y: ry, tilt: hoverTilt, px, py } = this.pose();

    ctx.save();
    ctx.translate(rx, ry);
    ctx.rotate(hoverTilt);

    // Hand-drawn pixel-art cyan wing-binder plasma plumes
    const cThr = world.sprites.fxThrusterCyan;
    if (cThr) {
      const sc = 0.62 + 0.14 * Math.sin(this.age * 40) + this.mount.kick * 0.04;
      const tw = Math.round(cThr.width * 0.5 * sc);
      const th = Math.round(cThr.height * 0.5 * sc);
      const flipY = Math.floor(this.age * 24) % 2 === 0 ? 1 : -1;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.translate(Math.round(sw * 0.32), -6);
      ctx.scale(-1, flipY);
      ctx.drawImage(cThr, -tw, Math.round(-th / 2), tw, th);
      ctx.restore();
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.translate(Math.round(sw * 0.3), 5);
      ctx.scale(-1, -flipY);
      ctx.drawImage(cThr, -Math.round(tw * 0.8), Math.round(-th * 0.4), Math.round(tw * 0.8), Math.round(th * 0.8));
      ctx.restore();
    }

    const body = this.hitFlash > 0 ? world.sprites.whiteMasks?.heavyGunship || spr : spr;
    // Split the underslung cannon from the body along the wing root.
    ctx.drawImage(body, 0, 0, 125, 57, -31, -19, 62.5, 28.5);
    ctx.drawImage(body, 68, 57, 57, 19, 3, 9.5, 28.5, 9.5);
    ctx.restore();
    this.mount.render(ctx, world.sprites, px, py, body, 57, 68, 19, 4);
  }
}

class ShieldWalker {
  constructor(x) {
    this.x = x;
    this.y = TRAIN_DECK_Y - 22;
    this.hp = 95;
    this.maxHp = 95;
    this.radius = 20;
    this.age = 0;
    this.shieldUp = true;
    this.stateTimer = 1.85;
    this.burstLeft = 0;
    this.burstIndex = 0;
    this.burstCd = 0;
    this.aimPitch = -0.07; // Smooth torso/cannon tilt matching shield pose & firing arc
    this.fireRecoil = 0;
    this.muzzleFlash = 0;
    this.hitFlash = 0;
    this.dead = false;
  }

  hitTest(x, y, r) {
    return Math.abs(x - this.x) <= 18 + r && Math.abs(y - this.y) <= 21 + r;
  }

  takeDamage(dmg, world, heavy = false, hx = null) {
    // Front cyan riot shield deflects 70% of non-heavy frontal shots while shield is raised!
    const fromFront = hx !== null && hx < this.x - 4;
    if (this.shieldUp && fromFront && !heavy) {
      this.hp -= dmg * 0.3;
      world.spawnSparks(this.x - 16, this.y, 4, PALETTE.c2);
      audio.playShieldDeflect?.();
    } else {
      this.hp -= dmg;
      this.hitFlash = 0.08;
    }

    if (this.hp <= 0 && !this.dead) {
      this.dead = true;
      world.spawnExplosion(this.x, this.y, 22, true);
      world.registerKill(this.x, this.y, 550, 'STRIDER DOWN!');
    }
  }

  update(dt, world) {
    this.age += dt;
    if (this.hitFlash > 0) this.hitFlash -= dt;
    if (this.fireRecoil > 0) this.fireRecoil = Math.max(0, this.fireRecoil - dt * 28);
    if (this.muzzleFlash > 0) this.muzzleFlash = Math.max(0, this.muzzleFlash - dt);

    const spd = this.x > 340 ? 64 : this.x > 190 ? 22 : 48;
    this.x -= spd * dt;

    // Target torso/cannon pitch: braces forward when shielding, tilts up & sweeps down during fan spray!
    const targetPitch = this.shieldUp
      ? -0.07
      : clamp(0.28 - this.burstIndex * 0.08, -0.04, 0.28);
    this.aimPitch += (targetPitch - this.aimPitch) * Math.min(1, dt * 14);

    this.stateTimer -= dt;
    if (this.stateTimer <= 0 && this.x < WIDTH - 16 && this.x > world.player.x + 18) {
      this.shieldUp = !this.shieldUp;
      this.stateTimer = this.shieldUp ? 1.9 : 1.15;
      if (!this.shieldUp) {
        // Drops shield to spray a 5-round ballistic fan arc from its shoulder autocannon!
        this.burstLeft = 5;
        this.burstIndex = 0;
        this.burstCd = 0.12;
      } else {
        this.burstLeft = 0;
      }
    }

    // Spray straight-flying ballistic tracer bullets in a sweeping fan arc with matching cannon pitch & recoil
    if (!this.shieldUp && this.burstLeft > 0) {
      this.burstCd -= dt;
      if (this.burstCd <= 0 && this.x < WIDTH - 12 && this.x > world.player.x + 16) {
        // The painted barrel is already elevated by roughly eight degrees.
        const fireAng = Math.PI + this.aimPitch + .14;
        const speed = 142;
        const bob = -Math.abs(Math.sin(this.age * 9.5)) * 2.5;
        this.fireRecoil = 3.8;
        const [mx, my] = hardpoint(Math.round(this.x) + Math.round(this.fireRecoil),
          Math.round(this.y + 1 + bob), this.aimPitch, walkerBarrel);

        world.spawnEnemyBullet(
          mx,
          my,
          Math.cos(fireAng) * speed,
          Math.sin(fireAng) * speed,
          'tracer',
          3.4
        );
        if (this.burstIndex % 2 === 0) {
          world.spawnSmoke(mx - 2, my - 1, -22, -14, 3.0, true);
        }
        // Eject a spinning brass shell casing back-right from the shoulder cannon breech
        if (world.casings) {
          world.casings.push({
            x: mx + 14,
            y: my + 1,
            vx: 36 + Math.random() * 28,
            vy: -55 - Math.random() * 25,
            rot: Math.random() * 6,
            vrot: 10 + Math.random() * 8,
            life: 0.75,
          });
        }
        this.muzzleFlash = 0.085;
        this.burstIndex++;
        this.burstLeft--;
        this.burstCd = 0.095;
      }
    }

    if (this.x < -36) this.dead = true;
  }

  render(ctx, world) {
    const spr = world.sprites.shieldWalker;
    const parts = world.sprites.walkerParts;
    if (!spr) return;
    const sw = spr.width * 0.5;
    const sh = spr.height * 0.5;
    const stride = this.age * 9.5;
    const bob = -Math.abs(Math.sin(stride)) * 2.5;
    const rx = Math.round(this.x);
    const ry = Math.round(TRAIN_DECK_Y - sh / 2 + 1 + bob);

    glow(ctx, 'shade', rx, TRAIN_DECK_Y, 18, 3, .63);

    ctx.save();
    ctx.translate(rx, ry);

    if (parts) {
      const sSin = Math.sin(stride);
      const sCos = Math.cos(stride);
      // Articulated hydraulic back & front legs
      ctx.save();
      ctx.translate(sw * 0.14 + sSin * 3.8, sh * 0.14 + Math.min(0, sCos * 2.4));
      ctx.rotate(-sSin * 0.22);
      ctx.drawImage(parts.backLeg, -parts.backLeg.width * 0.25, 0, parts.backLeg.width * 0.5, parts.backLeg.height * 0.5);
      ctx.restore();

      ctx.save();
      ctx.translate(-sw * 0.12 - sSin * 3.8, sh * 0.14 + Math.min(0, -sCos * 2.4));
      ctx.rotate(sSin * 0.22);
      ctx.drawImage(parts.frontLeg, -parts.frontLeg.width * 0.25, 0, parts.frontLeg.width * 0.5, parts.frontLeg.height * 0.5);
      ctx.restore();

      // Upper torso + shoulder autocannon smoothly pitches up & sweeps down with recoil kick!
      ctx.save();
      ctx.translate(Math.round(this.fireRecoil), 0);
      ctx.rotate(this.aimPitch);
      ctx.drawImage(parts.torso, Math.round(-sw / 2), Math.round(-sh / 2), parts.torso.width * 0.5, parts.torso.height * 0.5);

      // Hand-drawn muzzle flash right on the shoulder autocannon tip when firing!
      if (this.muzzleFlash > 0) {
        const mf = world.sprites.fxMuzzleFlash;
        const alpha = clamp(this.muzzleFlash / 0.095, 0, 1);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = alpha;
        ctx.translate(walkerBarrel.x, walkerBarrel.y);
        ctx.rotate(.14);
        ctx.scale(-1, this.burstIndex % 2 === 0 ? 1 : -1);
        if (mf) {
          const fw = Math.round(mf.width * 0.38);
          const fh = Math.round(mf.height * 0.38);
          ctx.drawImage(mf, -4, Math.round(-fh / 2), fw, fh);
        } else {
          const mg = ctx.createRadialGradient(0, 0, 1, 0, 0, 10);
          mg.addColorStop(0, '#ffffff');
          mg.addColorStop(0.5, 'rgba(255, 175, 50, 0.9)');
          mg.addColorStop(1, 'rgba(255, 100, 15, 0)');
          ctx.fillStyle = mg;
          ctx.beginPath();
          ctx.arc(0, 0, 10, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
      ctx.restore();
    } else {
      ctx.drawImage(spr, Math.round(-sw / 2), Math.round(-sh / 2), sw, sh);
    }

    // Curved glowing cyan plasma energy shield arc when raised (no rigid vertical rectangle!)
    if (this.shieldUp) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      const shAlpha = 0.45 + 0.2 * Math.sin(this.age * 16);
      const sx = -sw / 2 + 2;
      ctx.strokeStyle = `rgba(0, 229, 255, ${(shAlpha * 0.55).toFixed(3)})`;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(sx + 10, 0, 18, Math.PI * 0.68, Math.PI * 1.32);
      ctx.stroke();
      ctx.strokeStyle = `rgba(180, 252, 255, ${(shAlpha * 0.95).toFixed(3)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(sx + 10, 0, 18, Math.PI * 0.72, Math.PI * 1.28);
      ctx.stroke();
      ctx.restore();
    }

    if (this.hitFlash > 0) {
      const wm = world.sprites.whiteMasks?.shieldWalker || spr;
      ctx.save();
      ctx.globalAlpha = 0.85;
      ctx.drawImage(wm, Math.round(-sw / 2), Math.round(-sh / 2), sw, sh);
      ctx.restore();
    }
    ctx.restore();
  }
}

class Interceptor {
  constructor(x, y) {
    this.x = x;
    this.y = y;
    this.baseY = y;
    this.hp = 30;
    this.maxHp = 30;
    this.radius = 12;
    this.age = 0;
    this.fired = false;
    this.recoil = 0;
    this.muzzleFlash = 0;
    this.hitFlash = 0;
    this.dead = false;
  }

  hitTest(x, y, r) {
    return Math.abs(x - this.x) <= 18 + r && Math.abs(y - this.y) <= 10 + r;
  }

  takeDamage(dmg, world) {
    this.hp -= dmg;
    this.hitFlash = 0.07;
    this.x += 3.8; // Crisp aerial stagger on hit
    if (this.hp <= 0 && !this.dead) {
      this.dead = true;
      world.spawnExplosion(this.x, this.y, 14, false);
      world.registerKill(this.x, this.y, 300);
    }
  }

  update(dt, world) {
    this.age += dt;
    if (this.hitFlash > 0) this.hitFlash -= dt;
    if (this.recoil > 0) this.recoil = Math.max(0, this.recoil - dt * 20);
    if (this.muzzleFlash > 0) this.muzzleFlash = Math.max(0, this.muzzleFlash - dt);
    this.x -= 195 * dt;
    this.y = this.baseY + Math.sin(this.age * 5.2) * 20;

    // Fires a forward-left magenta spread burst from its twin plasma rail-cannons while ahead of the player
    if (!this.fired && this.x < 350 && this.x > Math.max(160, world.player.x + 28)) {
      this.fired = true;
      this.recoil = 3.8;
      this.muzzleFlash = 0.14;
      const pitch = clamp(-Math.cos(this.age * 5.2) * 0.24, -0.28, 0.28);
      const [mx, my] = hardpoint(Math.round(this.x + this.recoil), Math.round(this.y), pitch, interceptorEmitter);
      for (let i = -1; i <= 1; i++) {
        const a = Math.PI + pitch + i * .24;
        world.spawnEnemyBullet(mx, my, Math.cos(a) * 105, Math.sin(a) * 105, 'magenta', 3.4);
      }
    }

    if (this.x < -40) this.dead = true;
  }

  render(ctx, world) {
    const spr = world.sprites.interceptor;
    if (!spr) return;
    const sw = spr.width * 0.5;
    const sh = spr.height * 0.5;
    const pitch = clamp(-Math.cos(this.age * 5.2) * 0.24, -0.28, 0.28);
    const rx = Math.round(this.x + this.recoil);
    const ry = Math.round(this.y);

    ctx.save();
    ctx.translate(rx, ry);
    ctx.rotate(pitch);

    // Hand-drawn pixel-art interceptor exhaust
    const iThr = world.sprites.fxThrusterOrange;
    if (iThr) {
      const sc = 0.65 + 0.16 * Math.sin(this.age * 52);
      const tw = Math.round(iThr.width * 0.5 * sc);
      const th = Math.round(iThr.height * 0.5 * sc);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.translate(Math.round(sw * 0.32), 0);
      ctx.scale(-1, Math.floor(this.age * 28) % 2 === 0 ? 1 : -1);
      ctx.drawImage(iThr, -tw, Math.round(-th / 2), tw, th);
      ctx.restore();
    }

    ctx.drawImage(spr, Math.round(-sw / 2), Math.round(-sh / 2), sw, sh);

    // Pre-fire magenta plasma rail charge glow & release flash right on the twin rail-cannon tips
    const canCharge = !this.fired && this.x < 425 && this.x > Math.max(160, world.player.x + 28);
    const charge = canCharge ? clamp((425 - this.x) / 75, 0, 1) : 0;
    emitterLight(ctx, interceptorEmitter, 'pink', charge, this.muzzleFlash / .14);

    if (this.hitFlash > 0) {
      const wm = world.sprites.whiteMasks?.interceptor || spr;
      ctx.save();
      ctx.globalAlpha = 0.85;
      ctx.drawImage(wm, Math.round(-sw / 2), Math.round(-sh / 2), sw, sh);
      ctx.restore();
    }
    ctx.restore();
  }
}

// =========================================================
// MID-BOSS: KILN-04 (Bipedal Loader with Destructible Rear Fuel Tank)
// =========================================================

class Kiln04MidBoss {
  constructor() {
    this.name = 'MID-BOSS: KILN-04';
    this.x = WIDTH + 54;
    this.y = TRAIN_DECK_Y - 32;
    this.facing = -1; // -1 facing left, +1 facing right
    this.hp = 1350;
    this.maxHp = 1350;
    this.tankHp = 360;
    this.tankMaxHp = this.tankHp;
    this.radius = 28;

    this.state = 'enter'; // enter, flame, telegraph, dash, recover
    this.stateTimer = 1.1;
    this.fireTimer = 0;
    this.mortarTimer = 0.8;
    this.dashTrailCd = 0;
    this.age = 0;
    this.hitFlash = 0;
    this.tankFlash = 0;
    this.flameFlare = 0;
    this.mortarFlare = 0;
    this.gunRecoil = 0;
    this.dead = false;
  }

  getTankCenter() {
    // Rear fuel tank sits opposite the facing direction
    return {
      x: this.x - this.facing * 24,
      y: this.y - 2,
    };
  }

  getTargetPoints() {
    const t = this.getTankCenter();
    return [
      { x: t.x, y: t.y },
      { x: this.x, y: this.y },
    ];
  }

  hitTest(x, y, r) {
    const t = this.getTankCenter();
    const hitTank = Math.abs(x - t.x) <= 9 + r && Math.abs(y - t.y) <= 12 + r;
    const hitBody = Math.abs(x - this.x) <= 20 + r && Math.abs(y - this.y) <= 20 + r;
    return hitTank || hitBody;
  }

  takeDamage(dmg, world, heavy = false, hx = null, hy = null) {
    if (this.dead) return;
    const t = this.getTankCenter();
    const hitTank = hx !== null && Math.abs(hx - t.x) <= 12 && Math.abs(hy - t.y) <= 14;

    if (hitTank) {
      this.tankHp -= dmg * 1.2;
      this.tankFlash = 0.09;
      world.spawnSparks(t.x, t.y, 4, PALETTE.f2);
      if (this.tankHp <= 0) {
        // INSTANT KILL BONUS!
        this.dead = true;
        this.hp = 0;
        audio.playArmorBreak();
        world.triggerHitstop(2);
        world.triggerFlash(0.35, PALETTE.f2);
        world.spawnExplosion(t.x, t.y, 16, false, true);
        world.spawnExplosion(this.x, this.y, 24, true, true);
        world.partBreaks++;
        world.cancelEnemyBullets(50);
        world.registerKill(this.x, this.y - 16, 5000, 'FUEL TANK INSTA-KILL!');
        return;
      }
    } else {
      this.hp -= dmg;
      this.hitFlash = 0.07;
      if (this.hp <= 0) {
        this.dead = true;
        world.triggerHitstop(2);
        world.spawnExplosion(this.x, this.y, 24, true, true);
        world.cancelEnemyBullets(50);
        world.registerKill(this.x, this.y - 12, 2500, 'KILN-04 DOWN!');
      }
    }
  }

  update(dt, world) {
    this.age += dt;
    if (this.hitFlash > 0) this.hitFlash -= dt;
    if (this.tankFlash > 0) this.tankFlash -= dt;
    if (this.flameFlare > 0) this.flameFlare = Math.max(0, this.flameFlare - dt);
    if (this.mortarFlare > 0) this.mortarFlare = Math.max(0, this.mortarFlare - dt);
    if (this.gunRecoil > 0) this.gunRecoil = Math.max(0, this.gunRecoil - dt * 16);

    // Damaged smoke trail
    if ((this.hp < this.maxHp * 0.5 || this.tankHp < this.tankMaxHp * 0.5) && Math.random() < 0.35) {
      const t = this.getTankCenter();
      world.spawnSmoke(t.x, t.y - 6, -35, -28, 5);
    }

    this.stateTimer -= dt;

    if (this.state === 'enter') {
      this.x += (385 - this.x) * Math.min(1, dt * 4);
      if (this.stateTimer <= 0) {
        this.state = 'flame';
        this.stateTimer = 2.8;
        this.fireTimer = 0.2;
        this.mortarTimer = 0.75;
      }
    } else if (this.state === 'flame') {
      // Twin sweeping flame-jet arcs from flamethrower nozzle + aimed 3-way dorsal furnace mortar bursts!
      this.facing = world.player.x < this.x ? -1 : 1;
      const bob = -Math.abs(Math.sin(this.age * 7)) * 1.8;
      const torsoLean = Math.sin(this.age * 5) * 0.03;
      const cosL = Math.cos(torsoLean);
      const sinL = Math.sin(torsoLean);
      this.fireTimer -= dt;
      if (this.fireTimer <= 0) {
        this.fireTimer = 0.14;
        this.flameFlare = 0.16;
        this.gunRecoil = 2.4;
        // Exact flamethrower nozzle world position matching facing, torsoLean & stride bob
        const lx = -30;
        const ly = 1;
        const rxOff = lx * cosL - ly * sinL;
        const ryOff = lx * sinL + ly * cosL;
        const nx = this.x + (this.facing === -1 ? rxOff : -rxOff);
        const ny = this.y + bob + ryOff;

        const sweep = Math.sin(this.age * 4.2) * 0.62 - 0.16;
        const baseAng = this.facing === -1 ? Math.PI - sweep : sweep;
        const spd = 124;
        for (const off of [-0.13, 0.13]) {
          world.spawnEnemyBullet(
            nx,
            ny,
            Math.cos(baseAng + off) * spd,
            Math.sin(baseAng + off) * spd,
            'flame',
            4.2
          );
        }
        world.spawnSparks(nx, ny, 2, PALETTE.f2, this.facing * 52, -16);
        if (Math.random() < 0.65) {
          world.spawnSmoke(nx, ny, this.facing * 24, -18, 3.6);
        }
      }
      this.mortarTimer -= dt;
      if (this.mortarTimer <= 0) {
        this.mortarTimer = 0.9;
        this.mortarFlare = 0.2;
        const vx = this.x + this.facing * 2;
        const vy = this.y + bob - 18;
        const aim = Math.atan2(world.player.y - vy, world.player.x - vx);
        for (let i = -1; i <= 1; i++) {
          const a = aim + i * 0.22;
          world.spawnEnemyBullet(vx, vy, Math.cos(a) * 116, Math.sin(a) * 116, 'flame', 3.8);
        }
        world.spawnSparks(vx, vy, 5, PALETTE.y2, 0, -45);
        world.spawnSmoke(vx, vy, -12, -26, 4.6);
      }
      if (this.stateTimer <= 0) {
        // Commit to the opposite buffer before drawing the route. Following
        // the player here could turn a return trip into a near-instant slam.
        this.facing = this.x > WIDTH / 2 ? -1 : 1;
        this.dashEnd = this.facing < 0 ? 56 : WIDTH - 56;
        this.state = 'telegraph';
        this.stateTimer = 0.75;
        audio.playWarning();
      }
    } else if (this.state === 'telegraph') {
      // Lock facing direction & rev up sparks
      if (Math.random() < 0.6) {
        world.spawnSparks(this.x, TRAIN_DECK_Y - 2, 2, PALETTE.y2);
      }
      if (this.stateTimer <= 0) {
        this.state = 'dash';
        this.stateTimer = Math.abs(this.dashEnd - this.x) / 350;
        this.dashTrailCd = 0.12;
        world.addShake(5, this.facing, 0);
      }
    } else if (this.state === 'dash') {
      // Fast horizontal loader charge across the train roof with rising flame embers!
      this.x += this.facing * 350 * dt;
      this.dashTrailCd -= dt;
      if (this.dashTrailCd <= 0) {
        this.dashTrailCd = 0.16;
        world.spawnEnemyBullet(
          this.x - this.facing * 14,
          TRAIN_DECK_Y - 12,
          -this.facing * 32,
          -105,
          'flame',
          3.8
        );
      }
      if (Math.random() < 0.7) {
        world.spawnSmoke(this.x - this.facing * 18, TRAIN_DECK_Y - 4, -this.facing * 40, -18, 5);
      }
      if (this.stateTimer <= 0) {
        this.x = this.dashEnd;
        world.addShake(6, 0, 1);
        for (let i = 0; i < 5; i++) {
          const a = -Math.PI * 0.85 + (i / 4) * Math.PI * 0.7;
          world.spawnEnemyBullet(this.x, this.y - 8, Math.cos(a) * 112, Math.sin(a) * 112, 'flame', 3.8);
        }
        this.state = 'recover';
        this.stateTimer = 1.25;
      }
    } else if (this.state === 'recover') {
      // Keeps facing away briefly so player can punish the rear fuel tank!
      if (this.stateTimer <= 0) {
        this.facing = world.player.x < this.x ? -1 : 1;
        this.state = 'flame';
        this.stateTimer = 2.6;
        this.mortarTimer = 0.7;
      }
    }
  }

  getHudHealthRatio() {
    return clamp(this.hp / this.maxHp, 0, 1);
  }

  render(ctx, world) {
    const spr = world.sprites.kilnBoss;
    const parts = world.sprites.kilnParts;
    if (!spr) return;
    const strideFreq = this.state === 'dash' ? 24 : 7;
    const stride = this.age * strideFreq;
    const bob = -Math.abs(Math.sin(stride)) * (this.state === 'dash' ? 3.5 : 1.8);
    const vibX = this.state === 'telegraph' ? (Math.random() - 0.5) * 3.5 : 0;
    const rx = Math.round(this.x + vibX);
    const ry = Math.round(this.y + bob);

    glow(ctx, 'shade', rx, TRAIN_DECK_Y, 30, 4, .7);

    ctx.save();
    ctx.translate(rx, ry);
    if (this.facing === 1) {
      ctx.scale(-1, 1);
    }

    const sw = spr.width * 0.5;
    const sh = spr.height * 0.5;

    if (parts) {
      const sSin = Math.sin(stride);
      const sCos = Math.cos(stride);
      const amp = this.state === 'dash' ? 6.5 : 2.5;
      // Pumping heavy piston legs
      ctx.save();
      ctx.translate(sw * 0.14 + sSin * amp, sh * 0.16 + Math.min(0, sCos * 3));
      ctx.rotate(-sSin * (this.state === 'dash' ? 0.3 : 0.14));
      ctx.drawImage(parts.backLeg, -parts.backLeg.width * 0.25, 0, parts.backLeg.width * 0.5, parts.backLeg.height * 0.5);
      ctx.restore();

      ctx.save();
      ctx.translate(-sw * 0.12 - sSin * amp, sh * 0.16 + Math.min(0, -sCos * 3));
      ctx.rotate(sSin * (this.state === 'dash' ? 0.3 : 0.14));
      ctx.drawImage(parts.frontLeg, -parts.frontLeg.width * 0.25, 0, parts.frontLeg.width * 0.5, parts.frontLeg.height * 0.5);
      ctx.restore();

      // Heaving heavy tactical torso (leans forward during charge, kicks slightly on flame bursts!)
      ctx.save();
      const torsoLean = this.state === 'dash' ? -0.14 : this.state === 'telegraph' ? 0.08 : Math.sin(this.age * 5) * 0.03;
      ctx.translate(Math.round(this.gunRecoil), 0);
      ctx.rotate(torsoLean);
      ctx.drawImage(parts.torso, Math.round(-sw / 2), Math.round(-sh / 2), parts.torso.width * 0.5, parts.torso.height * 0.5);

      // Glowing furnace nozzle flare + barrel vent heat & dorsal mortar vent telegraph/flare
      const telegraphPulse = this.state === 'telegraph' ? 0.45 + 0.35 * Math.sin(this.age * 28) : 0;
      const nozzleIntensity = Math.max(
        this.flameFlare > 0 ? clamp(this.flameFlare / 0.16, 0, 1) : 0,
        this.state === 'flame' ? 0.35 + 0.15 * Math.sin(this.age * 32) : 0,
        telegraphPulse * 0.7
      );
      if (nozzleIntensity > 0.02) {
        const nx = Math.round(-sw * 0.45);
        const ny = Math.round(sh * 0.02);
        const rad = 7 + nozzleIntensity * 9;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        // Molten furnace mouth flare
        const fg = ctx.createRadialGradient(nx, ny, 1, nx, ny, rad);
        fg.addColorStop(0, `rgba(255, 255, 225, ${(nozzleIntensity * 0.95).toFixed(3)})`);
        fg.addColorStop(0.38, `rgba(255, 150, 25, ${(nozzleIntensity * 0.78).toFixed(3)})`);
        fg.addColorStop(0.75, `rgba(255, 65, 10, ${(nozzleIntensity * 0.35).toFixed(3)})`);
        fg.addColorStop(1, 'rgba(255, 40, 0, 0)');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(nx, ny, rad, 0, Math.PI * 2);
        ctx.fill();
        // Glowing furnace coil along barrel vent
        const vx = Math.round(-sw * 0.30);
        const vg = ctx.createRadialGradient(vx, ny, 0.5, vx, ny, 7);
        vg.addColorStop(0, `rgba(255, 210, 90, ${(nozzleIntensity * 0.55).toFixed(3)})`);
        vg.addColorStop(1, 'rgba(255, 80, 0, 0)');
        ctx.fillStyle = vg;
        ctx.beginPath();
        ctx.arc(vx, ny, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      const mortarCharging = this.state === 'flame' && this.mortarTimer < 0.26;
      if (mortarCharging || this.mortarFlare > 0 || telegraphPulse > 0) {
        const mRatio = Math.max(
          this.mortarFlare > 0 ? clamp(this.mortarFlare / 0.2, 0, 1) : 0,
          mortarCharging ? clamp(1 - this.mortarTimer / 0.26, 0, 1) * 0.75 : 0,
          telegraphPulse * 0.65
        );
        const mx = -2;
        const my = -18;
        const rad = 5 + mRatio * 8;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const mg = ctx.createRadialGradient(mx, my, 0.8, mx, my, rad);
        mg.addColorStop(0, `rgba(255, 252, 210, ${(mRatio * 0.95).toFixed(3)})`);
        mg.addColorStop(0.45, `rgba(255, 130, 20, ${(mRatio * 0.75).toFixed(3)})`);
        mg.addColorStop(1, 'rgba(255, 50, 0, 0)');
        ctx.fillStyle = mg;
        ctx.beginPath();
        ctx.arc(mx, my, rad, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    } else {
      ctx.drawImage(spr, Math.round(-sw / 2), Math.round(-sh / 2), sw, sh);
    }

    if (this.hitFlash > 0) {
      const wm = world.sprites.whiteMasks?.kilnBoss || spr;
      ctx.save();
      ctx.globalAlpha = 0.82;
      ctx.drawImage(wm, Math.round(-sw / 2), Math.round(-sh / 2), sw, sh);
      ctx.restore();
    } else if (this.tankFlash > 0) {
      const wm = world.sprites.whiteMasks?.kilnBoss || spr;
      ctx.save();
      ctx.globalAlpha = 0.85;
      ctx.drawImage(wm, Math.round(-sw / 2), Math.round(-sh / 2), sw, sh);
      ctx.restore();
    }
    ctx.restore();
  }

  // Keep the warning on the roof so it does not obscure airborne hazards.
  drawDashPath(ctx) {
    const d = this.facing;
    const distance = Math.abs(this.dashEnd - this.x);
    const progress = clamp(1 - this.stateTimer / 0.75, 0, 1);
    ctx.save();
    ctx.translate(this.x, TRAIN_DECK_Y - 8);
    ctx.scale(d, 1);
    ctx.fillStyle = '#200e16bb';
    ctx.fillRect(22, -5, distance - 22, 10);
    ctx.fillStyle = '#ff6933';
    ctx.fillRect(22, 5, distance - 22, 1);
    ctx.fillRect(distance - 2, -12, 2, 18);
    for (let x = 25 + Math.floor(progress * 75) % 15; x < distance - 8; x += 15) {
      ctx.fillStyle = progress > .76 ? '#fff5bc' : '#ffae3b';
      for (let i = -3; i <= 3; i++) ctx.fillRect(x - Math.abs(i), i, 3, 1);
    }
    ctx.restore();
  }

  // Drawn on top combat layer so weak-point brackets stay readable above Solar Obliterator & explosions!
  renderWeakpointHud(ctx) {
    if (this.state === 'telegraph') this.drawDashPath(ctx);
    const t = this.getTankCenter();
    const tx = Math.round(t.x);
    const ty = Math.round(t.y);
    const tRatio = clamp(this.tankHp / this.tankMaxHp, 0, 1);
    ctx.save();
    const bx = tx - 11;
    const by = ty - 13;
    const bw = 22;
    const bh = 26;
    ctx.fillStyle = this.tankFlash > 0 ? '#ffffff' : PALETTE.y3;
    ctx.fillRect(bx, by, 5, 1);
    ctx.fillRect(bx, by, 1, 5);
    ctx.fillRect(bx + bw - 5, by, 5, 1);
    ctx.fillRect(bx + bw - 1, by, 1, 5);
    ctx.fillRect(bx, by + bh - 1, 5, 1);
    ctx.fillRect(bx, by + bh - 5, 1, 5);
    ctx.fillRect(bx + bw - 5, by + bh - 1, 5, 1);
    ctx.fillRect(bx + bw - 1, by + bh - 5, 1, 5);
    // Mini tank HP bar
    ctx.fillStyle = 'rgba(0,0,0,0.85)';
    ctx.fillRect(tx - 12, ty - 20, 24, 3);
    ctx.fillStyle = PALETTE.y3;
    ctx.fillRect(tx - 11, ty - 19, Math.round(22 * tRatio), 1);
    if (Math.floor(this.age * 6) % 2 === 0) {
      ctx.font = 'bold 6px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#000000';
      ctx.fillText('▼ TANK', tx + 1, ty - 21);
      ctx.fillStyle = PALETTE.y3;
      ctx.fillText('▼ TANK', tx, ty - 22);
    }
    ctx.restore();
  }
}

// =========================================================
// STAGE 1 BOSS: IRONCLAD LEVIATHAN (Multi-Part Locomotive Fortress)
// =========================================================

// Shootable Enemy Seeker Missile fired by Ironclad Leviathan's Missile Pod!
class LeviathanMissile {
  constructor(x, y, initAngle = Math.PI) {
    this.x = x;
    this.y = y;
    this.launchAngle = initAngle;
    // Start with slower tube-ejection speed so the rocket visibly slides straight out of the horizontal 6-tube pod!
    this.vx = Math.cos(initAngle) * 72;
    this.vy = Math.sin(initAngle) * 72;
    this.railClearTime = 0.22;
    this.ignited = false;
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

    const p = world.player;
    const cur = Math.atan2(this.vy, this.vx);
    if (this.age < this.railClearTime) {
      // Phase 1: Straight tube-ejection along the launcher axis (zero premature turning!)
      const spd = Math.min(118, Math.hypot(this.vx, this.vy) + 190 * dt);
      this.vx = Math.cos(this.launchAngle) * spd;
      this.vy = Math.sin(this.launchAngle) * spd;
      if (Math.random() < 0.75) {
        world.spawnSmoke(
          this.x - Math.cos(this.launchAngle) * 6,
          this.y - Math.sin(this.launchAngle) * 6,
          -Math.cos(this.launchAngle) * 32,
          -Math.sin(this.launchAngle) * 32,
          3.4,
          true
        );
      }
    } else {
      if (!this.ignited) {
        this.ignited = true;
        // Crisp booster ignition burst once clear of the pod tube!
        world.spawnSmoke(
          this.x - Math.cos(cur) * 8,
          this.y - Math.sin(cur) * 8,
          -Math.cos(cur) * 44,
          -Math.sin(cur) * 44,
          4.2,
          true
        );
      }
      if (this.age < 2.4 && !world.gameOver && !p.isDying) {
        const desired = Math.atan2(p.y - this.y, p.x - this.x);
        let diff = desired - cur;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const turn = clamp(diff, -2.35 * dt, 2.35 * dt);
        const spd = Math.min(182, Math.hypot(this.vx, this.vy) + 110 * dt);
        const na = cur + turn;
        this.vx = Math.cos(na) * spd;
        this.vy = Math.sin(na) * spd;
      }
      if (Math.random() < 0.5) {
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

class IroncladLeviathan {
  constructor() {
    this.name = 'BOSS: IRONCLAD LEVIATHAN';
    this.x = WIDTH + 80;
    this.y = TRAIN_DECK_Y - 58;
    this.radius = 52;

    // Phase 1 destructible parts
    this.gatlingHp = 720;
    this.gatlingMaxHp = 720;
    this.gatlingAlive = true;
    this.gatlingFlash = 0;

    this.missileHp = 680;
    this.missileMaxHp = 680;
    this.missileAlive = true;
    this.missileFlash = 0;

    // Phase 2 exposed reactor core
    this.phase = 1;
    this.coreHp = 820;
    this.coreMaxHp = 820;
    this.coreFlash = 0;

    this.age = 0;
    this.gatlingCd = 1.05;
    this.missileCd = 2.0;
    this.coreCd = 0.25;
    this.gatlingRecoil = 0;
    this.gatlingFlashTimer = 0;
    this.missileRecoil = 0;
    this.missileLaunchFlash = 0;
    this.corePulse = 0;
    this.spiralAngle = 0;
    this.dead = false;
    this.dyingTimer = 0;
    this.dyingBlastCd = 0;
    this.armorFeedbackCd = 0;
  }

  getGatlingPos() {
    return { x: this.x - 42, y: this.y - 24 };
  }

  getMissilePos() {
    return { x: this.x + 18, y: this.y - 44 };
  }

  getCorePos() {
    return { x: this.x - 18, y: this.y + 6 };
  }

  getTargetPoints() {
    const pts = [];
    if (this.gatlingAlive) pts.push(this.getGatlingPos());
    if (this.missileAlive) pts.push(this.getMissilePos());
    if (this.phase === 2) pts.push(this.getCorePos());
    return pts.length ? pts : [{ x: this.x, y: this.y }];
  }

  hitTest(x, y, r) {
    if (this.dyingTimer > 0) return false;
    if (this.gatlingAlive) {
      const g = this.getGatlingPos();
      if (Math.abs(x - g.x) <= 22 + r && Math.abs(y - g.y) <= 13 + r) return true;
    }
    if (this.missileAlive) {
      const m = this.getMissilePos();
      if (Math.abs(x - m.x) <= 18 + r && Math.abs(y - m.y) <= 14 + r) return true;
    }
    if (this.phase === 2) {
      const c = this.getCorePos();
      if (Math.abs(x - c.x) <= 18 + r && Math.abs(y - c.y) <= 18 + r) return true;
    }
    // Armored hull absorbs hits (sparks)
    return Math.abs(x - this.x) <= 56 + r && Math.abs(y - this.y) <= 52 + r;
  }

  takeDamage(dmg, world, heavy = false, hx = null, hy = null) {
    if (this.dead || this.dyingTimer > 0) return;

    const g = this.getGatlingPos();
    const m = this.getMissilePos();
    const c = this.getCorePos();

    // If AoE (Thermal Vent) with no specific impact point, damage active weakpoints
    if (hx === null || hy === null) {
      if (this.gatlingAlive) this._damageGatling(dmg * 0.75, world, true);
      if (this.missileAlive) this._damageMissile(dmg * 0.75, world, true);
      if (this.phase === 2) this._damageCore(dmg, world, true);
      return;
    }

    if (this.gatlingAlive && Math.abs(hx - g.x) <= 26 && Math.abs(hy - g.y) <= 18) {
      this._damageGatling(dmg, world, true);
      world.spawnSparks(hx, hy, 5, PALETTE.y3, -40, -20);
      return;
    }
    if (this.missileAlive && Math.abs(hx - m.x) <= 24 && Math.abs(hy - m.y) <= 20) {
      this._damageMissile(dmg, world, true);
      world.spawnSparks(hx, hy, 5, PALETTE.y3, -40, -25);
      return;
    }
    if (this.phase === 2 && Math.abs(hx - c.x) <= 26 && Math.abs(hy - c.y) <= 26) {
      this._damageCore(dmg, world, true);
      world.spawnSparks(hx, hy, 6, PALETTE.c2, -45, -20);
      return;
    }

    // Glancing hit on armored hull -> metallic grey ricochet sparks (NO white mount flash!)
    world.spawnSparks(hx, hy, 3, '#8b99b5', -75, -35);
    if (this.armorFeedbackCd <= 0) {
      this.armorFeedbackCd = 0.85;
      world.addFloatingText(hx, hy - 8, 'ARMOR', '#8b99b5', 0.55);
    }
    if (this.phase === 2) {
      this._damageCore(dmg * 0.25, world, false);
    } else if (this.gatlingAlive) {
      this._damageGatling(dmg * 0.15, world, false);
    } else if (this.missileAlive) {
      this._damageMissile(dmg * 0.15, world, false);
    }
  }

  _damageGatling(dmg, world, isDirect = true) {
    this.gatlingHp -= dmg;
    if (isDirect) this.gatlingFlash = 0.09;
    if (this.gatlingHp <= 0 && this.gatlingAlive) {
      this.gatlingAlive = false;
      this.gatlingHp = 0;
      const g = this.getGatlingPos();
      audio.playArmorBreak();
      world.triggerHitstop(3);
      world.addShake(9, 1, 0);
      world.spawnExplosion(g.x, g.y, 26, true);
      world.spawnDebrisSprite(world.sprites.leviathanGatlingArm, g.x, g.y, -45, -110, 0.5);
      world.partBreaks++;
      world.addScore(2500, g.x, g.y - 12, 'PART BREAK!', PALETTE.y3, false);
      this._checkPhase2(world);
    }
  }

  _damageMissile(dmg, world, isDirect = true) {
    this.missileHp -= dmg;
    if (isDirect) this.missileFlash = 0.09;
    if (this.missileHp <= 0 && this.missileAlive) {
      this.missileAlive = false;
      this.missileHp = 0;
      const m = this.getMissilePos();
      audio.playArmorBreak();
      world.triggerHitstop(3);
      world.addShake(9, 1, 0);
      world.spawnExplosion(m.x, m.y, 26, true);
      world.spawnDebrisSprite(world.sprites.leviathanMissilePod, m.x, m.y, -25, -130, 0.5);
      world.partBreaks++;
      world.addScore(2500, m.x, m.y - 12, 'PART BREAK!', PALETTE.y3, false);
      this._checkPhase2(world);
    }
  }

  _checkPhase2(world) {
    if (!this.gatlingAlive && !this.missileAlive && this.phase === 1) {
      this.phase = 2;
      const c = this.getCorePos();
      world.spawnDebrisSprite(world.sprites.leviathanCoreDoor, c.x, c.y, -75, -80, 0.5);
      world.spawnExplosion(c.x, c.y, 24, true);
      world.cancelEnemyBullets(50);
      world.triggerFlash(0.5, PALETTE.c2);
      world.showBanner('CORE EXPOSED!', 'DESTROY THE LEVIATHAN REACTOR', 2.4);
      audio.playWarning();
    }
  }

  _damageCore(dmg, world, isDirect = true) {
    this.coreHp -= dmg;
    if (isDirect) this.coreFlash = 0.09;
    if (this.coreHp <= 0 && this.dyingTimer <= 0) {
      this.coreHp = 0;
      this.dyingTimer = 1.8;
      this.dyingBlastCd = 0.08;
      world.enemyBullets.length = 0; // Clear all bullets on boss meltdown
      world.triggerHitstop(2);
      world.triggerFlash(0.38, '#ffffff');
      audio.playArmorBreak();
      world.showBanner('REACTOR MELTDOWN!', 'IRONCLAD LEVIATHAN DESTROYED', 2.6);
    }
  }

  getHudHealthRatio() {
    const total = this.gatlingMaxHp + this.missileMaxHp + this.coreMaxHp;
    const cur = this.gatlingHp + this.missileHp + this.coreHp;
    return clamp(cur / total, 0, 1);
  }

  update(dt, world) {
    this.age += dt;
    if (this.gatlingFlash > 0) this.gatlingFlash -= dt;
    if (this.missileFlash > 0) this.missileFlash -= dt;
    if (this.coreFlash > 0) this.coreFlash -= dt;
    if (this.armorFeedbackCd > 0) this.armorFeedbackCd -= dt;
    if (this.gatlingRecoil > 0) this.gatlingRecoil = Math.max(0, this.gatlingRecoil - dt * 18);
    if (this.gatlingFlashTimer > 0) this.gatlingFlashTimer = Math.max(0, this.gatlingFlashTimer - dt);
    if (this.missileRecoil > 0) this.missileRecoil = Math.max(0, this.missileRecoil - dt * 16);
    if (this.missileLaunchFlash > 0) this.missileLaunchFlash = Math.max(0, this.missileLaunchFlash - dt);
    if (this.corePulse > 0) this.corePulse = Math.max(0, this.corePulse - dt * 6.5);

    // Track sparks grinding along the speeding train roof
    if (Math.random() < 0.45) {
      world.spawnSparks(this.x - 35 + Math.random() * 80, TRAIN_DECK_Y - 1, 1, PALETTE.y2, -80, -25);
    }

    // Meltdown sequence (delta-time paced so it stays crisp at 60–144fps)
    if (this.dyingTimer > 0) {
      this.dyingTimer -= dt;
      this.x += 12 * dt;
      this.dyingBlastCd -= dt;
      if (this.dyingBlastCd <= 0) {
        this.dyingBlastCd = 0.24;
        world.spawnExplosion(
          this.x + (Math.random() - 0.5) * 80,
          this.y + (Math.random() - 0.5) * 64,
          10,
          false
        );
      }
      if (this.dyingTimer <= 0) {
        this.dead = true;
        world.cancelEnemyBullets(100);
        world.spawnExplosion(this.x, this.y, 26, true, true);
        world.registerKill(this.x, this.y, 10000, 'LEVIATHAN DOWN!');
        world.clearTime = world.stageTime;
        // Let the final boss detonation, blast pillar, and smoke clouds finish cleanly before showing final score!
        world.victoryDelay = 1.65;
        world.player.invulnTimer = Math.max(world.player.invulnTimer, 2.0);
      }
      return;
    }

    // Roll into arena from right, then heave rhythmically with the speeding train
    const targetX = 398 + Math.sin(this.age * 1.1) * 14;
    this.x += (targetX - this.x) * Math.min(1, dt * 2.5);

    // Smokestack exhaust + damaged part smoke trails
    if (Math.random() < 0.45) {
      world.spawnSmoke(this.x - 16, this.y - 56, -75, -24, 6);
      world.spawnSmoke(this.x + 12, this.y - 54, -80, -28, 7);
    }
    if (!this.gatlingAlive || this.gatlingHp < this.gatlingMaxHp * 0.5) {
      const g = this.getGatlingPos();
      if (Math.random() < 0.45) world.spawnSmoke(g.x, g.y, -55, -25, 5);
    }
    if (!this.missileAlive || this.missileHp < this.missileMaxHp * 0.5) {
      const m = this.getMissilePos();
      if (Math.random() < 0.45) world.spawnSmoke(m.x, m.y, -50, -30, 5);
    }
    if (this.phase === 2 && this.coreHp < this.coreMaxHp * 0.65 && Math.random() < 0.55) {
      const c = this.getCorePos();
      world.spawnSmoke(c.x, c.y, -60, -20, 6);
    }

    // Phase 1 Attacks
    if (this.phase === 1) {
      if (this.gatlingAlive) {
        this.gatlingCd -= dt;
        if (this.gatlingCd <= 0) {
          this.gatlingCd = 0.98;
          this.gatlingRecoil = 6.0;
          this.gatlingFlashTimer = 0.13;
          const g = this.getGatlingPos();
          const mx = g.x - 23;
          const my = g.y;
          const aim = Math.atan2(world.player.y - my, world.player.x - mx);
          // Physical rotary gatling gun fires brass-amber tracer shells from exact triple-barrel tips + ejects casings!
          for (let i = -2; i <= 2; i++) {
            const a = aim + i * 0.16;
            world.spawnEnemyBullet(
              mx,
              my + (i % 2) * 1.5,
              Math.cos(a) * 124,
              Math.sin(a) * 124,
              'tracer',
              3.5
            );
          }
          world.spawnSmoke(mx - 2, my, -30, -12, 4.0, true);
          if (world.casings) {
            for (let c = 0; c < 2; c++) {
              world.casings.push({
                x: g.x - 4,
                y: g.y - 4,
                vx: 30 + Math.random() * 28,
                vy: -52 - Math.random() * 24,
                rot: Math.random() * 6,
                vrot: 10 + Math.random() * 8,
                life: 0.75,
              });
            }
          }
        }
      }
      if (this.missileAlive) {
        this.missileCd -= dt;
        if (this.missileCd <= 0) {
          this.missileCd = 2.35;
          this.missileRecoil = 5.0;
          this.missileLaunchFlash = 0.2;
          const m = this.getMissilePos();
          let activeMissiles = 0;
          for (const e of world.enemies) {
            if (!e.dead && e instanceof LeviathanMissile) activeMissiles++;
          }
          if (activeMissiles < 3) {
            // Dedicated Missile Pod fires shootable enemy seeker rockets with tube ignition & backblast!
            audio.playMissileLock?.();
            audio.playMissileLaunch();
            const toFire = Math.min(2, 3 - activeMissiles);
            for (let i = 0; i < toFire; i++) {
              // Launch straight horizontally LEFT out of the 6-tube missile box before igniting & curving!
              const ang = Math.PI + (i === 0 ? 0.05 : -0.05);
              const tx = m.x - 14;
              const ty = m.y - 4 + i * 8;
              world.enemies.push(new LeviathanMissile(tx, ty, ang));
              world.spawnSmoke(tx, ty, 22, (i === 0 ? -6 : 6), 4.2, true);
              world.spawnSparks(tx, ty, 4, PALETTE.f2, -45, (i === 0 ? -8 : 8));
            }
            // Backblast puff at rear of pod
            world.spawnSmoke(m.x + 14, m.y, 26, -14, 4.2);
          } else {
            // Covering ballistic flare burst when 3 seeker missiles are already airborne
            for (let i = -1; i <= 1; i++) {
              const a = Math.PI + i * 0.24;
              world.spawnEnemyBullet(m.x - 11, m.y, Math.cos(a) * 116, Math.sin(a) * 116, 'tracer', 3.5);
            }
            world.spawnSmoke(m.x - 11, m.y, -24, -10, 3.6, true);
          }
        }
      }
    } else {
      // Phase 2: Dense Ikaruga-style dual spiral + radial bursts from Exposed Core!
      this.coreCd -= dt;
      this.spiralAngle += dt * 2.15;
      if (this.coreCd <= 0) {
        this.coreCd = 0.2;
        this.corePulse = 1.0;
        const c = this.getCorePos();
        const arms = 4;
        for (let i = 0; i < arms; i++) {
          const a = this.spiralAngle + (i * Math.PI * 2) / arms;
          const style = i % 2 === 0 ? 'cyan' : 'magenta';
          world.spawnEnemyBullet(c.x, c.y, Math.cos(a) * 112, Math.sin(a) * 112, style, 3.6);
        }
      }
    }
  }

  render(ctx, world) {
    const spr = world.sprites.leviathanBoss;
    if (!spr) return;
    const rx = Math.round(this.x);
    const ry = Math.round(this.y + Math.sin(this.age * 16) * 1.2);

    // Massive Metal Slug tracked locomotive hull (2x HD sprite)
    const sw = spr.width * 0.5;
    const sh = spr.height * 0.5;
    ctx.drawImage(spr, Math.round(rx - sw / 2), Math.round(TRAIN_DECK_Y - sh + 4 + Math.sin(this.age * 16) * 1.2), sw, sh);

    // Core Bay: Armored Blast-Shutter Door (Phase 1) or Pulsing Additive Reactor Core Glow (Phase 2)
    const c = this.getCorePos();
    if (this.phase === 1) {
      const door = world.sprites.leviathanCoreDoor;
      const dw = door.width * 0.5;
      const dh = door.height * 0.5;
      ctx.drawImage(door, Math.round(c.x - dw / 2), Math.round(c.y - dh / 2), dw, dh);
    } else {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const coreSpr = world.sprites.explosionNova || world.sprites.bulletFlame;
      const coreSz = Math.round(36 + Math.sin(this.age * 16) * 6);
      if (coreSpr) {
        ctx.save();
        ctx.translate(Math.round(c.x), Math.round(c.y));
        ctx.rotate(this.age * 3.2);
        ctx.drawImage(coreSpr, Math.round(-coreSz / 2), Math.round(-coreSz / 2), coreSz, coreSz);
        if (this.coreFlash > 0) {
          ctx.globalAlpha = 0.85;
          ctx.drawImage(coreSpr, Math.round(-coreSz * 0.6), Math.round(-coreSz * 0.6), Math.round(coreSz * 1.2), Math.round(coreSz * 1.2));
        }
        ctx.restore();
      }
      if (this.corePulse > 0.05) {
        const pRad = 12 + this.corePulse * 14;
        const isCyanPulse = Math.floor(this.age * 12) % 2 === 0;
        const pg = ctx.createRadialGradient(c.x, c.y, 1, c.x, c.y, pRad);
        pg.addColorStop(0, `rgba(255, 255, 255, ${(this.corePulse * 0.85).toFixed(3)})`);
        pg.addColorStop(0.45, isCyanPulse ? `rgba(0, 240, 255, ${(this.corePulse * 0.55).toFixed(3)})` : `rgba(255, 42, 133, ${(this.corePulse * 0.55).toFixed(3)})`);
        pg.addColorStop(1, isCyanPulse ? 'rgba(0, 240, 255, 0)' : 'rgba(255, 42, 133, 0)');
        ctx.fillStyle = pg;
        ctx.beginPath();
        ctx.arc(c.x, c.y, pRad, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Destructible 2x HD Metal Slug Missile Pod mount (with lock-on bay telegraph, launch flare & recoil)
    if (this.missileAlive) {
      const m = this.getMissilePos();
      const mspr = world.sprites.leviathanMissilePod;
      const mw = mspr.width * 0.5;
      const mh = mspr.height * 0.5;
      const mx = Math.round(m.x - mw / 2 + this.missileRecoil);
      const my = Math.round(m.y - mh / 2);
      ctx.drawImage(mspr, mx, my, mw, mh);

      const podLocking = this.phase === 1 && this.missileCd < 0.42;
      if (podLocking || this.missileLaunchFlash > 0) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        if (podLocking) {
          const prog = clamp(1 - this.missileCd / 0.42, 0, 1);
          const pulse = 0.65 + 0.35 * Math.sin(this.age * 36);
          const tx = Math.round(mx + mw * 0.22);
          const ty = Math.round(my + mh * 0.52);
          const rad = 7 + prog * 7;
          const lg = ctx.createRadialGradient(tx, ty, 1, tx, ty, rad);
          lg.addColorStop(0, `rgba(255, 230, 190, ${(prog * pulse * 0.85).toFixed(3)})`);
          lg.addColorStop(0.45, `rgba(255, 55, 110, ${(prog * pulse * 0.65).toFixed(3)})`);
          lg.addColorStop(1, 'rgba(255, 30, 80, 0)');
          ctx.fillStyle = lg;
          ctx.beginPath();
          ctx.arc(tx, ty, rad, 0, Math.PI * 2);
          ctx.fill();
        }
        if (this.missileLaunchFlash > 0) {
          const fAlpha = clamp(this.missileLaunchFlash / 0.2, 0, 1);
          for (const yf of [0.38, 0.62]) {
            const tx = Math.round(mx + mw * 0.16);
            const ty = Math.round(my + mh * yf);
            const rad = 7 + fAlpha * 8;
            const fg = ctx.createRadialGradient(tx, ty, 1, tx, ty, rad);
            fg.addColorStop(0, `rgba(255, 255, 230, ${(fAlpha * 0.95).toFixed(3)})`);
            fg.addColorStop(0.42, `rgba(255, 145, 35, ${(fAlpha * 0.78).toFixed(3)})`);
            fg.addColorStop(1, 'rgba(255, 60, 15, 0)');
            ctx.fillStyle = fg;
            ctx.beginPath();
            ctx.arc(tx, ty, rad, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();
      }
      if (this.missileFlash > 0) {
        const wm = world.sprites.whiteMasks?.leviathanMissilePod || mspr;
        ctx.save();
        ctx.globalAlpha = 0.85;
        ctx.drawImage(wm, mx, my, mw, mh);
        ctx.restore();
      }
    }

    // Destructible 2x HD Metal Slug Gatling Arm mount (with spin-up barrel glow, recoil & muzzle flash)
    if (this.gatlingAlive) {
      const g = this.getGatlingPos();
      const gspr = world.sprites.leviathanGatlingArm;
      const gw = gspr.width * 0.5;
      const gh = gspr.height * 0.5;
      const gx = Math.round(g.x - gw / 2 + this.gatlingRecoil);
      const gy = Math.round(g.y - gh / 2);
      ctx.drawImage(gspr, gx, gy, gw, gh);

      const spinningUp = this.phase === 1 && this.gatlingCd < 0.26;
      if (spinningUp || this.gatlingFlashTimer > 0) {
        const fx = gx + 1;
        const fy = Math.round(gy + gh * 0.50);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        if (spinningUp) {
          const prog = clamp(1 - this.gatlingCd / 0.26, 0, 1);
          const rad = 5 + prog * 5;
          const hg = ctx.createRadialGradient(fx + 2, fy, 1, fx + 2, fy, rad);
          hg.addColorStop(0, `rgba(255, 240, 180, ${(prog * 0.65).toFixed(3)})`);
          hg.addColorStop(0.5, `rgba(255, 120, 20, ${(prog * 0.45).toFixed(3)})`);
          hg.addColorStop(1, 'rgba(255, 60, 0, 0)');
          ctx.fillStyle = hg;
          ctx.beginPath();
          ctx.arc(fx + 2, fy, rad, 0, Math.PI * 2);
          ctx.fill();
        }
        if (this.gatlingFlashTimer > 0) {
          const fAlpha = clamp(this.gatlingFlashTimer / 0.13, 0, 1);
          const mg = ctx.createRadialGradient(fx, fy, 1, fx, fy, 12);
          mg.addColorStop(0, `rgba(255, 255, 230, ${(fAlpha * 0.92).toFixed(3)})`);
          mg.addColorStop(0.45, `rgba(255, 165, 40, ${(fAlpha * 0.68).toFixed(3)})`);
          mg.addColorStop(1, 'rgba(255, 80, 10, 0)');
          ctx.fillStyle = mg;
          ctx.beginPath();
          ctx.arc(fx, fy, 12, 0, Math.PI * 2);
          ctx.fill();
          const mf = world.sprites.fxMuzzleFlash;
          if (mf) {
            const mwF = Math.round(mf.width * 0.48);
            const mhF = Math.round(mf.height * 0.48);
            ctx.save();
            ctx.globalAlpha = fAlpha;
            ctx.translate(fx, fy);
            ctx.scale(-1, Math.floor(this.age * 30) % 2 === 0 ? 1 : -1);
            ctx.drawImage(mf, -4, Math.round(-mhF / 2), mwF, mhF);
            ctx.restore();
          }
        }
        ctx.restore();
      }
      if (this.gatlingFlash > 0) {
        const wm = world.sprites.whiteMasks?.leviathanGatlingArm || gspr;
        ctx.save();
        ctx.globalAlpha = 0.85;
        ctx.drawImage(wm, gx, gy, gw, gh);
        ctx.restore();
      }
    }
  }

  // Drawn on top combat layer (above Solar Obliterator mega-beam & explosions, below enemy bullets!)
  renderWeakpointHud(ctx) {
    if (this.dyingTimer > 0) return;

    const drawWeakpointHud = (cx, cy, halfW, halfH, ratio, color, flashing) => {
      const x0 = Math.round(cx - halfW);
      const y0 = Math.round(cy - halfH);
      const w = Math.round(halfW * 2);
      const h = Math.round(halfH * 2);
      const bl = 5;
      ctx.save();
      // High-contrast dark backing so brackets stay crisp even across the Solar Obliterator mega-beam!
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
      // 4 crisp corner brackets
      ctx.fillRect(x0, y0, bl, 1);
      ctx.fillRect(x0, y0, 1, bl);
      ctx.fillRect(x0 + w - bl, y0, bl, 1);
      ctx.fillRect(x0 + w - 1, y0, 1, bl);
      ctx.fillRect(x0, y0 + h - 1, bl, 1);
      ctx.fillRect(x0, y0 + h - bl, 1, bl);
      ctx.fillRect(x0 + w - bl, y0 + h - 1, bl, 1);
      ctx.fillRect(x0 + w - 1, y0 + h - bl, 1, bl);
      // Slim part-HP bar right above the mount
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

    if (this.gatlingAlive) {
      const g = this.getGatlingPos();
      drawWeakpointHud(g.x, g.y, 22, 13, this.gatlingHp / this.gatlingMaxHp, PALETTE.y3, this.gatlingFlash > 0);
    }
    if (this.missileAlive) {
      const m = this.getMissilePos();
      drawWeakpointHud(m.x, m.y, 20, 15, this.missileHp / this.missileMaxHp, PALETTE.y3, this.missileFlash > 0);
    }
    if (this.phase === 2) {
      const c = this.getCorePos();
      drawWeakpointHud(c.x, c.y, 20, 20, this.coreHp / this.coreMaxHp, PALETTE.c2, this.coreFlash > 0);
    }
  }
}

// =========================================================
// STAGE 1 DIRECTOR: "SCRAPYARD EXPRESS"
// =========================================================

// Use the tail of the last wave for the alarm. Keep the floor banner
// through the entrance, leaving the playfield clear during the approach.
export function signalArrival(stage, world, at, name, hint) {
  if (world.stageTime < at - 1.9 || stage.arrivalAt >= at) return;
  stage.arrivalAt = at;
  audio.playMidBossWarning();
  world.showBanner('WARNING // ' + name, hint, 3.4);
}

export function drawArrival(ctx, stage, world) {
  if (stage.arrivalAt == null) return;
  const left = stage.arrivalAt - world.stageTime;
  if (left < -0.35) return;
  const strength = clamp(Math.min((1.9 - left) * 4, (left + .35) * 3), 0, 1);
  const pulse = .5 + .5 * Math.cos(left * 10);
  ctx.save();
  ctx.globalAlpha = strength * (.6 + .4 * pulse);
  const glow = ctx.createLinearGradient(WIDTH - 115, 0, WIDTH, 0);
  glow.addColorStop(0, '#ff401400');
  glow.addColorStop(1, '#ff43165c');
  ctx.fillStyle = glow;
  ctx.fillRect(WIDTH - 115, 0, 115, TRAIN_DECK_Y);
  // Three banks of runway lights count down to contact.
  for (let bank = 0; bank < 3; bank++) {
    const lit = left < (3 - bank) * .58;
    for (let i = 0; i < 5; i++) {
      const y = 35 + bank * 58 + i * 10;
      ctx.fillStyle = '#240d20';
      ctx.fillRect(WIDTH - 7, y - 1, 8, 8);
      ctx.fillStyle = lit ? '#ff5931' : '#773040';
      ctx.fillRect(WIDTH - 6, y, 6, 6);
      if (lit) {
        ctx.fillStyle = '#ffd779';
        ctx.fillRect(WIDTH - 6, y, 2, 6);
      }
    }
  }
  ctx.restore();
}

const TRAIN_SPEED = 235;

// All members follow the same time-shifted flight path. Only designated gunners
// shoot, once each, so a packed formation can still have a clear escape route.
function flight(world, lanes, path, gunners, fast = false) {
  lanes.forEach((lane, i) => {
    const delay = Math.abs(lane) * .245;
    const drone = new ScoutDrone(WIDTH + 17 + delay * 175, path(0, lane), fast ? 'swooper' : 'sine');
    drone.formation = { delay, lane, path };
    drone.fireCd = gunners.includes(lane) ? 1.12 + delay + i * .11 : Infinity;
    drone.untargetable = true;
    world.enemies.push(drone);
  });
}

function dropGunship(world, x, y) {
  const ship = new HeavyGunship(y);
  ship.targetX = x;
  ship.x = x + 69;
  ship.y = -28;
  ship.drop = true;
  ship.mount.delay = 1.5;
  world.enemies.push(ship);
}

const wedge = [0, -1, 1, -2, 2];
const file = [0, 1, 2, 3, 4];
// Train roofs are a moving reference frame. Centre cargo on the next whole car.
function freight(world, stage) {
  const step = (world.sprites?.trainCar?.width ?? 368) * .5 - 4;
  const next = Math.ceil((WIDTH + 18 + stage.scrollTrain) / step - .5);
  world.enemies.push(new CargoCrate((next + .5) * step - stage.scrollTrain));
}

const dropSchedule = [
  // Climb from the roof, then catch the returning arrowhead with a charged special.
  [.42, w => flight(w, file, (t, i) => 191 - 21 * i - 22 * (1 - Math.cos(t * 1.8)), [1, 4])],
  [2.96, (w, s) => freight(w, s)],
  [3.82, w => {
    w.addShake(2.2, -.6, .1);
    audio.playExplosion(false);
    flight(w, wedge, (t, i) => 101 + i * (13 + Math.min(1, t) * 15) + 16 * Math.sin(t * 2), [0, -2, 2]);
  }],
  [6.76, w => {
    w.enemies.push(new Interceptor(WIDTH + 22, 57), new Interceptor(WIDTH + 111, 161));
  }],
  [8.46, w => {
    w.enemies.push(new FloatingSupplyCrate(WIDTH + 18, 106, 'power'));
    flight(w, [0, 1, 2, 3], t => 113 + 62 * Math.cos(t * 2.3), [0, 3], true);
  }],
  [11.9, w => flight(w, wedge, (t, i) => 115 + i * 31 * Math.cos(t * 1.38), [-1, 2], true)],
  [13.45, w => w.enemies.push(new ShieldWalker(WIDTH + 26))],
  [14.42, w => flight(w, [0, 1, 2, 3], (t, i) => 52 + i * 22 + 21 * Math.sin(t * 1.8), [2])],
  [16.72, w => {
    dropGunship(w, 346, 106);
    flight(w, [-1, 1, -2, 2], (t, i) => 109 + i * (33 - Math.sin(t * 1.7) * 10), [-2, 2]);
  }],
  [19.8, w => w.enemies.push(new Interceptor(WIDTH + 28, 149), new Interceptor(WIDTH + 92, 65))],
  // Furnace portals. The two staggered mine lines have opposite escape lanes.
  [21.1, (w, s) => { s.sectionName = 'FURNACE ROW'; freight(w, s); }],
  [22.05, w => {
    for (const y of [51, 87, 123]) w.enemies.push(new TunnelMine(WIDTH + 22, y, -134, -20, false));
  }],
  [23.55, w => {
    for (const y of [108, 144, 180]) w.enemies.push(new TunnelMine(WIDTH + 22, y, -134, 20, false));
  }],
  [24.6, w => flight(w, file, (t, i) => 48 + i * 22 + 38 * Math.sin(t * 1.45), [0, 2, 4], true)],
  [26.55, w => {
    w.enemies.push(new ShieldWalker(WIDTH + 26));
    const repair = w.player.hp < w.player.maxHp || w.player.weaponLevel >= 3;
    w.enemies.push(new FloatingSupplyCrate(WIDTH + 18, 87, repair ? 'health' : 'power'));
  }],
  [27.94, w => dropGunship(w, 391, 117)],
  [29.94, w => flight(w, wedge, (t, i) => 104 + i * 27 + Math.cos(t * 2.3) * 14, [-1, 2])],
  [32.2, (w, s) => {
    s.sectionName = 'THE SWITCHYARD';
    w.enemies.push(new Interceptor(WIDTH + 20, 56), new Interceptor(WIDTH + 66, 106), new Interceptor(WIDTH + 112, 156));
  }],
  [34.14, (w, s) => {
    freight(w, s);
    flight(w, file, (t, i) => 41 + i * 22 + 58 * Math.sin(t * 1.28), [0, 3], true);
  }],
  [36.91, w => flight(w, [0, 1, 2, 3], t => 117 + 69 * Math.sin(t * 2.46), [1, 3], true)],
  [38.54, w => dropGunship(w, 344, 76)],
  [40.36, w => {
    w.enemies.push(new ShieldWalker(WIDTH + 26));
    flight(w, wedge, (t, i) => 110 + i * 29 * Math.cos(t * 1.44), [-2, 2]);
  }],
  [42.32, w => w.enemies.push(new Interceptor(WIDTH + 22, 99), new Interceptor(WIDTH + 94, 146))],
];

// Air and roof threats are paired by hand. Each mounted pattern gets a
// different flight path above it, with regularly spaced gaps for supply runs.
const gauntlet = [
  [45.8, 'fan',    'dive',  62],
  [48.9, 'walker', 'pair',  52],
  [51.9, 'ring',   'file',  88],
  [55.2, 'walker', 'drop',  69],
  [58.5, 'spiral', 'pair', 117],
  [61.6, 'walker', 'dive',  84],
  [64.5, 'fan',    'file',  57],
  [67.4, 'walker', 'pair',  59],
  [70.4, 'ring',   'drop', 103],
  [73.8, 'walker', 'dive',  71],
  [76.5, 'spiral', 'file',  82],
  [79.3, 'walker', 'drop',  65],
  [82.3, 'ring',   'pair', 114],
  [85.3, 'walker', 'dive',  52],
];

function mountPatrol(stage, world, roof, air, y) {
  if (roof === 'walker') world.enemies.push(new ShieldWalker(WIDTH + 26));
  else stage.spawnRailTurret(world, WIDTH + 22, roof);
  if (air === 'drop') dropGunship(world, 382, y);
  else if (air === 'pair') {
    world.enemies.push(new Interceptor(WIDTH + 30, y), new Interceptor(WIDTH + 103, 191 - y));
  } else if (air === 'dive') {
    flight(world, [0, 1, 2], t => y + 42 * (1 - Math.cos(t * 2.18)), [0, 2], true);
  } else {
    flight(world, [0, 1, 2, 3], (t, i) => y + 23 * i + Math.cos(2.1 * t) * 15, [0, 3]);
  }
}

export class Stage1Director {
  constructor() {
    this.yardDistance = 0;
    this.skippedTime = 0;
    this.scrollFar = 0;
    this.scrollMid = 0;
    this.scrollTrain = 0;
    this.bridgeArchScroll = 0;
    this.bridgeBlend = 0;
    this.bridgeSpeed = 0;

    this.phase = 0; // 1..5
    this.openingStep = 0;
    this.gauntletStep = 0;
    this.waveTimer = 0.6;
    this.bridgeWaveIdx = 0;
    this.supplyTimer = 46; // Floating Health & Weapon Power-Up supply crates
    this.kilnSpawned = false;
    this.kilnDefeated = false;
    this.leviathanSpawned = false;
    this.sectionName = 'THE DROP';
  }

  sceneryTime(world) {
    return world.stageTime === undefined ? this.scrollFar / 16 : world.stageTime - this.skippedTime;
  }

  spawnRailTurret(world, x, pat) {
    // Keep roof turrets at least one full train car (~185px) apart so two never bunch up together
    for (const e of world.enemies) {
      if (!e.dead && e instanceof RailTurret && e.x > x - 185) {
        return false;
      }
    }
    world.enemies.push(new RailTurret(x, pat));
    return true;
  }

  update(dt, world) {
    // Parallax scrolling speeds (accelerates during Sector 4: The Bridge Run!)
    if (world.hitstop > 0) return;
    const speedBoost = 1 + this.bridgeSpeed * 0.45;
    this.yardDistance += 68 * dt * speedBoost;
    this.scrollFar = (this.scrollFar + 18 * speedBoost * dt) % (WIDTH * 2);
    const carW = (world.sprites?.trainCar?.width ?? 368) * .5 - 4;
    this.scrollTrain = (this.scrollTrain + TRAIN_SPEED * speedBoost * dt) % carW;
    this.bridgeArchScroll = (this.bridgeArchScroll + 360 * dt) % 180;

    if (world.stageClear || world.gameOver) return;

    // Periodic Floating Supply Crates (Health Recovery & Weapon Power-Ups) across all sectors!
    this.supplyTimer -= dt;
    if (this.supplyTimer <= 0) {
      this.supplyTimer = 15.5 + Math.random() * 4.5;
      const needHp = world.player.hp <= 3;
      const needPwr = world.player.weaponLevel < 3;
      let dropType = 'power';
      if (needHp && (!needPwr || Math.random() < 0.62)) {
        dropType = 'health';
      } else if (!needPwr) {
        dropType = 'health';
      }
      world.enemies.push(new FloatingSupplyCrate(WIDTH + 22, 54 + Math.random() * 92, dropType));
    }

    const t = world.stageTime;

    // -----------------------------------------
    // PHASE 1: 0:00–0:45 (THE DROP)
    // -----------------------------------------
    if (t < 45) {
      if (this.phase !== 1) {
        this.phase = 1;
        this.sectionName = 'THE DROP';
        world.showBanner('STAGE 1: SCRAPYARD EXPRESS', 'SECTOR 1 // THE DROP', 2.8);
      }

      while (this.openingStep < dropSchedule.length && t >= dropSchedule[this.openingStep][0]) {
        const [, spawn] = dropSchedule[this.openingStep++];
        spawn(world, this);
      }
      return;
    }

    // -----------------------------------------
    // PHASE 2: 0:45–1:30 (THE GAUNTLET)
    // -----------------------------------------
    signalArrival(this, world, 90, 'KILN-04', 'DODGE THE RUSH AND HIT THE REAR TANK');
    if (t < 90) {
      if (this.phase !== 2) {
        this.phase = 2;
        this.sectionName = 'THE GAUNTLET';
        world.showBanner('SECTOR 2 // THE GAUNTLET', 'GRAZE PATTERNS TO COOL REACTOR', 2.6);
      }

      while (this.gauntletStep < gauntlet.length && t >= gauntlet[this.gauntletStep][0]) {
        const [, roof, air, y] = gauntlet[this.gauntletStep++];
        mountPatrol(this, world, roof, air, y);
      }
      return;
    }

    // -----------------------------------------
    // PHASE 3: 1:30–2:00 (MID-BOSS: KILN-04)
    // -----------------------------------------
    if (!this.kilnDefeated) {
      if (this.phase !== 3) {
        this.phase = 3;
        this.sectionName = 'MID-BOSS: KILN-04';
        world.clearRegularEnemiesForBoss();
      }

      if (!this.kilnSpawned) {
        this.kilnSpawned = true;
        const kiln = new Kiln04MidBoss();
        world.enemies.push(kiln);
        world.activeBoss = kiln;
      } else if (!world.activeBoss || world.activeBoss.dead) {
        this.kilnDefeated = true;
        // The encounter clock can skip ahead. Keep the mill moving at train speed.
        this.millExit = world.stageTime;
        this.skippedTime = Math.max(0, 118.5 - world.stageTime);
        if (world.stageTime < 118.5) {
          world.stageTime = 118.5;
        }
        this.bridgeStart = world.stageTime;
      }
      return;
    }

    // -----------------------------------------
    // PHASE 4: 2:00–2:30 (THE BRIDGE RUN — AERIAL INTERCEPT)
    // -----------------------------------------
    signalArrival(this, world, this.bridgeStart + 31.5, 'IRONCLAD LEVIATHAN', 'BREAK BOTH MOUNTS TO EXPOSE THE CORE');
    const approach = t - this.bridgeStart;
    if (approach < 31.5) {
      if (this.phase !== 4) {
        this.phase = 4;
        this.sectionName = 'THE BRIDGE RUN';
        this.waveTimer = 0.45;
        this.bridgeWaveIdx = 0;
        world.showBanner('SECTOR 4 // THE BRIDGE RUN', 'HEAVY AERIAL INTERCEPT — HOLD THE LINE!', 2.8);
      }

      // High visibility! Smoothly bring in rushing viaduct steel arches & speed lines
      world.tunnelDarkness = 0;
      this.bridgeSpeed = clamp(this.bridgeSpeed + dt * 1.6, 0, 1);
      const reveal = clamp(approach / 3, 0, 1);
      this.bridgeBlend = reveal * reveal * (3 - 2 * reveal);

      // 2.2s pacing breather before IRONCLAD LEVIATHAN arrives!
      if (approach < 29.3) {
        this.waveTimer -= dt;
        if (this.waveTimer <= 0) {
          this.bridgeWaveIdx++;
          const pat = this.bridgeWaveIdx % 5;
          // Gentle tempo ramp in the second half of the bridge run
          const tempo = approach >= 16.5 ? 0.92 : 1.0;

          if (pat === 1) {
            // 3-unit Striker V-formation + Spiral Rail-Turret on deck + 3 Mines
            this.waveTimer = 2.35 * tempo;
            const yBase = 68 + Math.random() * 44;
            world.enemies.push(new Interceptor(WIDTH + 16, yBase));
            world.enemies.push(new Interceptor(WIDTH + 48, clamp(yBase - 24, 34, 166)));
            world.enemies.push(new Interceptor(WIDTH + 48, clamp(yBase + 24, 34, 166)));
            this.spawnRailTurret(world, WIDTH + 34, 'spiral');
            for (let i = 0; i < 3; i++) {
              world.enemies.push(
                new TunnelMine(WIDTH + 72 + i * 24, clamp(58 + i * 42, 36, TRAIN_DECK_Y - 22), -145, 0)
              );
            }
          } else if (pat === 2) {
            // Heavy Hover-Mech + Shielded Strider on deck + Swooper Drone wing
            this.waveTimer = 2.6 * tempo;
            world.enemies.push(new HeavyGunship(56 + Math.random() * 44));
            world.enemies.push(new ShieldWalker(WIDTH + 24));
            for (let i = 0; i < 3; i++) {
              world.enemies.push(new ScoutDrone(WIDTH + 34 + i * 28, 52 + i * 42, 'swooper'));
            }
          } else if (pat === 3) {
            // Staggered Mine Wall (wide weave gap) + Striker & Shooter Crossfire
            this.waveTimer = 2.25 * tempo;
            const gapSlot = 1 + Math.floor(Math.random() * 3);
            for (let i = 0; i < 5; i++) {
              if (i === gapSlot || i === gapSlot + 1) continue; // Wide readable weave corridor
              world.enemies.push(
                new TunnelMine(WIDTH + 24 + (i % 2) * 20, 38 + i * 36, -152, (Math.random() - 0.5) * 14)
              );
            }
            world.enemies.push(new Interceptor(WIDTH + 32, 52));
            world.enemies.push(new Interceptor(WIDTH + 56, 138));
            world.enemies.push(new ScoutDrone(WIDTH + 86, 94, 'shooter'));
          } else if (pat === 4) {
            // Ring Rail-Turret on deck + Heavy Hover-Mech + Striker pair
            this.waveTimer = 2.55 * tempo;
            this.spawnRailTurret(world, WIDTH + 20, 'ring');
            world.enemies.push(new HeavyGunship(58 + Math.random() * 42));
            world.enemies.push(new Interceptor(WIDTH + 36, 44));
            world.enemies.push(new Interceptor(WIDTH + 68, 122));
          } else {
            // Twin Hover-Mech Pincer + Striker pair + 3 Mines
            this.waveTimer = 2.75 * tempo;
            world.enemies.push(new HeavyGunship(50));
            world.enemies.push(new HeavyGunship(136));
            world.enemies.push(new Interceptor(WIDTH + 46, 92));
            for (let i = 0; i < 3; i++) {
              world.enemies.push(
                new TunnelMine(WIDTH + 76 + i * 24, 52 + i * 44, -142, 0)
              );
            }
          }
        }
      }
      return;
    }

    // -----------------------------------------
    // PHASE 5: 2:30+ (BOSS: IRONCLAD LEVIATHAN)
    // -----------------------------------------
    world.tunnelDarkness = 0;
    this.bridgeSpeed = clamp(this.bridgeSpeed - dt * 1.4, 0, 1);
    this.bridgeBlend = this.bridgeSpeed;

    if (this.phase !== 5) {
      this.phase = 5;
      this.sectionName = 'BOSS: LEVIATHAN';
      world.clearRegularEnemiesForBoss();
      audio.setMusicMode('boss');
      audio.preloadBgm('stage2');
    }

    if (!this.leviathanSpawned) {
      this.leviathanSpawned = true;
      const boss = new IroncladLeviathan();
      world.enemies.push(boss);
      world.activeBoss = boss;
    }
  }

  renderBackground(ctx, world) {
    renderYard(ctx, this, world);

    // Soft glowing embers drifting diagonally across the dusk air (zero per-frame gradient allocations!)
    const tEmber = this.sceneryTime(world);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.lineWidth = 1.25;
    for (let i = 0; i < 14; i++) {
      const ex = (WIDTH - ((tEmber * (140 + (i % 4) * 35) + i * 73) % (WIDTH + 40))) + 20;
      const ey = (i * 37 + tEmber * 22) % (TRAIN_DECK_Y - 12);
      const len = 5 + (i % 3) * 2.5;
      const isGold = i % 3 === 0;
      ctx.strokeStyle = isGold ? 'rgba(255, 200, 90, 0.28)' : 'rgba(255, 110, 35, 0.25)';
      ctx.beginPath();
      ctx.moveTo(ex, ey);
      ctx.lineTo(ex + len, ey - len * 0.18);
      ctx.stroke();
      ctx.fillStyle = isGold ? 'rgba(255, 245, 200, 0.55)' : 'rgba(255, 195, 110, 0.48)';
      ctx.beginPath();
      ctx.arc(ex, ey, 0.9, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 4. Sector 4: High-Speed Steel Viaduct Bridge Arches & Wind Speed-Lines (100% High Visibility!)
    if (this.bridgeBlend > 0.02) {
      ctx.save();
      ctx.globalAlpha = this.bridgeBlend * 0.85;
      // Soft horizontal wind wisps across the exposed canyon bridge (zero per-frame gradient allocations!)
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = 'rgba(180, 235, 255, 0.16)';
      const wt = tEmber;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const wx = WIDTH - ((wt * (420 + i * 35) + i * 97) % (WIDTH + 80)) + 40;
        const wy = 24 + ((i * 29) % (TRAIN_DECK_Y - 40));
        const wLen = 28 + (i % 3) * 14;
        ctx.moveTo(wx, wy);
        ctx.lineTo(wx + wLen, wy);
      }
      ctx.stroke();
      ctx.restore();
    }

    // 5. Speeding Metal Slug Armored Freight Train Cars along TRAIN_DECK_Y
    ctx.fillStyle = '#0d0f17';
    ctx.fillRect(0, TRAIN_DECK_Y, WIDTH, HEIGHT - TRAIN_DECK_Y);

    if (world.sprites && world.sprites.trainCar) {
      const car = world.sprites.trainCar;
      const cw = car.width * 0.5;
      const ch = car.height * 0.5;
      const step = cw - 4;
      const trainOff = Math.floor(this.scrollTrain) % step;
      for (let x = -trainOff - step; x < WIDTH + step; x += step) {
        ctx.drawImage(car, x, TRAIN_DECK_Y - 2, cw, ch);
      }
    }

    renderTrack(ctx, this, world);
  }

  renderLightingOverlay(ctx, world) {
    drawArrival(ctx, this, world);
    // Darkened tunnel lighting pass (keeps player heat aura & bullets glowing brightly)
    if (world.tunnelDarkness > 0.02) {
      ctx.save();
      ctx.fillStyle = `rgba(6, 8, 16, ${world.tunnelDarkness * 0.62})`;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);

      // Headlight / glow cutout around player mech
      ctx.globalCompositeOperation = 'lighter';
      const px = Math.round(world.player.x);
      const py = Math.round(world.player.y);
      const grad = ctx.createRadialGradient(px + 20, py, 6, px + 20, py, 95);
      grad.addColorStop(0, 'rgba(255, 220, 150, 0.22)');
      grad.addColorStop(1, 'rgba(255, 220, 150, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(px + 20, py, 95, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
}
