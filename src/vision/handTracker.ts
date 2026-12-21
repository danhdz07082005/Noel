import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import type { CameraStatus, HandFrame, HandGesture } from '../types';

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

function classifySingleHand(lm: Landmark[]): { gesture: HandGesture; pinchRatio: number } {
  const palmScale = Math.max(dist2d(lm[0], lm[9]), 0.001);
  const pinchRatio = dist2d(lm[4], lm[8]) / palmScale;

  let extendedCount = 0;
  const fingerPairs: Array<[number, number]> = [
    [8, 6], [12, 10], [16, 14], [20, 18],
  ];
  for (const [tip, pip] of fingerPairs) {
    if (dist2d(lm[tip], lm[0]) > dist2d(lm[pip], lm[0]) * 1.12) {
      extendedCount++;
    }
  }

  if (extendedCount <= 1 && pinchRatio > 0.36) {
    return { gesture: 'fist', pinchRatio };
  }
  if (pinchRatio < 0.36 && extendedCount >= 1) {
    return { gesture: 'pinch', pinchRatio };
  }
  if (extendedCount >= 3) {
    return { gesture: 'open', pinchRatio };
  }
  return { gesture: 'none', pinchRatio };
}

export class HandTracker {
  private landmarker: HandLandmarker | null = null;
  private stream: MediaStream | null = null;
  private lastDetectMs = 0;
  private status: CameraStatus = 'off';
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

  async start(allowTwoHands: boolean): Promise<boolean> {
    if (!navigator.mediaDevices?.getUserMedia) {
      this.setStatus('unavailable', 'Thiết bị không hỗ trợ webcam — dùng chuột/phím.');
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
        this.setStatus('denied', 'Bạn đã từ chối camera — điều khiển bằng chuột/phím.');
      } else {
        this.setStatus('unavailable', 'Không tìm thấy camera — điều khiển bằng chuột/phím.');
      }
      return false;
    }

    this.setStatus('loading', 'Đang tải mô hình cử chỉ tay...');
    try {
      const vision = await FilesetResolver.forVisionTasks(WASM_CDN);
      this.landmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: MODEL_CDN },
        runningMode: 'VIDEO',
        numHands: allowTwoHands ? 2 : 1,
        minHandDetectionConfidence: 0.65,
        minHandPresenceConfidence: 0.65,
        minTrackingConfidence: 0.6,
      });
      this.setStatus('active', 'Camera sẵn sàng');
      return true;
    } catch {
      this.stop();
      this.setStatus('error', 'Không tải được mô hình cử chỉ (cần mạng) — dùng chuột/phím.');
      return false;
    }
  }

  detect(nowMs: number, maxFps: number, allowTwoHands: boolean): HandFrame | null {
    if (this.status !== 'active' || !this.landmarker || this.videoEl.readyState < 2) {
      return null;
    }
    const minInterval = 1000 / Math.max(maxFps, 1);
    if (nowMs - this.lastDetectMs < minInterval) return null;
    this.lastDetectMs = nowMs;

    const result = this.landmarker.detectForVideo(this.videoEl, nowMs);
    if (!result.landmarks || result.landmarks.length === 0) return null;

    const primary = result.landmarks[0];
    const { gesture: g1, pinchRatio } = classifySingleHand(primary);
    let gesture = g1;
    let twoHandDist = 0;

    if (allowTwoHands && result.landmarks.length >= 2) {
      const secondary = result.landmarks[1];
      twoHandDist = dist2d(primary[9], secondary[9]);
      if (twoHandDist > 0.42) {
        gesture = 'spread';
      }
    }

    return {
      handCount: result.landmarks.length,
      gesture,
      palmX: primary[9].x,
      palmY: primary[9].y,
      pinchDist: pinchRatio,
      twoHandDist,
      landmarks: primary,
      confidence: result.handedness?.[0]?.[0]?.score ?? 0.8,
      timestampMs: nowMs,
    };
  }

  drawPreview(canvas: HTMLCanvasElement, frame: HandFrame | null): void {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { width, height } = canvas;
    ctx.clearRect(0, 0, width, height);

    if (this.videoEl.readyState >= 2) {
      ctx.save();
      ctx.scale(-1, 1);
      ctx.globalAlpha = 0.55;
      ctx.drawImage(this.videoEl, -width, 0, width, height);
      ctx.restore();
    }

    if (!frame || frame.landmarks.length === 0) return;

    ctx.strokeStyle = 'rgba(248, 223, 164, 0.82)';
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
      ctx.arc((1 - pt.x) * width, pt.y * height, 2.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  stop(): void {
    if (this.stream) {
      this.stream.getTracks().forEach((track) => track.stop());
      this.stream = null;
    }
    if (this.landmarker) {
      this.landmarker.close();
      this.landmarker = null;
    }
    this.videoEl.srcObject = null;
    this.setStatus('off', 'Camera đang tắt');
  }
}
