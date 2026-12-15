import { letters } from './ui.js';

// Native 960 x 540 pixels, shared with the cockpit atlas.
export const credits = [
  ['GAME DESIGN / DEVELOPMENT', 'TAKJOHN', []],
  ['DESIGN INSPIRATION', 'CYBER STEEL', ['@LYALINDOTCOM']],
  ['MUSIC', 'NENE', [
    'BOSS BATTLE #2 / SYMPHONIC METAL',
    'BOSS BATTLE #6 / METAL',
    'BOSS BATTLE #8 / METAL',
    'BOSS BATTLE #9 / METAL',
  ]],
  ['MUSIC / SKY FOUNDRY', 'ARCADE METAL', []],
  ['MUSIC / MECH SELECT', 'JOTH', ['CYBERPUNK MOONLIGHT SONATA']],
  ['SOUND EFFECTS', 'RUBBERDUCK', ['50 CC0 SCI-FI SFX']],
  ['SOUND EFFECTS', 'ELDRITCH GRIM', ['IMPACTS / GUN SFX']],
  ['MUSIC & SOUND LIBRARY', 'OPENGAMEART.ORG', ['CREATIVE COMMONS ZERO / CC0']],
  ['SAMPLE PROVIDED BY', 'TAKJOHN', ['MID-BOSS SIREN']],
  ['MISSION COMPLETE', 'THANK YOU', ['FOR PLAYING OVERHEAT!']],
];

const rows = [];
let distance = 0;
for (const [role, name, works] of credits) {
  rows.push([distance, role, '#ffbc49', 2], [distance + 28, name, '#fff7e5', 4]);
  distance += 72;
  for (const work of works) {
    rows.push([distance, work, '#9eeeff', 2]);
    distance += 26;
  }
  distance += 52;
}
const travel = rows.at(-3)[0];
const speed = 49;
export const creditsDuration = travel / speed + 4;

function flyby(ctx, sprite, t, lane, color) {
  const p = (t - [1.3, 0, 2][lane]) / 7.6;
  if (p < 0 || p > 1) return;
  const x = Math.round(402 + 725 * p);
  const y = Math.round(170 + lane * 105 - 78 * p + Math.sin(t * 3 + lane) * 5);
  const w = Math.round((lane === 1 ? 184 : 126) * (.8 + p * .4));
  const h = Math.round(w * sprite.height / sprite.width);
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha = Math.min(1, p * 5) * Math.min(1, (x - 402) / 115);
  const jet = ctx.createLinearGradient(-w * 1.35, 0, -w * .2, 0);
  jet.addColorStop(0, color + '00');
  jet.addColorStop(1, color);
  ctx.fillStyle = jet;
  for (const dy of [-.09, .06]) {
    ctx.beginPath();
    ctx.moveTo(-w * (1.3 + .1 * Math.sin(t * 38)), w * (dy + .12));
    ctx.lineTo(-w * .22, w * (dy - .03));
    ctx.lineTo(-w * .22, w * (dy + .03));
    ctx.fill();
  }
  ctx.drawImage(sprite, -Math.round(w / 2), -Math.round(h / 2), w, h);
  ctx.restore();
}

export function drawCredits(ctx, sprites, t, lead, hint) {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(sprites.bgSkyFoundry, -Math.round(t * 6), -38, 1180, 664);
  const shade = ctx.createLinearGradient(0, 0, 650, 0);
  shade.addColorStop(0, '#050a19fa');
  shade.addColorStop(.65, '#080b1be8');
  shade.addColorStop(1, '#080b1b00');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, 960, 540);
  const ids = Object.keys(sprites.mechs).filter(id => id !== lead);
  // The last formation settles into view for the thank-you.
  const pass = (t + 1.4) % 9.4;
  const flight = t >= 30.6 ? 3.8 + .22 * (t - 30.6) : pass;
  flyby(ctx, sprites.mechs[ids[0]].hiRes, flight, 0, '#58ceff');
  flyby(ctx, sprites.mechs[ids[1]].hiRes, flight, 2, '#ff7840');
  flyby(ctx, sprites.mechs[lead].hiRes, flight, 1, '#fff49b');
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 65, 500, 408);
  ctx.clip();
  for (const [offset, label, color, size] of rows) {
    const y = 221 + offset - Math.min(travel, Math.floor(Math.max(0, t - .8) * speed));
    if (y < 38 || y > 473) continue;
    ctx.globalAlpha = Math.max(0, Math.min(1, (y - 65) / 45, (450 - y) / 45));
    letters(ctx, label, 238, y, color, size, 'center');
  }
  ctx.restore();
  ctx.fillStyle = '#060918ed';
  ctx.fillRect(0, 0, 960, 58);
  ctx.fillRect(0, 479, 960, 61);
  ctx.fillStyle = '#f27537';
  ctx.fillRect(0, 56, 960, 2);
  ctx.fillRect(0, 479, 960, 2);
  letters(ctx, 'OVERHEAT', 28, 17, '#ffbc49', 3);
  letters(ctx, 'STAFF ROLL', 932, 21, '#fff7e5', 2, 'right');
  letters(ctx, 'ALL STAGES CLEAR', 28, 502, '#9eeeff', 2);
  letters(ctx, hint, 932, 502, '#fff7e5', 2, 'right');
  ctx.fillStyle = '#060912';
  ctx.globalAlpha = Math.max(0, 1 - t * 2, 1 - (creditsDuration - t) * 2);
  ctx.fillRect(0, 0, 960, 540);
  ctx.restore();
}
