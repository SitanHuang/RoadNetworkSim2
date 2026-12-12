import { at, center } from '../core/geometry.ts'
import type { Game } from '../city/game.ts'
import type { Selection, View } from './view.ts'
import type { Point } from '../core/model.ts'
import { btn, esc, num, tabs } from './html.ts'

export type Intent = 'off' | 'through' | 'present' | 'arrivals' | 'departures'

function place(game: Game, id: number) {
  if (id < 0) {
    const node = game.sim.graph.nodes.get(-id)
    if (node) return { point: node, name: node.gateway?.name ?? 'Junction ' + node.id }
  }
  const zone = game.city.zones.find((z) => z.id === id)
  if (zone) return { point: center(zone.polygon), name: zone.name }
}

export function intentions(game: Game, selection: Selection, mode: Intent) {
  const links = new Map<number, number>(),
    counts = new Map<number, number>()
  const id = selection.id
  let total = 0,
    queued = 0
  for (const car of game.sim.cars.values()) {
    if (car.busRun !== undefined) continue
    if (mode === 'through' && !car.path.some((e) => Math.abs(e) === id)) continue
    if (mode === 'present' && Math.abs(car.path[0]) !== id) continue
    if (mode === 'arrivals' && car.destination !== id) continue
    if (mode === 'departures' && car.source !== id) continue
    const target = mode === 'arrivals' ? car.source : car.destination
    counts.set(target, (counts.get(target) ?? 0) + 1)
    for (const road of new Set(car.path.map(Math.abs))) links.set(road, (links.get(road) ?? 0) + 1)
    total++
    if (car.speed < 1.4) queued++
  }
  const destinations = [...counts]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .flatMap(([id, count]) => {
      const target = place(game, id)
      return target ? [{ id, count, ...target }] : []
    })
  return { total, queued, destinations, links }
}

const cache = new WeakMap<View, { key: string; game: Game; data: ReturnType<typeof intentions> }>()
function group(game: Game, v: View) {
  const key = [game.revision, v.selection!.id, v.intent, Math.floor(game.sim.time / 2)].join('/')
  const last = cache.get(v)
  if (last?.key === key && game === last.game) return last.data
  const data = intentions(game, v.selection!, v.intent)
  cache.set(v, { key, game, data })
  return data
}

export function intentPanel(game: Game, v: View) {
  const road = v.selection?.type === 'road'
  return `<section><h3>Road travel patterns</h3>${
    road
      ? tabs('intent', { off: 'Off', present: 'On road', through: 'Planned use' }, v.intent)
      : tabs('intent', { off: 'Off', arrivals: 'Inbound', departures: 'Outbound' }, v.intent)
  }
    <div id="intent">${intentDetail(game, v)}</div></section>`
}

export function intentDetail(game: Game, v: View) {
  if (v.intent === 'off') return ''
  const { total, destinations, queued } = group(game, v)
  return `<p>${num(total)} active road trips · ${num(queued)} queued<br>${v.intent === 'arrivals' ? 'Origins' : 'Destinations'} by trip count</p>${destinations
    .map(({ id, name, count }, i) =>
      btn(
        (id < 0 ? 'node-id/' : 'zone-id/') + Math.abs(id),
        `<b>${i + 1}</b><span class="ell">${esc(name)}</span><span class="bar"><b style="width:${(100 * count) / total}%"></b></span>${num(count)}`,
        'flat',
      ),
    )
    .join('')}
    <p>Line width indicates shared road use on the remaining journeys. Scheduled buses are counted in Transit.</p>`
}

export function drawIntent(ctx: CanvasRenderingContext2D, game: Game, v: View) {
  const hit = v.selection
  if (!hit) return
  const z = v.zoom
  function badge(p: Point, text: string, r: number, tint: string) {
    ctx.beginPath()
    ctx.arc(p.x, p.y, r / z, 0, 2 * Math.PI)
    ctx.fillStyle = tint
    ctx.fill()
    ctx.lineWidth = 1.5 / z
    ctx.strokeStyle = '#fff'
    ctx.stroke()
    ctx.fillStyle = '#fff'
    ctx.font = `600 ${11 / z}px Arial`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, p.x, p.y)
  }
  ctx.save()
  if (hit.type === 'car') {
    const car = game.sim.cars.get(hit.id)
    if (car) {
      const from = place(game, car.source),
        to = place(game, car.destination)
      if (from) badge(from.point, 'A', 9, '#424c54')
      if (to) badge(to.point, 'B', 10, '#006978')
      const gate = game.sim.graph.edges.get(car.path.at(-1)!)!
      const end = car.exit
        ? at(gate.road.points, gate.id > 0 ? car.exit.x : gate.length - car.exit.x)
        : gate.to
      if (to && !car.parkRide) {
        ctx.setLineDash([4 / z, 3 / z])
        ctx.beginPath()
        ctx.moveTo(end.x, end.y)
        ctx.lineTo(to.point.x, to.point.y)
        ctx.strokeStyle = '#006978'
        ctx.lineWidth = 1.5 / z
        ctx.stroke()
      }
    }
  } else if (v.intent !== 'off') {
    const { total, links, destinations } = group(game, v)
    for (const [id, n] of links) {
      const points = game.sim.graph.edges.get(id)!.road.points
      ctx.beginPath()
      ctx.moveTo(points[0].x, points[0].y)
      for (const p of points) ctx.lineTo(p.x, p.y)
      ctx.strokeStyle = '#008b9cbb'
      ctx.lineWidth = (1 + 8 * Math.sqrt(n / total)) / z
      ctx.stroke()
    }
    const marked: Point[] = []
    destinations.forEach(({ point, count }, i) => {
      if (marked.some((p) => Math.hypot(p.x - point.x, p.y - point.y) * z < 25)) return
      marked.push(point)
      badge(point, String(i + 1), 8 + 6 * Math.sqrt(count / total), '#006978')
    })
  }
  ctx.restore()
}
