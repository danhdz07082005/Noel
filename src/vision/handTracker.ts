import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import type { ArtistPose, CameraStatus, HandFrame } from '../types';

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

function isExtended(lm: Landmark[], tip: number, pip: number): boolean {
  return dist2d(lm[tip], lm[0]) > dist2d(lm[pip], lm[0]) * 1.12;
}

function classifyArtistPose(lm: Landmark[]): { pose: ArtistPose; cursorX: number; cursorY: number } {
  const palmScale = Math.max(dist2d(lm[0], lm[9]), 0.001);
  const pinchRatio = dist2d(lm[4], lm[8]) / palmScale;

  const indexUp = isExtended(lm, 8, 6);
  const middleUp = isExtended(lm, 12, 10);
  const ringUp = isExtended(lm, 16, 14);
  const pinkyUp = isExtended(lm, 20, 18);
  const openCount = Number(indexUp) + Number(middleUp) + Number(ringUp) + Number(pinkyUp);

  // Pinch: thumb + index close -> grab elastic string at pinch midpoint
  if (pinchRatio < 0.4) {
    return {
      pose: 'pinch',
      cursorX: (lm[4].x + lm[8].x) * 0.5,
      cursorY: (lm[4].y + lm[8].y) * 0.5,
    };
  }

  // Point: index finger extended while others curled -> light brush
  if (indexUp && !middleUp && !ringUp) {
    return {
      pose: 'point',
      cursorX: lm[8].x,
      cursorY: lm[8].y,
    };
  }

  // Fist: all fingers curled -> hold then release to burst/re-sketch
  if (openCount === 0) {
    return { pose: 'fist', cursorX: lm[9].x, cursorY: lm[9].y };
  }

  // Open palm: glide gallery left/right
  if (openCount >= 3) {
    return { pose: 'open', cursorX: lm[9].x, cursorY: lm[9].y };
  }

  return { pose: 'none', cursorX: lm[8].x, cursorY: lm[8].y };
}

export class HandTracker {
  private landmarker: HandLandmarker | null = null;
  private stream: MediaStream | null = null;
  private lastDetectMs = 0;
  private lastVideoTs = 0;
  private status: CameraStatus = 'off';
  private startPromise: Promise<boolean> | null = null;
  private onStatusChange?: (status: CameraStatus, detail?: string) => void;

  constructor(
    private readonly videoEl: HTMLVideoElement,
    onStatusChange?: (status: CameraStatus, detail?: string) => void,
  ) {
    this.onStatusChange = onStatusChange;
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
      this.setStatus('unavailable', 'Không có webcam — kéo bằng chuột/phím.');
      return false;
    }

    this.setStatus('loading', 'Đang xin quyền webcam...');
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 320 }, height: { ideal: 240 }, facingMode: 'user' },
        audio: false,
      });
      this.videoEl.srcObject = this.stream;
      await this.videoEl.play();
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        this.setStatus('denied', 'Đã từ chối camera — điều khiển bằng chuột/phím.');
      } else {
        this.setStatus('unavailable', 'Không tìm thấy camera — điều khiển bằng chuột/phím.');
      }
      return false;
    }

    this.setStatus('loading', 'Đang tải mô hình nhận diện tay...');
    try {
      const vision = await FilesetResolver.forVisionTasks(WASM_CDN);
      this.landmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: MODEL_CDN },
        runningMode: 'VIDEO',
        numHands: 1,
        minHandDetectionConfidence: 0.62,
        minHandPresenceConfidence: 0.62,
        minTrackingConfidence: 0.58,
      });
      this.lastVideoTs = 0;
      this.setStatus('active', 'Camera sẵn sàng');
      return true;
    } catch {
      this.stop();
      this.setStatus('error', 'Không tải được mô hình tay (cần mạng) — dùng chuột/phím.');
      return false;
    }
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

    // Guarantee strictly monotonic timestamp required by MediaPipe VIDEO mode.
    const ts = Math.max(Math.floor(nowMs), this.lastVideoTs + 1);
    this.lastVideoTs = ts;

    try {
      const result = this.landmarker.detectForVideo(this.videoEl, ts);
      if (!result.landmarks || result.landmarks.length === 0) return null;
      const lm = result.landmarks[0];
      const { pose, cursorX, cursorY } = classifyArtistPose(lm);
      return {
        pose,
        cursorX,
        cursorY,
        palmX: lm[9].x,
        palmY: lm[9].y,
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
      ctx.globalAlpha = 0.55;
      ctx.drawImage(this.videoEl, -width, 0, width, height);
      ctx.restore();
    }

    if (!frame || frame.landmarks.length === 0) return;

    ctx.strokeStyle = 'rgba(248, 223, 164, 0.85)';
    ctx.lineWidth = 1.6;
    for (const [a, b] of HAND_CONNECTIONS) {
      const pa = frame.landmarks[a];
      const pb = frame.landmarks[b];
      ctx.beginPath();
      ctx.moveTo((1 - pa.x) * width, pa.y * height);
      ctx.lineTo((1 - pb.x) * width, pb.y * height);
      ctx.stroke();
    }

    ctx.fillStyle = '#fff5d6';
    for (const pt of frame.landmarks) {
      ctx.beginPath();
      ctx.arc((1 - pt.x) * width, pt.y * height, 2.2, 0, Math.PI * 2);
      ctx.fill();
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
        // Ignore close errors during teardown
      }
      this.landmarker = null;
    }
    this.videoEl.srcObject = null;
    this.setStatus('off', 'Camera đang tắt');
  }
}
