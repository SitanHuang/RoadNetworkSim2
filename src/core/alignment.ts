import { distance } from './geometry.ts'
import type { Road } from './model.ts'
import type { Edge } from './routes.ts'
import { gradeAt } from '../terrain/model.ts'
import type { RoadProfile } from '../terrain/model.ts'

type Alignment = { speed: Float32Array; radius: Float32Array; step: number }

// At each bend estimate the radius of the circle through consecutive points.
// The two passes constrain approach braking and recovery along each direction.
export function alignment(road: Road, total: number, reverse: boolean, profile?: RoadProfile) {
  const p = road.points,
    limit = road.speed / 3.6
  if (p.length === 2 && !profile?.maxGrade) return { seconds: total / limit }
  const count = Math.max(1, Math.ceil(total / 5)),
    step = total / count
  const speed = new Float32Array(count).fill(limit),
    radius = new Float32Array(count).fill(Infinity)
  let d = 0
  for (let i = 1; i < p.length - 1; i++) {
    const a = p[i - 1],
      b = p[i],
      c = p[i + 1]
    const ab = distance(a, b),
      bc = distance(b, c)
    d += ab
    const cross = Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x))
    if (cross < 0.00001) continue
    const r = (ab * bc * distance(a, c)) / (2 * cross)
    const from = d - Math.min(12, ab / 2),
      to = d + Math.min(12, bc / 2)
    for (let j = Math.floor(from / step); j < Math.ceil(to / step); j++) {
      const k = reverse ? count - 1 - j : j
      radius[k] = Math.min(radius[k], r)
    }
  }
  for (let i = count - 1; i >= 0; i--) {
    const grade = Math.max(0, gradeAt(profile, (i + 0.5) * step, reverse))
    speed[i] = Math.min(
      limit / (1 + 2 * grade),
      Math.max(3, Math.sqrt(9.81 * 0.18 * radius[i])),
      i + 1 < count ? Math.sqrt(speed[i + 1] ** 2 + 4 * step) : Infinity,
    )
  }
  let seconds = 0
  for (let i = 0; i < count; i++) {
    if (i) speed[i] = Math.min(speed[i], Math.sqrt(speed[i - 1] ** 2 + 3 * step))
    seconds += step / speed[i]
  }
  return { seconds, alignment: { speed, radius, step } }
}

function index(a: Alignment, x: number) {
  return Math.min(a.speed.length - 1, Math.max(0, Math.floor(x / a.step)))
}

export function radiusAt(edge: Edge, x: number) {
  const a = edge.alignment
  return a ? a.radius[index(a, x)] : Infinity
}

export function speedAt(edge: Edge, x: number, heavy = false) {
  const a = edge.alignment
  const speed = a ? a.speed[index(a, x)] : edge.limit
  if (!heavy) return speed
  const grade = gradeAt(edge.profile, x, edge.id < 0)
  return Math.min(speed, 80 / 3.6 / (1 + Math.max(0, grade) * 10))
}

// A semicircle between the innermost lanes is about 5.5 m long.
// Half of its length is travelled on each side of the junction.
export function uTurnDepth(edge: Edge) {
  return Math.min(2.75, edge.length * 0.45)
}

export const uTurnSpeed = 2.2

export function approachSpeed(edge: Edge, exit: Edge, remaining: number) {
  if (edge.road === exit.road)
    return Math.sqrt(uTurnSpeed ** 2 + 4 * Math.max(0, remaining - uTurnDepth(edge)))
  const cosine = Math.cos(exit.start - edge.end)
  const turn = cosine > 0.93 ? Infinity : Math.max(4, Math.min(16, 6 / Math.sqrt(1 - cosine)))
  const speed = Math.min(turn, speedAt(exit, 0))
  return Math.sqrt(speed * speed + 4 * remaining)
}
