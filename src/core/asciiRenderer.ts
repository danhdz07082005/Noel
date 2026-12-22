const ASCII_RAMP = ' .:-=+*#%@';

/**
 * Compact ~35-line Color ASCII renderer: converts an HTMLImageElement once into a
 * high-clarity CanvasTexture (zero per-frame GPU filter cost on weak hardware).
 */
export function renderColorAsciiCanvas(
  img: HTMLImageElement,
  cols = 68,
  outW = 512,
  outH = 640,
): HTMLCanvasElement {
  const rows = Math.round(cols * (outH / outW) * 0.62);
  const sample = document.createElement('canvas');
  sample.width = cols;
  sample.height = rows;
  const sctx = sample.getContext('2d', { willReadFrequently: true })!;
  sctx.drawImage(img, 0, 0, cols, rows);
  const { data } = sctx.getImageData(0, 0, cols, rows);

  const out = document.createElement('canvas');
  out.width = outW;
  out.height = outH;
  const ctx = out.getContext('2d')!;
  ctx.fillStyle = '#0c0b14';
  ctx.fillRect(0, 0, outW, outH);

  const cellW = outW / cols;
  const cellH = outH / rows;
  ctx.font = `700 ${Math.ceil(cellH * 1.05)}px Consolas, "Courier New", monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const i = (y * cols + x) * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const luma = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
      const idx = Math.min(ASCII_RAMP.length - 1, Math.floor(Math.pow(luma, 0.85) * ASCII_RAMP.length));
      const ch = ASCII_RAMP[idx];
      if (ch === ' ') continue;

      // Gentle luminance boost so faces stay crisp and warm on dark paper
      const boost = 1.18;
      const cr = Math.min(255, Math.round(r * boost + 18));
      const cg = Math.min(255, Math.round(g * boost + 14));
      const cb = Math.min(255, Math.round(b * boost + 10));
      ctx.fillStyle = `rgb(${cr},${cg},${cb})`;
      ctx.fillText(ch, (x + 0.5) * cellW, (y + 0.5) * cellH);
    }
  }

  return out;
}
