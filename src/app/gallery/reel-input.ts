// Require both time and travel so one wheel notch or trackpad jitter cannot exit the reel.
const reverseDuration = 180;
const reverseDistance = 90;
const gestureGap = 500;

/** Pixel mode covers both mice and trackpads. Spread sparse vertical pulses
 * and common detent sizes across frames, keeping fine gestures direct. */
export function isWheelNotch(mode: number, dx: number, dy: number, sincePrecision: number, gap: number, previousNotchSize: number) {
  if (mode !== 0) return true;
  const size = Math.abs(dy);
  if (dx !== 0 || sincePrecision <= 180 || size < 32) return false;
  return gap >= 65 || size === previousNotchSize || size % 100 === 0 || size % 120 === 0;
}

export class ReelInput {
  private started: number | null = null;
  private last = 0;
  private distance = 0;

  reset() {
    this.started = null;
    this.last = 0;
    this.distance = 0;
  }

  brake(delta: number, time: number) {
    if (delta >= 0) {
      this.reset();
      return 0;
    }
    if (this.started === null || time - this.last > gestureGap) {
      this.started = time;
      this.distance = 0;
    }
    this.last = time;
    this.distance -= delta;
    return Math.min(1, (time - this.started) / reverseDuration, this.distance / reverseDistance);
  }
}
