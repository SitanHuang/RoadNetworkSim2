import type { Game } from '../city/game.ts'
import type { View } from '../ui/view.ts'
import type { Point } from '../core/model.ts'
import { at, center, distance } from '../core/geometry.ts'
import type { Intent, Rider } from './model.ts'
import { grouped, type Group } from './intent.ts'
import type { LabelBox } from './labels.ts'
import { trackAxis } from './rail.ts'
import { walkingPath } from './walking.ts'

function trace(ctx: CanvasRenderingContext2D, points: Point[]) {
  ctx.beginPath()
  ctx.moveTo(points[0].x, points[0].y)
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y)
}

function drivePath(game: Game, rider: Rider) {
  const roads = [...(rider.driven ?? [])]
  if (rider.leg === 0 && rider.drive === 0) {
    for (const car of game.sim.cars.values())
      if (car.parkRide === rider.id) {
        roads.push(...car.path)
        break
      }
  }
  const result: Point[][] = []
  for (const [i, id] of roads.entries()) {
    const edge = game.sim.graph.edges.get(id)
    if (!edge) continue
    let points = id > 0 ? edge.road.points : [...edge.road.points].reverse()
    if (i === 0 && id === rider.entry?.edge) {
      const d = rider.entry.x
      let j = 1,
        remaining = d
      while (j < points.length) {
        remaining -= distance(points[j - 1], points[j])
        if (remaining < 0) break
        j++
      }
      points = [at(points, d), ...points.slice(j)]
    }
    result.push(points)
  }
  return result
}

export function drawJourney(
  ctx: CanvasRenderingContext2D,
  game: Game,
  v: View,
  rider: Rider,
  label = false,
) {
  const { network } = game.sim.transit
  const z = v.zoom
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  const route = (points: Point[], walk = false) => {
    trace(ctx, points)
    ctx.setLineDash(walk ? [3 / z, 4 / z] : [])
    ctx.lineWidth = (walk ? 4 : 6) / z
    ctx.strokeStyle = 'white'
    ctx.stroke()
    ctx.lineWidth = (walk ? 1.8 : 3.4) / z
    ctx.strokeStyle = walk ? '#0e7466' : '#036487'
    ctx.stroke()
  }
  const markers: Point[] = []
  let origin: Point | undefined
  if (rider.parkingNode) {
    const driving = drivePath(game, rider)
    origin = driving[0]?.[0]
    for (const path of driving) route(path)
  }
  for (const [index, leg] of rider.legs.entries()) {
    const p = network.patterns.get(leg.line * leg.direction)
    if (!p) continue
    const start = p.stops.indexOf(leg.from),
      end = p.stops.indexOf(leg.to)
    if (start < 0 || end < 0) continue
    const count = p.stops.length - 1
    const legs = end - start + (p.line.loop && end < start ? count : 0)
    if (legs <= 0) continue
    const a = network.stops.get(leg.from)!,
      b = network.stops.get(leg.to)!
    const path = walkingPath(network, rider, index)
    if (!index) origin ??= path?.[0] ?? a
    if (path) route(path, true)
    markers.push(a, b)
    for (let offset = 0; offset < legs; offset++) {
      const i = (start + offset) % count
      if (p.line.mode === 'bus') {
        for (const edge of p.paths[i]) route(game.sim.graph.edges.get(edge)!.road.points)
      } else route(z >= 0.85 ? trackAxis(p.tracks[i]).right : p.tracks[i])
    }
  }
  const exit = walkingPath(network, rider, rider.legs.length)
  if (exit) {
    route(exit, true)
    markers.push(exit.at(-1)!)
  }
  ctx.setLineDash([])
  for (const p of markers) {
    ctx.beginPath()
    ctx.arc(p.x, p.y, 4 / z, 0, 2 * Math.PI)
    ctx.fillStyle = '#fff'
    ctx.strokeStyle = '#064865'
    ctx.lineWidth = 2 / z
    ctx.fill()
    ctx.stroke()
  }
  if (label) {
    const mark = (p: Point, text: string) => {
      ctx.beginPath()
      ctx.arc(p.x, p.y, 9 / z, 0, Math.PI * 2)
      ctx.fillStyle = '#006458'
      ctx.fill()
      ctx.strokeStyle = 'white'
      ctx.lineWidth = 1.5 / z
      ctx.stroke()
      ctx.font = `bold ${11 / z}px Arial`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = '#fff'
      ctx.fillText(text, p.x, p.y)
    }
    if (origin) mark(origin, 'A')
    if (exit) mark(exit.at(-1)!, 'B')
  }
  ctx.restore()
}

// District counts refer to the whole journey. Signed stop counts refer to
// the current leg, even if the rider is changing lines at that stop.
export function drawIntent(
  ctx: CanvasRenderingContext2D,
  game: Game,
  v: View,
  intent: Intent,
  selection?: number,
  group: Group = 'destinations',
) {
  const { network } = game.sim.transit
  const { endpoints, stops, selected, rider } = grouped(intent, group, selection)
  const origins = group === 'origins'
  const z = v.zoom
  const entries = Object.entries(endpoints).sort((a, b) => b[1] - a[1])
  const placed: LabelBox[] = []
  if (!entries.length) return placed
  const peak = entries[0][1]
  // Reserve the overview for large passenger flows. Small districts retain
  // their shading and can always be selected in the passenger list.
  const overview = z < 0.1 && selected === undefined
  const limit = Math.max(6, Math.ceil((v.width * v.height) / 62000))
  const cutoff = overview ? peak * 0.12 : 0
  ctx.save()
  ctx.font = `bold ${11 / z}px monospace`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  function count(point: Point, label: string, colour: string) {
    const x = (point.x - v.x) * z,
      y = (point.y - v.y) * z
    const half = (ctx.measureText(label).width * z + 7) / 2
    if (Math.abs(x) > v.width / 2 + half || Math.abs(y) > v.height / 2 + 8) return
    if (placed.some((p) => Math.abs(p.x - x) < p.half + half + 3 && Math.abs(p.y - y) < 16)) return
    placed.push({ x, y, half })
    ctx.fillStyle = colour
    ctx.fillRect(point.x - half / z, point.y - 7 / z, (2 * half) / z, 14 / z)
    ctx.fillStyle = '#fff'
    ctx.fillText(label, point.x, point.y + 0.5 / z)
  }
  for (const [key, n] of entries) {
    const id = Number(key)
    const zone = network.endpoint(id)
    if (!zone || !('polygon' in zone)) continue
    trace(ctx, zone.polygon)
    ctx.closePath()
    ctx.fillStyle = origins ? '#167466' : '#16799f'
    ctx.strokeStyle = origins ? '#095448' : '#0a536e'
    ctx.lineWidth = 1.3 / z
    ctx.globalAlpha = selected && id !== selected ? 0.07 : 0.12 + 0.39 * Math.sqrt(n / peak)
    ctx.fill()
    if (id === selected) ctx.stroke()
    ctx.globalAlpha = 1
  }
  if (rider) drawJourney(ctx, game, v, rider)
  for (const [key, n] of entries) {
    const id = Number(key)
    if (selected !== undefined && id !== selected) continue
    if (overview && (placed.length >= limit || n < cutoff)) break
    const zone = network.endpoint(id)
    if (!zone) continue
    const name = 'polygon' in zone ? zone.name : zone.gateway?.name
    const label = (origins ? 'A ' : 'B ') + (selected && name ? name + ' · ' : '') + n
    count('polygon' in zone ? center(zone.polygon) : zone, label, origins ? '#095448' : '#0c5370')
  }
  const platforms = Object.entries(stops).sort((a, b) => b[1] - a[1])
  const maxPlatforms = overview ? Math.ceil(limit / 2) : platforms.length
  let drawn = 0
  for (const [id, n] of platforms) {
    if (drawn >= maxPlatforms) break
    const previous = placed.length
    const stop = network.stops.get(Number(id))
    if (stop) count({ x: stop.x, y: stop.y + 16 / z }, (origins ? '+' : '−') + n, '#444e57')
    if (placed.length > previous) drawn++
  }
  ctx.restore()
  return placed
}
