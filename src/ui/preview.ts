import { sliceQueue } from './queues.ts'
import { centroid } from '../districts/model.ts'
import type { Game } from '../city/game.ts'
import { at, center, distance, length } from '../core/geometry.ts'
import type { Point } from '../core/model.ts'
import { editing } from '../transit/editor.ts'
import { trainCars } from '../transit/rail.ts'
import { busCars } from '../transit/render.ts'
import { clock, metres } from './html.ts'
import { accent, path } from './map/drawing.ts'
import { pavement } from './roadways.ts'
import type { View } from './view.ts'

type Place = { name: string; point: Point; area?: Point[]; paths?: Point[][] }

function service(game: Game, id: number): Place | undefined {
  const { graph, transit } = game.sim
  const { network } = transit
  const line = network.lines.get(id)
  if (!line) return
  const pattern = network.patterns.get(id)
  const paths = pattern?.tracks.length
    ? pattern.tracks
    : pattern?.paths.flat().map((key) => pavement(graph, graph.edges.get(key)!.road))
  const middle = paths?.[Math.floor(paths.length / 2)]
  const point = middle
    ? at(middle, length(middle) / 2)
    : network.stops.get(line.stops[Math.floor(line.stops.length / 2)])
  if (point) return { name: line.name, point, paths }
}

function vehicle(game: Game, v: View, id: number): Place | undefined {
  const { transit, time } = game.sim
  const { runs } = transit.frame()
  const run = runs.find((r) => r.id === id)
  if (!run) return
  const pattern = transit.network.patterns.get(run.line * run.direction)
  if (!pattern) return
  const name = pattern.line.name + ' · ' + id
  if (pattern.line.mode === 'bus') {
    const bus = busCars(game, runs).get(id)
    const point = bus ? v.locate(game, bus) : transit.network.stops.get(pattern.stops[run.index])
    if (point) return { name, point }
  } else {
    const cars = trainCars(pattern, run, time + v.fraction)
    return { name, point: cars[Math.floor(cars.length / 2)].point }
  }
}

export function previewPlace(game: Game, v: View, command: string): Place | undefined {
  const [group, item, key] = command.split('/')
  const id = Number(group === 'tx' ? key : item)
  const { graph, transit, cars } = game.sim
  switch (group === 'tx' ? item : group) {
    case 'district-id': {
      const d = game.city.districts?.find((d) => d.id === id)
      if (d) return { name: d.name, point: centroid(d.polygon), area: d.polygon }
      return
    }
    case 'reach-origin':
    case 'zone-id':
    case 'origin':
    case 'destination':
      if (id > 0) {
        const zone = game.city.zones.find((z) => z.id === id)
        if (zone) return { name: zone.name, point: center(zone.polygon), area: zone.polygon }
        return
      }
    // Gateways have negative IDs in passenger and vehicle journeys.
    case 'node-id': {
      const node = graph.nodes.get(Math.abs(id))
      if (node)
        return { name: node.gateway?.name || node.name || 'Junction ' + node.id, point: node }
      return
    }
    case 'driveway': {
      const edge = graph.edges.get(id)
      if (!edge) return
      const x = Number(key)
      return {
        name: 'Driveway · ' + metres(x) + ' from junction ' + edge.from.id,
        point: at(edge.road.points, id > 0 ? x : edge.length - x),
      }
    }
    case 'spill': {
      const [, , ids, from, to, time] = command.split('/')
      const edges = ids.split(',').map((id) => graph.edges.get(Number(id))!)
      const last = edges.at(-1)!
      const paths = edges
        .map((edge, i) => {
          const a = i === 0 ? Number(from) : 0
          const b = i === edges.length - 1 ? Number(to) : edge.length
          const start = edge.id > 0 ? a : edge.length - b
          const end = edge.id > 0 ? b : edge.length - a
          return sliceQueue({ edge, start, end }, 0)
        })
        .filter((path) => path.length > 1)
      const seconds = String(Math.floor(Number(time)) % 60).padStart(2, '0')
      return {
        name:
          'Queue at ' + clock(Number(time)) + ':' + seconds + ' · ' + edges.length + ' sections',
        point: at(last.road.points, last.id > 0 ? Number(to) : last.length - Number(to)),
        paths,
      }
    }
    case 'focus': {
      const road = game.city.roads.find((r) => r.id === id)
      if (!road) return
      const points = pavement(graph, road)
      return {
        name: road.name || 'Road ' + id,
        point: at(points, length(points) / 2),
        paths: [points],
      }
    }
    case 'draft': {
      const stop = editing(game).draft?.stops[id]
      if (stop) return { name: stop.name, point: stop }
      return
    }
    case 'locate':
    case 'stop': {
      const stop = transit.network.stops.get(id)
      if (stop) return { name: stop.name, point: stop }
      return
    }
    case 'line':
      return service(game, id)
    case 'run':
      return vehicle(game, v, id)
    case 'vehicle': {
      const car = cars.get(id)
      if (car) return { name: 'Vehicle ' + id, point: v.locate(game, car) }
    }
  }
}

type Preview = { link: HTMLElement; game: Game; command: string; place: Place }
const active = new WeakMap<View, Preview>()

export function bindPreviews(panel: HTMLElement, current: () => Game, v: View, render: () => void) {
  const inspect = (event: Event) => {
    const link = (event.target as Element).closest<HTMLElement>('[data-preview],[data-action]')
    if (link) {
      const command = link.dataset.preview ?? link.dataset.action!
      const game = current()
      const place = previewPlace(game, v, command)
      if (place) {
        const tip = 'Right-click to centre the map without changing the selection.'
        if (!link.title.includes('Right-click'))
          link.title = link.title ? link.title + ' · ' + tip : tip
        active.set(v, { link, game, command, place })
        return place
      }
    }
    active.delete(v)
  }
  panel.addEventListener('pointerover', inspect)
  panel.addEventListener('pointerleave', () => active.delete(v))
  panel.addEventListener('contextmenu', (event) => {
    const place = inspect(event)
    if (!place) return
    event.preventDefault()
    v.center(place.point)
    if (v.follow) {
      v.follow = false
      render()
    }
  })
}

// Clip the bearing from the camera centre to an inset rectangle so the
// marker stays clear of the rulers, scale, map legend and zoom controls.
export function markerPosition(v: View, point: Point) {
  const x = v.width / 2,
    y = v.height / 2
  const dx = (point.x - v.x) * v.zoom,
    dy = (point.y - v.y) * v.zoom
  const fraction = Math.max(
    1,
    Math.abs(dx) / Math.max(1, x - 36),
    Math.abs(dy) / Math.max(1, y - (dy > 0 ? 78 : 33)),
  )
  return { x: x + dx / fraction, y: y + dy / fraction, offscreen: fraction > 1 }
}

export function drawPlacePreview(ctx: CanvasRenderingContext2D, game: Game, v: View) {
  const preview = active.get(v)
  if (!preview) return
  const { link, command } = preview
  if (game !== preview.game || !link.isConnected) {
    active.delete(v)
    return
  }
  const moving = command.startsWith('vehicle/') || command.startsWith('tx/run/')
  const place = moving ? previewPlace(game, v, command) : preview.place
  if (!place) return
  const { point, name, area, paths } = place
  const { x, y, offscreen } = markerPosition(v, point)
  const endpoint = command.startsWith('tx/origin/') || command.startsWith('tx/destination/')
  const below = y < 65
  ctx.save()
  ctx.setLineDash([])
  if (area) {
    path(ctx, area)
    ctx.closePath()
    ctx.fillStyle = accent + '35'
    ctx.fill()
    ctx.strokeStyle = accent
    ctx.lineWidth = 2 / v.zoom
    ctx.stroke()
  }
  if (paths) {
    ctx.strokeStyle = accent + 'a0'
    ctx.lineWidth = 5 / v.zoom
    for (const points of paths) {
      path(ctx, points)
      ctx.stroke()
    }
  }
  ctx.translate(v.x, v.y)
  ctx.scale(1 / v.zoom, 1 / v.zoom)
  ctx.translate(x - v.width / 2, y - v.height / 2)
  ctx.save()
  ctx.beginPath()
  if (offscreen) {
    ctx.rotate(Math.atan2(point.y - v.y, point.x - v.x))
    ctx.moveTo(10, 0)
    ctx.lineTo(-7, -7)
    ctx.lineTo(-4, 0)
    ctx.lineTo(-7, 7)
    ctx.closePath()
    ctx.fillStyle = accent
    ctx.fill()
  } else if (endpoint) {
    // The passenger count occupies the centre of the endpoint.
    if (below) ctx.scale(1, -1)
    ctx.moveTo(-7, -20)
    ctx.lineTo(0, -10)
    ctx.lineTo(7, -20)
    ctx.closePath()
    ctx.fillStyle = '#154653'
    ctx.fill()
  } else ctx.arc(0, 0, 12, 0, 2 * Math.PI)
  ctx.strokeStyle = 'white'
  ctx.lineWidth = offscreen || endpoint ? 2 : 5
  ctx.stroke()
  if (!offscreen && !endpoint) {
    ctx.strokeStyle = accent
    ctx.lineWidth = 2.5
    ctx.stroke()
  }
  ctx.restore()
  const label = offscreen ? name + ' · ' + metres(distance(v, point)) : name
  ctx.font = '600 12px "Segoe UI", Arial, sans-serif'
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  const width = Math.min(ctx.measureText(label).width + 16, 310, v.width - 34)
  const left = Math.max(26 - x, Math.min(-width / 2, v.width - x - width - 6))
  const top = below ? 19 : -40
  ctx.fillStyle = '#154653'
  ctx.fillRect(left, top, width, 21)
  ctx.fillStyle = 'white'
  ctx.fillText(label, left + 8, top + 11, width - 16)
  ctx.restore()
}
