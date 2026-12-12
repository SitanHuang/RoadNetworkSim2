import type { Game } from '../city/game.ts'
import { distance } from '../core/geometry.ts'
import type { Point } from '../core/model.ts'
import { dot, path, stroke, type Context } from '../ui/map/drawing.ts'
import type { View } from '../ui/view.ts'
import { stationAccess, stationRange, type DistrictAccess } from './access.ts'
import { accessSearchMetres } from './network.ts'

export type WalkStudy = {
  stop: number
  limit: number
  zone?: number
  entrance?: number
  before?: number
}

const ink = { reached: '#007565', detour: '#b77411', gap: '#b0392c' }
export function fitAccess(game: Game, v: View) {
  const study = v.stationWalk!
  v.center(game.sim.transit.network.stops.get(study.stop)!)
  v.zoom = Math.min(v.width - 80, v.height - 90) / (2 * study.limit)
}

export function selectAccess(game: Game, v: View, id: number, limit?: number) {
  const network = game.sim.transit.network
  const stop = network.stops.get(id)!
  v.stationWalk = { stop: id, limit: limit ?? stationRange(network, stop) }
  fitAccess(game, v)
}

function closest(game: Game, v: View, p: Point) {
  const { stop, limit } = v.stationWalk!
  let best = 9 / v.zoom
  let found: { district: DistrictAccess; index: number } | undefined
  for (const district of stationAccess(game, stop, limit)) {
    for (const [index, door] of district.nearby.entries()) {
      const gap = distance(door.point, p)
      if (gap >= best) continue
      best = gap
      found = { district, index }
    }
  }
  return found
}

export function selectEntrance(game: Game, v: View, p: Point) {
  const study = v.stationWalk!
  const hit = closest(game, v, p)
  study.zone = hit?.district.zone.id
  study.entrance = hit?.index
  v.dirty = true
}

export function accessHint(game: Game, v: View, p: Point) {
  const hit = closest(game, v, p)
  if (!hit) return ''
  const { district, index } = hit
  const route = district.nearby[index].route
  const label = route
    ? Math.ceil(route.metres) + ' m · ' + (route.seconds / 60).toFixed(1) + ' min'
    : 'No route found within ' + accessSearchMetres + ' m'
  return district.zone.name + ' · ' + label
}

export function drawAccess(ctx: Context, game: Game, v: View) {
  const study = v.stationWalk!
  const { stop: id, zone, limit, entrance } = study
  const stop = game.sim.transit.network.stops.get(id)!
  const z = v.zoom
  const rows = stationAccess(game, id, limit)
  const selected = rows.find((r) => r.zone.id === zone)
  ctx.save()
  ctx.setLineDash([5 / z, 4 / z])
  dot(ctx, stop, limit, '#3464800a')
  ctx.lineWidth = 1 / z
  ctx.strokeStyle = '#537386'
  ctx.stroke()
  ctx.setLineDash([])
  if (selected) {
    path(ctx, selected.zone.polygon)
    ctx.closePath()
    ctx.fillStyle = '#36728d1f'
    ctx.fill()
    ctx.strokeStyle = '#41677e'
    ctx.stroke()
  }
  for (const r of rows) {
    if (selected && selected !== r) continue
    for (const [i, entry] of r.nearby.entries()) {
      if (!entry.route || (!selected && entry.status !== 'reached')) continue
      if (entrance !== undefined && selected && i !== entrance) continue
      ctx.globalAlpha = selected ? 0.92 : 0.48
      if (entry.status === 'detour') ctx.setLineDash([5 / z, 3 / z])
      stroke(ctx, entry.route.points, (selected ? 2.2 : 1.3) / z, ink[entry.status])
      ctx.setLineDash([])
    }
  }
  ctx.globalAlpha = 1
  if (stop.entrance) stroke(ctx, [stop.entrance, stop], 3 / z, '#243947')
  for (const r of rows) {
    for (const [i, entry] of r.nearby.entries()) {
      const picked = selected === r && (entrance === undefined || i === entrance)
      ctx.globalAlpha = !selected || picked ? 1 : 0.32
      const size = (picked ? 4.6 : 3.3) / z
      const color = ink[entry.status]
      const p = entry.point
      dot(ctx, p, size + 1 / z, 'white')
      if (entry.status === 'reached') dot(ctx, p, size, color)
      else if (entry.status === 'detour') {
        ctx.strokeStyle = color
        ctx.lineWidth = 2 / z
        ctx.stroke()
      } else {
        for (const side of [-1, 1])
          stroke(
            ctx,
            [
              { x: p.x - size, y: p.y - side * size },
              { x: p.x + size, y: p.y + side * size },
            ],
            2 / z,
            color,
          )
      }
    }
  }
  ctx.globalAlpha = 1
  dot(ctx, stop, 8 / z, '#163f55')
  dot(ctx, stop, 4 / z, 'white')
  if (v.tool === 'walk') {
    const gate = stop.entrance ?? stop
    const size = 5 / z
    ctx.fillStyle = '#163f55'
    ctx.fillRect(gate.x - size, gate.y - size, 2 * size, 2 * size)
    ctx.fillStyle = 'white'
    ctx.fillRect(gate.x - size / 2, gate.y - size / 2, size, size)
  }
  ctx.fillStyle = '#163f55'
  ctx.strokeStyle = 'white'
  ctx.lineWidth = 3 / z
  ctx.font = 'bold ' + 13 / z + 'px sans-serif'
  ctx.textAlign = 'center'
  ctx.strokeText(stop.name, stop.x, stop.y - 14 / z)
  ctx.fillText(stop.name, stop.x, stop.y - 14 / z)
  ctx.restore()
}
