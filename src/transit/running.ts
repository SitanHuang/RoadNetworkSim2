import { distance, mix } from '../core/geometry.ts'
import type { Point } from '../core/model.ts'
import type { Mode } from './model.ts'

export const acceleration = { metro: 1, rail: 0.65, bus: 0.9 }
export const limit = { metro: 80 / 3.6, rail: 120 / 3.6, bus: 50 / 3.6 }
export function stock(mode: Mode) {
  return mode === 'rail'
    ? { count: 6, pitch: 23, bogies: 16.5 }
    : { count: 5, pitch: 19, bogies: 13.5 }
}

const axes = new WeakMap<Point[], { chain: Float64Array; right: Point[] }>()

// Retain the same chainage on both sides. The normals are averaged at
// vertices so each bogie moves continuously between samples.
export function trackAxis(points: Point[]) {
  const stored = axes.get(points)
  if (stored) return stored
  const chain = new Float64Array(points.length)
  const right = points.map((p, i) => {
    if (i) chain[i] = chain[i - 1] + distance(points[i - 1], p)
    const a = points[i - 1] ?? p,
      b = points[i + 1] ?? p
    const x = b.x - a.x,
      y = b.y - a.y
    const scale = 2.4 / (Math.hypot(x, y) || 1)
    return { x: p.x - y * scale, y: p.y + x * scale }
  })
  const axis = { chain, right }
  axes.set(points, axis)
  return axis
}

function section(ends: ArrayLike<number>, position: number) {
  let lo = 1,
    hi = ends.length - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (ends[mid] < position) lo = mid + 1
    else hi = mid
  }
  return lo
}

export function bogie(points: Point[], along: number) {
  const { chain, right } = trackAxis(points)
  const i = section(chain, along)
  return mix(right[i - 1], right[i], (along - chain[i - 1]) / (chain[i] - chain[i - 1]))
}

function circumradius(a: Point, b: Point, c: Point) {
  const cross = Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x))
  const lengths = distance(a, b) * distance(b, c)
  return cross < 1e-9 * lengths ? Infinity : (lengths * distance(a, c)) / (2 * cross)
}

// The leading car must enter a curve at its limit, and acceleration can
// resume once the tail has cleared it. Sweep both ends of the consist
// through the radius samples and retain the tightest curve underneath.
function limits(points: Point[], mode: Mode, chain: Float64Array) {
  const { count, pitch } = stock(mode)
  const half = (count * pitch) / 2,
    max = limit[mode] ** 2,
    total = chain.at(-1)!
  let radius = Infinity
  const knots = [0],
    caps: number[] = []
  const active: { end: number; cap: number }[] = []
  let start = 0
  const finish = (to: number) => {
    if (to <= knots.at(-1)!) return
    const cap = active[start]?.cap ?? max
    if (caps.at(-1) === cap) knots[knots.length - 1] = to
    else {
      knots.push(to)
      caps.push(cap)
    }
  }
  const advance = (to: number) => {
    while (start < active.length && active[start].end <= to) {
      finish(active[start].end)
      start++
    }
    finish(to)
  }
  for (let i = 1; i < points.length - 1; i++) {
    const r = circumradius(points[i - 1], points[i], points[i + 1])
    radius = Math.min(radius, r)
    // The combined allowance for cant and lateral acceleration is 1 m/s².
    const cap = r
    if (cap >= max) continue
    advance(chain[i] - half)
    while (start < active.length && active.at(-1)!.cap >= cap) active.pop()
    active.push({ end: chain[i] + half, cap })
  }
  advance(total)
  return { radius, knots, caps }
}

function profile(mode: Mode, points: Point[]) {
  const { chain } = trackAxis(points)
  const metres = chain.at(-1)!,
    a = acceleration[mode]
  const { radius, knots, caps } = limits(points, mode, chain)
  const n = caps.length
  const square = new Float64Array(n + 1)
  // v² varies linearly under constant acceleration. Enforce the next
  // restriction in advance by passing backwards from the arrival stop.
  for (let i = 0; i < n; i++)
    square[i + 1] = Math.min(caps[i], square[i] + 2 * a * (knots[i + 1] - knots[i]))
  square[n] = 0
  for (let i = n - 1; i >= 0; i--)
    square[i] = Math.min(square[i], caps[i], square[i + 1] + 2 * a * (knots[i + 1] - knots[i]))
  const time = new Float64Array(n + 1),
    peaks = new Float64Array(n)
  let peak = 0
  for (let i = 0; i < n; i++) {
    const d = knots[i + 1] - knots[i]
    const top = Math.min(caps[i], (square[i] + square[i + 1]) / 2 + a * d)
    const v = (peaks[i] = Math.sqrt(top))
    peak = Math.max(peak, v)
    const cruise = d - (2 * top - square[i] - square[i + 1]) / (2 * a)
    time[i + 1] =
      time[i] + (2 * v - Math.sqrt(square[i]) - Math.sqrt(square[i + 1])) / a + cruise / v
  }
  const seconds = time[n]
  function along(elapsed: number) {
    if (elapsed <= 0) return 0
    if (elapsed >= seconds) return metres
    const i = section(time, elapsed) - 1
    const v = peaks[i],
      start = Math.sqrt(square[i]),
      end = Math.sqrt(square[i + 1])
    const t = elapsed - time[i],
      left = time[i + 1] - elapsed
    if (left < (v - end) / a) return knots[i + 1] - (end + (left * a) / 2) * left
    if (t < (v - start) / a) return knots[i] + (start + (t * a) / 2) * t
    return knots[i] + v * t - (v - start) ** 2 / (2 * a)
  }
  return {
    metres,
    seconds,
    peak,
    radius,
    restricted: Math.min(limit[mode], Math.sqrt(radius)),
    along,
  }
}

const profiles = new WeakMap<Point[], { mode: Mode; result: ReturnType<typeof profile> }>()
export function timing(mode: Mode, points: Point[]) {
  const cached = profiles.get(points)
  if (cached?.mode === mode) return cached.result
  const result = profile(mode, points)
  profiles.set(points, { mode, result })
  return result
}
