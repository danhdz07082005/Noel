import type { ArtistControl, ArtistPose, HandFrame } from '../types';
import { OneEuroFilter } from '../utils/math';

const POSE_HOLD_MS = 110;
const FIST_HOLD_MS = 220;

const POSE_LABELS: Record<ArtistPose, string> = {
  none: '',
  open: '✋ Tay mở · Đom đóm & Lướt tranh',
  pinch: '🤏 Chụm ngón · Kéo dây đàn hồi',
  fist: '✊ Nắm tay · Thả để bung múa hạt sao',
};

export class GestureFsm {
  private candidatePose: ArtistPose = 'none';
  private candidateSince = 0;
  private stablePose: ArtistPose = 'none';
  private prevNdcX: number | null = null;
  private prevNdcY: number | null = null;
  private prevPalmX: number | null = null;
  private armedFist = false;

  private readonly filterX = new OneEuroFilter(1.5, 0.2);
  private readonly filterY = new OneEuroFilter(1.5, 0.2);
  private readonly filterPalmX = new OneEuroFilter(1.2, 0.14);

  reset(): void {
    this.candidatePose = 'none';
    this.stablePose = 'none';
    this.prevNdcX = null;
    this.prevNdcY = null;
    this.prevPalmX = null;
    this.armedFist = false;
    this.filterX.reset();
    this.filterY.reset();
    this.filterPalmX.reset();
  }

  update(frame: HandFrame | null, nowMs: number): ArtistControl {
    if (!frame) {
      this.prevNdcX = null;
      this.prevNdcY = null;
      this.prevPalmX = null;
      this.stablePose = 'none';
      return {
        pose: 'none',
        active: false,
        ndcX: 0,
        ndcY: 0,
        velX: 0,
        velY: 0,
        grabbing: false,
        scrollDelta: 0,
        triggerRedraw: false,
        label: '',
      };
    }

    if (frame.pose !== this.candidatePose) {
      this.candidatePose = frame.pose;
      this.candidateSince = nowMs;
    }
    const holdReq = frame.pose === 'fist' ? FIST_HOLD_MS : POSE_HOLD_MS;
    if (nowMs - this.candidateSince >= holdReq) {
      this.stablePose = frame.pose;
    }

    const fx = this.filterX.filter(frame.cursorX, nowMs);
    const fy = this.filterY.filter(frame.cursorY, nowMs);
    const ndcX = (0.5 - fx) * 2;
    const ndcY = (0.5 - fy) * 2;

    const velX = this.prevNdcX !== null ? ndcX - this.prevNdcX : 0;
    const velY = this.prevNdcY !== null ? ndcY - this.prevNdcY : 0;
    this.prevNdcX = ndcX;
    this.prevNdcY = ndcY;

    let scrollDelta = 0;
    let triggerRedraw = false;

    if (this.stablePose === 'fist') {
      this.armedFist = true;
      this.prevPalmX = null;
    } else if (this.stablePose === 'open') {
      if (this.armedFist) {
        triggerRedraw = true;
        this.armedFist = false;
      }
      const px = this.filterPalmX.filter(frame.palmX, nowMs);
      if (this.prevPalmX !== null) {
        const dx = px - this.prevPalmX;
        // Deadzone avoids drifting when hovering still; sweeping glides smoothly.
        if (Math.abs(dx) > 0.005) {
          scrollDelta = dx * 5.4;
        }
      }
      this.prevPalmX = px;
    } else {
      this.armedFist = false;
      this.prevPalmX = null;
    }

    return {
      pose: this.stablePose,
      active: true,
      ndcX,
      ndcY,
      velX,
      velY,
      grabbing: this.stablePose === 'pinch',
      scrollDelta,
      triggerRedraw,
      label: POSE_LABELS[this.stablePose],
    };
  }
}
