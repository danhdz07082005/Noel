import type { GiftConfig } from '../types';

function createCanvas(size = 384): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, size, size);
  return [canvas, ctx];
}

function drawTreeDemo(size = 384): string {
  const [canvas, ctx] = createCanvas(size);
  const cx = size / 2;

  const grad = ctx.createRadialGradient(cx, size * 0.52, size * 0.04, cx, size * 0.52, size * 0.44);
  grad.addColorStop(0, 'rgba(255, 226, 150, 0.35)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Layered Christmas tree silhouette
  const tiers = [
    { top: 0.2, bottom: 0.42, halfW: 0.14 },
    { top: 0.33, bottom: 0.58, halfW: 0.22 },
    { top: 0.47, bottom: 0.74, halfW: 0.3 },
  ];
  for (const t of tiers) {
    ctx.beginPath();
    ctx.moveTo(cx, size * t.top);
    ctx.quadraticCurveTo(cx - size * t.halfW * 0.55, size * (t.top + t.bottom) * 0.5, cx - size * t.halfW, size * t.bottom);
    ctx.quadraticCurveTo(cx, size * (t.bottom - 0.04), cx + size * t.halfW, size * t.bottom);
    ctx.quadraticCurveTo(cx + size * t.halfW * 0.55, size * (t.top + t.bottom) * 0.5, cx, size * t.top);
    ctx.closePath();
    ctx.fillStyle = 'rgba(235, 210, 160, 0.26)';
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#fff0c8';
    ctx.stroke();
  }

  // Trunk
  ctx.fillStyle = '#d9a45c';
  ctx.fillRect(cx - size * 0.035, size * 0.72, size * 0.07, size * 0.1);

  // Garlands
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = '#ffe59c';
  for (let i = 0; i < 3; i++) {
    const y = size * (0.37 + i * 0.14);
    const w = size * (0.1 + i * 0.08);
    ctx.beginPath();
    ctx.moveTo(cx - w, y);
    ctx.quadraticCurveTo(cx, y + size * 0.07, cx + w, y);
    ctx.stroke();
  }

  // Star at top
  ctx.save();
  ctx.translate(cx, size * 0.16);
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? size * 0.075 : size * 0.03;
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fillStyle = '#fff8e0';
  ctx.shadowColor = '#ffd573';
  ctx.shadowBlur = 18;
  ctx.fill();
  ctx.restore();

  // Ornaments
  const bulbs = [
    [-0.06, 0.34], [0.07, 0.37], [-0.11, 0.5], [0.03, 0.48],
    [0.13, 0.52], [-0.16, 0.65], [-0.04, 0.67], [0.09, 0.64], [0.19, 0.68],
  ];
  for (const [bx, by] of bulbs) {
    ctx.beginPath();
    ctx.arc(cx + bx * size, by * size, 6, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
  }

  return canvas.toDataURL('image/jpeg', 0.86);
}

function drawHeartDemo(size = 384): string {
  const [canvas, ctx] = createCanvas(size);
  const cx = size / 2;
  const cy = size * 0.52;

  // Soft glow backdrop
  const grad = ctx.createRadialGradient(cx, cy, size * 0.04, cx, cy, size * 0.4);
  grad.addColorStop(0, 'rgba(255, 225, 195, 0.35)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Double luminous heart silhouette
  for (const scale of [1.0, 0.72]) {
    ctx.save();
    ctx.translate(cx, cy - size * 0.01);
    ctx.beginPath();
    for (let i = 0; i <= 120; i++) {
      const t = (i / 120) * Math.PI * 2;
      const x = 16 * Math.pow(Math.sin(t), 3) * (size * 0.019 * scale);
      const y =
        -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) *
        (size * 0.019 * scale);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = scale === 1 ? 'rgba(255, 200, 170, 0.16)' : 'rgba(255, 235, 210, 0.22)';
    ctx.fill();
    ctx.lineWidth = scale === 1 ? 7 : 3;
    ctx.strokeStyle = '#fff3df';
    ctx.shadowColor = '#ffc88c';
    ctx.shadowBlur = 12;
    ctx.stroke();
    ctx.restore();
  }

  // Sparkle rays around heart
  ctx.strokeStyle = 'rgba(255, 245, 220, 0.9)';
  ctx.lineWidth = 2.5;
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI * 2) / 12;
    const r0 = size * 0.36;
    const r1 = size * (i % 2 === 0 ? 0.43 : 0.4);
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.stroke();
  }

  return canvas.toDataURL('image/jpeg', 0.86);
}

let cachedDemos: { img1: string; img2: string } | null = null;

export function getDefaultDemoImages(): { img1: string; img2: string } {
  if (!cachedDemos) {
    cachedDemos = {
      img1: drawTreeDemo(384),
      img2: drawHeartDemo(384),
    };
  }
  return cachedDemos;
}

export function createDefaultGiftConfig(): GiftConfig {
  const demos = getDefaultDemoImages();
  return {
    image1DataUrl: demos.img1,
    image2DataUrl: demos.img2,
    palette: 'champagne',
    message: '',
    contrast: 1.25,
    vignette: 0.38,
    quality: 'medium',
    twoHandEnabled: false,
    audioEnabled: true,
    snapEnterDeg: 8,
    snapExitDeg: 12,
  };
}
