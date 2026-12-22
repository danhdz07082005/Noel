import type { ArtistControl, ArtistPose, HandFrame } from '../types';
import { OneEuroFilter } from '../utils/math';

const POSE_HOLD_MS = 120;
const FIST_HOLD_MS = 220;

const POSE_LABELS: Record<ArtistPose, string> = {
  none: '',
  point: '☝️ Ngón trỏ · Cọ ánh sáng',
  pinch: '🤏 Chụm ngón · Kéo sợi dây',
  open: '✋ Xòe tay · Lướt bộ ảnh',
  fist: '✊ Nắm tay · Thả để vẽ lại',
};

export class GestureFsm {
  private candidatePose: ArtistPose = 'none';
  private candidateSince = 0;
  private stablePose: ArtistPose = 'none';
  private prevPalmX: number | null = null;
  private armedFist = false;

  private readonly filterX = new OneEuroFilter(1.5, 0.2);
  private readonly filterY = new OneEuroFilter(1.5, 0.2);
  private readonly filterPalmX = new OneEuroFilter(1.2, 0.14);

  reset(): void {
    this.candidatePose = 'none';
    this.stablePose = 'none';
    this.prevPalmX = null;
    this.armedFist = false;
    this.filterX.reset();
    this.filterY.reset();
    this.filterPalmX.reset();
  }

  update(frame: HandFrame | null, nowMs: number): ArtistControl {
    if (!frame) {
      this.prevPalmX = null;
      this.stablePose = 'none';
      return {
        pose: 'none',
        active: false,
        ndcX: 0,
        ndcY: 0,
        grabbing: false,
        painting: false,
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
        // Mirrored webcam: moving hand right glides gallery cleanly.
        scrollDelta = (px - this.prevPalmX) * 5.2;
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
      grabbing: this.stablePose === 'pinch',
      painting: this.stablePose === 'point',
      scrollDelta,
      triggerRedraw,
      label: POSE_LABELS[this.stablePose],
    };
  }
}
