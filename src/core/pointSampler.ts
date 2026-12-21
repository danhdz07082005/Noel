import { renderPreprocessedImageData } from './imagePreprocess';

export interface SampledCloud {
  positions: Float32Array;
  colors: Float32Array;
  sizes: Float32Array;
}

interface RawPoint {
  x: number;
  y: number;
  z: number;
  r: number;
  g: number;
  b: number;
  lum: number;
  sortKey: number;
}

/**
 * Deterministic fast PRNG so morph targets remain stable across renders.
 */
function mulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s += 0x6d2b79f5;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function computeSobelLuma(data: Uint8ClampedArray, size: number): { luma: Float32Array; edge: Float32Array } {
  const n = size * size;
  const luma = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const idx = i * 4;
    luma[i] = (0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2]) / 255;
  }

  const edge = new Float32Array(n);
  for (let y = 1; y < size - 1; y++) {
    for (let x = 1; x < size - 1; x++) {
      const i = y * size + x;
      const gx =
        -luma[i - size - 1] - 2 * luma[i - 1] - luma[i + size - 1] +
        luma[i - size + 1] + 2 * luma[i + 1] + luma[i + size + 1];
      const gy =
        -luma[i - size - 1] - 2 * luma[i - size] - luma[i - size + 1] +
        luma[i + size - 1] + 2 * luma[i + size] + luma[i + size + 1];
      edge[i] = Math.min(1, Math.hypot(gx, gy) * 0.7);
    }
  }
  return { luma, edge };
}

function samplePointsFromImageData(
  imageData: ImageData,
  count: number,
  radius: number,
  seed: number,
): RawPoint[] {
  const size = imageData.width;
  const data = imageData.data;
  const { luma, edge } = computeSobelLuma(data, size);
  const rand = mulberry32(seed);
  const half = size / 2;

  // Build cumulative importance table (center-weighted for sharp portraits)
  const weights = new Float32Array(size * size);
  let total = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const dx = (x - half) / half;
      const dy = (y - half) / half;
      const r2 = dx * dx + dy * dy;
      if (r2 > 0.98) continue;

      const centerWeight = 0.55 + 0.65 * Math.max(0, 1 - r2);
      const l = luma[i];
      const e = edge[i];
      const raw = l > 0.06 || e > 0.12 ? (0.42 * Math.pow(l, 0.9) + 0.78 * e) * centerWeight : 0;
      total += raw;
      weights[i] = total;
    }
  }

  const points: RawPoint[] = [];
  if (total <= 0.001) {
    // Fallback Fibonacci sphere when image is completely black
    for (let i = 0; i < count; i++) {
      const phi = Math.acos(1 - (2 * (i + 0.5)) / count);
      const theta = Math.PI * (1 + Math.sqrt(5)) * i;
      const x = Math.sin(phi) * Math.cos(theta) * radius * 0.85;
      const y = Math.cos(phi) * radius * 0.85;
      const z = Math.sin(phi) * Math.sin(theta) * radius * 0.85;
      points.push({ x, y, z, r: 1, g: 0.9, b: 0.75, lum: 0.7, sortKey: y * 10 + Math.atan2(z, x) });
    }
    return points;
  }

  for (let k = 0; k < count; k++) {
    const target = rand() * total;
    let lo = 0;
    let hi = weights.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (weights[mid] < target) lo = mid + 1;
      else hi = mid;
    }

    const px = lo % size;
    const py = (lo / size) | 0;
    const jx = (px + (rand() - 0.5) * 0.9 - half) / half;
    const jy = -(py + (rand() - 0.5) * 0.9 - half) / half;
    const r2 = Math.min(0.98, jx * jx + jy * jy);
    const l = luma[lo];

    // Gentle spherical relief so portrait feels carved in 3D space
    const domeZ = Math.sqrt(1 - r2) * 0.28 + (l - 0.35) * 0.22 + (rand() - 0.5) * 0.06;
    const x = jx * radius;
    const y = jy * radius;
    const z = domeZ * radius;

    const cIdx = lo * 4;
    const r = Math.min(1, data[cIdx] / 255 * 0.85 + 0.2);
    const g = Math.min(1, data[cIdx + 1] / 255 * 0.85 + 0.2);
    const b = Math.min(1, data[cIdx + 2] / 255 * 0.85 + 0.2);
    const band = Math.round(jy * 18);

    points.push({ x, y, z, r, g, b, lum: l, sortKey: band * 10 + jx });
  }

  points.sort((a, b) => a.sortKey - b.sortKey);
  return points;
}

function packCloud(points: RawPoint[]): SampledCloud {
  const count = points.length;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const p = points[i];
    positions[i * 3] = p.x;
    positions[i * 3 + 1] = p.y;
    positions[i * 3 + 2] = p.z;
    colors[i * 3] = p.r;
    colors[i * 3 + 1] = p.g;
    colors[i * 3 + 2] = p.b;
    sizes[i] = 0.65 + p.lum * 0.95;
  }

  return { positions, colors, sizes };
}

export async function sampleDualClouds(
  img1DataUrl: string,
  img2DataUrl: string,
  count: number,
  contrast: number,
  vignette: number,
  radius = 1.65,
): Promise<{ cloud1: SampledCloud; cloud2: SampledCloud }> {
  const sampleSize = 180;
  const [data1, data2] = await Promise.all([
    renderPreprocessedImageData(img1DataUrl, sampleSize, contrast, vignette),
    renderPreprocessedImageData(img2DataUrl, sampleSize, contrast, vignette),
  ]);

  const raw1 = samplePointsFromImageData(data1, count, radius, 1225);
  const raw2 = samplePointsFromImageData(data2, count, radius, 2026);

  return {
    cloud1: packCloud(raw1),
    cloud2: packCloud(raw2),
  };
}
