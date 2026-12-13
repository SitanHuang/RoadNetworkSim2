import assert from 'node:assert/strict'
import test from 'node:test'
import { corridorPaths } from '../src/city/road-corridors.ts'
import { approachSpeed } from '../src/core/alignment.ts'
import type { Car } from '../src/core/driving.ts'
import { Graph, green, rightOnRed, turn } from '../src/core/routes.ts'
import { Simulation } from '../src/core/simulation.ts'
import { routeEstimate } from '../src/core/travel-time.ts'
import { conflicts } from '../src/junctions/conflicts.ts'
import { RightOfWay } from '../src/junctions/priority.ts'
import { corridor } from './fixture.ts'

test('a U-turn is enabled for one approach and obeys direction and turn restrictions', () => {
  const city = corridor()
  const junction = city.nodes[1]
  const path = () => new Graph(city).route(2, 1, 0, 5)
  assert.equal(path(), undefined)
  junction.uTurns = [5]
  assert.deepEqual(path(), [-5])
  const graph = new Graph(city)
  assert.equal(graph.route(2, 3, 0, -6), undefined)
  assert.equal(graph.route(1, 2, 0, -5), undefined)
  const west = graph.edges.get(5)!
  const back = graph.edges.get(-5)!
  assert.equal(turn(west, back), 'u-turn')
  assert.ok(west.setback >= 5)
  assert.equal(approachSpeed(west, back, 0), 2.2)
  assert.deepEqual(corridorPaths(graph, new Set([5, 6])), [
    [5, 6],
    [-6, -5],
  ])
  junction.banned = [[5, 5]]
  assert.equal(path(), undefined)
  junction.banned = []
  city.roads[0].oneWay = true
  assert.equal(path(), undefined)
})

test('U-turns incur the signal delay even when right turns are permitted on red', () => {
  const city = corridor()
  const node = city.nodes[1]
  node.control = 'signal'
  node.uTurns = [5]
  const sim = new Simulation(city, 42, 9)
  const from = sim.graph.edges.get(5)!
  const to = sim.graph.edges.get(-5)!
  assert.equal(green(from, sim.time), false)
  assert.equal(rightOnRed(from, to), false)
  const cost = routeEstimate(sim.graph, [5, -5])
  assert.ok(cost.signals > 0)
  assert.ok(Math.abs(cost.turns - 8) < 1e-9)
  const driver = { lane: 0, speed: 0, standstill: 40, path: [5, -5] } as Car
  assert.equal(new RightOfWay().hold(sim, driver, from, to, 0), 'signal')
})

test('an innermost U-turn yields to the opposing stream entering the same lane', () => {
  const city = corridor()
  city.nodes[1].uTurns = [5]
  for (const road of city.roads) road.lanes = 2
  const sim = new Simulation(city, 0, 9)
  const from = sim.graph.edges.get(5)!
  const to = sim.graph.edges.get(-5)!
  const opposite = sim.graph.edges.get(-6)!
  const gate = new RightOfWay()
  const driver = { id: 1, lane: 0, speed: 0, standstill: 40, path: [5, -5] } as Car
  const other = { id: 2, lane: 0, x: opposite.length - 20, speed: 10, path: [-6, -5] } as Car
  const lane = sim.traffic.get(-6)!.lanes[0]
  lane.push(other)
  assert.equal(gate.hold(sim, driver, from, to, 0), 'yield')
  assert.equal(gate.hold(sim, other, opposite, to, 0), 'clear')
  lane.pop()
  assert.equal(gate.hold(sim, driver, from, to, 0), 'clear')
  gate.reserve(sim, from, to, 0, driver)
  assert.equal(gate.hold(sim, other, opposite, to, 0), 'conflict')
  driver.path.shift()
  driver.approach = 5
  driver.x = 1
  sim.cars.set(driver.id, driver)
  const later = { graph: sim.graph, traffic: sim.traffic, cars: sim.cars, time: 10 }
  assert.equal(gate.hold(later, other, opposite, to, 0), 'conflict')
  driver.x = 3
  assert.equal(gate.hold(later, other, opposite, to, 0), 'clear')
  assert.ok(!conflicts(from, to, 0, opposite, to, 1, 0, 1))
  assert.ok(!conflicts(from, to, 0, from, sim.graph.edges.get(6)!, 1, 0, 1))
})

test('a driveway trip reverses into the opposite lane and finishes on the other curb', () => {
  const city = corridor()
  city.nodes[1].uTurns = [5]
  city.roads[0].lanes = 2
  const sim = new Simulation(city, 0, 123)
  sim.request({
    start: 0,
    source: 8,
    destination: 9,
    origin: 2,
    target: 1,
    entry: { edge: 5, x: 200 },
    exit: { edge: -5, x: 130 },
    vehicle: 'car',
    purpose: 'Work',
  })
  sim.step(0, true)
  const driver = sim.cars.get(1)!
  assert.deepEqual(driver.path, [5, -5])
  assert.equal(driver.lane, 0)
  let samples = 0
  for (let i = 0; i < 250 && sim.cars.size; i++) {
    sim.step(0, true)
    if (driver.path[0] === -5 && driver.x < 2.75) {
      if (!samples) {
        const restored = new Simulation(city, 0, 123)
        restored.restore(structuredClone(sim.save()))
        assert.ok(restored.save().busy.some(([id]) => id === 2))
        restored.replace(structuredClone(city))
        assert.ok(restored.save().busy.some(([id]) => id === 2))
      }
      assert.equal(driver.lane, 0)
      assert.ok(driver.speed < 3.5)
      samples++
    }
  }
  assert.ok(samples > 1)
  assert.equal(sim.completed, 1)
  assert.ok(Math.abs(driver.distance - 330) < 1e-9)
})
