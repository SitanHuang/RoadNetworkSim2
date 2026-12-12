import type { Point } from '../core/model.ts'

export const controls = { sensitivity: 1, momentum: 1 }

export function wheelFactor(delta: number, pinch: boolean, sensitivity: number) {
  // A touchpad emits many small deltas. Chrome sends pinch as Ctrl + wheel.
  const gain = pinch ? 0.012 : 0.0024 + 0.0046 * Math.exp(-Math.abs(delta) / 26)
  const log = Math.min(0.42, Math.abs(delta) * gain * sensitivity)
  return Math.exp(-Math.sign(delta) * log)
}

export class Flick {
  private point: Point = { x: 0, y: 0 }
  private time = 0
  private vx = 0
  private vy = 0

  start(p: Point, time: number) {
    this.point = p
    this.time = time
    this.vx = this.vy = 0
  }

  move(p: Point, time: number) {
    const dt = time - this.time
    if (dt <= 0 || (p.x === this.point.x && p.y === this.point.y)) return
    const weight = 1 - Math.exp(-dt / 30)
    this.vx += ((p.x - this.point.x) / dt - this.vx) * weight
    this.vy += ((p.y - this.point.y) / dt - this.vy) * weight
    this.time = time
    this.point = p
  }

  shift(now: number, momentum: number) {
    const speed = Math.hypot(this.vx, this.vy)
    const rest = Math.max(0, now - this.time)
    if (!momentum || speed < 0.22 || rest >= 80) return { x: 0, y: 0 }
    const duration =
      Math.min(350 / speed, 105 * (1 - 0.22 / speed)) * momentum * Math.exp(-rest / 44)
    return { x: this.vx * duration, y: this.vy * duration }
  }
}
