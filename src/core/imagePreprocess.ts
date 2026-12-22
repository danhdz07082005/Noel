import type { CropMode } from '../types';

const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;
const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

/**
 * Compresses an uploaded photo into a crisp 512x640 (4:5) DataURL.
 * - 'fill': fills the Polaroid frame with upper-center portrait bias (0.35).
 * - 'fit': preserves 100% of the photo without cropping (ideal for group/landscape shots).
 */
export async function readAndCompressImageFile(
  file: File,
  cropMode: CropMode = 'fill',
  targetW = 512,
  targetH = 640,
): Promise<string> {
  if (!ALLOWED_TYPES.has(file.type)) {
    throw new Error('Chỉ hỗ trợ ảnh JPG, PNG, WebP hoặc GIF.');
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('Ảnh quá lớn (tối đa 12 MB).');
  }

  const img = await loadImageFromBlob(file);
  return renderToCardDataUrl(img, cropMode, targetW, targetH, 0.85);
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

function renderToCardDataUrl(
  img: HTMLImageElement,
  cropMode: CropMode,
  targetW: number,
  targetH: number,
  quality: number,
): string {
  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#121018';
  ctx.fillRect(0, 0, targetW, targetH);

  const targetRatio = targetW / targetH;
  const srcRatio = img.naturalWidth / Math.max(img.naturalHeight, 1);

  if (cropMode === 'fit') {
    let dw = targetW;
    let dh = targetH;
    if (srcRatio > targetRatio) {
      dh = targetW / srcRatio;
    } else {
      dw = targetH * srcRatio;
    }
    const dx = (targetW - dw) / 2;
    const dy = (targetH - dh) / 2;
    ctx.drawImage(img, dx, dy, dw, dh);
    return canvas.toDataURL('image/jpeg', quality);
  }

  let sx = 0;
  let sy = 0;
  let sw = img.naturalWidth;
  let sh = img.naturalHeight;

  if (srcRatio > targetRatio) {
    sw = img.naturalHeight * targetRatio;
    sx = (img.naturalWidth - sw) / 2;
  } else {
    sh = img.naturalWidth / targetRatio;
    sy = (img.naturalHeight - sh) * 0.35;
  }

  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetW, targetH);
  return canvas.toDataURL('image/jpeg', quality);
}
