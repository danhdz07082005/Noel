import type { BookHandControl, BookPose, HandFrame } from '../types';
import { OneEuroFilter } from '../utils/math';

const SWIPE_THRESHOLD = 0.16;
const SWIPE_COOLDOWN_MS = 750;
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

  private readonly palmFilterX = new OneEuroFilter(1.4, 0.16);
  private readonly palmFilterY = new OneEuroFilter(1.4, 0.16);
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
    this.palmFilterX.reset();
    this.palmFilterY.reset();
    for (const f of this.tipFilters) {
      f.x.reset();
      f.y.reset();
    }
  }

  update(frame: HandFrame | null, nowMs: number): BookHandControl {
    if (!frame) {
      this.anchorX = null;
      this.stablePose = 'none';
      this.fistArmedExplode = false;
      this.fistGatheredSent = false;
      return {
        active: false,
        pose: 'none',
        palmNdcX: 0,
        palmNdcY: 0,
        candles: Array.from({ length: 5 }, () => ({ x: 0, y: 0, lit: false })),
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

    const candles = frame.fingertips.map((tip, i) => {
      const fx = this.tipFilters[i].x.filter(tip.x, nowMs);
      const fy = this.tipFilters[i].y.filter(tip.y, nowMs);
      return {
        x: (0.5 - fx) * 2,
        y: (0.5 - fy) * 2,
        lit: this.stablePose !== 'fist' && tip.lit,
      };
    });

    // 1. Fist hold -> gather Christmas Tree; Fist -> Open burst -> EXPLODE BOOK!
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

    // 2. Finger Snap (rapid thumb-middle/index close < 0.34 then flick open > 0.56 within 340ms) -> HEARTS!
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

    // 3. Horizontal open-hand swipe -> flip book page / rotate tree
    let flipDir: -1 | 0 | 1 = 0;
    if (this.stablePose === 'open' && !triggerExplode) {
      if (this.anchorX === null) {
        this.anchorX = px;
      } else if (nowMs - this.lastSwipeMs >= SWIPE_COOLDOWN_MS) {
        const dx = px - this.anchorX;
        if (Math.abs(dx) >= SWIPE_THRESHOLD) {
          flipDir = dx > 0 ? 1 : -1;
          this.lastSwipeMs = nowMs;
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
    if (triggerSnapHearts) label = '🫰 Búng tay · Tim ánh sáng!';
    else if (triggerExplode) label = '💥 Nổ bùm cuốn sách!';
    else if (this.stablePose === 'fist') label = '✊ Nắm tay · Tụ Cây Thông / Thả ra Nổ bùm';
    else if (this.stablePose === 'pinch') label = '🤏 Cúi gần / Chụm búng tim';
    else if (litCount > 0) label = `🕯️ ${litCount} ngọn nến · Vuốt lật trang · ✊→🖐️ Nổ bùm`;

    return {
      active: true,
      pose: this.stablePose,
      palmNdcX,
      palmNdcY,
      candles,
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
