import { distance, mix } from '../core/geometry.ts'
import type { Point } from '../core/model.ts'
import type { Direction, Mode, Stop } from './model.ts'

export function platform(stop: Pick<Stop, 'platform'>, mode?: Mode) {
  return (stop.platform ?? mode) === 'rail'
    ? { length: 154, width: 24 }
    : { length: 112, width: 18 }
}

export function offset(p: Point, angle: number, d: number) {
  return { x: p.x + Math.cos(angle) * d, y: p.y + Math.sin(angle) * d }
}

const bearing = (a: Point, b: Point) => Math.atan2(b.y - a.y, b.x - a.x)
const turn = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle))

// Each platform has one axis, even if a loop begins and ends there. An
// explicit survey angle specifies an axis in either direction.
function tangent(p: Point, before?: Point, after?: Point, degrees?: number) {
  const incoming = before ? bearing(before, p) : bearing(p, after!)
  const heading = after ? incoming + turn(bearing(p, after) - incoming) / 2 : incoming
  if (degrees === undefined) return heading
  const axis = (degrees * Math.PI) / 180
  return Math.cos(axis - heading) < 0 ? axis + Math.PI : axis
}

function join(out: Point[], a: Point, b: Point, start: number, end: number) {
  const d = distance(a, b),
    chord = bearing(a, b)
  const u = Math.abs(turn(start - chord)),
    v = Math.abs(turn(end - chord))
  if (Math.max(u, v) < 1e-7) {
    out.push(b)
    return
  }
  // Avoid a cusp when a platform faces away from the next station
  // on a common straight. A return curve needs room on one side.
  if (Math.max(u, v) > Math.PI * 0.92) {
    const side = Math.sin(start - chord) - Math.sin(end - chord) >= 0 ? 1 : -1
    const middle = offset(mix(a, b, 0.5), chord + (side * Math.PI) / 2, d * 0.4)
    cubic(out, a, middle, start, chord)
    cubic(out, middle, b, chord, end)
  } else cubic(out, a, b, start, end)
}

// For symmetric tangents the control polygon is the standard cubic
// approximation to a circular arc. A cap limits bulges at sharp turns.
function cubic(out: Point[], a: Point, b: Point, start: number, end: number) {
  const chord = bearing(a, b),
    d = distance(a, b)
  const deflection = Math.max(Math.abs(turn(start - chord)), Math.abs(turn(end - chord)))
  const arm = d / (3 * Math.cos(Math.min(deflection, Math.PI / 2) / 2) ** 2)
  const c = offset(a, start, arm),
    e = offset(b, end, -arm)
  // Bound the chord error with max |B''| / (8 n²).
  const bend = (p: Point, q: Point, r: Point) =>
    Math.hypot(p.x - 2 * q.x + r.x, p.y - 2 * q.y + r.y)
  const curvature = 6 * Math.max(bend(a, c, e), bend(c, e, b))
  const n = Math.max(8, Math.ceil(Math.sqrt(curvature / (8 * 0.035))))
  for (let i = 1; i < n; i++) {
    const t = i / n,
      m = mix(c, e, t)
    out.push(mix(mix(mix(a, c, t), m, t), mix(m, mix(e, b, t), t), t))
  }
  out.push(b)
}

export function alignment(
  stops: Stop[],
  mode: Mode,
  guides: Point[][] = [],
  loop = false,
  direction: Direction = 1,
) {
  const n = stops.length
  if (n < 2) return []
  const legs = stops.slice(0, loop ? n : n - 1).map((a, i) => {
    const b = stops[(i + 1) % n],
      path: Point[] = [a]
    for (const point of guides[i] ?? []) {
      if (distance(path.at(-1)!, point) > 1 && distance(b, point) > 1) path.push(point)
    }
    path.push(b)
    return path
  })
  const angles = stops.map((p, i) => {
    const before = legs[i - 1] ?? (loop ? legs.at(-1) : undefined)
    return tangent(p, before?.at(-2), legs[i]?.[1], p.angle)
  })
  const tracks = legs.map((path, i) => {
    const a = stops[i],
      b = stops[(i + 1) % n],
      start = angles[i],
      end = angles[(i + 1) % n]
    const throat = (p: Stop, near: Point) =>
      Math.min(platform(p, mode).length / 2, distance(p, near) * 0.28)
    const exit = throat(a, path[1]),
      entry = throat(b, path.at(-2)!)
    path[0] = offset(a, start, exit)
    path[path.length - 1] = offset(b, end, -entry)
    const bearings = path.map((p, j) =>
      j === 0 ? start : j === path.length - 1 ? end : tangent(p, path[j - 1], path[j + 1]),
    )
    const out: Point[] = [a, path[0]]
    for (let j = 1; j < path.length; j++)
      join(out, path[j - 1], path[j], bearings[j - 1], bearings[j])
    out.push(b)
    return out
  })
  return direction === 1 ? tracks : tracks.reverse().map((t) => t.reverse())
}
