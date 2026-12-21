import { clamp } from '../utils/math';

const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;
const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

export async function readAndCompressImageFile(file: File, maxSize = 420): Promise<string> {
  if (!ALLOWED_TYPES.has(file.type)) {
    throw new Error('Chỉ hỗ trợ ảnh JPG, PNG, WebP hoặc GIF.');
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('Ảnh quá lớn (tối đa 12 MB).');
  }

  const img = await loadImageFromBlob(file);
  return cropSquareToDataUrl(img, maxSize, 0.82);
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Không thể đọc dữ liệu ảnh.'));
    img.src = src;
  });
}

function loadImageFromBlob(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('File ảnh bị lỗi hoặc không hợp lệ.'));
    };
    img.src = url;
  });
}

/**
 * Center-crops preserving aspect ratio so portraits are never stretched.
 */
function cropSquareToDataUrl(img: HTMLImageElement, targetSize: number, quality: number): string {
  const side = Math.min(img.naturalWidth, img.naturalHeight);
  const sx = (img.naturalWidth - side) / 2;
  const sy = (img.naturalHeight - side) / 2;
  const size = Math.min(side, targetSize);

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, size, size);
  ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);

  return canvas.toDataURL('image/jpeg', quality);
}

export async function renderPreprocessedImageData(
  dataUrl: string,
  size: number,
  contrast: number,
  vignette: number,
): Promise<ImageData> {
  const img = await loadImage(dataUrl);
  const side = Math.min(img.naturalWidth, img.naturalHeight);
  const sx = (img.naturalWidth - side) / 2;
  const sy = (img.naturalHeight - side) / 2;

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, size, size);
  ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);

  const imageData = ctx.getImageData(0, 0, size, size);
  const data = imageData.data;
  const half = size / 2;
  const factor = clamp(contrast, 0.6, 2.2);
  const vigStrength = clamp(vignette, 0, 0.9);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const dx = (x - half) / half;
      const dy = (y - half) / half;
      const dist = Math.hypot(dx, dy);

      // Soft circular mask with vignette falloff to suppress busy backgrounds
      const edgeMask = dist >= 1 ? 0 : dist <= 1 - vigStrength ? 1 : 1 - (dist - (1 - vigStrength)) / (vigStrength || 1);
      const smoothMask = edgeMask * edgeMask * (3 - 2 * edgeMask);

      for (let c = 0; c < 3; c++) {
        const norm = data[idx + c] / 255;
        const contrasted = clamp((norm - 0.5) * factor + 0.5, 0, 1);
        data[idx + c] = Math.round(contrasted * smoothMask * 255);
      }
      data[idx + 3] = 255;
    }
  }

  return imageData;
}
