import { splitRoad } from '../src/core/network.ts'
import assert from 'node:assert/strict'
import test from 'node:test'
import { Game } from '../src/city/game.ts'
import { length } from '../src/core/geometry.ts'
import type { Car } from '../src/core/driving.ts'
import { service, type Rider } from '../src/transit/model.ts'
import { beginWalk, passenger, walkingPath } from '../src/transit/walking.ts'
import { passengerPosition } from '../src/transit/position.ts'
import { transitFrame } from '../src/transit/frame.ts'
import { itinerary, passengerDetail, transitItinerary } from '../src/transit/inspect.ts'
import { drawJourney } from '../src/transit/overlay.ts'
import { transitPanel } from '../src/transit/ui.ts'
import { editing } from '../src/transit/editor.ts'
import { View } from '../src/ui/view.ts'
import { speed } from '../src/walk/network.ts'
import { corridor } from './fixture.ts'

function returning() {
  const city = corridor()
  const lot = {
    id: city.next++,
    name: 'North Park',
    x: 815,
    y: 50,
    entrance: { x: 800, y: 10 },
    parking: 10,
  }
  const office = { id: city.next++, name: 'Tower', x: 1200, y: 20, parking: 0 }
  const line = service(city.next++, 'Blue', 'metro', [office.id, lot.id])
  city.transit = { stops: [lot, office], lines: [line] }
  const game = new Game(city, 0)
  const { network, state } = game.sim.transit
  const rider: Rider = {
    id: 33,
    leg: 1,
    legs: [{ line: line.id, direction: 1, from: office.id, to: lot.id, walk: 40 }],
    start: 0,
    ready: 100,
    source: 9,
    destination: 8,
    purpose: 'Work',
    egress: 0,
    wait: 20,
    drive: 0,
    cost: 500,
    pickup: { stop: lot.id, node: 3, target: 1, until: 900 },
    exit: { edge: -5, x: 350 },
  }
  function frame(time: number) {
    state.now = time
    const current = transitFrame(network, state, {}, passenger(state, rider.id, rider))
    game.sim.transit.display(current)
    return current
  }
  return { game, lot, rider, state, network, frame }
}

test('a pickup walk leads from the platform through the entrance and ends at the parked car', () => {
  const { rider, lot, state, game, network, frame } = returning()
  const expected = [lot, ...network.parkingAccess.get(lot.id)!.points.slice().reverse()]
  assert.deepEqual(walkingPath(network, rider, 1), expected)
  assert.ok(beginWalk(network, rider, 200))
  const seconds = length(expected) / speed
  assert.equal(rider.egress, seconds + 90)
  state.walking.push(rider)
  const first = frame(200)
  assert.equal(first.watched?.phase, 'egress')
  assert.equal(first.walkerIds[0], rider.id)
  assert.equal(first.walkers[0], lot.x)
  assert.match(passengerDetail(game, first, rider.id), /Walking to car/)
  const picking = frame(201 + seconds)
  assert.equal(picking.walkerIds.length, 0)
  assert.equal(picking.watched?.phase, 'pickup')
  assert.equal(passengerPosition(game, new View(), picking)?.x, 800)
  assert.match(passengerDetail(game, picking, rider.id), /Collecting car/)
  const again = Game.load(JSON.parse(JSON.stringify(game.save())))
  assert.deepEqual(again.sim.transit.frame().walkerIds, picking.walkerIds)
  const clone = { ...rider, footpath: undefined }
  network.parkingAccess.delete(lot.id)
  assert.equal(beginWalk(network, clone, 200), false)
  assert.deepEqual(walkingPath(network, rider, 1), rider.footpath)
})

test('homebound driving preserves the journey and is excluded from approaching passengers', () => {
  const { rider, game, frame, state } = returning()
  state.driving[rider.id] = rider
  const first = frame(310)
  const v = new View()
  assert.equal(first.watched?.phase, 'homebound')
  assert.equal(first.drivingHome, 1)
  assert.equal(first.driving, 1)
  assert.equal(first.access[rider.id], rider)
  assert.deepEqual(first.approaching, {})
  assert.equal(passengerPosition(game, v, first)?.x, 800)
  const html = passengerDetail(game, first, rider.id)
  assert.match(html, /Driving home/)
  assert.match(html, /Drive home/)
  assert.doesNotMatch(html, /Driving to station|Final walk|Drive and park/)
  const car = { id: 88, parkRide: rider.id, path: [-6, -5], exit: rider.exit } as Car
  game.sim.cars.set(car.id, car)
  v.locate = () => ({ x: 620, y: 0 })
  assert.equal(passengerPosition(game, v, first)?.x, 620)
  assert.match(transitItinerary(game, car), /Drive home/)
  editing(game).page = 'journeys'
  assert.match(transitPanel(game, v), /Driving from stops/)
  delete state.driving[rider.id]
  assert.equal(passenger(state, rider.id, rider).phase, 'lost')
  rider.drive = 70
  rider.ready = 380
  state.recent = [rider]
  const arrived = frame(390)
  assert.equal(arrived.watched?.phase, 'arrived')
  assert.equal(passengerPosition(game, v, arrived)?.x, 50)
  assert.match(transitPanel(game, v).replace(/<[^>]*>/g, ''), /Blue → .*Drive home/)
  state.recent = []
  assert.equal(passenger(state, rider.id, rider).phase, 'arrived')
})

test('the journey overlay ends at the home driveway before, during and after the drive', () => {
  const { game, rider, state, frame } = returning()
  const v = new View()
  v.zoom = 0.5
  const paths: number[][] = []
  const labels = new Map<string, number>()
  const dashed: boolean[] = []
  const ctx = new Proxy(
    {
      moveTo(x: number) {
        paths.push([x])
      },
      lineTo(x: number) {
        paths.at(-1)!.push(x)
      },
      setLineDash(style: number[]) {
        dashed.push(style.length > 0)
      },
      fillText(label: string, x: number) {
        labels.set(label, x)
      },
    },
    {
      get(target, key) {
        return Reflect.get(target, key) ?? (() => {})
      },
    },
  ) as unknown as CanvasRenderingContext2D
  function check(estimated: boolean) {
    paths.length = 0
    dashed.length = 0
    labels.clear()
    drawJourney(ctx, game, v, rider, true)
    assert.equal(labels.get('B'), 50)
    assert.deepEqual(dashed.slice(-3), [estimated, estimated, false])
    assert.deepEqual(paths.slice(-2), [
      [800, 400],
      [400, 50],
    ])
  }
  rider.leg = 0
  assert.match(itinerary(game, rider), /Drive home/)
  check(true)
  rider.leg = 1
  state.driving[rider.id] = rider
  frame(320)
  game.sim.cars.set(17, { id: 17, path: [-6, -5], parkRide: rider.id, exit: rider.exit } as Car)
  check(false)
  rider.driven = [-6]
  game.sim.cars.set(17, { id: 17, path: [-5], parkRide: rider.id, exit: rider.exit } as Car)
  check(false)
  rider.driven.push(-5)
  rider.drive = 80
  game.sim.cars.clear()
  check(false)
})

test('a returning rider keeps the home driveway when the road is split before pickup', () => {
  const { game, state, lot, rider } = returning()
  state.parked[lot.id] = [rider.pickup!.until]
  state.walking.push(rider)
  game.edit((city) => splitRoad(city, 5, 'a', 120))
  assert.deepEqual(rider.exit, { edge: -5, x: 70 })
  const { sim } = game
  sim.transit.step(100, sim.pending)
  assert.deepEqual(sim.pending.find((t) => t.parkRide === rider.id)?.exit, rider.exit)
  game.undo()
  assert.deepEqual(rider.exit, { edge: -5, x: 350 })
  assert.deepEqual(sim.pending.find((t) => t.parkRide === rider.id)?.exit, rider.exit)
})
