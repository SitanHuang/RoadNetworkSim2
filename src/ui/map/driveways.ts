import { obstructed } from '../../core/driveway-gaps.ts'
import type { Game } from '../../city/game.ts'
import type { Demand } from '../../core/demand.ts'
import { drivewayId, type Driveway } from '../../core/frontage.ts'
import type { Edge } from '../../core/routes.ts'
import { at } from '../../core/geometry.ts'
import { bits } from '../../core/vehicles.ts'
import { width } from '../scale.ts'
import type { Selection, View } from '../view.ts'
import { accent, type Context } from './drawing.ts'

type Anchor = {
  edge: number
  along: number
  x: number
  y: number
  angle: number
  side: number
  key: string
}
type Marker = Anchor & { waiting: number; blocked: boolean }

const selected = new WeakMap<Demand, { type: Selection['type']; id: number; anchors: Anchor[] }>()

function key(zone: number, door: Driveway) {
  return zone + '/' + drivewayId(door.edge, door.x)
}

// A driveway distance starts at the origin of its directed edge. Both
// curbs of a one-way street use the same edge, so look up the adjoining lot.
function anchor(link: Edge, along: number, side: number, key: string) {
  const { id: edge, road, length } = link
  const start = edge > 0 ? along : length - along
  const p = at(road.points, start)
  const q = at(road.points, start + 1)
  const angle = Math.atan2(q.y - p.y, q.x - p.x) + (edge < 0 ? Math.PI : 0)
  return { ...p, edge, along, angle, side, key }
}

function anchors(game: Game, selection: Selection) {
  const { demand, graph } = game.sim
  const { type, id } = selection
  const cached = selected.get(demand)
  if (cached?.type === type && cached.id === id) return cached.anchors
  const result: Anchor[] = []
  const seen = new Set<string>()
  function collect(zone: number, doors: Driveway[]) {
    for (const door of doors) {
      const { edge, x: along } = door
      if (type === 'road' && Math.abs(edge) !== id) continue
      const link = graph.edges.get(edge)
      if (!link) continue
      const { road } = link
      const address = key(zone, door)
      let side = 1
      if (road.oneWay) {
        const lot = demand.lots.get(zone)!.find((l) => l.road === road.id && l.along === along)
        side = lot?.side ?? 1
        // Opposite lots can share a single directed request position.
        if (seen.has(address)) side = -side
        seen.add(address)
      }
      result.push(anchor(link, along, side, address))
    }
  }
  if (type === 'zone') collect(id, demand.driveways.get(id) ?? [])
  else for (const [zone, doors] of demand.driveways) collect(zone, doors)
  selected.set(demand, { type, id, anchors: result })
  return result
}

export function drivewayMarkers(game: Game, v: View): Marker[] {
  const { selection, zoom: z } = v
  if (
    v.tool !== 'inspect' ||
    v.catchment ||
    z < 0.35 ||
    (selection?.type !== 'zone' && selection?.type !== 'road')
  )
    return []
  const { sim } = game
  const showAll = z >= 1 && v.layer !== 'growth'
  if (!showAll && !sim.pending.length) return []
  const queues = new Map<string, { entry: Driveway; count: number }>()
  for (const { source, entry, busRun } of sim.pending) {
    if (!entry || busRun !== undefined) continue
    if (selection.type === 'zone' ? source !== selection.id : Math.abs(entry.edge) !== selection.id)
      continue
    const address = key(source, entry)
    const request = queues.get(address)
    if (request) request.count++
    else queues.set(address, { entry, count: 1 })
  }
  const result: Marker[] = []
  function mark(a: Anchor, waiting: number) {
    const link = sim.traffic.get(a.edge)!
    const { road, forbidden } = link.edge
    if (road.closed) return
    const offset = (a.side * width(road, z, v.lanesVisible)) / (2 * z)
    const x = a.x - Math.sin(a.angle) * offset
    const y = a.y + Math.cos(a.angle) * offset
    if (Math.abs(x - v.x) * z > v.width / 2 + 40 || Math.abs(y - v.y) * z > v.height / 2 + 40)
      return
    const lane = a.side > 0 ? road.lanes - 1 : 0
    const blocked = !!(forbidden & bits.car) || obstructed(link, lane, a.along)
    result.push({ ...a, x, y, blocked, waiting })
  }
  for (const a of anchors(game, selection)) {
    const waiting = queues.get(a.key)?.count ?? 0
    if (waiting || showAll) mark(a, waiting)
    if (waiting) queues.delete(a.key)
  }
  // An edit can move a pending request along the road while new lots
  // receive different entrances. Keep the request at its relocated point.
  for (const [address, { entry, count }] of queues) {
    const link = sim.graph.edges.get(entry.edge)
    if (link) mark(anchor(link, entry.x, 1, address), count)
  }
  return result
}

export function drawDriveways(ctx: Context, game: Game, v: View) {
  const z = v.zoom
  for (const marker of drivewayMarkers(game, v)) {
    const { x, y, angle, side, waiting, blocked } = marker
    const color = blocked ? '#933525' : waiting ? '#ae4919' : accent
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(1 / z, 1 / z)
    ctx.rotate(angle)
    ctx.scale(1, side)
    ctx.beginPath()
    if (blocked) {
      ctx.moveTo(-3, 2)
      ctx.lineTo(3, 8)
      ctx.moveTo(3, 2)
      ctx.lineTo(-3, 8)
    } else {
      ctx.moveTo(-2, waiting ? 14 : 8)
      ctx.lineTo(-2, 3)
      ctx.lineTo(4, 3)
      ctx.moveTo(1, 0)
      ctx.lineTo(4, 3)
      ctx.lineTo(1, 6)
    }
    ctx.strokeStyle = '#ffffffdc'
    ctx.lineWidth = 3.5
    ctx.stroke()
    ctx.strokeStyle = color
    ctx.lineWidth = waiting ? 2 : 1.5
    ctx.stroke()
    ctx.restore()
    if (!waiting) continue
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(1 / z, 1 / z)
    ctx.translate(-Math.sin(angle) * side * 20, Math.cos(angle) * side * 20)
    const text = String(waiting)
    const w = text.length * 7 + 8
    ctx.fillStyle = '#fff'
    ctx.fillRect(-w / 2 - 1, -8, w + 2, 16)
    ctx.fillStyle = color
    ctx.fillRect(-w / 2, -7, w, 14)
    ctx.font = 'bold 11px monospace'
    ctx.fillStyle = '#fff'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, 0, 0.5)
    ctx.restore()
  }
}
