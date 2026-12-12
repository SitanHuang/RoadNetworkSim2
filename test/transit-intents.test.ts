import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/city/game.ts'
import type { Car } from '../src/core/driving.ts'
import { corridor } from './fixture.ts'
import { View } from '../src/ui/view.ts'
import { service } from '../src/transit/model.ts'
import { transitAction, transitChange, transitClick, transitPanel } from '../src/transit/ui.ts'
import { transitInspect, transitItinerary } from '../src/transit/inspect.ts'
import { platform, trainCars } from '../src/transit/rail.ts'
import { editing, snapStop } from '../src/transit/editor.ts'

const rng = { state: 1, draw: () => 0 }

function flight() {
  const city = corridor()
  const stops = [1200, 4800, 9000].map((x, i) => ({
    x,
    y: 0,
    name: ['Quarry', 'Central', 'Airport'][i],
    id: city.next++,
    parking: i === 0 ? 50 : 0,
  }))
  const metro = service(city.next++, 'Red', 'metro', [stops[0].id, stops[1].id])
  const rail = service(city.next++, 'Air Train', 'rail', [stops[1].id, stops[2].id])
  city.transit = { stops, lines: [metro, rail] }
  const z = city.zones[1]
  z.name = 'Terminal'
  z.polygon.forEach((p) => (p.x += 7800))
  const game = new Game(city, metro.first - 180)
  const trip = {
    source: -1,
    origin: 1,
    destination: z.id,
    target: 4,
    start: game.sim.time,
    purpose: 'Flight',
  }
  return { game, trip, stops, metro }
}

test('roadside stations follow the curb, expose a walk entrance and support manual rotation', () => {
  const game = new Game(corridor()),
    v = new View()
  v.tool = 'transit'
  transitAction(game, v, 'tx/tab/stops')
  transitAction(game, v, 'tx/place/rail')
  transitClick(game, v, { x: 160, y: 25 })
  const [s] = game.city.transit!.stops
  assert.equal(s.platform, 'rail')
  assert.equal(s.angle, 0)
  assert.equal(s.entrance!.x, 160)
  assert.ok(s.entrance!.y > 0 && s.entrance!.y < s.y)
  assert.ok(platform(s).length >= 120)
  transitChange(game, v, 'tx/angle', 35)
  assert.equal(game.city.transit!.stops[0].angle, 35)
  transitAction(game, v, 'tx/tab/stops')
  v.zoom = 1
  const northEnd = { x: s.x + 50, y: s.y + 35 }
  assert.equal(snapStop(game, v, northEnd)?.existing?.id, s.id)
  assert.ok(transitInspect(game, v, northEnd))
  assert.equal(editing(game).stop, s.id)
})

test('the driver itinerary continues past the car leg, then the same group appears aboard a train', () => {
  const { game, trip, stops, metro } = flight()
  const v = new View()
  const system = game.sim.transit
  const road = system.assign([trip, trip, trip], rng)
  assert.equal(road.length, 3)
  const details = transitItinerary(game, road[0] as Car)
  for (const text of ['Terminal', 'Red', 'Air Train', 'Central', 'Airport'])
    assert.ok(details.includes(text))
  for (const car of road) system.finish(car, trip.start + 60, true)
  system.step(metro.first - 1, [])
  const waiting = system.frame().platforms[stops[0].id]
  assert.equal(waiting.destinations[trip.destination], 3)
  system.step(metro.first, [])
  game.sim.tick = (metro.first + 40) / 0.4
  const run = system.frame().runs.find((r) => r.load === 3)!
  assert.equal(run.intent.destinations[trip.destination], 3)
  assert.equal(run.intent.alight[stops[1].id], 3)
  assert.equal(run.intent.transfer, 3)
  const p = system.network.patterns.get(metro.id)!
  const cars = trainCars(p, run, game.sim.time)
  assert.ok(cars.length >= 4)
  assert.ok(cars[0].point.x > cars[1].point.x)
  assert.ok(transitInspect(game, v, cars[1].point))
  assert.equal(v.tool, 'transit')
  assert.equal(editing(game).run, run.id)
  assert.match(transitPanel(game, v), /Terminal/)
  assert.match(transitPanel(game, v), /Central/)
  transitAction(game, v, 'tx/destination/' + trip.destination)
  assert.match(transitPanel(game, v), /Air Train/)
})
