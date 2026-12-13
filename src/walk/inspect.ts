import type { Game } from '../city/game.ts'
import type { Point } from '../core/model.ts'
import { at } from '../core/geometry.ts'
import { endpoint } from '../core/external.ts'
import { btn, clock, esc, metres, num, row } from '../ui/html.ts'
import type { View } from '../ui/view.ts'
import { speed } from './network.ts'
import type { Walker } from './model.ts'

export function walkerHit(game: Game, v: View, p: Point) {
  if (!v.vehicles || v.hideOutputTraffic || v.zoom < 0.2) return
  const { walk, time } = game.sim
  const positions = walk.positions(time + v.fraction)
  let best = 5,
    index = -1
  for (let i = 0; i < positions.length; i += 2) {
    const distance = Math.hypot(p.x - positions[i], p.y - positions[i + 1]) * v.zoom
    if (distance < best) {
      index = i / 2
      best = distance
    }
  }
  if (index >= 0) return { id: walk.walkers[index].id, distance: best }
}

export function walkerDetail(game: Game, id: number) {
  const w = game.sim.walk.walkers.find((w) => w.id === id)
  if (!w) return '<p>This walk has ended.</p>'
  const place = (id: number) => {
    const label = endpoint(game.city, id)
    return label === undefined ? 'Former zone' : btn('zone-id/' + id, esc(label), 'ref')
  }
  const elapsed = game.sim.time - w.start
  return `<h3>${esc(w.purpose)}</h3>${row('A · From', place(w.source))}${row('B · To', place(w.destination))}
    ${row('Departed', clock(w.start))}${row('Elapsed', num(elapsed) + ' s')}
    ${row('Walked', metres(Math.min(w.metres, elapsed * speed)))}${row('Total walk', metres(w.metres))}
    ${row('Time left', num(Math.max(0, w.seconds - elapsed)) + ' s')}${row('Arrival', clock(w.start + w.seconds))}`
}

export function pedestrianPoint(w: Walker, time: number) {
  return at(w.points, (time - w.start) * speed)
}

export function traceWalk(ctx: CanvasRenderingContext2D, w: Walker, time: number, z: number) {
  ctx.save()
  const start = w.points[0],
    end = w.points.at(-1)!
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(start.x, start.y)
  for (const p of w.points) ctx.lineTo(p.x, p.y)
  ctx.strokeStyle = '#ffffffcc'
  ctx.lineWidth = 5 / z
  ctx.stroke()
  ctx.strokeStyle = '#007669'
  ctx.lineWidth = 2.4 / z
  ctx.stroke()
  function mark(p: Point, label: string) {
    ctx.beginPath()
    ctx.arc(p.x, p.y, (label ? 9 : 5) / z, 0, Math.PI * 2)
    ctx.fillStyle = '#006458'
    ctx.fill()
    ctx.strokeStyle = 'white'
    ctx.lineWidth = 1.6 / z
    ctx.stroke()
    ctx.fillStyle = 'white'
    ctx.font = `bold ${11 / z}px Arial`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(label, p.x, p.y)
  }
  mark(start, 'A')
  mark(end, 'B')
  mark(pedestrianPoint(w, time), '')
  ctx.restore()
}
