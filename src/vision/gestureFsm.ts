import type { BookHandControl, BookPose, HandFrame } from '../types';
import { OneEuroFilter } from '../utils/math';

const SWIPE_THRESHOLD = 0.14;
const SWIPE_COOLDOWN_MS = 650;
const TILT_THRESHOLD = 0.34;
const POSE_HOLD_MS = 100;
const FIST_GATHER_MS = 380;
const SNAP_COOLDOWN_MS = 650;

export class GestureFsm {
  private candidatePose: BookPose = 'none';
  private candidateSince = 0;
  private stablePose: BookPose = 'none';

  private fistStartedMs = 0;
  private fistArmedExplode = false;
  private fistGatheredSent = false;

  private snapClosedAtMs = 0;
  private lastSnapMs = 0;

  private anchorX: number | null = null;
  private lastSwipeMs = 0;
  private prevNdcX: number | null = null;
  private prevNdcY: number | null = null;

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
    this.fistStartedMs = 0;
    this.fistArmedExplode = false;
    this.fistGatheredSent = false;
    this.snapClosedAtMs = 0;
    this.anchorX = null;
    this.prevNdcX = null;
    this.prevNdcY = null;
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
      this.stablePose = 'none';
      this.fistArmedExplode = false;
      this.fistGatheredSent = false;
      return {
        active: false,
        pose: 'none',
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

    const px = this.palmFilterX.filter(frame.palmX, nowMs);
    const py = this.palmFilterY.filter(frame.palmY, nowMs);
    const palmNdcX = (0.5 - px) * 2;
    const palmNdcY = (0.5 - py) * 2;
    const openness = Math.max(0, Math.min(1, this.openFilter.filter(frame.openness, nowMs)));

    const velX = this.prevNdcX !== null ? palmNdcX - this.prevNdcX : 0;
    const velY = this.prevNdcY !== null ? palmNdcY - this.prevNdcY : 0;
    const speed = Math.hypot(velX, velY);
    this.prevNdcX = palmNdcX;
    this.prevNdcY = palmNdcY;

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

    // 2. Finger Snap -> Flying Hearts
    let triggerSnapHearts = false;
    if (frame.snapDist < 0.34 && this.stablePose !== 'fist') {
      this.snapClosedAtMs = nowMs;
    } else if (
      this.snapClosedAtMs > 0 &&
      nowMs - this.snapClosedAtMs < 340 &&
      frame.snapDist > 0.56 &&
      nowMs - this.lastSnapMs > SNAP_COOLDOWN_MS
    ) {
      triggerSnapHearts = true;
      this.lastSnapMs = nowMs;
      this.snapClosedAtMs = 0;
    }

    // 3. Wrist tilt left/right OR horizontal swipe -> flip book / switch photo cleanly!
    let flipDir: -1 | 0 | 1 = 0;
    const wrist = frame.landmarks[0];
    const midMcp = frame.landmarks[9];
    const palmScale = wrist && midMcp ? Math.max(Math.hypot(midMcp.x - wrist.x, midMcp.y - wrist.y), 0.001) : 1;
    // Mirrored X: tilting hand to user's right gives positive tilt, left gives negative tilt
    const handTilt = wrist && midMcp ? (wrist.x - midMcp.x) / palmScale : 0;

    if ((this.stablePose === 'open' || this.stablePose === 'pinch') && !triggerExplode) {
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

    const litCount = candles.filter((c) => c.lit).length;
    let label = '';
    if (this.stablePose === 'heart' || triggerSnapHearts) label = '🫶 Trái Tim 3D Khổng Lồ!';
    else if (this.stablePose === 'fist') label = '✊ Cây Thông Giáng Sinh 3D';
    else if (this.stablePose === 'pinch') label = '🤏 Phóng to ảnh kỷ niệm';
    else if (litCount > 0) label = '🖐️ Bung Biển Sao · Nghiêng tay đổi ảnh';

    return {
      active: true,
      pose: this.stablePose,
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
