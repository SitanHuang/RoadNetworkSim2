import type { Car, Traffic } from '../../core/driving.ts'
import type { Road } from '../../core/model.ts'
import type { Simulation } from '../../core/simulation.ts'

type Lane = { cars: Car[]; queued: number; firstStop?: Car }

function direction(t: Traffic) {
  return {
    edge: t.edge,
    exits: t.flow,
    block: t.block,
    lanes: t.lanes.map((): Lane => ({ cars: [], queued: 0 })),
    longest: undefined as Car | undefined,
    count: 0,
    queued: 0,
    kmh: 0,
  }
}

export type Direction = ReturnType<typeof direction>

// Only the vehicle map has live positions on the display thread. Link totals
// are sampled every ten seconds, and lane membership stays in the worker.
export function examine(sim: Simulation, road: Road) {
  const forward = sim.traffic.get(road.id)
  if (!forward) return []
  const reverse = sim.traffic.get(-road.id)
  const rows = [direction(forward)]
  if (reverse) rows.push(direction(reverse))
  for (const car of sim.cars.values()) {
    const id = car.path[0]
    if (Math.abs(id) !== road.id) continue
    const row = rows[id > 0 ? 0 : 1]
    const lane = row.lanes[car.lane]
    lane.cars.push(car)
    row.count++
    row.kmh += car.speed
    if (car.speed >= 1.4) continue
    row.queued++
    lane.queued++
    if (!lane.firstStop || car.x > lane.firstStop.x) lane.firstStop = car
    if (car.standstill > (row.longest?.standstill ?? 0)) row.longest = car
  }
  for (const row of rows) if (row.count) row.kmh = (row.kmh * 3.6) / row.count
  return rows
}

type Group<T> = { key: T; count: number; queued: number }

function group<T>(direction: Direction, category: (car: Car) => T, scheduled: boolean) {
  const groups = new Map<T, Group<T>>()
  for (const lane of direction.lanes) {
    for (const car of lane.cars) {
      if (!scheduled && car.busRun !== undefined) continue
      const key = category(car)
      let entry = groups.get(key)
      if (!entry) {
        entry = { key, count: 0, queued: 0 }
        groups.set(key, entry)
      }
      entry.count++
      if (car.speed < 1.4) entry.queued++
    }
  }
  return [...groups.values()].sort((a, b) => b.count - a.count || b.queued - a.queued)
}

export function movements(direction: Direction) {
  return group(direction, (car) => car.path.at(1), true)
}

export function trips<K extends 'source' | 'destination' | 'purpose'>(
  direction: Direction,
  field: K,
) {
  return group(direction, (car) => car[field], false)
}
