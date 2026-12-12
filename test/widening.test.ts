import { size } from '../src/core/vehicles.ts'
import { addRoad } from '../src/core/network.ts'
import assert from 'node:assert/strict'
import test from 'node:test'
import { corridor } from './fixture.ts'
import type { Car } from '../src/core/driving.ts'
import { Simulation } from '../src/core/simulation.ts'
import { exitLane } from '../src/junctions/lanes.ts'
import { RightOfWay } from '../src/junctions/priority.ts'

function street(incoming = 1, receiving = 2) {
  const city = corridor()
  city.roads[0].lanes = incoming
  city.roads[1].lanes = receiving
  city.nodes[2].x = 446
  const sim = new Simulation(city, 0, 1)
  const edge = sim.graph.edges.get(5)!
  const next = sim.traffic.get(6)!
  const choose = (lane = 0, changes: Partial<Car> = {}) =>
    exitLane({ lane, path: [5, 6, 7], ...changes } as Car, edge, next, sim.graph)
  return { choose, next, city }
}
const stopped = (x: number) => ({ speed: 0, x, vehicle: 'car' }) as Car

test('a short widening offers another lane when the continuing lane has a queue', () => {
  const { choose, next } = street()
  assert.equal(choose(), 0)
  next.lanes[0].push(stopped(25))
  assert.equal(choose(), 1)
  assert.equal(choose(0, { committed: 0 }), 0)
  next.lanes[1].push(stopped(25))
  assert.equal(choose(), 0)
  next.lanes[1][0].x = 14
  assert.equal(choose(), 0)
  next.lanes[0][0].speed = 11
  next.lanes[1].length = 0
  assert.equal(choose(), 0)
})

test('only the outside stream can fan out when a third lane begins', () => {
  const { choose, next } = street(2, 3)
  next.lanes[0].push(stopped(15))
  next.lanes[1].push(stopped(16))
  assert.equal(choose(0), 0)
  assert.equal(choose(1), 2)
})

test('a driver enters the lane needed for a turn directly after a short widening', () => {
  const { city } = street()
  for (const [y, expected] of [
    [140, 1],
    [-140, 0],
  ]) {
    city.nodes[3].x = 446
    city.nodes[3].y = y
    const sim = new Simulation(city, 0, 4)
    const next = sim.traffic.get(6)!
    next.lanes[expected].push(stopped(20))
    assert.equal(
      exitLane({ lane: 0, path: [5, 6, 7] } as Car, sim.graph.edges.get(5)!, next, sim.graph),
      expected,
    )
  }
})

test('at a queued lane drop the next gap goes to the other waiting stream', () => {
  const { city } = street()
  const sim = new Simulation(city, 0, 42)
  const link = sim.traffic.get(6)!
  const exit = sim.traffic.get(7)!
  const gate = new RightOfWay()
  const line = link.edge.length - link.edge.setback
  const left = { ...stopped(line), lane: 0, path: [6, 7] }
  const right = { ...stopped(line), lane: 1, path: [6, 7] }
  link.lanes = [[left], [right]]
  const previous = { ...stopped(20), approach: 6, approachLane: 0 }
  exit.lanes[0].push(previous)
  const hold = (car: Car) => gate.hold(sim, car, link.edge, exit.edge, 0)
  assert.equal(hold(left), 'yield')
  assert.equal(hold(right), 'clear')
  previous.approachLane = 1
  assert.equal(hold(right), 'yield')
  assert.equal(hold(left), 'clear')
  left.x -= 16
  assert.equal(hold(right), 'clear')
  left.x = line
  left.path = [6]
  assert.equal(hold(right), 'clear')
})

test('a remote lane obstruction cannot cancel the other driver’s commitment', () => {
  const { city } = street()
  const sim = new Simulation(city, 0, 42)
  const link = sim.traffic.get(6)!
  const exit = sim.traffic.get(7)!
  const gate = new RightOfWay()
  const line = link.edge.length - link.edge.setback
  const left = { ...stopped(line), lane: 0, path: [6, 7] }
  const right = { ...stopped(line + 2), lane: 1, path: [6, 7], committed: 0 }
  link.lanes = [[left], [right]]
  sim.block(7, 0, 200, 90, 'Works')
  assert.equal(gate.hold(sim, left, link.edge, exit.edge, 0), 'yield')
})

test('a queue on a short approach uses both lanes and neither stream waits through two cycles', () => {
  const { city } = street()
  city.nodes[3].x = 800
  city.nodes[1].x = 350
  city.nodes[2].x = 396
  const [cross] = addRoad(
    city,
    [
      { x: 396, y: 0 },
      { x: 396, y: 230 },
    ],
    'street',
  )
  Object.assign(city.nodes[2], {
    control: 'signal',
    cycle: 90,
    split: 0.6,
    offset: 0,
    priority: cross.id,
  })
  city.regional = { pairs: [1, 4], hourly: 660 }
  const sim = new Simulation(city, 28800, 45)
  const seen = [new Set<number>(), new Set<number>()]
  const middle = sim.traffic.get(6)!
  const exit = sim.traffic.get(7)!.lanes[0]
  for (let i = 0; i < 1800; i++) {
    sim.step(1)
    for (const lane of middle.lanes) if (lane.length) assert.ok(lane[0].standstill < 90)
    for (const [n, car] of exit.entries()) {
      seen[car.approachLane!].add(car.id)
      if (n > 0) assert.ok(exit[n - 1].x - size(exit[n - 1].vehicle) >= car.x)
    }
  }
  assert.ok(seen.every((s) => s.size >= 10))
})
