import { Simulation } from '../src/core/simulation.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { corridor } from './fixture.ts'
import { matchAccess } from '../src/experiment/access.ts'
import { Game } from '../src/city/game.ts'
import { at, length } from '../src/core/geometry.ts'
import { addRoad, splitRoad } from '../src/core/network.ts'
import { streetLots } from '../src/core/frontage.ts'
import { Graph } from '../src/core/routes.ts'
import { emptyCity } from '../src/core/model.ts'

test('the chosen length follows the curve and the selected end alone widens', () => {
  const city = corridor()
  const road = city.roads[1]
  road.points.splice(1, 0, { x: 620, y: 80 })
  road.oneWay = road.bridge = true
  road.policy = { exclude: ['truck'], from: 7, to: 9 }
  const total = length(road.points)
  const mark = at(road.points, total - 46)
  const end = city.nodes[2]
  end.priority = 6
  end.rules = { 6: 'priority' }
  end.banned = [[6, 7]]
  const widened = splitRoad(city, 6, 'b', 46, 2)
  assert.ok(Math.abs(length(widened.points) - 46) < 1e-6)
  assert.ok(Math.abs(length(road.points) + 46 - total) < 1e-6)
  assert.deepEqual(widened.points[0], mark)
  assert.equal(road.b, widened.a)
  assert.equal(road.lanes, 1)
  assert.equal(widened.lanes, 2)
  assert.equal(widened.b, 3)
  assert.ok(widened.oneWay && widened.bridge)
  assert.deepEqual(widened.policy, road.policy)
  assert.notEqual(widened.policy, road.policy)
  assert.equal(end.priority, widened.id)
  assert.deepEqual(end.rules, { [widened.id]: 'priority' })
  assert.deepEqual(end.banned, [[widened.id, 7]])
})

test('an equal rank signal keeps its main axis after a split on the first arm', () => {
  const city = emptyCity()
  const center = { x: 0, y: 0 }
  const [west, , east] = [
    { x: -500, y: 0 },
    { x: 0, y: -500 },
    { x: 500, y: 0 },
    { x: 0, y: 500 },
  ].map((p) => addRoad(city, [p, center], 'street')[0])
  const junction = city.nodes.find((n) => n.id === west.b)!
  junction.control = 'signal'
  junction.split = 0.75
  const primary = () =>
    new Graph(city).incoming
      .get(junction.id)!
      .filter((e) => e.primary)
      .map((e) => e.from.id)
      .sort()
  assert.deepEqual(primary(), [west.a, east.a].sort())
  const near = splitRoad(city, west.id, 'a', 100)
  assert.equal(near, west)
  assert.deepEqual(primary(), [near.b, east.a].sort())
})

test('a split divides the developed frontage without adding population or leaving a cross street gap', () => {
  const city = corridor()
  const z = city.zones[0]
  z.frontage = 6
  z.polygon = [
    { x: 410, y: 10 },
    { x: 790, y: 10 },
    { x: 790, y: 50 },
    { x: 410, y: 50 },
  ]
  const original = new Game(structuredClone(city), 0).sim
  splitRoad(city, 6, 'a', 150, 2)
  const housing = city.zones.filter((z) => z.use === 'housing')
  assert.equal(housing.length, 2)
  assert.equal(
    housing.reduce((n, z) => n + z.capacity, 0),
    6000,
  )
  assert.equal(
    housing.reduce((n, z) => n + z.occupied, 0),
    5000,
  )
  const lots = streetLots(city)
  const after = new Game(city, 0).sim
  const entry = original.demand.driveways.get(z.id)![0]
  const match = matchAccess(original, after, city.zones)
  const trip = match({
    source: z.id,
    destination: 9,
    entry,
    origin: 2,
    target: 4,
    start: 0,
    purpose: 'Work',
  })
  const near = housing.find((h) => h.frontage === 6)!
  assert.equal(trip.source, near.id)
  assert.equal(trip.entry?.edge, 6)
  assert.ok(Math.abs(trip.entry!.x - entry.x) < 70)
  assert.ok(after.demand.gates.get(near.id)?.includes(trip.origin))
  const reverse = match({
    source: 9,
    destination: z.id,
    exit: entry,
    origin: 4,
    target: 2,
    start: 0,
    purpose: 'Work',
  })
  assert.equal(reverse.destination, near.id)
  assert.deepEqual(reverse.exit, trip.entry)
  for (const part of housing) {
    assert.ok(part.polygon.some((p) => p.x === 550))
    assert.ok(lots.access.get(part.id)!.length)
  }
})

test('vehicles on both sides of a cut retain their positions through a live split, undo and redo', () => {
  const game = new Game(corridor(), 0)
  const sim = game.sim
  for (const sign of [-1, 1]) {
    for (const x of [50, 280]) {
      sim.request({
        source: 8,
        destination: 9,
        origin: sign > 0 ? 1 : 4,
        target: sign > 0 ? 4 : 1,
        start: 0,
        purpose: 'Work',
        entry: { edge: sign * 6, x },
      })
    }
  }
  for (let i = 0; i < 10; i++) sim.step(0)
  const locations = () =>
    Array.from(sim.cars.values(), (car) => {
      const edge = sim.graph.edges.get(car.path[0])!
      return [
        car.id,
        Math.round(at(edge.road.points, edge.id > 0 ? car.x : edge.length - car.x).x * 1e6),
      ]
    })
  const initial = locations()
  assert.equal(initial.length, 4)
  game.edit((city) => splitRoad(city, 6, 'a', 200, 2))
  assert.deepEqual(locations(), initial)
  game.undo()
  assert.equal(game.city.roads.length, 3)
  assert.deepEqual(locations(), initial)
  game.undo(true)
  assert.deepEqual(locations(), initial)
  for (let i = 0; i < 1000; i++) sim.step(0)
  assert.equal(sim.completed, 4)
  assert.equal(sim.failed, 0)
})

test('a cut too near either endpoint leaves the layout alone', () => {
  const city = corridor()
  const before = structuredClone(city)
  for (const d of [5, 395]) assert.throws(() => splitRoad(city, 6, 'a', d), /6 m/)
  assert.deepEqual(city, before)
})

test('a committed driver clears the signal even when the approach is split during clearance', () => {
  const city = emptyCity()
  const origin = { x: 0, y: 0 },
    signal = { x: 401, y: 0 }
  const [first] = addRoad(city, [origin, signal], 'street')
  const [last] = addRoad(city, [signal, { x: 800, y: 0 }], 'street')
  const [cross] = addRoad(city, [signal, { x: 401, y: 230 }], 'street')
  Object.assign(
    city.nodes.find((n) => n.id === first.b)!,
    { control: 'signal', cycle: 90, split: 0.6, offset: 0, priority: cross.id },
  )
  const sim = new Simulation(city, 40, 0)
  sim.request({
    source: -first.a,
    destination: -last.b,
    origin: first.a,
    target: last.b,
    start: 40,
    purpose: 'Regional',
  })
  while (sim.time < 87.2) sim.step(0)
  const driver = [...sim.cars.values()][0]
  assert.equal(driver.committed, 0)
  const next = structuredClone(city)
  const upstream = splitRoad(next, first.id, 'a', 100)
  sim.replace(next)
  assert.equal(driver.committed, 0)
  assert.equal(sim.save().busy.find(([id]) => id === first.b)?.[1][0].from, driver.path[0])
  assert.notEqual(driver.path[0], upstream.id)
  while (sim.time < 95.2) sim.step(0)
  assert.equal(driver.path[0], last.id)
  assert.ok(driver.x > 30)
})

test('a lane closure at an overpass stays on its own deck through a split and undo', () => {
  const city = emptyCity()
  addRoad(
    city,
    [
      { x: 120, y: -100 },
      { x: 120, y: 100 },
    ],
    'street',
  )
  const [deck] = addRoad(
    city,
    [
      { x: 0, y: 0 },
      { x: 500, y: 0 },
    ],
    'avenue',
    { bridge: true },
  )
  const game = new Game(city, 0)
  const crash = game.sim.block(deck.id, 1, 120, 90, 'Crash')
  game.edit((c) => splitRoad(c, deck.id, 'a', 70))
  const downstream = game.city.roads.find((r) => r.b === deck.b)!
  assert.equal(crash.edge, downstream.id)
  assert.equal(crash.x, 50)
  assert.equal(game.sim.traffic.get(downstream.id)?.block, crash)
  game.undo()
  assert.equal(crash.edge, deck.id)
  assert.equal(crash.x, 120)
})

test('a pending departure on a new section remains there when the division is undone', () => {
  const game = new Game(corridor(), 0)
  game.edit((c) => splitRoad(c, 6, 'b', 150))
  const end = game.city.roads.find((r) => r.b === 3)!
  const trip = {
    source: 8,
    destination: 9,
    origin: 2,
    target: 4,
    start: 0,
    purpose: 'Work',
    entry: { edge: end.id, x: 80 },
  }
  game.sim.request(trip)
  game.undo()
  assert.deepEqual(game.sim.pending[0].entry, { edge: 6, x: 330 })
  game.undo(true)
  assert.deepEqual(game.sim.pending[0].entry, { edge: end.id, x: 80 })
})

function sideBySide() {
  const city = corridor()
  city.roads[1].lanes = 2
  const sim = new Simulation(city, 0, 17)
  for (let i = 0; i < 2; i++)
    sim.request({ origin: 2, target: 4, source: 8, destination: 9, purpose: 'Work', start: 0 })
  sim.step(0, true)
  assert.equal(sim.cars.size, 2)
  const next = structuredClone(city)
  splitRoad(next, 6, 'a', 120, 1)
  return { sim, city, next }
}

test('narrowing a street holds drivers who cannot fit until the entry clears', () => {
  const { sim, next } = sideBySide()
  const ids = [...sim.cars.keys()].sort()
  sim.replace(next)
  assert.equal(sim.traffic.get(6)!.lanes[0].length, 1)
  assert.equal(sim.cars.size, 1)
  assert.equal(sim.displaced.length, 1)
  const restored = new Simulation(next)
  restored.restore(JSON.parse(JSON.stringify(sim.save())))
  for (let i = 0; i < 30; i++) restored.step(0, true)
  assert.deepEqual([...restored.cars.keys()].sort(), ids)
  assert.equal(restored.displaced.length, 0)
  const [front, back] = restored.traffic.get(6)!.lanes[0]
  assert.ok(front.x - back.x >= 5)
  for (let i = 0; i < 400; i++) restored.step(0, true)
  assert.equal(restored.completed, 2)
  assert.equal(restored.failed, 0)
})

test('undo after narrowing returns waiting drivers to the original lane', () => {
  const { sim, city, next } = sideBySide()
  const positions = () =>
    [...sim.cars.values()].map((c) => [c.id, c.lane, Math.round(c.x * 1e6)]).sort()
  const lanes = positions()
  sim.replace(next)
  sim.replace(city)
  assert.equal(sim.displaced.length, 0)
  assert.deepEqual(positions(), lanes)
})
