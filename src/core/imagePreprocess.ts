const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;
const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

/**
 * Compresses & center-crops an uploaded photo to a crisp 4:5 portrait art card (512x640)
 * without stretching faces, keeping exported .html lightweight.
 */
export async function readAndCompressImageFile(file: File, targetW = 512, targetH = 640): Promise<string> {
  if (!ALLOWED_TYPES.has(file.type)) {
    throw new Error('Chỉ hỗ trợ ảnh JPG, PNG, WebP hoặc GIF.');
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('Ảnh quá lớn (tối đa 12 MB).');
  }

  const img = await loadImageFromBlob(file);
  return cropCoverToDataUrl(img, targetW, targetH, 0.84);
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

function cropCoverToDataUrl(img: HTMLImageElement, targetW: number, targetH: number, quality: number): string {
  const targetRatio = targetW / targetH;
  const srcRatio = img.naturalWidth / Math.max(img.naturalHeight, 1);

  let sx = 0;
  let sy = 0;
  let sw = img.naturalWidth;
  let sh = img.naturalHeight;

  if (srcRatio > targetRatio) {
    sw = img.naturalHeight * targetRatio;
    sx = (img.naturalWidth - sw) / 2;
  } else {
    sh = img.naturalWidth / targetRatio;
    // Slight upper-center bias (0.35) so portraits keep heads & eyes framed cleanly.
    sy = (img.naturalHeight - sh) * 0.35;
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#090a12';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetW, targetH);
  return canvas.toDataURL('image/jpeg', quality);
}
