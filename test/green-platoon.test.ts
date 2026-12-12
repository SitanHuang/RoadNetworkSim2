import assert from 'node:assert/strict'
import test from 'node:test'
import { corridor } from './fixture.ts'
import { emptyCity } from '../src/core/model.ts'
import { addRoad } from '../src/core/network.ts'
import { Simulation } from '../src/core/simulation.ts'

function crossing(lanes: number, count: number, skew = false) {
  const city = emptyCity()
  const [approach] = addRoad(
    city,
    [
      { x: -500, y: 0 },
      { x: 0, y: 0 },
    ],
    'street',
  )
  const [exit] = addRoad(
    city,
    [
      { x: 0, y: 0 },
      { x: 500, y: 0 },
    ],
    'street',
  )
  addRoad(
    city,
    [skew ? { x: -200, y: -70 } : { x: 0, y: -200 }, skew ? { x: 200, y: 70 } : { x: 0, y: 200 }],
    'avenue',
    { lanes },
  )
  const signal = city.nodes.find((n) => n.id === approach.b)!
  Object.assign(signal, { cycle: 144, split: 1 / 3, offset: 48, priority: approach.id })
  const sim = new Simulation(city, 0, 123)
  for (let i = 0; i < count; i++)
    sim.request({
      origin: approach.a,
      target: exit.b,
      source: 1,
      destination: 2,
      start: 0,
      purpose: 'Work',
      vehicle: 'car',
      entry: { edge: approach.id, x: 470 - 10 * i },
    })
  while (sim.time < 96) sim.step(0)
  assert.equal(sim.cars.size, count)
  return { sim, approach: sim.traffic.get(approach.id)!, exit: sim.traffic.get(exit.id)! }
}

test('a queue discharges on green without stopping each driver behind a moving car in the exit', () => {
  for (const lanes of [1, 2, 3]) {
    const { sim, exit } = crossing(lanes, 30)
    const times: number[] = []
    while (sim.time < 141) {
      sim.step(0)
      if (times.length < exit.lanes[0].length) times.push(sim.time)
    }
    assert.ok(times.length >= 12)
    // Measure discharge headways from the fourth departure to exclude startup.
    const headway = (times.at(-1)! - times[3]) / (times.length - 4)
    assert.ok(headway < 3.5, `Mean headway was ${headway} s on a crossing ${2 * lanes} lanes wide.`)
  }
})

test('a moving tail backed by a stopped queue cannot offer space in the exit', () => {
  const { sim, approach, exit } = crossing(2, 1)
  const driver = approach.lanes[0][0]
  const leader = {
    ...driver,
    id: 2,
    path: [exit.edge.id],
    x: 5,
    speed: 6,
    approach: approach.edge.id,
    approachLane: 0,
  }
  exit.lanes[0].push({ ...leader, id: 3, x: 17, speed: 0 }, leader)
  sim.step(0)
  assert.equal(driver.hold, 'storage')
  assert.equal(driver.committed, undefined)
})

function convoy(skew = false) {
  const { sim, approach, exit } = crossing(skew ? 6 : 5, 2, skew)
  const [leader, follower] = approach.lanes[0]
  const line = approach.edge.length - approach.edge.setback
  Object.assign(leader, { x: line + 14, speed: 6, committed: 0 })
  Object.assign(follower, { x: line - 0.4, speed: 5 })
  return { sim, approach, exit, leader, follower, line }
}

test('a green permits two cars in the near half of a wide crossing', () => {
  const { sim, leader, follower, line, approach } = convoy()
  sim.step(0)
  assert.ok(leader.x < approach.edge.length)
  assert.equal(follower.committed, 0)
  assert.ok(follower.x > line)
  assert.ok(follower.speed > 4)
  const state = structuredClone(sim.save())
  sim.restore(state)
  const edge = sim.graph.edges.get(approach.edge.id)!
  edge.to.offset = 0
  for (let i = 0; i < 25; i++) sim.step(0)
  for (const car of sim.cars.values()) assert.notEqual(car.path[0], edge.id)
})

test('a second driver needs receiving space beyond the first driver and the standstill gap', () => {
  const { sim, leader, follower, exit, line } = convoy()
  exit.lanes[0].push({
    ...leader,
    id: 3,
    speed: 0,
    path: [exit.edge.id],
    x: 32,
    committed: undefined,
  })
  sim.step(0)
  assert.equal(follower.committed, undefined)
  assert.ok(follower.x <= line)
})

test('a stopped leader or an ended green holds the next car at the line', () => {
  for (const stopped of [true, false]) {
    const { sim, leader, approach, follower, line } = convoy()
    if (stopped) leader.speed = 0
    else approach.edge.to.offset = 0
    sim.step(0)
    assert.equal(follower.committed, undefined)
    assert.ok(follower.x <= line)
  }
})

test('a short receiving section cannot be promised to two vehicles even while it is empty', () => {
  const { sim, exit, follower, line } = convoy()
  exit.edge.length = 16
  sim.step(0)
  assert.equal(follower.committed, undefined)
  assert.ok(follower.x <= line)
})

test('a truck already in the junction uses more exit space than a car', () => {
  for (const vehicle of ['truck', 'car'] as const) {
    const { sim, exit, leader, follower } = convoy()
    leader.vehicle = vehicle
    exit.lanes[0].push({
      ...leader,
      id: 3,
      speed: 0,
      vehicle: 'car',
      path: [exit.edge.id],
      x: 39,
      committed: undefined,
    })
    sim.step(0)
    assert.equal(follower.committed, vehicle === 'truck' ? undefined : 0)
  }
})

test('a short bumper gap cannot hide a red light or an occupied exit from a follower', () => {
  for (const red of [true, false]) {
    const { sim, leader, follower, approach, exit, line } = convoy()
    Object.assign(leader, { x: line + 6.9, speed: 10 })
    Object.assign(follower, { x: line - 0.2, speed: 4 })
    if (red) approach.edge.to.offset = 0
    else
      exit.lanes[0].push({
        ...leader,
        id: 3,
        speed: 0,
        path: [exit.edge.id],
        x: 16,
        committed: undefined,
      })
    const distance = follower.distance
    for (let tick = 0; tick < 4; tick++) {
      sim.step(0)
      assert.ok(follower.x <= line)
      assert.equal(follower.committed, undefined)
      assert.ok(follower.distance - distance <= 0.20001)
    }
  }
})

test('a late crossing at a skew junction holds conflicting traffic until the last driver passes', () => {
  const { sim, approach, follower } = convoy(true)
  const signal = approach.edge.to
  signal.offset = 92
  const [incoming, opposite] = sim.graph.incoming
    .get(signal.id)!
    .filter((e) => e.road.kind === 'avenue')
  const car = {
    ...follower,
    id: 3,
    path: [incoming.id, -opposite.id],
    speed: 0,
    x: incoming.length - incoming.setback,
  }
  sim.cars.set(car.id, car)
  sim.traffic.get(incoming.id)!.lanes[0].push(car)
  sim.step(0)
  assert.equal(follower.committed, 0)
  while (sim.time < 100) sim.step(0)
  sim.restore(structuredClone(sim.save()))
  const last = sim.cars.get(follower.id)!
  const waiting = sim.cars.get(car.id)!
  assert.equal(last.committed, 0)
  while (last.path[0] === approach.edge.id && sim.time < 120) {
    sim.step(0)
    if (last.path[0] === approach.edge.id) assert.equal(waiting.committed, undefined)
  }
  assert.equal(last.path.length, 1)
  while (sim.time < 130) sim.step(0)
  assert.equal(waiting.path[0], -opposite.id)
})

function shortApproach(control: 'signal' | 'free', offset: number, speed: number) {
  const city = corridor()
  city.nodes[2].x = 406
  for (const road of city.roads) Object.assign(road, { kind: 'avenue', speed: 60 })
  Object.assign(city.nodes[2], { control, priority: 6, offset })
  const sim = new Simulation(city, 0, 520)
  sim.request({
    origin: 1,
    target: 4,
    source: 1,
    destination: 2,
    start: 0,
    purpose: 'Work',
    vehicle: 'car',
  })
  sim.step(0)
  const [car] = sim.cars.values()
  Object.assign(car, { x: 399.9, speed })
  return { sim, car }
}

test('a driver entering a six-metre section must stop before its red light', () => {
  for (const speed of [13, 16]) {
    const { sim, car } = shortApproach('signal', 50, speed)
    const next = sim.graph.edges.get(6)!
    assert.equal(next.length, 6)
    for (let tick = 0; tick < 12; tick++) {
      sim.step(0)
      assert.equal(car.path[0], 6)
      assert.ok(car.x <= next.length - next.setback, 'Passed the stop line at ' + car.x)
    }
    while (sim.time < 44) sim.step(0)
    assert.equal(car.path[0], 7)
  }
})

test('a six-metre section with a clear exit does not stop through traffic', () => {
  for (const control of ['free', 'signal'] as const) {
    const { sim, car } = shortApproach(control, 0, 16)
    sim.step(0)
    assert.ok(car.speed > 15)
    sim.step(0)
    assert.equal(car.path[0], 7)
    assert.ok(car.speed > 15)
  }
})
