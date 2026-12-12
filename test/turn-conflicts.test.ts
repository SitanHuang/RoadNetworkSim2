import test from 'node:test'
import assert from 'node:assert/strict'
import { linton } from '../src/city/linton.ts'
import { Simulation } from '../src/core/simulation.ts'
import type { Edge } from '../src/core/routes.ts'
import { changeLane } from '../src/core/driving.ts'

function dock(control: 'priority' | 'free' = 'priority') {
  const city = linton()
  const node = city.nodes.find((n) => n.id === 204)!
  node.control = control
  node.banned = [[206, 205]]
  const sim = new Simulation(city, 0, 32)
  const [a, b, c] = [-205, 213, 206].map((id) => sim.graph.edges.get(id)!)
  assert.equal(c.road.name, 'Dock Road')
  const approach = (from: Edge, to: Edge) => {
    sim.request({
      origin: from.from.id,
      target: to.from.id,
      source: -from.from.id,
      destination: -to.from.id,
      vehicle: 'car',
      purpose: 'Through',
      start: 0,
    })
  }
  const start = () => {
    sim.step(0)
    for (const car of sim.cars.values()) {
      const edge = sim.graph.edges.get(car.path[0])!
      car.x = edge.length - edge.setback - 0.1
      car.speed = 5
    }
    sim.step(0)
  }
  return { a, b, c, sim, approach, start }
}

test('a right turn from Dock Road and the opposite Parkway carriageway can proceed together', () => {
  const { a, b, c, sim, approach, start } = dock()
  approach(c, b)
  approach(b, a)
  start()
  for (const car of sim.cars.values()) assert.notEqual(car.committed, undefined)
})

test('a right turn into Dock Road leaves the opposite Parkway carriageway clear', () => {
  const { a, b, c, sim, approach, start } = dock()
  approach(a, c)
  approach(b, a)
  start()
  for (const car of sim.cars.values()) assert.notEqual(car.committed, undefined)
})

test('the left turn across oncoming through traffic waits for a gap', () => {
  const { a, b, c, sim, approach, start } = dock()
  approach(b, c)
  approach(a, b)
  start()
  assert.equal(sim.cars.get(1)!.committed, undefined)
  assert.notEqual(sim.cars.get(2)!.committed, undefined)
})

test('a right turn yields to the stream that occupies the receiving lane', () => {
  const { a, b, c, sim, approach, start } = dock()
  approach(a, b)
  approach(c, b)
  sim.step(0)
  const car = sim.cars.get(1)!,
    t = sim.traffic.get(a.id)!
  t.lanes[car.lane].pop()
  car.lane = 2
  t.lanes[2].push(car)
  start()
  assert.equal(sim.cars.get(2)!.committed, undefined)
  assert.equal(car.committed, 2)
})

test('a through vehicle keeps moving on an uncontrolled junction with a moving leader', () => {
  const { a, b, sim, approach } = dock('free')
  approach(b, a)
  approach(b, a)
  sim.step(0)
  const [leader, follower] = sim.cars.values()
  const t = sim.traffic.get(b.id)!
  t.lanes[follower.lane].pop()
  follower.lane = leader.lane
  t.lanes[leader.lane].push(follower)
  Object.assign(leader, { x: b.length - 1, speed: 20, committed: leader.lane })
  Object.assign(follower, { x: b.length - 44, speed: 20 })
  sim.step(0)
  assert.ok(follower.speed > 19)
})

test('a left-turning driver moves toward the median before reaching the junction', () => {
  const { b, c, sim, approach } = dock()
  approach(b, c)
  sim.step(0)
  const car = sim.cars.get(1)!,
    t = sim.traffic.get(b.id)!
  t.lanes[car.lane].pop()
  t.lanes[2].push(car)
  Object.assign(car, { x: b.length - 250, lane: 2, speed: 15 })
  changeLane(t, car, 0, 50, sim.graph.edges.get(-c.id))
  assert.equal(car.lane, 1)
  changeLane(t, car, 0, 56, sim.graph.edges.get(-c.id))
  assert.equal(car.lane, 0)
})

import { conflicts } from '../src/junctions/conflicts.ts'

test('parallel movements must preserve lateral order across a merge or split', () => {
  const { a, b, c, sim } = dock()
  const west = sim.graph.edges.get(-b.id)!
  const north = sim.graph.edges.get(-c.id)!
  assert.equal(conflicts(a, west, 0, c, west, 2, 0, 1), false)
  assert.equal(conflicts(a, west, 2, c, west, 0, 2, 1), true)
  assert.equal(conflicts(a, west, 0, a, north, 1, 0, 2), false)
  assert.equal(conflicts(a, west, 2, a, north, 1, 2, 0), true)
})

test('simultaneous merges cannot occupy one exit lane even without a controller', () => {
  const { a, b, c, sim, approach } = dock('free')
  approach(a, b)
  approach(c, b)
  sim.step(0)
  const car = sim.cars.get(1)!,
    t = sim.traffic.get(a.id)!
  t.lanes[car.lane].pop()
  car.lane = 2
  t.lanes[2].push(car)
  for (const driver of sim.cars.values()) {
    const edge = sim.graph.edges.get(driver.path[0])!
    Object.assign(driver, { x: edge.length - edge.setback - 0.1, speed: 5 })
  }
  sim.step(0)
  assert.equal([...sim.cars.values()].filter((car) => car.committed !== undefined).length, 1)
})
