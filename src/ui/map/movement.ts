import type { Game } from '../../city/game.ts'
import type { Kind } from '../../core/model.ts'
import type { Car } from '../../core/driving.ts'
import type { Simulation } from '../../core/simulation.ts'
import type { View } from '../view.ts'
import type { Context } from './drawing.ts'

// Keep the same vehicles across frames and through a ramp transition.
// The fraction rises with the screen length of the road.
export function sampleVehicle(id: number, kind: Kind, zoom: number) {
  if (kind === 'street') return false
  const rank = (Math.imul(id, 0x9e3779b1) >>> 0) / 4294967296
  return rank < zoom * (kind === 'avenue' ? 0.45 : 2)
}

type Sample = { graph: Simulation['graph']; tick: number; zoom: number; cars: Car[] }
const cache = new WeakMap<Simulation, Sample>()

function movingCars(sim: Simulation, zoom: number) {
  const sample = cache.get(sim)
  if (sample?.graph === sim.graph && sample.tick === sim.tick && sample.zoom === zoom)
    return sample.cars
  const cars = sample?.cars ?? []
  cars.length = 0
  for (const car of sim.cars.values()) {
    if (car.speed < 1.4 || !sampleVehicle(car.id, 'highway', zoom)) continue
    const kind = sim.graph.edges.get(car.path[0])!.road.kind
    if (sampleVehicle(car.id, kind, zoom)) cars.push(car)
  }
  cache.set(sim, { graph: sim.graph, tick: sim.tick, zoom, cars })
  return cars
}

export function drawMovement(ctx: Context, game: Game, v: View) {
  const z = v.zoom
  const halfWidth = v.width / (2 * z) + 10,
    halfHeight = v.height / (2 * z) + 10
  ctx.save()
  ctx.beginPath()
  for (const car of movingCars(game.sim, z)) {
    if (!v.onLevel(game.sim.graph.edges.get(car.path[0])!.road)) continue
    const { x, y, a } = v.pose(game, car)
    if (Math.abs(x - v.x) > halfWidth || Math.abs(y - v.y) > halfHeight) continue
    const dx = Math.cos(a) / z,
      dy = Math.sin(a) / z
    ctx.moveTo(x - dx, y - dy)
    ctx.lineTo(x + dx, y + dy)
  }
  ctx.lineCap = 'round'
  ctx.lineWidth = Math.min(1.6, 0.9 + z * 4) / z
  ctx.strokeStyle = 'rgba(255,255,255,0.9)'
  ctx.stroke()
  ctx.restore()
}
