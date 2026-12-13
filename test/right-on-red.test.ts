import assert from 'node:assert/strict'
import test from 'node:test'
import { stopLineDistance, type Car } from '../src/core/driving.ts'
import { addRoad } from '../src/core/network.ts'
import { Graph, green } from '../src/core/routes.ts'
import { Simulation } from '../src/core/simulation.ts'
import { routeEstimate } from '../src/core/travel-time.ts'
import { RightOfWay, type TrafficState } from '../src/junctions/priority.ts'
import { corridor } from './fixture.ts'

function intersection() {
  const city = corridor()
  const [north, south] = addRoad(
    city,
    [
      { x: 400, y: -200 },
      { x: 400, y: 200 },
    ],
    'street',
  )
  const node = city.nodes[1]
  node.control = 'signal'
  node.priority = 5
  node.noRightOnRed = [6]
  return { city, node, north, south }
}

function scene() {
  const { city, north, south } = intersection()
  const sim = new Simulation(city, 42, 5)
  const junction = new RightOfWay()
  const edge = sim.graph.edges.get(5)!
  const exit = sim.graph.edges.get(south.id)!
  const cross = sim.graph.edges.get(north.id)!
  const car = { lane: 0, speed: 0, standstill: 2, path: [5, south.id], vehicle: 'car' } as Car
  car.x = edge.length - stopLineDistance(edge, car)
  const state: TrafficState = {
    graph: sim.graph,
    cars: sim.cars,
    traffic: sim.traffic,
    time: sim.time,
  }
  return { sim, state, junction, edge, exit, cross, car }
}

test('right turns are permitted on red after a stop unless prohibited on that approach', () => {
  const { state, junction, edge, exit, cross, car } = scene()
  assert.equal(green(edge, state.time), false)
  const hold = (changes: Partial<Car>) =>
    junction.hold(state, { ...car, ...changes }, edge, exit, 0)
  assert.equal(hold({ x: car.x - 10 }), 'stop')
  assert.equal(hold({ speed: 0.2 }), 'stop')
  assert.equal(hold({ standstill: 0.8 }), 'stop')
  assert.equal(hold({}), 'clear')
  for (const id of [6, -cross.id])
    assert.equal(junction.hold(state, car, edge, state.graph.edges.get(id)!, 0), 'signal')
  const opposite = state.graph.edges.get(-6)!
  assert.equal(junction.hold(state, car, opposite, state.graph.edges.get(-cross.id)!, 0), 'signal')
  assert.equal(junction.hold({ ...state, time: 39 }, car, edge, exit, 0), 'signal')
  edge.phase = { main: false, since: 40 }
  assert.equal(hold({}), 'clear')
  edge.phase.clearing = 42
  assert.equal(hold({}), 'signal')
})

test('a red turn yields to green traffic even after a long wait and respects reservations', () => {
  const { state, junction, edge, exit, cross, car } = scene()
  car.standstill = 45
  const other = { ...car, id: 2, x: cross.length - 22, speed: 8, path: [cross.id, exit.id] }
  const lane = state.traffic.get(cross.id)!.lanes[0]
  lane.push(other)
  const hold = () => junction.hold(state, car, edge, exit, 0)
  assert.equal(hold(), 'yield')
  other.x = cross.length - cross.setback
  other.speed = 0
  assert.equal(hold(), 'yield')
  lane.length = 0
  state.pedestrianConflict = (from, to) => from === edge && to === exit
  assert.equal(hold(), 'yield')
  state.pedestrianConflict = () => false
  assert.equal(hold(), 'clear')
  junction.reserve(state, cross, exit, 0, other)
  assert.equal(hold(), 'conflict')
})

test('turn bans and lane restrictions still apply on red', () => {
  const { city, node, south } = intersection()
  node.banned = [[5, south.id]]
  assert.equal(new Graph(city).route(1, south.b), undefined)
  node.banned = []
  node.connectors = { 5: { [south.id]: [0] } }
  assert.equal(new Graph(city).route(1, south.b), undefined)
  city.roads[0].lanes = 2
  node.connectors[5][south.id] = [0, 1]
  const graph = new Graph(city)
  assert.equal(graph.route(2, south.b, 0, 5, 0, 'car', 0, 0), undefined)
  assert.deepEqual(graph.route(2, south.b, 0, 5, 0, 'car', 0, 1), [south.id])
})

test('a moving driver stops before crossing during red and waits for receiving space', () => {
  const { sim, edge, exit } = scene()
  sim.request({
    origin: 1,
    target: exit.to.id,
    source: -1,
    destination: -exit.to.id,
    start: sim.time,
    vehicle: 'car',
    purpose: 'Through',
  })
  sim.step(0, true)
  const car = sim.cars.get(1)!
  const line = edge.length - stopLineDistance(edge, car)
  Object.assign(car, { x: line - 18, speed: 7 })
  sim.block(exit.id, 0, 1, 15, 'Roadworks')
  while (sim.time < 56) {
    sim.step(0, true)
    assert.ok(car.x <= line)
    assert.equal(car.committed, undefined)
  }
  assert.equal(car.speed, 0)
  assert.equal(car.hold, 'storage')
  while (sim.time < 72 && car.path[0] === edge.id) sim.step(0, true)
  assert.equal(green(edge, sim.time), false)
  assert.equal(car.path[0], exit.id)
})

test('a clear exit still requires a full stop for one second at the line', () => {
  for (const vehicle of ['car', 'truck'] as const) {
    const { sim, edge, exit } = scene()
    sim.request({
      origin: 1,
      target: exit.to.id,
      source: -1,
      destination: -exit.to.id,
      start: sim.time,
      vehicle,
      purpose: 'Through',
    })
    sim.step(0, true)
    const car = sim.cars.get(1)!
    const line = edge.length - stopLineDistance(edge, car)
    Object.assign(car, { x: line - 20, speed: 7 })
    let stopped: number | undefined
    while (sim.time < 68 && car.committed === undefined) {
      sim.step(0, true)
      if (car.speed === 0 && Math.abs(car.x - line) <= 0.05) stopped ??= sim.time
    }
    assert.ok(stopped !== undefined)
    assert.ok(sim.time - stopped >= 1)
    assert.equal(car.committed, 0)
    assert.equal(green(edge, sim.time), false)
  }
})

test('route choice and the delay breakdown use a stop allowance only on permitted right turns', () => {
  const { city, node, north, south } = intersection()
  const [bypass] = addRoad(
    city,
    [
      { x: 0, y: 0 },
      { x: 400, y: 200 },
    ],
    'street',
    { speed: 27, oneWay: true },
  )
  const graph = new Graph(city)
  const west = graph.edges.get(5)!
  assert.deepEqual(graph.route(1, south.b), [5, south.id])
  west.delay = west.controlWait + 13
  graph.refresh()
  assert.deepEqual(graph.route(1, south.b), [bypass.id])
  const cost = routeEstimate(graph, [5, south.id])
  assert.equal(cost.turns, 2)
  assert.equal(cost.stops, (5 * 43) / 80)
  assert.equal(cost.signals, 0)
  assert.ok(Math.abs(cost.congestion - 13) < 1e-9)
  for (const id of [6, -north.id]) {
    const through = routeEstimate(graph, [5, id])
    assert.equal(through.signals, west.controlWait)
    assert.equal(through.stops, 0)
  }
  node.noRightOnRed = [5, 6]
  assert.deepEqual(new Graph(city).route(1, south.b), [bypass.id])
})
