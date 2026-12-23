import type { GiftConfig } from '../types';

function makeCardCanvas(w = 480, h = 600): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function drawWinterTreeArt(): string {
  const [canvas, ctx] = makeCardCanvas();
  const { width: w, height: h } = canvas;
  const cx = w / 2;

  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#0f1730');
  sky.addColorStop(0.58, '#1b2747');
  sky.addColorStop(1, '#2d2336');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Soft moon glow
  const moon = ctx.createRadialGradient(cx, h * 0.24, 10, cx, h * 0.24, 170);
  moon.addColorStop(0, 'rgba(255, 240, 198, 0.92)');
  moon.addColorStop(0.35, 'rgba(246, 206, 132, 0.35)');
  moon.addColorStop(1, 'rgba(246, 206, 132, 0)');
  ctx.fillStyle = moon;
  ctx.fillRect(0, 0, w, h);

  // Snow hills
  ctx.fillStyle = '#d7e2f4';
  ctx.beginPath();
  ctx.moveTo(0, h * 0.8);
  ctx.quadraticCurveTo(w * 0.32, h * 0.72, w * 0.6, h * 0.81);
  ctx.quadraticCurveTo(w * 0.82, h * 0.86, w, h * 0.77);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  // Layered evergreen Christmas tree
  const tiers = [
    { top: 0.22, bot: 0.42, half: 0.16, col: '#1f5e4c' },
    { top: 0.34, bot: 0.58, half: 0.25, col: '#194f41' },
    { top: 0.48, bot: 0.76, half: 0.34, col: '#133e34' },
  ];
  for (const t of tiers) {
    ctx.beginPath();
    ctx.moveTo(cx, h * t.top);
    ctx.lineTo(cx - w * t.half, h * t.bot);
    ctx.quadraticCurveTo(cx, h * (t.bot + 0.04), cx + w * t.half, h * t.bot);
    ctx.closePath();
    ctx.fillStyle = t.col;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#e7c98a';
    ctx.stroke();
  }

  // Trunk
  ctx.fillStyle = '#5a3a26';
  ctx.fillRect(cx - 18, h * 0.75, 36, h * 0.09);

  // Warm garlands & ornaments
  ctx.strokeStyle = '#ffe5a3';
  ctx.lineWidth = 3;
  for (let i = 0; i < 3; i++) {
    const y = h * (0.38 + i * 0.14);
    const span = w * (0.12 + i * 0.09);
    ctx.beginPath();
    ctx.moveTo(cx - span, y);
    ctx.quadraticCurveTo(cx, y + 36, cx + span, y);
    ctx.stroke();
  }

  const ornaments: Array<[number, number, string]> = [
    [-0.06, 0.35, '#ff7383'], [0.08, 0.38, '#ffd978'],
    [-0.13, 0.51, '#ffd978'], [0.02, 0.5, '#ff7383'], [0.14, 0.54, '#8de4ff'],
    [-0.19, 0.67, '#8de4ff'], [-0.05, 0.69, '#ffd978'], [0.1, 0.66, '#ff7383'], [0.21, 0.7, '#ffd978'],
  ];
  for (const [ox, oy, color] of ornaments) {
    ctx.beginPath();
    ctx.arc(cx + ox * w, oy * h, 9, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  }

  // Star
  ctx.save();
  ctx.translate(cx, h * 0.19);
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 28 : 11;
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fillStyle = '#fff5cc';
  ctx.fill();
  ctx.restore();

  return canvas.toDataURL('image/jpeg', 0.86);
}

function drawCandleHeartArt(): string {
  const [canvas, ctx] = makeCardCanvas();
  const { width: w, height: h } = canvas;
  const cx = w / 2;
  const cy = h * 0.48;

  const bg = ctx.createRadialGradient(cx, cy, 24, cx, cy, 340);
  bg.addColorStop(0, '#4a1c2e');
  bg.addColorStop(0.55, '#1e1022');
  bg.addColorStop(1, '#0b0814');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Warm layered heart
  for (const [scale, fill, stroke] of [
    [1.05, 'rgba(240, 96, 128, 0.25)', '#ffd4a3'],
    [0.82, 'rgba(255, 134, 152, 0.42)', '#fff0d6'],
    [0.52, 'rgba(255, 220, 178, 0.45)', '#ffffff'],
  ] as const) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.beginPath();
    for (let i = 0; i <= 100; i++) {
      const t = (i / 100) * Math.PI * 2;
      const x = 16 * Math.pow(Math.sin(t), 3) * (8.2 * scale);
      const y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) * (8.2 * scale);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = stroke;
    ctx.stroke();
    ctx.restore();
  }

  // Radiant light rays
  ctx.strokeStyle = 'rgba(255, 232, 182, 0.65)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI * 2) / 16;
    const r0 = 155;
    const r1 = i % 2 === 0 ? 205 : 182;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.stroke();
  }

  return canvas.toDataURL('image/jpeg', 0.86);
}

function drawSnowGlobeCabinArt(): string {
  const [canvas, ctx] = makeCardCanvas();
  const { width: w, height: h } = canvas;
  const cx = w / 2;

  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#0a192e');
  bg.addColorStop(0.65, '#19375a');
  bg.addColorStop(1, '#10223b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Aurora ribbon
  const aur = ctx.createLinearGradient(0, h * 0.14, w, h * 0.36);
  aur.addColorStop(0, 'rgba(92, 224, 212, 0)');
  aur.addColorStop(0.5, 'rgba(122, 238, 220, 0.35)');
  aur.addColorStop(1, 'rgba(146, 178, 255, 0)');
  ctx.fillStyle = aur;
  ctx.beginPath();
  ctx.moveTo(0, h * 0.25);
  ctx.quadraticCurveTo(w * 0.45, h * 0.1, w, h * 0.26);
  ctx.lineTo(w, h * 0.42);
  ctx.quadraticCurveTo(w * 0.5, h * 0.26, 0, h * 0.38);
  ctx.closePath();
  ctx.fill();

  // Snow ground
  ctx.fillStyle = '#dcebfa';
  ctx.beginPath();
  ctx.ellipse(cx, h * 0.88, w * 0.72, h * 0.22, 0, 0, Math.PI * 2);
  ctx.fill();

  // Cozy wooden cabin
  ctx.fillStyle = '#6c4230';
  ctx.fillRect(cx - 88, h * 0.52, 176, 126);
  ctx.beginPath();
  ctx.moveTo(cx - 112, h * 0.53);
  ctx.lineTo(cx, h * 0.37);
  ctx.lineTo(cx + 112, h * 0.53);
  ctx.closePath();
  ctx.fillStyle = '#3b2421';
  ctx.fill();
  ctx.lineWidth = 7;
  ctx.strokeStyle = '#eef6ff';
  ctx.stroke();

  // Glowing warm windows
  ctx.fillStyle = '#ffd884';
  ctx.fillRect(cx - 58, h * 0.57, 42, 42);
  ctx.fillRect(cx + 16, h * 0.57, 42, 42);
  ctx.strokeStyle = '#5a3322';
  ctx.lineWidth = 4;
  ctx.strokeRect(cx - 58, h * 0.57, 42, 42);
  ctx.strokeRect(cx + 16, h * 0.57, 42, 42);

  // Stars
  ctx.fillStyle = '#ffffff';
  for (let i = 0; i < 36; i++) {
    const sx = ((i * 97) % (w - 40)) + 20;
    const sy = ((i * 53) % Math.floor(h * 0.4)) + 18;
    ctx.beginPath();
    ctx.arc(sx, sy, (i % 3) + 1.2, 0, Math.PI * 2);
    ctx.fill();
  }

  return canvas.toDataURL('image/jpeg', 0.86);
}

let cachedDemos: string[] | null = null;

export function getDefaultDemoImages(): string[] {
  if (!cachedDemos) {
    cachedDemos = [drawWinterTreeArt(), drawCandleHeartArt(), drawSnowGlobeCabinArt()];
  }
  return cachedDemos;
}

export function createDefaultGiftConfig(): GiftConfig {
  return {
    images: [...getDefaultDemoImages()],
    style: 'original',
    cropMode: 'fill',
    palette: 'champagne',
    message: '',
    strokeStrength: 1.0,
    quality: 'medium',
    audioEnabled: true,
    mirrorEnabled: true,
  };
}
