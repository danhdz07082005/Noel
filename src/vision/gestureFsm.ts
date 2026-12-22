import type { BookHandControl, BookPose, HandFrame } from '../types';
import { OneEuroFilter } from '../utils/math';

const SWIPE_THRESHOLD = 0.16;
const SWIPE_COOLDOWN_MS = 750;
const POSE_HOLD_MS = 100;

export class GestureFsm {
  private candidatePose: BookPose = 'none';
  private candidateSince = 0;
  private stablePose: BookPose = 'none';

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
      return {
        active: false,
        pose: 'none',
        palmNdcX: 0,
        palmNdcY: 0,
        candles: Array.from({ length: 5 }, () => ({ x: 0, y: 0, lit: false })),
        flipDir: 0,
        zoomClose: false,
        candlesOut: false,
        label: '',
      };
    }

    if (frame.pose !== this.candidatePose) {
      this.candidatePose = frame.pose;
      this.candidateSince = nowMs;
    }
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

    // Deliberate horizontal hand swipe flips pages cleanly with cooldown
    let flipDir: -1 | 0 | 1 = 0;
    if (this.stablePose === 'open') {
      if (this.anchorX === null) {
        this.anchorX = px;
      } else if (nowMs - this.lastSwipeMs >= SWIPE_COOLDOWN_MS) {
        const dx = px - this.anchorX;
        if (Math.abs(dx) >= SWIPE_THRESHOLD) {
          // Mirrored webcam: swiping hand right->left in air (dx > 0 in raw cam) flips to next page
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
    if (this.stablePose === 'fist') label = '✊ Tắt nến';
    else if (this.stablePose === 'pinch') label = '🤏 Cúi gần ngắm trang';
    else if (litCount > 0) label = `🕯️ ${litCount} ngọn nến · Vuốt ngang lật trang`;

    return {
      active: true,
      pose: this.stablePose,
      palmNdcX,
      palmNdcY,
      candles,
      flipDir,
      zoomClose: this.stablePose === 'pinch',
      candlesOut: this.stablePose === 'fist',
      label,
    };
  }
}
