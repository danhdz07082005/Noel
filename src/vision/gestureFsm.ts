import type { BookHandControl, BookPose, HandFrame } from '../types';
import { OneEuroFilter } from '../utils/math';

const SWIPE_THRESHOLD = 0.15;
const SWIPE_COOLDOWN_MS = 850;
const TILT_THRESHOLD = 0.36;
const POSE_HOLD_MS = 360;
const VELOCITY_LOCK_MS = 400;
const FIST_GATHER_MS = 380;

export class GestureFsm {
  private candidatePose: BookPose = 'none';
  private candidateSince = 0;
  private stablePose: BookPose = 'none';

  private candidateFingers = -1;
  private candidateFingersSince = 0;
  private stableFingers = -1;
  private velocityLockUntilMs = 0;

  private fistStartedMs = 0;
  private fistArmedExplode = false;
  private fistGatheredSent = false;

  private anchorX: number | null = null;
  private lastSwipeMs = 0;
  private prevNdcX: number | null = null;
  private prevNdcY: number | null = null;
  private prevTsMs: number | null = null;

  private readonly palmFilterX = new OneEuroFilter(1.4, 0.16);
  private readonly palmFilterY = new OneEuroFilter(1.4, 0.16);
  private readonly openFilter = new OneEuroFilter(1.8, 0.25);
  private readonly tipFilters = Array.from({ length: 5 }, () => ({
    x: new OneEuroFilter(1.6, 0.22),
    y: new OneEuroFilter(1.6, 0.22),
  }));

  reset(): void {
    this.candidatePose = 'none';
    this.stablePose = 'none';
    this.candidateFingers = -1;
    this.stableFingers = -1;
    this.fistStartedMs = 0;
    this.fistArmedExplode = false;
    this.fistGatheredSent = false;
    this.anchorX = null;
    this.prevNdcX = null;
    this.prevNdcY = null;
    this.prevTsMs = null;
    this.palmFilterX.reset();
    this.palmFilterY.reset();
    this.openFilter.reset();
    for (const f of this.tipFilters) {
      f.x.reset();
      f.y.reset();
    }
  }

  update(frame: HandFrame | null, nowMs: number): BookHandControl {
    if (!frame) {
      this.anchorX = null;
      this.prevNdcX = null;
      this.prevNdcY = null;
      this.prevTsMs = null;
      this.stablePose = 'none';
      this.stableFingers = -1;
      this.fistArmedExplode = false;
      this.fistGatheredSent = false;
      return {
        active: false,
        pose: 'none',
        fingerCount: -1,
        palmNdcX: 0,
        palmNdcY: 0,
        openness: 1,
        velX: 0,
        velY: 0,
        speed: 0,
        candles: Array.from({ length: 5 }, () => ({ x: 0, y: 0, lit: false })),
        landmarksNdc: [],
        flipDir: 0,
        zoomClose: false,
        candlesOut: false,
        triggerExplode: false,
        triggerGatherTree: false,
        triggerSnapHearts: false,
        label: '',
      };
    }

    if (frame.pose !== this.candidatePose) {
      this.candidatePose = frame.pose;
      this.candidateSince = nowMs;
    }
    const prevStable = this.stablePose;
    if (nowMs - this.candidateSince >= POSE_HOLD_MS) {
      this.stablePose = frame.pose;
    }

    if (frame.fingerCount !== this.candidateFingers) {
      this.candidateFingers = frame.fingerCount;
      this.candidateFingersSince = nowMs;
    }

    const px = this.palmFilterX.filter(frame.palmX, nowMs);
    const py = this.palmFilterY.filter(frame.palmY, nowMs);
    const palmNdcX = (0.5 - px) * 2;
    const palmNdcY = (0.5 - py) * 2;
    const openness = Math.max(0, Math.min(1, this.openFilter.filter(frame.openness, nowMs)));

    // Frame-rate independent velocity (NDC / second) so Velocity Lock works identically at 12 FPS and 30 FPS!
    const dtSec = this.prevTsMs !== null ? Math.max((nowMs - this.prevTsMs) / 1000, 0.016) : 0.05;
    const velX = this.prevNdcX !== null ? palmNdcX - this.prevNdcX : 0;
    const velY = this.prevNdcY !== null ? palmNdcY - this.prevNdcY : 0;
    const velXPerSec = velX / dtSec;
    const speed = Math.hypot(velX, velY);
    this.prevNdcX = palmNdcX;
    this.prevNdcY = palmNdcY;
    this.prevTsMs = nowMs;

    // Velocity Lock: while waving fast horizontally (> 0.90 NDC/s) to switch photos, lock mode switching for 400ms!
    if (Math.abs(velXPerSec) > 0.9) {
      this.velocityLockUntilMs = nowMs + VELOCITY_LOCK_MS;
    }
    if (nowMs >= this.velocityLockUntilMs && nowMs - this.candidateFingersSince >= POSE_HOLD_MS) {
      this.stableFingers = frame.fingerCount;
    }

    const candles = frame.fingertips.map((tip, i) => {
      const fx = this.tipFilters[i].x.filter(tip.x, nowMs);
      const fy = this.tipFilters[i].y.filter(tip.y, nowMs);
      return {
        x: (0.5 - fx) * 2,
        y: (0.5 - fy) * 2,
        lit: this.stablePose !== 'fist' && tip.lit,
      };
    });

    const landmarksNdc = frame.landmarks.map((lm) => ({
      x: (0.5 - lm.x) * 2,
      y: (0.5 - lm.y) * 2,
      z: lm.z,
    }));

    // 1. Fist hold -> gather/return; Fist -> Open -> EXPLODE!
    let triggerExplode = false;
    let triggerGatherTree = false;
    if (this.stablePose === 'fist') {
      if (prevStable !== 'fist') {
        this.fistStartedMs = nowMs;
        this.fistGatheredSent = false;
      }
      this.fistArmedExplode = true;
      if (!this.fistGatheredSent && nowMs - this.fistStartedMs >= FIST_GATHER_MS) {
        triggerGatherTree = true;
        this.fistGatheredSent = true;
      }
    } else if (this.stablePose === 'open' && this.fistArmedExplode) {
      triggerExplode = true;
      this.fistArmedExplode = false;
      this.fistGatheredSent = false;
    } else {
      this.fistArmedExplode = false;
      this.fistGatheredSent = false;
    }

    // 2. Photo switching on 1 finger (EXPLODE) or page flipping on 4 fingers (BOOK) via gentle wave/tilt!
    const triggerSnapHearts = false;
    let flipDir: -1 | 0 | 1 = 0;
    const wrist = frame.landmarks[0];
    const midMcp = frame.landmarks[9];
    const palmScale = wrist && midMcp ? Math.max(Math.hypot(midMcp.x - wrist.x, midMcp.y - wrist.y), 0.001) : 1;
    const handTilt = wrist && midMcp ? (wrist.x - midMcp.x) / palmScale : 0;

    if (this.stableFingers === 1 || this.stableFingers === 4) {
      if (nowMs - this.lastSwipeMs >= SWIPE_COOLDOWN_MS) {
        if (Math.abs(handTilt) >= TILT_THRESHOLD) {
          flipDir = handTilt > 0 ? 1 : -1;
          this.lastSwipeMs = nowMs;
          this.anchorX = px;
        } else if (this.anchorX !== null) {
          const dx = px - this.anchorX;
          if (Math.abs(dx) >= SWIPE_THRESHOLD) {
            flipDir = dx > 0 ? -1 : 1;
            this.lastSwipeMs = nowMs;
            this.anchorX = px;
          }
        } else {
          this.anchorX = px;
        }
      } else {
        this.anchorX = px;
      }
    } else {
      this.anchorX = null;
    }

    let label = '';
    if (this.stableFingers === 1) label = '☝️ 1 ngón · Biển Sao (vẫy/nghiêng đổi ảnh)';
    else if (this.stableFingers === 2) label = '✌️ 2 ngón · Ghim & phóng to ảnh';
    else if (this.stableFingers === 3) label = '3 ngón · Trái Tim Pha Lê 3D';
    else if (this.stableFingers === 4) label = '4 ngón · Sách Ký Ức 3D';
    else if (this.stableFingers === 5 || this.stableFingers === 0) label = '✋ 5 ngón · Cây Thông Noel 3D';

    return {
      active: true,
      pose: this.stablePose,
      fingerCount: this.stableFingers,
      palmNdcX,
      palmNdcY,
      openness,
      velX,
      velY,
      speed,
      candles,
      landmarksNdc,
      flipDir,
      zoomClose: this.stablePose === 'pinch',
      candlesOut: this.stablePose === 'fist',
      triggerExplode,
      triggerGatherTree,
      triggerSnapHearts,
      label,
    };
  }
}
