import test from 'node:test'
import assert from 'node:assert/strict'
import { emptyCity } from '../src/core/model.ts'
import { addRoad } from '../src/core/network.ts'
import { Simulation } from '../src/core/simulation.ts'

function crossing(lanes = 2, vehicle: 'car' | 'truck' = 'car') {
  const c = emptyCity()
  addRoad(
    c,
    [
      { x: 0, y: 0 },
      { x: 0, y: 300 },
    ],
    'avenue',
  )
  addRoad(
    c,
    [
      { x: -150, y: 150 },
      { x: 150, y: 150 },
    ],
    'avenue',
    { lanes },
  )
  const n = c.nodes.find((n) => n.x === 0 && n.y === 150)!
  Object.assign(n, {
    control: 'signal',
    priority: c.roads[0].id,
    offset: 100,
    cycle: 200,
    split: 0.5,
  })
  const sim = new Simulation(c, 0, 42)
  sim.request({
    vehicle,
    origin: 1,
    target: 2,
    source: -1,
    destination: -2,
    start: 0,
    purpose: 'Work',
  })
  for (let i = 0; i < 165; i++) sim.step(0)
  const car = sim.cars.get(1)!
  const edge = sim.graph.edges.get(car.path[0])!
  return { car, edge, sim, n }
}

test('the entire car waits behind the near kerb on a red light', () => {
  const { car, edge } = crossing()
  assert.ok(car.x + 2.5 < edge.length - 7.6)
  assert.ok(Math.abs(edge.length - edge.setback - car.x) < 0.5)
  assert.ok(car.speed < 0.01)
  assert.ok(crossing(3).car.x < car.x - 3)
  assert.ok(crossing(2, 'truck').car.x < car.x - 3)
})

test('a driver already committed across the line clears it after green ends', () => {
  const { sim, n, car, edge } = crossing()
  n.offset = 0
  for (let j = 0; j < 30 && car.x < edge.length - edge.setback + 3; j++) sim.step(0)
  assert.ok(car.x >= edge.length - edge.setback + 3 && car.x < edge.length)
  n.offset = 50
  for (let j = 0; j < 30; j++) sim.step(0)
  assert.notEqual(car.path[0], edge.id)
})

test('the exit must have space for the vehicle before entering on green', () => {
  const { car, edge, sim, n } = crossing()
  n.offset = 0
  const exit = car.path[1]
  sim.block(exit, 0, 11, 200, 'Works')
  sim.traffic.get(exit)!.lanes = [[]]
  for (let j = 0; j < 40; j++) sim.step(0)
  assert.ok(car.x < edge.length - 10 && car.path[0] === edge.id)
})

test('the wait reason distinguishes a red phase from a full receiving lane', () => {
  const { sim, n, car } = crossing(1)
  assert.equal(car.hold, 'signal')
  n.offset = 0
  const exit = sim.traffic.get(car.path[1])!
  for (let i = 0; i < exit.lanes.length; i++)
    exit.lanes[i].push({ ...car, id: 40 + i, x: 6, lane: i, path: [exit.edge.id], speed: 0 })
  sim.step(0)
  assert.equal(car.hold, 'storage')
  assert.equal(car.blockedBy, 40 + car.lane)
  for (const lane of exit.lanes) lane.length = 0
  sim.step(0)
  assert.equal(car.hold, 'clear')
  assert.equal(car.blockedBy, undefined)
})

test('a stopped vehicle far down the receiving road does not imply a full exit at green', () => {
  const { sim, n, car } = crossing(1)
  n.offset = 0
  const exit = sim.traffic.get(car.path[1])!
  exit.lanes[car.lane].push({ ...car, id: 23, x: 120, speed: 0, path: [exit.edge.id] })
  sim.step(0)
  assert.ok(car.speed > 0)
  assert.equal(car.hold, 'clear')
  assert.equal(car.blockedBy, undefined)
})
