// Small, native 2x light maps. Keep gradients and palette work out of the bullet loops.
const lights = new Map();
const tones = {
  brass: ['#ffaf29', '#ff4e0a'],
  ice: ['#57ffff', '#087cff'],
  red: ['#ff5566', '#ff1536'],
  pink: ['#ff54cb', '#ee0069'],
  mint: ['#aaffce', '#14ffad'],
  shade: ['#050814', '#030510'],
};

function lightMap(tone) {
  if (lights.has(tone)) return lights.get(tone);
  const c = document.createElement('canvas');
  c.width = c.height = 160;
  const g = c.getContext('2d');
  const [inner, outer] = tones[tone];
  const grad = g.createRadialGradient(80, 80, 0, 80, 80, 80);
  if (tone === 'shade') {
    grad.addColorStop(0, inner);
    grad.addColorStop(0.55, inner + 'ed');
    grad.addColorStop(0.78, outer + '62');
  } else {
    grad.addColorStop(0, inner);
    grad.addColorStop(0.28, inner + '94');
    grad.addColorStop(0.58, outer + '45');
  }
  grad.addColorStop(1, outer + '00');
  g.fillStyle = grad;
  g.fillRect(0, 0, c.width, c.height);
  lights.set(tone, c);
  return c;
}

// Inherit the caller's blend mode.
export function glow(ctx, tone, x, y, rx, ry, alpha) {
  const previous = ctx.globalAlpha;
  ctx.globalAlpha = previous * alpha;
  ctx.drawImage(lightMap(tone), x - rx, y - ry, rx * 2, ry * 2);
  ctx.globalAlpha = previous;
}

// Retain the two-pixel padding for articulated parts, with light only along upper edges.
// Each joint still uses one draw and retains its own rotation, recoil and damage flash.
const armorCache = new WeakMap();
export function armorPlate(sprite, cool = false) {
  let plate = armorCache.get(sprite);
  if (!plate) {
    plate = document.createElement('canvas');
    plate.width = sprite.width + 4;
    plate.height = sprite.height + 4;
    const g = plate.getContext('2d');
    // Catch light on the top edge without washing out the armor panels.
    const rim = document.createElement('canvas');
    rim.width = sprite.width;
    rim.height = sprite.height;
    const edge = rim.getContext('2d');
    edge.drawImage(sprite, 0, 0);
    edge.globalCompositeOperation = 'source-in';
    edge.fillStyle = cool ? '#85ecff' : '#ffcf76';
    edge.fillRect(0, 0, rim.width, rim.height);
    g.globalAlpha = 0.36;
    g.drawImage(rim, 2, 1);
    g.globalAlpha = 1;
    g.drawImage(sprite, 2, 2);
    armorCache.set(sprite, plate);
  }
  return plate;
}

export function drawArmor(ctx, sprite, x, y, w, h, cool = false) {
  const plate = armorPlate(sprite, cool);
  const dx = w * 2 / sprite.width;
  const dy = h * 2 / sprite.height;
  ctx.drawImage(plate, x - dx, y - dy, w + dx * 2, h + dy * 2);
}

// A tapered strip of reflected light with a hot leading edge.
function streak(ctx, x, y, length, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x - length, y);
  ctx.lineTo(x - r, y - r);
  ctx.lineTo(x + r, y);
  ctx.lineTo(x - r, y + r);
  ctx.closePath();
  ctx.fill();
}

// Friendly rounds are brass darts, enemy rounds have a red wake.
export function drawTracer(ctx, b, hostile = false) {
  const emerge = Math.min(1, 0.42 + b.age * 16);
  const tail = (hostile ? 13 : b.kind === 'scatter' ? 10 : 19) * emerge;
  const hot = b.hot;
  ctx.translate(Math.round(b.x), Math.round(b.y));
  ctx.rotate(Math.atan2(b.vy, b.vx));
  if (hostile) {
    glow(ctx, 'red', -4, 0, 15, 8, 0.72);
    streak(ctx, 1, 0, tail, 3.1, '#ff3058');
    streak(ctx, 1.5, 0, tail * 0.62, 2.05, '#ffac48');
    streak(ctx, 1.9, 0, 4.4, 1.45, '#fffedf');
    return;
  }

  glow(ctx, 'brass', -tail * 0.35, 0, tail, hot ? 7 : 5, hot ? 0.9 : 0.58);
  streak(ctx, 1, 0, tail, 1.4, hot ? '#ff7848' : '#ffaf32');
  streak(ctx, 1.5, 0, tail * 0.55, 1.14, '#fff3aa');
  streak(ctx, 2, 0, 4.5, 0.85, '#ffffff');
}

// Give fireballs the same rotating rim as the other round shots. Bake the
// orange palette once, independent of the directional flame painted behind it.
const fireCores = new WeakMap();
function fireCore(source) {
  if (!source || fireCores.has(source)) return fireCores.get(source);
  const canvas = document.createElement('canvas');
  canvas.width = source.width;
  canvas.height = source.height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(source, 0, 0);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = pixels.data;
  for (let i = 0; i < d.length; i += 4) {
    const green = d[i + 1];
    // Keep the rim ember-coloured against bright backgrounds.
    d[i] = 168 + d[i] * .34;
    d[i + 1] = 38 + green * .85 + (d[i + 2] - green) * .46;
    d[i + 2] = green * .8;
  }
  ctx.putImageData(pixels, 0, 0);
  fireCores.set(source, canvas);
  return canvas;
}

export function drawHazard(ctx, b, sprites) {
  if (b.style === 'tracer') {
    drawTracer(ctx, b, true);
    return;
  }
  const disc = b.style === 'spinner';
  const fire = b.style === 'flame';
  const cyan = disc || b.style === 'cyan';
  const amber = b.style === 'yellow';
  const tone = cyan ? 'ice' : fire || amber ? 'brass' : 'pink';
  const sprite = cyan ? sprites.bulletCyan : fire ? fireCore(sprites.bulletMagenta) : sprites.bulletMagenta;
  const pulse = 0.5 + 0.5 * Math.sin(b.age * 16);
  ctx.translate(Math.round(b.x), Math.round(b.y));
  const heading = Math.atan2(b.vy, b.vx);
  ctx.rotate(heading);
  // Short directional tails reveal the shape of a pattern even on a still frame.
  const tail = Math.min(14, b.age * 120);
  glow(ctx, tone, -4, 0, 14, 9, 0.52 + pulse * 0.15);
  streak(ctx, 0, 0, tail, 2.4, tones[tone][0] + 'aa');
  if (fire && sprites.bulletFlame) {
    const plume = sprites.bulletFlame;
    const h = plume.height * .5;
    ctx.drawImage(plume, -plume.width * .5 + h * .5, -h / 2, plume.width * .5, h);
  }
  if (disc) ctx.rotate(b.age * 15.5);
  // Match the halo and wake to the projectile's own colour.
  glow(ctx, tone, 0, 0, disc ? 7.8 : 7, disc ? 4.6 : 7, 1);
  if (amber || !sprite) {
    glow(ctx, tone, 0, 0, 5, 5, 1);
    streak(ctx, 0, 0, 6, 3, '#ffce29');
    streak(ctx, 0, 0, 3.5, 1.8, '#fffceb');
    return;
  }
  // Only the orb rotates. Its trail keeps tracking the velocity on curved shots.
  if (!disc) ctx.rotate(b.age * (Math.PI * 2 / 3) - heading);
  const w = Math.min(sprite.width / 2, disc ? 9 : 10);
  const h = Math.min(sprite.height / 2, disc ? 5 : 10);
  ctx.drawImage(sprite, -w / 2, -h / 2, w, h);
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 0.18 + pulse * 0.26;
  ctx.drawImage(sprite, -w / 2, -h / 2, w, h);
}

// Split the glint in the direction of travel. The hot core lasts only a frame or two,
// the fine shards continue away from the impact long enough to confirm repeated hits.
export function drawImpact(ctx, impact) {
  const t = Math.max(0, impact.life / impact.maxLife);
  const size = impact.size;
  const tone = impact.tone;
  const color = tones[tone][0];
  ctx.save();
  ctx.translate(Math.round(impact.x), Math.round(impact.y));
  ctx.rotate(impact.angle);
  ctx.globalCompositeOperation = 'lighter';
  const flash = t * t;
  glow(ctx, tone, 0, 0, size * 1.6, size * 1.6, flash * 0.8);
  glow(ctx, tone, 0, 0, size * 2.6, size * 0.28, flash);
  // Flash first, then separate into decelerating splinters. Leave the explosion art visible.
  ctx.globalAlpha = Math.min(1, t * 1.35);
  for (let i = 0; i < 6; i++) {
    const r = size * (i % 2 ? 0.64 : 1.15);
    const tip = r * (1.9 - 1.35 * flash);
    const length = r * (0.55 * flash + 0.26 * t) + 0.6;
    streak(ctx, tip, 0, length, 1.2 * t + 0.18, color);
    if (t > 0.4) streak(ctx, tip - 0.5, 0, length * 0.72, 0.72 * t, '#ffffff');
    ctx.rotate(i % 2 ? 0.72 : 1.38);
  }
  ctx.restore();
}

// Native sprite at ignition, then a feathered moving pressure front with a clear interior.
// The pressure front is drawn at the actual collision radius, even at the edge of the screen.
export function drawWave(ctx, sw, sprites) {
  const t = Math.max(0, 1 - sw.r / sw.maxR);
  const r = sw.r;
  const color = sw.isCyan ? '#35edff' : '#ffab2b';
  ctx.save();
  ctx.translate(Math.round(sw.x), Math.round(sw.y));
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = Math.min(1, t * 3);
  const wave = ctx.createRadialGradient(0, 0, r * 0.68, 0, 0, r + 2);
  wave.addColorStop(0, color + '00');
  wave.addColorStop(0.56, color + '22');
  wave.addColorStop(0.76, color + '55');
  wave.addColorStop(0.9, color + 'dd');
  wave.addColorStop(0.94, '#fffef3');
  wave.addColorStop(1, color + '00');
  ctx.fillStyle = wave;
  ctx.fillRect(-r - 2, -r - 2, r * 2 + 4, r * 2 + 4);

  const sprite = sw.isCyan ? sprites.fxOverheatWaveCyan : sprites.fxOverheatWave;
  if (sprite) {
    const diam = Math.min(sprite.width / 2, sprite.height / 2, r * 2.16);
    ctx.globalAlpha *= Math.max(0, 1 - Math.max(0, r - 48) / 46);
    ctx.rotate((1 - t) * 1.25);
    ctx.drawImage(sprite, -diam / 2, -diam / 2, diam, diam);
  }
  const n = sw.isThermal ? 28 : 12;
  ctx.globalAlpha = t * 0.84;
  for (let i = 0; i < n; i++) {
    ctx.rotate(Math.PI * 2 / n);
    streak(ctx, r * (0.98 + 0.08 * Math.sin(i * 13.5)), 0, r * (i % 3 ? 0.12 : 0.27), t * 1.45, color);
  }
  ctx.restore();
}

// Narrow fins travel along the rail discharge, leaving a thin ionized trail.
export function drawRail(ctx, beam, width) {
  const t = Math.max(0, beam.life / beam.maxLife);
  const x = Math.round(beam.x);
  const y = Math.round(beam.y);
  const half = 11 * t + 1;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = Math.min(1, t * 1.6);
  glow(ctx, 'ice', x, y, 24 * t, 18 * t, 0.95);
  const g = ctx.createLinearGradient(0, y - half, 0, y + half);
  g.addColorStop(0, '#1183ff00');
  g.addColorStop(0.36, '#14ccff99');
  g.addColorStop(0.45, '#bfffff');
  g.addColorStop(0.5, '#ffffff');
  g.addColorStop(0.55, '#bfffff');
  g.addColorStop(0.64, '#14ccff99');
  g.addColorStop(1, '#1183ff00');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + 18, y - half);
  ctx.lineTo(width, y - half);
  ctx.lineTo(width, y + half);
  ctx.lineTo(x + 18, y + half);
  ctx.closePath();
  ctx.fill();
  for (let i = 0; i < 11; i++) {
    const head = x + 24 + (1 - t) * 73 + i * 42;
    if (head > width + 40) break;
    const offset = t * (8 + 4 * Math.cos(i * 3));
    streak(ctx, head, y - offset, 25, t, '#7dffff');
    streak(ctx, head + 8, y + offset, 32, t, '#39caff');
  }
  ctx.restore();
}

// A few illuminated corners appear only when a hazard is near the torso.
// Their inner edges mark the actual 22 × 22 contact zone.
export function drawFocus(ctx, player, proximity) {
  const graze = player.grazeFlashTimer > 0;
  if ((!graze && proximity <= 0) || player.invulnTimer > 0 || player.isDying) return;
  ctx.save();
  ctx.translate(Math.round(player.x), Math.round(player.y));
  ctx.globalAlpha = graze ? 0.92 : Math.min(0.8, proximity);
  ctx.beginPath();
  for (let i = 0; i < 4; i++) {
    ctx.moveTo(7.5, 11.5);
    ctx.lineTo(10, 11.5);
    ctx.lineTo(11.5, 10);
    ctx.lineTo(11.5, 7.5);
    ctx.rotate(Math.PI / 2);
  }
  ctx.strokeStyle = '#07111f';
  ctx.lineWidth = 2.2;
  ctx.stroke();
  ctx.strokeStyle = graze ? '#62ffc7' : '#f6ffff';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
}
