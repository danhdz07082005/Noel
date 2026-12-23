import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import type { BookPose, CameraStatus, FingertipState, HandFrame } from '../types';

const WASM_CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm';
const MODEL_CDN =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

const HAND_CONNECTIONS: ReadonlyArray<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

type Landmark = { x: number; y: number; z: number };

function dist2d(a: Landmark, b: Landmark): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function isFingerExtended(lm: Landmark[], tip: number, pip: number): boolean {
  return dist2d(lm[tip], lm[0]) > dist2d(lm[pip], lm[0]) * 1.1;
}

/**
 * Extracts all 5 fingertips (4, 8, 12, 16, 20) as individual candle flames
 * plus clean pose classification (open / pinch / fist).
 */
function analyzeHand(lm: Landmark[]): {
  pose: BookPose;
  fingerCount: number;
  fingertips: FingertipState[];
  snapDist: number;
  openness: number;
} {
  const palmScale = Math.max(dist2d(lm[0], lm[9]), 0.001);
  const pinchRatio = dist2d(lm[4], lm[8]) / palmScale;
  const snapDist = Math.min(dist2d(lm[4], lm[12]), dist2d(lm[4], lm[8])) / palmScale;

  // Continuous normalized openness [0 = fist .. 1 = wide open palm]
  const avgTipDist =
    (dist2d(lm[8], lm[0]) + dist2d(lm[12], lm[0]) + dist2d(lm[16], lm[0]) + dist2d(lm[20], lm[0])) /
    (4 * palmScale);
  const openness = Math.max(0, Math.min(1, (avgTipDist - 0.92) / 0.98));

  // Reliable thumb extension check (distinguishes 4 fingers vs 5 fingers cleanly!)
  const thumbLit =
    dist2d(lm[4], lm[17]) > dist2d(lm[3], lm[17]) * 1.1 &&
    dist2d(lm[4], lm[5]) > palmScale * 0.42;
  const indexLit = isFingerExtended(lm, 8, 6);
  const middleLit = isFingerExtended(lm, 12, 10);
  const ringLit = isFingerExtended(lm, 16, 14);
  const pinkyLit = isFingerExtended(lm, 20, 18);

  const fingertips: FingertipState[] = [
    { x: lm[4].x, y: lm[4].y, lit: thumbLit },
    { x: lm[8].x, y: lm[8].y, lit: indexLit },
    { x: lm[12].x, y: lm[12].y, lit: middleLit },
    { x: lm[16].x, y: lm[16].y, lit: ringLit },
    { x: lm[20].x, y: lm[20].y, lit: pinkyLit },
  ];

  const mainOpen = Number(indexLit) + Number(middleLit) + Number(ringLit) + Number(pinkyLit);
  const fingerCount = mainOpen + Number(thumbLit);

  if (mainOpen === 0 && !thumbLit) {
    return {
      pose: 'fist',
      fingerCount: 0,
      snapDist,
      openness,
      fingertips: fingertips.map((f) => ({ ...f, lit: false })),
    };
  }
  if (pinchRatio < 0.42 && mainOpen <= 1) {
    return { pose: 'pinch', fingerCount, snapDist, openness, fingertips };
  }
  return { pose: 'open', fingerCount, snapDist, openness, fingertips };
}

export class HandTracker {
  private landmarker: HandLandmarker | null = null;
  private stream: MediaStream | null = null;
  private lastDetectMs = 0;
  private lastVideoTs = 0;
  private lastLumaCheckMs = 0;
  private isLowLight = false;
  private readonly lumaCanvas: HTMLCanvasElement;
  private status: CameraStatus = 'off';
  private startPromise: Promise<boolean> | null = null;
  private onStatusChange?: (status: CameraStatus, detail?: string) => void;

  constructor(
    private readonly videoEl: HTMLVideoElement,
    onStatusChange?: (status: CameraStatus, detail?: string) => void,
  ) {
    this.onStatusChange = onStatusChange;
    this.lumaCanvas = document.createElement('canvas');
    this.lumaCanvas.width = 16;
    this.lumaCanvas.height = 12;
  }

  getStatus(): CameraStatus {
    return this.status;
  }

  private setStatus(status: CameraStatus, detail?: string): void {
    this.status = status;
    this.onStatusChange?.(status, detail);
  }

  start(): Promise<boolean> {
    if (this.status === 'active') return Promise.resolve(true);
    if (this.startPromise) return this.startPromise;
    this.startPromise = this.startInternal().finally(() => {
      this.startPromise = null;
    });
    return this.startPromise;
  }

  private async startInternal(): Promise<boolean> {
    if (!navigator.mediaDevices?.getUserMedia) {
      this.setStatus('unavailable', 'Không có webcam — dùng chuột soi nến & lật trang.');
      return false;
    }

    this.setStatus('loading', 'Đang xin quyền webcam...');
    try {
      try {
        this.stream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 320 }, height: { ideal: 240 }, facingMode: 'user' },
          audio: false,
        });
      } catch {
        // Fallback for Windows USB/virtual webcams that reject ideal/facingMode constraints
        this.stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      }
      this.videoEl.srcObject = this.stream;
      await this.videoEl.play();
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        this.setStatus('denied', 'Bị chặn quyền camera (kiểm tra Windows Privacy > Camera).');
      } else if (name === 'NotReadableError') {
        this.setStatus('unavailable', 'Camera đang bị ứng dụng khác chiếm dụng.');
      } else {
        this.setStatus('unavailable', `Không mở được camera (${name || 'lỗi thiết bị'}) — dùng chuột/phím.`);
      }
      return false;
    }

    this.setStatus('loading', 'Đang tải mô hình 21 khớp tay...');
    // Always resolve to absolute URLs so MediaPipe Blob Workers work in Tauri (https://tauri.localhost/) AND Vite build!
    const sources: Array<{ wasm: string; model: string }> = [];
    if (window.location.protocol !== 'file:') {
      try {
        const localWasm = new URL('models/wasm', window.location.href).href.replace(/\/$/, '');
        const localModel = new URL('models/hand_landmarker.task', window.location.href).href;
        sources.push({ wasm: localWasm, model: localModel });
      } catch {
        // Ignore URL construction fallback
      }
    }
    sources.push({ wasm: WASM_CDN, model: MODEL_CDN });

    let lastErr = '';
    for (const src of sources) {
      try {
        const vision = await FilesetResolver.forVisionTasks(src.wasm);
        this.landmarker = await HandLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: src.model },
          runningMode: 'VIDEO',
          numHands: 2,
          minHandDetectionConfidence: 0.6,
          minHandPresenceConfidence: 0.6,
          minTrackingConfidence: 0.55,
        });
        this.lastVideoTs = 0;
        this.setStatus('active', 'Camera sẵn sàng · Giơ 1–5 ngón tay để điều khiển');
        return true;
      } catch (err) {
        lastErr = err instanceof Error ? err.message : String(err);
      }
    }

    this.stop();
    this.setStatus('error', `Không tải được mô hình tay (${lastErr.slice(0, 60)}) — dùng chuột/phím.`);
    return false;
  }

  detect(nowMs: number, maxFps: number): HandFrame | null {
    if (
      this.status !== 'active' ||
      !this.landmarker ||
      document.hidden ||
      this.videoEl.readyState < 2 ||
      this.videoEl.videoWidth === 0 ||
      this.videoEl.videoHeight === 0
    ) {
      return null;
    }

    const minInterval = 1000 / Math.max(maxFps, 1);
    if (nowMs - this.lastDetectMs < minInterval) return null;
    this.lastDetectMs = nowMs;

    const ts = Math.max(Math.floor(nowMs), this.lastVideoTs + 1);
    this.lastVideoTs = ts;

    try {
      const result = this.landmarker.detectForVideo(this.videoEl, ts);
      if (!result.landmarks || result.landmarks.length === 0) return null;
      const lm = result.landmarks[0];
      let { pose, fingerCount, fingertips, snapDist, openness } = analyzeHand(lm);

      // Detect 2-hand Heart gesture (index tips close & thumb tips close!)
      if (result.landmarks.length >= 2) {
        const lm2 = result.landmarks[1];
        const dIndex = dist2d(lm[8], lm2[8]);
        const dThumb = dist2d(lm[4], lm2[4]);
        if (dIndex < 0.16 && dThumb < 0.16) {
          pose = 'heart';
          fingerCount = 3;
        }
      }

      return {
        pose,
        fingerCount,
        palmX: lm[9].x,
        palmY: lm[9].y,
        openness,
        snapDist,
        fingertips,
        landmarks: lm,
        timestampMs: nowMs,
      };
    } catch {
      return null;
    }
  }

  drawPreview(canvas: HTMLCanvasElement, frame: HandFrame | null): void {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { width, height } = canvas;
    ctx.clearRect(0, 0, width, height);

    if (this.videoEl.readyState >= 2 && this.videoEl.videoWidth > 0) {
      ctx.save();
      ctx.scale(-1, 1);
      ctx.filter = 'brightness(1.38) contrast(1.15)';
      ctx.globalAlpha = 0.96;
      ctx.drawImage(this.videoEl, -width, 0, width, height);
      ctx.restore();

      // Periodic 16x12 ambient brightness check for dark-room warning
      const now = performance.now();
      if (now - this.lastLumaCheckMs > 1800) {
        this.lastLumaCheckMs = now;
        const lCtx = this.lumaCanvas.getContext('2d', { willReadFrequently: true });
        if (lCtx) {
          lCtx.drawImage(this.videoEl, 0, 0, 16, 12);
          const d = lCtx.getImageData(0, 0, 16, 12).data;
          let sum = 0;
          for (let i = 0; i < d.length; i += 4) {
            sum += d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
          }
          this.isLowLight = sum / (d.length / 4) < 28;
        }
      }
    }

    if (this.isLowLight) {
      ctx.fillStyle = 'rgba(7, 12, 25, 0.82)';
      ctx.fillRect(4, 4, width - 30, 16);
      ctx.fillStyle = '#ffd584';
      ctx.font = '600 9.5px Segoe UI, sans-serif';
      ctx.fillText('💡 Phòng tối · Bật thêm đèn', 8, 15);
    }

    if (frame && frame.landmarks.length > 0) {
      ctx.strokeStyle = 'rgba(255, 217, 138, 0.88)';
      ctx.lineWidth = 1.5;
      for (const [a, b] of HAND_CONNECTIONS) {
        const pa = frame.landmarks[a];
        const pb = frame.landmarks[b];
        ctx.beginPath();
        ctx.moveTo((1 - pa.x) * width, pa.y * height);
        ctx.lineTo((1 - pb.x) * width, pb.y * height);
        ctx.stroke();
      }

      for (const tip of frame.fingertips) {
        if (!tip.lit) continue;
        ctx.fillStyle = '#fff5cc';
        ctx.beginPath();
        ctx.arc((1 - tip.x) * width, tip.y * height, 4.0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Live AI finger-count badge right on the PiP box so users know exactly what AI sees!
      ctx.fillStyle = 'rgba(7, 12, 25, 0.78)';
      ctx.fillRect(6, height - 24, 62, 18);
      ctx.fillStyle = '#ffd98a';
      ctx.font = '600 11px Segoe UI, sans-serif';
      ctx.fillText(`${frame.fingerCount} ngón`, 13, height - 11);
    }
  }

  stop(): void {
    if (this.stream) {
      this.stream.getTracks().forEach((track) => track.stop());
      this.stream = null;
    }
    if (this.landmarker) {
      try {
        this.landmarker.close();
      } catch {
        // Ignore teardown errors
      }
      this.landmarker = null;
    }
    this.videoEl.srcObject = null;
    this.setStatus('off', 'Camera đang tắt');
  }
}
