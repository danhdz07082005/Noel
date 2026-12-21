import type { FsmState, GestureOutput, HandFrame, HandGesture } from '../types';
import { OneEuroFilter, clamp } from '../utils/math';

const HOLD_MS = 280;
const LOST_TIMEOUT_MS = 3000;
const EXPLODE_DURATION_MS = 1650;

const GESTURE_LABELS: Record<HandGesture, string> = {
  none: '',
  open: 'Bàn tay mở · Xoay',
  fist: 'Nắm tay · Gom năng lượng',
  pinch: 'Chụm ngón · Zoom',
  spread: 'Hai tay · Mở lớp bí mật',
};

export class GestureFsm {
  private state: FsmState = 'idle';
  private candidateGesture: HandGesture = 'none';
  private candidateSince = 0;
  private stableGesture: HandGesture = 'none';
  private lastSeenMs = 0;
  private explodeStartedMs = 0;
  private prevPalmX: number | null = null;
  private prevPalmY: number | null = null;
  private basePinchDist: number | null = null;
  private chargeFactor = 0;
  private explodeFactor = 0;
  private targetZoom = 1;

  private readonly filterX = new OneEuroFilter(1.1, 0.12);
  private readonly filterY = new OneEuroFilter(1.1, 0.12);
  private readonly filterPinch = new OneEuroFilter(1.0, 0.06);

  reset(): void {
    this.state = 'idle';
    this.candidateGesture = 'none';
    this.stableGesture = 'none';
    this.prevPalmX = null;
    this.prevPalmY = null;
    this.basePinchDist = null;
    this.chargeFactor = 0;
    this.explodeFactor = 0;
    this.targetZoom = 1;
    this.filterX.reset();
    this.filterY.reset();
    this.filterPinch.reset();
  }

  private updateStableGesture(gesture: HandGesture, nowMs: number): HandGesture {
    if (gesture !== this.candidateGesture) {
      this.candidateGesture = gesture;
      this.candidateSince = nowMs;
    }
    if (nowMs - this.candidateSince >= HOLD_MS) {
      this.stableGesture = gesture;
    }
    return this.stableGesture;
  }

  update(frame: HandFrame | null, nowMs: number): GestureOutput {
    let deltaYaw = 0;
    let deltaPitch = 0;
    let handActive = false;
    let handWorldX = 0;
    let handWorldY = 0;

    if (!frame || frame.handCount === 0) {
      if (this.state !== 'idle' && nowMs - this.lastSeenMs > LOST_TIMEOUT_MS) {
        this.state = 'idle';
        this.stableGesture = 'none';
        this.prevPalmX = null;
        this.prevPalmY = null;
        this.basePinchDist = null;
      }
    } else {
      handActive = true;
      this.lastSeenMs = nowMs;

      const fx = this.filterX.filter(frame.palmX, nowMs);
      const fy = this.filterY.filter(frame.palmY, nowMs);
      // Convert mirrored webcam [0..1] coordinates into NDC [-1..1]
      handWorldX = (0.5 - fx) * 2;
      handWorldY = (0.5 - fy) * 2;

      const prevStable = this.stableGesture;
      const gesture = this.updateStableGesture(frame.gesture, nowMs);

      if (gesture === 'spread') {
        this.state = 'reveal';
      } else if (gesture === 'fist') {
        this.state = 'charge';
        this.prevPalmX = null;
        this.prevPalmY = null;
        this.basePinchDist = null;
      } else if (prevStable === 'fist' && gesture === 'open' && this.state === 'charge') {
        this.state = 'explode';
        this.explodeStartedMs = nowMs;
      } else if (gesture === 'pinch') {
        this.state = 'zoom';
        const fp = this.filterPinch.filter(frame.pinchDist, nowMs);
        if (this.basePinchDist === null) this.basePinchDist = fp;
        const delta = (fp - this.basePinchDist) * 2.2;
        this.targetZoom = clamp(1.12 - delta, 0.72, 1.55);
        this.prevPalmX = null;
        this.prevPalmY = null;
      } else if (gesture === 'open' && this.state !== 'explode') {
        this.state = 'orbit';
        this.basePinchDist = null;
        if (this.prevPalmX !== null && this.prevPalmY !== null) {
          deltaYaw = -(fx - this.prevPalmX) * 5.2;
          deltaPitch = (fy - this.prevPalmY) * 2.2;
        }
        this.prevPalmX = fx;
        this.prevPalmY = fy;
      }
    }

    // Smooth energy states
    if (this.state === 'explode') {
      const elapsed = nowMs - this.explodeStartedMs;
      const p = clamp(elapsed / EXPLODE_DURATION_MS, 0, 1);
      // Fast burst out, graceful reassembly back to 0
      this.explodeFactor = p < 0.3 ? Math.sin((p / 0.3) * (Math.PI / 2)) : Math.pow(1 - (p - 0.3) / 0.7, 1.6);
      this.chargeFactor *= 0.85;
      if (p >= 1) {
        this.state = handActive ? 'orbit' : 'idle';
        this.explodeFactor = 0;
      }
    } else {
      this.explodeFactor *= 0.88;
      const targetCharge = this.state === 'charge' ? 1 : 0;
      this.chargeFactor += (targetCharge - this.chargeFactor) * 0.14;
    }

    if (this.state !== 'zoom') {
      this.targetZoom += (1 - this.targetZoom) * 0.04;
    }

    return {
      state: this.state,
      deltaYaw,
      deltaPitch,
      targetZoom: this.targetZoom,
      explodeFactor: this.explodeFactor,
      chargeFactor: this.chargeFactor,
      revealActive: this.state === 'reveal',
      handWorldX,
      handWorldY,
      handActive,
      gestureLabel: GESTURE_LABELS[this.stableGesture],
    };
  }
}
