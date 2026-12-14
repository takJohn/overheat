// Scrapyard Express. All plates are painted once at the native 960 x 540 density.
import { WIDTH, HEIGHT, TRAIN_DECK_Y as DECK } from './entities.js';

const ink = '#0c1120';
const steel = '#243047';
const rim = '#46516a';
const rust = '#713733';
const ochre = '#b67a37';
const cached = new WeakMap();

function plate(width, height, paint) {
  const canvas = document.createElement('canvas');
  canvas.width = width * 2;
  canvas.height = height * 2;
  const c = canvas.getContext('2d');
  c.scale(2, 2);
  c.imageSmoothingEnabled = false;
  paint(c);
  return canvas;
}

function stamp(c, img, x, y, scale = 1) {
  if (!img) return;
  c.drawImage(img, Math.round(x), Math.round(y), img.width * 0.5 * scale, img.height * 0.5 * scale);
}

function line(c, color, width, x, y, X, Y) {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.beginPath();
  c.moveTo(x, y);
  c.lineTo(X, Y);
  c.stroke();
}

function glow(c, x, y, w, h, color) {
  c.save();
  c.translate(x, y);
  c.scale(1, h / w);
  const g = c.createRadialGradient(0, 0, 0, 0, 0, w);
  g.addColorStop(0, color);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = g;
  c.fillRect(-w, -w, w * 2, w * 2);
  c.restore();
}

function girder(c, x, y, length, depth) {
  c.fillStyle = ink;
  c.fillRect(x, y, length, 3);
  c.fillRect(x, y + depth - 3, length, 3);
  c.fillStyle = rim;
  c.fillRect(x, y, length, 0.5);
  c.fillRect(x, y + depth - 3, length, 0.5);
  for (let i = 0; i < length; i += 12) {
    const flip = i % 24 === 0;
    const a = y + (flip ? 2 : depth - 2);
    const b = y + (flip ? depth - 2 : 2);
    line(c, ink, 2.5, x + i, a, x + i + 12, b);
    line(c, steel, 0.8, x + i, a - 1, x + i + 12, b - 1);
  }
}

function stripes(c, x, y, n) {
  c.fillStyle = ink;
  c.fillRect(x, y, n * 6 + 3, 6);
  for (let i = 0; i < n; i++) {
    line(c, ochre, 2.5, x + 2 + i * 6, y + 5, x + 5 + i * 6, y + 1);
  }
}

// Borrow the pitted metal, seams and rivets of the existing carriage skin.
// Source-atop preserves every gap between cables and girders.
function weather(c, s, width, height, alpha) {
  const skin = s.trainCar;
  if (!skin) return;
  c.save();
  c.globalCompositeOperation = 'source-atop';
  c.globalAlpha = alpha;
  for (let y = 0; y < height; y += 18) {
    for (let x = -((y * 7) % 135); x < width; x += 135) {
      c.drawImage(skin, 26, 7, 270, 36, x, y, 135, 18);
    }
  }
  c.restore();
}

function distant(img, scale) {
  if (!img) return;
  const w = Math.floor(img.width * scale * .5);
  const h = Math.floor(img.height * scale * .5);
  return plate(w, h, c => {
    c.drawImage(img, 0, 0, w, h);
    c.globalCompositeOperation = 'source-atop';
    c.fillStyle = '#16294988';
    c.fillRect(0, 0, w, h);
  });
}

// The sunset is tied to the canyon gap so its reflected light moves with the clouds.
function refinery(c, s) {
  stamp(c, s.bgCanyon, 0, 0);
  const g = c.createLinearGradient(0, 0, 0, DECK);
  g.addColorStop(0, 'rgba(14,16,45,.52)');
  g.addColorStop(.42, 'rgba(48,36,77,.14)');
  g.addColorStop(.72, 'rgba(31,36,64,.35)');
  g.addColorStop(1, 'rgba(13,17,34,.64)');
  c.fillStyle = g;
  c.fillRect(0, 0, WIDTH, DECK);
  c.globalCompositeOperation = 'screen';
  glow(c, 288, 104, 203, 72, '#fd7b49');
  glow(c, 282, 109, 86, 26, '#ffbc68');
  glow(c, 140, 140, 98, 71, '#923531');
  for (const [x, y] of [[104, 44], [385, 62], [138, 42], [200, 83]]) {
    glow(c, x, y, 9, 6, '#d63a1b');
    glow(c, x, y, 2, 1.5, '#ffd493');
  }
  for (let i = 0; i < 12; i++) {
    glow(c, 125 + (i % 6) * 4, 105 + Math.floor(i / 6) * 7, 2, 3, '#b66631');
  }
}

// One lattice crane, its cable loop, counterweight and separate moving hook block.
function crane(c, s) {
  for (const x of [45, 68]) {
    line(c, ink, 11, x, 56, x + (x === 45 ? -35 : 35), 220);
    line(c, steel, 6, x, 56, x + (x === 45 ? -35 : 35), 220);
    line(c, rim, 1, x - 3, 56, x - 3 + (x === 45 ? -35 : 35), 220);
  }
  for (let i = 0; i < 5; i++) {
    const y = 57 + i * 30;
    const dx = i * 6.4;
    line(c, ink, 4, 45 - dx, y, 74 + dx, y + 30);
    line(c, ink, 3, 68 + dx, y, 39 - dx, y + 30);
    line(c, steel, 1, 45 - dx, y, 74 + dx, y + 30);
  }
  line(c, ink, 3, 33, 47, 54, 3);
  line(c, ink, 4, 73, 47, 54, 3);
  line(c, ink, 1, 55, 3, 204, 42);
  line(c, ink, 1, 55, 7, 126, 42);
  line(c, ink, 1, 55, 3, 5, 42);
  girder(c, 1, 41, 216, 15);
  c.fillStyle = ink;
  c.fillRect(3, 36, 34, 25);
  c.fillRect(39, 52, 51, 17);
  c.fillRect(65, 27, 23, 24);
  c.fillStyle = rust;
  c.fillRect(5, 38, 30, 17);
  c.fillRect(67, 29, 19, 20);
  c.fillStyle = steel;
  c.fillRect(42, 54, 44, 11);
  c.fillStyle = '#ad794a';
  c.fillRect(76, 31, 9, 7);
  c.fillRect(69, 31, 5, 7);
  stripes(c, 4, 54, 5);
  stripes(c, 174, 52, 4);
  // Machinery behind the cabin and winch.
  if (s.trainCar) {
    c.drawImage(s.trainCar, 60, 6, 56, 32, 6, 38, 28, 16);
    c.drawImage(s.trainCar, 12, 4, 74, 20, 49, 55, 37, 10);
    c.drawImage(s.trainCar, 42, 8, 38, 14, 67, 41, 19, 7);
  }
  for (let x = 52; x < 206; x += 28) {
    line(c, steel, 1, x, 42, x, 36);
  }
  line(c, ink, 1, 87, 36, 216, 36);
  line(c, rim, .5, 87, 38, 216, 38);
  weather(c, s, 220, DECK, .21);
  stamp(c, s.leviathanCoreDoor, 45, 43, .61);
  glow(c, 82, 34, 13, 9, '#e7732a8a');
  glow(c, 54, 4, 7, 7, '#ff321b');
  glow(c, 54, 4, 2, 2, '#ffdd8a');
}

function makePlates(s) {
  const p = {
    hull: distant(s.leviathanBoss, .68),
    tender: distant(s.trainCar, .62),
    load: distant(s.crateCargo, .69),
    smoke: distant(s.explosionSmoke, 1),
    sky: plate(WIDTH, 232, c => refinery(c, s)),
    crane: plate(220, DECK, c => crane(c, s)),
    trestle: plate(192, 36, c => {
      girder(c, 0, 11, 192, 22);
      line(c, ink, 1, 0, 2, 192, 2);
      line(c, steel, 1, 0, 6, 192, 6);
      for (let i = 0; i < 192; i += 16) line(c, ink, 1.5, i, 2, i, 11);
      stripes(c, 74, 11, 5);
      weather(c, s, 192, 36, .26);
    }),
    span: plate(180, DECK, c => {
      girder(c, 0, 0, 180, 17);
      line(c, ink, 13, 7, 0, 7, DECK);
      line(c, steel, 7, 6, 1, 6, DECK);
      line(c, rim, 1, 3, 0, 3, DECK);
      for (let y = 28; y < DECK; y += 37) {
        line(c, ink, 4, 0, y, 15, y);
        line(c, rim, .5, 1, y - 1, 14, y - 1);
      }
      for (const edge of [12, 180]) {
        line(c, ink, 4, edge, 18, 96, DECK);
        line(c, rim, 1, edge, 18, 96, DECK);
        const inward = edge === 12 ? 1 : -1;
        for (let i = 1; i <= 3; i++) {
          const x = edge + i * 21 * inward;
          line(c, steel, 1, x, 15, x, 18 + i * 49);
        }
      }
      stripes(c, 2, 154, 2);
      weather(c, s, 180, DECK, .22);
      glow(c, 9, 27, 13, 7, '#e84b24ad');
      glow(c, 9, 27, 3, 2, '#ffe591');
    }),
    bed: plate(96, 17, c => {
      c.fillStyle = '#0d0e18';
      c.fillRect(0, 0, 96, 17);
      for (let x = 0; x < 96; x += 16) {
        line(c, '#292b36', 7, x, 4, x + 5, 19);
        line(c, '#525051', 1, x + 1, 4, x + 6, 19);
      }
      line(c, '#434457', 4, 0, 4, 96, 4);
      line(c, '#7a7d89', 1, 0, 2, 96, 2);
      weather(c, s, 96, 17, .24);
    }),
    flash: plate(96, 40, c => {
      glow(c, 48, 20, 48, 20, '#ff5d17bd');
      glow(c, 48, 20, 32, 3, '#ff8b41d6');
      glow(c, 48, 20, 5, 4, '#ffffc8');
    }),
    // A clipped repeating wall of pipework, firebrick and reinforced doors.
    mill: plate(240, DECK, c => {
      c.fillStyle = '#151827';
      c.fillRect(0, 0, 240, DECK);
      if (s.bgCanyon) c.drawImage(s.bgCanyon, 0, 0, 480, 432, 0, 0, 240, DECK);
      c.fillStyle = '#0f101dcc';
      c.fillRect(0, 0, 240, DECK);
      c.fillStyle = '#271927';
      c.fillRect(0, 0, 240, 36);
      if (s.trainCar) {
        c.globalAlpha = .52;
        for (let x = 0; x < 240; x += 120) {
          c.drawImage(s.trainCar, 36, 6, 240, 48, x, 5, 120, 24);
          c.drawImage(s.trainCar, 66, 5, 240, 42, x, 158, 120, 21);
        }
        c.globalAlpha = 1;
      }
      for (let i = 0; i < 3; i++) {
        const x = i * 80 + 2;
        c.fillStyle = ink;
        c.fillRect(x, 0, 13, DECK);
        c.fillStyle = steel;
        c.fillRect(x + 2, 0, 7, DECK);
        c.fillStyle = rim;
        c.fillRect(x + 2, 0, 1, DECK);
        stripes(c, x - 1, 69, 2);
      }
      girder(c, 0, 29, 240, 17);
      girder(c, 0, 150, 240, 11);
      for (let x = 19; x < 240; x += 80) {
        c.fillStyle = '#101421';
        c.fillRect(x, 64, 55, 76);
        for (let y = 66; y < 140; y += 5) {
          c.fillStyle = y < 96 ? '#25283b' : '#402834';
          c.fillRect(x + 1, y, 53, 4);
          c.fillStyle = '#955142';
          c.fillRect(x + 1, y, 53, .5);
        }
        if (s.trainCar) {
          c.globalAlpha = .45;
          c.drawImage(s.trainCar, 46, 6, 110, 34, x, 65, 55, 17);
          c.globalAlpha = 1;
        }
        // Every third bay is a pressure seal. The other two expose exhaust grilles.
        if (x === 99) stamp(c, s.leviathanCoreDoor, x + 16, 95, .65);
        else {
          line(c, ink, 7, x + 12, 83, x + 12, 134);
          line(c, ink, 7, x + 43, 83, x + 43, 134);
          for (let y = 84; y < 132; y += 5) {
            line(c, rim, .5, x + 9, y, x + 15, y);
            line(c, rim, .5, x + 40, y, x + 46, y);
          }
        }
        stripes(c, x + 2, 134, 8);
        c.globalCompositeOperation = 'screen';
        glow(c, x + 28, 149, 48, 41, '#a1290e');
        glow(c, x + 28, 144, 32, 9, '#fe8925');
        glow(c, x + 28, 145, 27, 2, '#fff0a9');
        c.globalCompositeOperation = 'source-over';
        line(c, ink, 2, x - 4, 61, x + 58, 61);
      }
      for (let y = 176; y < 215; y += 11) {
        line(c, ink, 10, 0, y, 240, y);
        line(c, '#412938', 7, 0, y - 1, 240, y - 1);
        line(c, '#884030', 1, 0, y - 4, 240, y - 4);
      }
      weather(c, s, 240, DECK, .18);
    }),
  };
  cached.set(s, p);
  return p;
}

function swingHook(c, p, x, y, time) {
  stamp(c, p.crane, x, y);
  const t = time * 1.7 + y;
  const hook = Math.round(x + 185 + Math.sin(t) * 8);
  const drop = Math.round(y + 96 + Math.sin(t * .6) * 18);
  for (const dx of [-4, 4]) {
    line(c, ink, 1.2, x + 185 + dx, y + 56, hook + dx, drop);
  }
  stripes(c, hook - 8, drop - 3, 2);
  line(c, ink, 1.6, hook - 4, drop + 3, hook - 14, drop + 13);
  line(c, ink, 1.6, hook + 4, drop + 3, hook + 14, drop + 13);
  stamp(c, p.load, hook - 10, drop + 10);
}

// Layered flames lean with the wind. Stable offsets keep each stack independent
// without consuming random numbers from the encounter simulation.
function flare(c, x, y, t, size, seed) {
  const phase = t * 12 + seed;
  const height = 1 + .21 * Math.sin(phase) + .13 * Math.sin(phase * 2.37);
  c.save();
  c.translate(x, y);
  c.scale(size, size);
  c.globalCompositeOperation = 'lighter';
  c.globalAlpha *= .72;
  glow(c, 1, -3, 13 * height, 10 * height, '#cb4313bc');
  for (let i = -2; i <= 2; i++) {
    const h = (12 - Math.abs(i) * 3 + 2 * Math.sin(phase * 1.7 + i * 2)) * height;
    const bend = 2 + Math.sin(phase + i) * 2;
    c.fillStyle = i === 0 ? '#ffbb4a' : '#ec5217ac';
    c.beginPath();
    c.moveTo(i * 1.6 - 1.6, 0);
    c.quadraticCurveTo(i * 2 - 1, -h * .48, i * 1.6 + bend, -h);
    c.quadraticCurveTo(i * 1.6 + 1 + bend, -h * .48, i * 1.6 + 1.6, 0);
    c.fill();
  }
  c.fillStyle = '#ffb749';
  for (let i = 0; i < 4; i++) {
    const a = (t * (1.1 + i * .1) + seed + i * .27) % 1;
    c.globalAlpha = .7 * (1 - a);
    c.fillRect(a * (7 + i * 3) + Math.sin(phase + i), -6 - a * 22, .85, 1.3);
  }
  c.restore();
}

// Fire spreads along the empty car. Advect heat up and aft so the tips
// separate from the fuel bed, with no fixed explosion silhouettes.
function roofFire(c, p, x, y, age) {
  if (age <= 0 || x < -200 || x > WIDTH + 12) return;
  const t = Math.floor(age * 30) / 30;
  const front = Math.min(103, age * 125);
  c.save();
  c.translate(x, y);
  // Smoke drifts beyond the car, softening and cooling as it rises.
  for (let i = 0; i < 16; i++) {
    const f = (age * .83 + i * .618) % 1;
    const origin = 9 + (i * 31) % 86;
    if (f > (age - origin / 125) * .83) continue;
    const size = .42 + .88 * f;
    c.globalAlpha = .47 * Math.sin(f * Math.PI);
    stamp(c, p.smoke, origin + f * 76 - size * 24, -12 - f * 62 - size * 24, size);
  }
  c.globalAlpha = .58;
  glow(c, front * .54, -5, front * .65 + 1, 33, '#ff531acf');
  // Cache a single low-resolution frame instead of issuing hundreds of draws.
  if (!p.fire) {
    const canvas = document.createElement('canvas');
    canvas.width = 144;
    canvas.height = 47;
    const ctx = canvas.getContext('2d');
    p.fire = { canvas, ctx, pixels: ctx.createImageData(144, 47), heat: new Float32Array(106) };
  }
  if (p.fire.time !== t) paintFire(p.fire, t);
  c.globalAlpha = .87;
  c.drawImage(p.fire.canvas, 0, -46);
  c.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 18; i++) {
    const f = (t * (1.12 + i * .03) + i * .37) % 1;
    const u = (i * 47) % 103;
    if (u + f * 75 > age * 125) continue;
    c.globalAlpha = .85 * (1 - f);
    c.fillStyle = '#ff8b29';
    c.fillRect(Math.round(u + f * 49), -Math.round(8 + f * (36 + i % 6 * 5)), 1.5, 1);
  }
  c.restore();
}

const flameColors = [
  [191, 53, 18, 160], [236, 76, 22, 207], [255, 121, 36, 255],
  [255, 182, 54, 255], [255, 231, 129, 255],
];

function paintFire(frame, t) {
  const { heat, pixels, ctx } = frame;
  const front = Math.min(103, t * 125);
  const wind = .53 + .13 * Math.sin(t * 4);
  pixels.data.fill(0);
  for (let u = 0; u < front; u++) {
    const fuel = Math.min(1, (front - u) / 9, u / 7);
    const surge = 7 * Math.sin(u * .12 - t * 5) + 5 * Math.sin(u * .29 + t * 8);
    heat[u] = fuel * (23 + surge + 6 * Math.sin(u * .07 + t * 3));
  }
  for (let h = 0; h < 47; h++) {
    const drift = Math.round(h * wind + h * .13 * Math.sin(h * .25 - t * 9));
    for (let u = 1; u < front; u++) {
      const ripple = Math.sin(.56 * u + .32 * h - 13 * t) + .55 * Math.sin(1.43 * u - .52 * h + 18 * t);
      const value = heat[u] - h + (2 + .13 * h) * ripple;
      if (value <= 0) continue;
      const color = flameColors[Math.min(4, Math.floor(value / 5.6))];
      pixels.data.set(color, ((46 - h) * pixels.width + u + drift) * 4);
    }
  }
  ctx.putImageData(pixels, 0, 0);
  frame.time = t;
}

function convoy(c, p, t) {
  // The locomotive on the far track outpaces us. Its empty rear car develops
  // a boiler fire, then the train disappears behind the next bank of gantries.
  const x = Math.round(506 - t * 139);
  const y = 195;
  const hull = p.hull;
  if (!hull) return;
  const top = Math.round(y - hull.height * .5);
  const cab = Math.round(x + hull.width * .5);
  c.save();
  c.globalAlpha = .88;
  stamp(c, hull, x, top);
  for (let i = 0; i < 5; i++) {
    const tx = cab + i * 113;
    stamp(c, p.tender, tx, y - 28);
    if (i !== 3) {
      for (let j = 0; j < 4; j++) {
        stamp(c, p.load, tx + 9 + j * 22, y - 45);
      }
    }
  }
  roofFire(c, p, cab + 344, y - 28, t - 3.8);
  c.globalAlpha = .75;
  for (let i = 0; i < 9; i++) {
    const f = (i / 9 + t * .58) % 1;
    c.globalAlpha = .8 * (1 - f);
    stamp(c, p.smoke, x + 62 + f * 132, top - 8 - f * 54, .54 + .46 * f);
  }
  c.globalAlpha = .86;
  c.globalCompositeOperation = 'lighter';
  stamp(c, p.flash, x - 30, y - 53);
  c.restore();
}

function steelworks(c, p, s, t, start, duration) {
  // A moving portal edge wipes the visible sky away without covering the actors.
  const dx = Math.round((t - start) * 160);
  if (dx < 0 || dx > duration * 160 + WIDTH) return;
  const left = WIDTH - dx;
  const right = left + duration * 160;
  c.save();
  c.beginPath();
  c.rect(left, 0, Math.min(right, WIDTH) - left, DECK);
  c.clip();
  for (let x = left % 240 - 240; x < WIDTH; x += 240) {
    stamp(c, p.mill, x, 0);
    for (let i = 0; i < 3; i++) {
      const sx = x + i * 80 + 46;
      c.globalCompositeOperation = 'lighter';
      c.globalAlpha = .45 + .22 * Math.sin(i * 6.7 + t * 14);
      stamp(c, p.flash, sx - 48, 125);
      flare(c, sx, 145, t, .96, i * 2.1);
      c.globalCompositeOperation = 'source-over';
      for (let j = 0; j < 3; j++) {
        const age = (j / 3 + t * .8 + i * .19) % 1;
        c.globalAlpha = .34 * (1 - age);
        stamp(c, s.explosionSmoke, sx - 8 + age * 22, 127 - age * 55, .42 + age * .45);
      }
      c.globalAlpha = 1;
    }
  }
  c.restore();
  for (const x of [left, right]) {
    if (x < -15 || x > WIDTH + 15) continue;
    line(c, 'rgba(7,9,20,.18)', 30, x, 0, x, DECK);
    line(c, ink, 21, x, 0, x, DECK);
    line(c, steel, 10, x, 0, x, DECK);
    for (let y = 8; y < DECK; y += 30) stripes(c, x - 8, y, 2);
  }
}

export function renderYard(c, director, world) {
  const s = world.sprites;
  if (!s?.bgCanyon) {
    c.fillStyle = ink;
    c.fillRect(0, 0, WIDTH, HEIGHT);
    return;
  }
  const p = cached.get(s) || makePlates(s);
  const t = director.sceneryTime(world);
  const off = Math.floor(director.scrollFar);
  c.save();
  for (let i = 0; i < 3; i++) {
    const x = i * WIDTH - off;
    if (x + WIDTH <= 0 || x >= WIDTH) continue;
    c.save();
    if (i === 1) {
      c.translate(x + WIDTH, 0);
      c.scale(-1, 1);
    } else c.translate(x, 0);
    stamp(c, p.sky, 0, 0);
    for (const [sx, sy] of [[103, 43], [384, 61], [200, 83]]) {
      c.globalAlpha = .88;
      flare(c, sx, sy, t, sx === 200 ? .68 : 1, sx * .37);
      for (let j = 0; j < 5; j++) {
        const f = (t * .47 + j * .2) % 1;
        c.globalAlpha = .33 * (1 - f);
        stamp(c, p.smoke, sx + f * 54 - 6, sy - 8 - f * 47, .26 + .55 * f);
      }
    }
    c.restore();
  }
  const distance = world.stageTime === undefined ? t * 68 : director.yardDistance;
  for (let i = Math.floor(distance / 465) - 1; i <= Math.floor(distance / 465) + 1; i++) {
    const x = Math.round(i * 465 - distance + 25);
    if (x >= WIDTH || x < -220) continue;
    c.globalAlpha = .76 * (1 - director.bridgeBlend);
    swingHook(c, p, x, 19 + (i & 1) * 32, t);
  }
  c.globalAlpha = 1;
  if (world.player && t < 9.5) convoy(c, p, t);
  steelworks(c, p, s, t, 20, 9);
  steelworks(c, p, s, t, 55, 7);
  // A finite run of trusses starts behind the mill doorway. The last post
  // clears the train as it slows, without dissolving the steel into the sky.
  if (director.millExit != null && t >= director.millExit) {
    const first = WIDTH - Math.round((t - director.millExit) * 360);
    c.globalAlpha = .8;
    for (let i = Math.max(0, Math.floor(-first / 180)); i < 63; i++) {
      const x = first + i * 180;
      if (x >= WIDTH) break;
      stamp(c, p.span, x, 0);
    }
    const end = first + 63 * 180;
    if (end > -16 && end < WIDTH + 16) {
      line(c, ink, 14, end, 0, end, DECK);
      line(c, steel, 8, end, 0, end, DECK);
      stripes(c, end - 6, 154, 2);
    }
    c.globalAlpha = 1;
  }
  // Hold the wall through a long fight. Its trailing edge sweeps across in 3s.
  steelworks(c, p, s, t, 84, (director.millExit ?? Infinity) - 84);
  c.globalAlpha = .88;
  for (let x = -Math.round((distance * 2.6) % 192); x < WIDTH; x += 192) {
    stamp(c, p.trestle, x, 184);
  }
  c.restore();
}

// Track sleepers move faster than the train. A short spray follows the wheel
// crossing a joint, below the combat space and in the same timebase as the cars.
export function renderTrack(c, director, world) {
  const p = cached.get(world.sprites);
  if (!p || !world.sprites.trainCar) return;
  const step = world.sprites.trainCar.width * .5 - 4;
  const time = director.sceneryTime(world);
  const distance = world.stageTime === undefined ? time * 68 : director.yardDistance;
  c.save();
  for (let x = -Math.round(distance * 6.8 % 96); x < WIDTH; x += 96) stamp(c, p.bed, x, HEIGHT - 17);
  c.globalCompositeOperation = 'lighter';
  c.lineCap = 'round';
  for (let x = -Math.floor(director.scrollTrain); x < WIDTH; x += step) {
    for (let i = 0; i < 2; i++) {
      const wheel = x + 44 + i * 108;
      const f = (time * 1.8 + i * .49) % 1;
      if (f > .42) continue;
      c.globalAlpha = (1 - f / .42) * .75;
      stamp(c, p.flash, wheel - 16, 249, .28);
      for (let j = 0; j < 6; j++) {
        const d = f * (35 + j * 16);
        const y = 255 - Math.sin(f * 7.4) * (j * 1.1 + 1);
        line(c, j % 2 ? '#db5823' : '#ffb552', .7, wheel - d, y, wheel - d - 2 - j, y - 1);
      }
    }
  }
  c.restore();
}
