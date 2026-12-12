import type { Point } from './model.ts'

export function distance(a: Point, b: Point) {
  return Math.hypot(b.x - a.x, b.y - a.y)
}

export function mix(a: Point, b: Point, t: number): Point {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
}

export function length(points: Point[]) {
  let total = 0
  for (let i = 1; i < points.length; i++) total += distance(points[i - 1], points[i])
  return total
}

export function at(points: Point[], metres: number): Point {
  for (let i = 1; i < points.length; i++) {
    const d = distance(points[i - 1], points[i])
    if (metres <= d && d) return mix(points[i - 1], points[i], Math.max(0, metres / d))
    metres -= d
  }
  return points[points.length - 1]
}

export function project(points: Point[], p: Point) {
  let best = { point: points[0], distance: distance(p, points[0]), along: 0 }
  let total = 0
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i]
    const dx = b.x - a.x,
      dy = b.y - a.y
    const d2 = dx * dx + dy * dy
    if (!d2) continue
    const t = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / d2))
    const point = mix(a, b, t)
    const gap = distance(point, p)
    const d = Math.sqrt(d2)
    if (gap < best.distance) best = { point, distance: gap, along: total + d * t }
    total += d
  }
  return best
}

export function center(points: Point[]): Point {
  let x = 0,
    y = 0
  for (const p of points) {
    x += p.x
    y += p.y
  }
  return { x: x / points.length, y: y / points.length }
}

export function area(points: Point[]) {
  let sum = 0
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    sum += points[j].x * points[i].y - points[i].x * points[j].y
  }
  return Math.abs(sum / 2)
}

export function inside(points: Point[], p: Point) {
  let found = false
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[j],
      b = points[i]
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x)
      found = !found
  }
  return found
}

export function curve(a: Point, control: Point, b: Point) {
  const steps = 2 * Math.ceil(Math.sqrt(distance(control, mix(a, b, 0.5))))
  if (!steps) return [a, b]
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps
    return mix(mix(a, control, t), mix(control, b, t), t)
  })
}
