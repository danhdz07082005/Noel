export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0 || 1), 0, 1);
  return t * t * (3 - 2 * t);
}

export function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function radToDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

export function shortestAngleDelta(from: number, to: number): number {
  let diff = (to - from + Math.PI) % (Math.PI * 2);
  if (diff < 0) diff += Math.PI * 2;
  return diff - Math.PI;
}

function alphaFromCutoff(cutoff: number, dt: number): number {
  const tau = 1 / (2 * Math.PI * cutoff);
  return 1 / (1 + tau / dt);
}

/**
 * 1D One Euro Filter — suppresses jitter when slow while staying responsive when fast.
 */
export class OneEuroFilter {
  private prevValue: number | null = null;
  private prevDeriv = 0;
  private prevTime: number | null = null;

  constructor(
    private minCutoff = 1.2,
    private beta = 0.08,
    private dCutoff = 1.0,
  ) {}

  reset(): void {
    this.prevValue = null;
    this.prevDeriv = 0;
    this.prevTime = null;
  }

  filter(value: number, timestampMs: number): number {
    if (this.prevValue === null || this.prevTime === null) {
      this.prevValue = value;
      this.prevTime = timestampMs;
      return value;
    }

    const dt = Math.max((timestampMs - this.prevTime) / 1000, 1 / 120);
    const rawDeriv = (value - this.prevValue) / dt;
    const aDeriv = alphaFromCutoff(this.dCutoff, dt);
    const deriv = lerp(this.prevDeriv, rawDeriv, aDeriv);

    const cutoff = this.minCutoff + this.beta * Math.abs(deriv);
    const aValue = alphaFromCutoff(cutoff, dt);
    const filtered = lerp(this.prevValue, value, aValue);

    this.prevValue = filtered;
    this.prevDeriv = deriv;
    this.prevTime = timestampMs;
    return filtered;
  }
}
