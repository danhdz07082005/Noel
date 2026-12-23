import type { CropMode } from '../types';

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|bmp|avif|svg)$/i;

/**
 * Accepts any browser-decodable image (PNG, JPG/JPEG, WebP, GIF, BMP, AVIF, SVG)
 * and prepares a crisp HD 1024x1280 (4:5) DataURL using progressive high-quality downscaling.
 * - 'fill': fills the frame with upper-center portrait bias (0.35).
 * - 'fit': preserves 100% of the photo without cropping.
 */
export async function readAndCompressImageFile(
  file: File,
  cropMode: CropMode = 'fill',
  targetW = 1024,
  targetH = 1280,
): Promise<string> {
  const isImage = file.type.startsWith('image/') || IMAGE_EXT_RE.test(file.name);
  if (!isImage) {
    throw new Error('Chỉ hỗ trợ file ảnh (PNG, JPG, WebP, GIF, BMP, AVIF, SVG).');
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('Ảnh quá lớn (tối đa 25 MB).');
  }

  const img = await loadImageFromBlob(file);
  return renderToCardDataUrl(img, cropMode, targetW, targetH, 0.92);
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
      reject(new Error('File ảnh bị lỗi hoặc trình duyệt không đọc được định dạng này.'));
    };
    img.src = url;
  });
}

/**
 * Progressive step-down resampling avoids aliasing/jaggies when shrinking large 4K+ phone photos.
 */
function drawProgressive(
  src: HTMLImageElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  dstCtx: CanvasRenderingContext2D,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
): void {
  if (sw <= dw * 2 && sh <= dh * 2) {
    dstCtx.imageSmoothingEnabled = true;
    dstCtx.imageSmoothingQuality = 'high';
    dstCtx.drawImage(src, sx, sy, sw, sh, dx, dy, dw, dh);
    return;
  }

  let curW = Math.max(Math.round(sw * 0.5), Math.round(dw));
  let curH = Math.max(Math.round(sh * 0.5), Math.round(dh));
  let tmp = document.createElement('canvas');
  tmp.width = curW;
  tmp.height = curH;
  let tCtx = tmp.getContext('2d')!;
  tCtx.imageSmoothingEnabled = true;
  tCtx.imageSmoothingQuality = 'high';
  tCtx.drawImage(src, sx, sy, sw, sh, 0, 0, curW, curH);

  while (curW > dw * 1.8 || curH > dh * 1.8) {
    const nextW = Math.max(Math.round(curW * 0.5), Math.round(dw));
    const nextH = Math.max(Math.round(curH * 0.5), Math.round(dh));
    const next = document.createElement('canvas');
    next.width = nextW;
    next.height = nextH;
    const nCtx = next.getContext('2d')!;
    nCtx.imageSmoothingEnabled = true;
    nCtx.imageSmoothingQuality = 'high';
    nCtx.drawImage(tmp, 0, 0, curW, curH, 0, 0, nextW, nextH);
    tmp = next;
    curW = nextW;
    curH = nextH;
  }

  dstCtx.imageSmoothingEnabled = true;
  dstCtx.imageSmoothingQuality = 'high';
  dstCtx.drawImage(tmp, 0, 0, curW, curH, dx, dy, dw, dh);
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
  ctx.fillStyle = '#0c0b12';
  ctx.fillRect(0, 0, targetW, targetH);

  const natW = img.naturalWidth || img.width || targetW;
  const natH = img.naturalHeight || img.height || targetH;
  const targetRatio = targetW / targetH;
  const srcRatio = natW / Math.max(natH, 1);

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
    drawProgressive(img, 0, 0, natW, natH, ctx, dx, dy, dw, dh);
    return canvas.toDataURL('image/jpeg', quality);
  }

  let sx = 0;
  let sy = 0;
  let sw = natW;
  let sh = natH;

  if (srcRatio > targetRatio) {
    sw = natH * targetRatio;
    sx = (natW - sw) / 2;
  } else {
    sh = natW / targetRatio;
    sy = (natH - sh) * 0.35;
  }

  drawProgressive(img, sx, sy, sw, sh, ctx, 0, 0, targetW, targetH);
  return canvas.toDataURL('image/jpeg', quality);
}
