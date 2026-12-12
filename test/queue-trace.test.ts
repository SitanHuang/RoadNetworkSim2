import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/city/game.ts'
import { corridor } from './fixture.ts'
import type { Car } from '../src/core/driving.ts'
import { updateVehicles, stride, writeVehicle } from '../src/runtime/vehicle-frame.ts'
import { traceQueue } from '../src/ui/roads/queue-trace.ts'
import { roadDetail } from '../src/ui/roads/inspection.ts'
import { previewPlace } from '../src/ui/preview.ts'
import { View } from '../src/ui/view.ts'

function spillback() {
  const city = corridor()
  city.roads[1].lanes = 2
  const game = new Game(city)
  const { sim } = game
  function car(
    id: number,
    path: number[],
    x: number,
    hold: Car['hold'],
    blockedBy?: number,
    lane = 0,
  ) {
    const car = { id, path, x, hold, blockedBy, speed: 0, standstill: 3, lane } as Car
    sim.cars.set(id, car)
    return car
  }
  const first = car(1, [5, 6, 7], 395, 'storage', 2)
  car(2, [6, 7], 8, 'leader', 3, 1)
  car(3, [6, 7], 15, 'storage', 4, 1)
  car(4, [7], 9, 'leader', 5)
  const last = car(5, [7], 16, 'signal')
  car(6, [6], 6, 'closure')
  return { game, first, last }
}

test('spillback follows the actual leaders through turns and lane choices on the display thread', () => {
  const { game, first } = spillback()
  const trace = traceQueue(game.sim, first)
  assert.deepEqual(
    trace.sections.map((s) => [s.edge.id, s.front.id, s.front.lane, s.count]),
    [
      [5, 1, 0, 1],
      [6, 3, 1, 2],
      [7, 5, 0, 2],
    ],
  )
  assert.ok(!trace.cycle)
  const view = new View()
  const html = roadDetail(game, game.city.roads[0], view)
  assert.match(html, /Red signal/)
  assert.match(html, /data-action="vehicle\/5"/)
  const command = html.match(/data-preview="(spill[^"]+)"/)![1]
  game.sim.cars.clear()
  const preview = previewPlace(game, view, command)!
  assert.equal(preview.paths?.length, 3)
  assert.equal(preview.point.x, 816)
  assert.match(preview.name, /Queue at/)
})

test('stale links, moving traffic and circular waits terminate the trace', () => {
  const { game, first, last } = spillback()
  const { sim } = game
  last.path = [7, 5]
  last.hold = 'storage'
  last.blockedBy = first.id
  assert.ok(traceQueue(sim, first).cycle)
  last.speed = 3
  assert.equal(traceQueue(sim, first).sections.at(-1)?.front.id, 4)
  sim.cars.get(3)!.lane = 0
  assert.equal(traceQueue(sim, first).sections.at(-1)?.front.id, 2)
  sim.cars.delete(2)
  assert.equal(traceQueue(sim, first).sections.length, 1)
})

test('a worker frame carries and clears the leader of a stopped vehicle', () => {
  const { first } = spillback()
  const data = new Float64Array(stride)
  const copy = { ...first, blockedBy: undefined } as Car
  const cars = new Map([[first.id, copy]])
  writeVehicle(data, 0, first)
  updateVehicles(cars, data)
  assert.equal(copy.blockedBy, 2)
  first.hold = 'clear'
  first.blockedBy = undefined
  writeVehicle(data, 0, first)
  updateVehicles(cars, data)
  assert.equal(copy.blockedBy, undefined)
})
