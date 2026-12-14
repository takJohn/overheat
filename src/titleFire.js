// Sample the trailer artwork once at the same density as the stage and HUD.
function makePlate(image) {
  const steel = document.createElement('canvas');
  const seams = document.createElement('canvas');
  steel.width = seams.width = 936;
  steel.height = seams.height = 234;
  const ctx = steel.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, 0, -117, 936, 468);
  const pixels = ctx.getImageData(0, 0, steel.width, steel.height);
  const glow = ctx.createImageData(steel.width, steel.height);
  const d = pixels.data;
  for (let i = 0; i < d.length; i += 4) {
    // Key the black matte away, keeping the dark bevel and melted edges.
    d[i + 3] = Math.max(d[i], d[i + 1], d[i + 2]) * 24;
    glow.data[i] = 255;
    glow.data[i + 1] = 108;
    glow.data[i + 2] = 12;
    glow.data[i + 3] = Math.max(0, d[i] - d[i + 2] - 42);
    for (let k = 0; k < 3; k++) {
      d[i + k] = Math.round(d[i + k] / 16) * 16;
    }
  }
  ctx.putImageData(pixels, 0, 0);
  seams.getContext('2d').putImageData(glow, 0, 0);
  return { steel, seams };
}

export class TitleFire {
  constructor(image) {
    this.plate = makePlate(image);
    this.reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  }

  draw(ctx, time) {
    const frame = this.reduced ? 5 : Math.floor(time * 12);
    ctx.clearRect(0, 0, 960, 540);
    ctx.save();
    const shade = ctx.createLinearGradient(0, 0, 0, 540);
    shade.addColorStop(0, '#02071099');
    shade.addColorStop(.38, '#060c1966');
    shade.addColorStop(.68, '#060c19b0');
    shade.addColorStop(.86, '#050914ed');
    shade.addColorStop(1, '#030710');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, 960, 540);
    ctx.drawImage(this.plate.steel, 12, 75);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = .28 + .18 * Math.sin(frame * .43) + .1 * Math.sin(frame * 1.8);
    ctx.drawImage(this.plate.seams, 12, 75);
    ctx.restore();

    for (let i = 0; i < 29; i++) {
      const life = 24 + i % 13;
      const age = (frame + i * 17) % life;
      const x = 94 + (i * 163 % 776) + Math.round(Math.sin(age * .35 + i) * 6);
      const y = (i % 3 ? 286 : 100) - age * (2 + i % 2);
      ctx.fillStyle = age < 4 ? '#ffde62' : age < life / 2 ? '#ff8121' : '#9c3614';
      ctx.fillRect(x, y, 2, age < 7 ? 4 : 2);
    }
  }
}
