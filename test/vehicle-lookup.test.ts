import assert from 'node:assert/strict'
import test from 'node:test'
import { VehicleLookup } from '../src/ui/vehicle-lookup.ts'
import type { Car } from '../src/core/driving.ts'
import { Game } from '../src/city/game.ts'
import { corridor } from './fixture.ts'

test('visible cars follow both directions and move between road buckets after each update', () => {
  const { sim, city } = new Game(corridor(), 0)
  const [a, b] = city.roads
  const cars = new VehicleLookup()
  const first = new Set([a]),
    second = new Set([b])
  const on = (roads: Set<typeof a>) => Array.from(cars.on(sim, roads), (car) => car.id)
  for (const [i, edge] of [a.id, -a.id, b.id].entries())
    sim.cars.set(i, { id: i, path: [edge] } as Car)
  assert.deepEqual(on(first), [0, 1])
  assert.deepEqual(on(second), [2])
  sim.tick++
  sim.cars.get(0)!.path = [b.id]
  sim.cars.delete(1)
  assert.deepEqual(on(first), [])
  assert.deepEqual(on(second), [0, 2])
  const other = new Game(corridor(), sim.time)
  assert.deepEqual([...cars.on(other.sim, new Set(other.city.roads))], [])
})
