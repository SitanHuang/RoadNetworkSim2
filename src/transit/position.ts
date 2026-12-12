import type { Game } from '../city/game.ts'
import type { View } from '../ui/view.ts'
import type { TransitFrame } from './model.ts'
import { trainCars } from './rail.ts'
import { walkerPoint, walkingPath } from './walking.ts'

export function passengerPosition(game: Game, v: View, frame: TransitFrame) {
  const { watched } = frame
  if (!watched?.rider || watched.phase === 'lost') return
  const { network } = game.sim.transit
  const { rider, phase } = watched
  const index = frame.walkerIds.indexOf(rider.id)
  if (index >= 0) return walkerPoint(frame, index, game.sim.time + v.fraction)
  if (phase === 'onboard') {
    const run = frame.runs.find((r) => r.id === watched.run)
    if (!run) return
    const pattern = network.patterns.get(run.line * run.direction)
    if (!pattern) return
    if (pattern.line.mode === 'bus') {
      for (const car of game.sim.cars.values())
        if (car.busRun === run.id) return v.locate(game, car)
      return network.stops.get(pattern.stops[run.index])
    }
    const train = trainCars(pattern, run, game.sim.time + v.fraction)
    return train[Math.floor(train.length / 2)].point
  }
  if (phase === 'driving') {
    for (const car of game.sim.cars.values())
      if (car.parkRide === rider.id) return v.locate(game, car)
    return
  }
  if (phase === 'parking') return network.graph.nodes.get(rider.parkingNode!)
  if (phase === 'transfer') return network.stops.get(rider.legs[rider.leg - 1].to)
  if (phase === 'arrived') return walkingPath(network, rider, rider.leg)?.at(-1)
  return network.stops.get(rider.legs[rider.leg]?.from ?? rider.legs.at(-1)!.to)
}
