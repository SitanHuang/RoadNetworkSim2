import type { Game } from '../city/game.ts'
import type { Point } from '../core/model.ts'
import type { Edge } from '../core/routes.ts'
import type { Car } from '../core/driving.ts'
import type { Simulation } from '../core/simulation.ts'
import { distance, mix } from '../core/geometry.ts'
import { size } from '../core/vehicles.ts'
import type { View } from './view.ts'
import { width } from './vehicles.ts'
import { corridorShade } from './scale.ts'

export type QueueSpan = { edge: Edge; start: number; end: number; color: string }

// The display copy receives individual positions from the worker. Group
// stopped vehicles by direction even when the lane arrays are absent.
export function queueSpans(sim: Simulation) {
  const stopped = new Map<number, Car[]>()
  for (const car of sim.cars.values()) {
    if (car.speed >= 1.4) continue
    const id = car.path[0]
    const row = stopped.get(id)
    if (row) row.push(car)
    else stopped.set(id, [car])
  }

  const spans: QueueSpan[] = []
  for (const [id, row] of stopped) {
    if (row.length < 2) continue
    const edge = sim.graph.edges.get(id)!
    let storage = 0
    for (const driver of row) storage += size(driver.vehicle) + 2
    const color = corridorShade(row.length, edge.length, edge.road.lanes, storage)
    if (!color) continue
    row.sort((a, b) => a.x - b.x)
    let lo = 0,
      hi = 0,
      count = 0
    for (const driver of row) {
      const tail = Math.max(0, driver.x - size(driver.vehicle) - 2)
      if (count && tail - hi > 10) {
        if (count > 1) spans.push(segment(edge, color, lo, hi))
        count = 0
      }
      lo = count ? Math.min(lo, tail) : tail
      hi = Math.min(driver.x, edge.length)
      count++
    }
    if (count > 1) spans.push(segment(edge, color, lo, hi))
  }
  return spans
}

function segment(edge: Edge, color: string, lo: number, hi: number): QueueSpan {
  return edge.id > 0
    ? { edge, color, start: lo, end: hi }
    : { edge, color, start: edge.length - hi, end: edge.length - lo }
}

// Preserve the vertices between the first and last vehicle so a queue on
// a winding road follows its centreline. The offset separates opposing queues.
export function sliceQueue({ edge, start, end }: Omit<QueueSpan, 'color'>, offset: number) {
  const path: Point[] = [],
    points = edge.road.points
  let d = 0
  for (let i = 1; i < points.length && d < end; i++) {
    const a = points[i - 1],
      b = points[i],
      length = distance(a, b)
    if (length && d + length > start) {
      if (!path.length) path.push(mix(a, b, (start - d) / length))
      path.push(d + length >= end ? mix(a, b, (end - d) / length) : b)
    }
    d += length
  }
  if (!offset) return path
  if (edge.id < 0) offset = -offset
  return path.map((p, i) => {
    const a = path[Math.max(0, i - 1)],
      b = path[Math.min(i + 1, path.length - 1)]
    const scale = offset / (distance(a, b) || 1)
    return { x: p.x - (b.y - a.y) * scale, y: p.y + (b.x - a.x) * scale }
  })
}

const cache = new WeakMap<
  Simulation,
  { graph: Simulation['graph']; period: number; spans: QueueSpan[] }
>()

export function drawQueues(ctx: CanvasRenderingContext2D, game: Game, v: View) {
  const { sim } = game,
    z = v.zoom
  const period = Math.floor(sim.time / 10)
  let saved = cache.get(sim)
  if (saved?.graph !== sim.graph || saved.period !== period) {
    saved = { graph: sim.graph, period, spans: queueSpans(sim) }
    cache.set(sim, saved)
  }
  for (const span of saved.spans) {
    if (span.end <= span.start) continue
    const { road } = span.edge
    if (!v.onLevel(road)) continue
    const w = width(road, z, v.lanesVisible)
    const split = !road.oneWay && w >= 2.4
    const points = sliceQueue(span, split ? w / (4 * z) : 0)
    ctx.beginPath()
    ctx.moveTo(points[0].x, points[0].y)
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y)
    ctx.lineWidth = (split ? w * 0.45 : Math.max(1.4, w * 0.8)) / z
    ctx.strokeStyle = span.color
    ctx.stroke()
  }
}
