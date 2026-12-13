import type { Game } from '../../city/game.ts'
import { green } from '../../core/routes.ts'
import { signalPosition } from '../markings.ts'
import type { View } from '../view.ts'
import { accent, ink, dot, stroke, type Context } from './drawing.ts'

export function drawTraffic(ctx: Context, game: Game, v: View, mode: 'gpu' | 'canvas' | 'none') {
  const sim = game.sim,
    z = v.zoom,
    selected = v.selection,
    fraction = v.fraction
  const x0 = v.x - v.width / 2 / z - 20,
    y0 = v.y - v.height / 2 / z - 20
  const x1 = v.x + v.width / 2 / z + 20,
    y1 = v.y + v.height / 2 / z + 20
  const visible =
    mode === 'canvas' && sim.cars.size > 200
      ? v.nearby(game.city, v, Math.max(v.width, v.height) / (2 * z) + 30).roads
      : undefined
  if (mode === 'gpu') {
    if (selected?.type === 'car') {
      const car = sim.cars.get(selected.id)
      if (car && v.onLevel(sim.graph.edges.get(car.path[0])!.road)) {
        const p = v.locate(game, car, fraction)
        dot(ctx, p, 8 / z, accent)
        dot(ctx, p, 5 / z, 'white')
      }
    }
  } else if (mode === 'canvas')
    for (const car of visible ? v.vehiclesByRoad.on(sim, visible) : sim.cars.values()) {
      const pt = v.pose(game, car, fraction)
      if (pt.x < x0 || pt.y < y0 || pt.x > x1 || pt.y > y1) continue
      if (v.underDeck(game, sim.graph.edges.get(car.path[0])!.road, pt)) continue
      const { a, w, spacing, detailed } = pt
      const r =
        (detailed
          ? Math.max(1.15, Math.min(spacing * 0.45, 1.6 + z * 0.5))
          : Math.min(2.3, 1.2 + z * 1.85)) / z
      const embedded = detailed || w > 4.8
      const color =
        car.purpose === 'Event'
          ? '#009bc1'
          : car.speed < 1.4
            ? '#ed712b'
            : embedded
              ? '#ffffff'
              : '#1c2227'
      if (z > 1.25) {
        const dx = Math.cos(a) * 1.25,
          dy = Math.sin(a) * 1.25
        stroke(
          ctx,
          [
            { x: pt.x - dx, y: pt.y - dy },
            { x: pt.x + dx, y: pt.y + dy },
          ],
          1.85,
          color,
        )
      } else {
        dot(ctx, pt, r + (embedded ? 0.42 : 0.72) / z, embedded ? ink : '#fff')
        dot(ctx, pt, r, color)
      }
      if (selected?.type === 'car' && selected.id === car.id) {
        ctx.beginPath()
        ctx.arc(pt.x, pt.y, Math.max(8 / z, 3.5), 0, 2 * Math.PI)
        ctx.strokeStyle = accent
        ctx.lineWidth = 2.5 / z
        ctx.stroke()
      }
    }
  const signals =
    z < 0.75
      ? selected?.type === 'node'
        ? sim.graph.incoming.get(selected.id)!
        : []
      : sim.graph.edges.values()
  for (const edge of signals) {
    if (edge.to.x < x0 || edge.to.x > x1 || edge.to.y < y0 || edge.to.y > y1) continue
    if (edge.control === 'signal' && v.onLevel(edge.road)) {
      const p = signalPosition(sim.graph, edge, z, v.lanesVisible)
      dot(ctx, p, 3.4 / z, '#1f2729')
      dot(ctx, p, 2.3 / z, green(edge, sim.time) ? '#6cdea0' : '#ff715e')
    }
  }
}
