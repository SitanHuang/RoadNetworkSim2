import test from 'node:test'
import assert from 'node:assert/strict'
import { linton } from '../src/city/linton.ts'
import { Graph } from '../src/core/routes.ts'
import { Simulation } from '../src/core/simulation.ts'
import { corridor } from './fixture.ts'
import { mergeLane } from '../src/core/ramps.ts'
import { conflicts } from '../src/junctions/conflicts.ts'
import { RightOfWay } from '../src/junctions/priority.ts'
import type { Car } from '../src/core/driving.ts'

test('Linton has two off ramps and two on ramps with forward movements only', () => {
  const g = new Graph(linton())
  const ramps = [...g.edges.values()].filter((e) => e.road.kind === 'ramp')
  const pairs = [...g.edges.values()]
    .flatMap((e) => e.next.map((next) => [e, next]))
    .filter(([e, next]) => mergeLane(e, next) !== undefined)
  assert.equal(ramps.length, 4)
  assert.equal(pairs.length, 4)
  assert.equal(pairs.filter(([e]) => e.road.kind === 'ramp').length, 2)
  for (const [a, b] of pairs) {
    assert.ok(Math.cos(a.end - b.start) > 0)
    assert.equal(mergeLane(a, b), 2)
  }
})

test('a through driver keeps the same lane across a mainline split', () => {
  const c = corridor()
  for (const road of c.roads) Object.assign(road, { kind: 'highway', lanes: 3 })
  const sim = new Simulation(c, 0, 42)
  sim.request({ origin: 1, target: 4, source: -1, destination: -4, start: 0, purpose: 'Through' })
  sim.step(0)
  const car = sim.cars.get(1)!,
    t = sim.traffic.get(5)!
  t.lanes[car.lane].pop()
  t.lanes[2].push(car)
  Object.assign(car, { x: 399, lane: 2, speed: 10 })
  sim.step(0)
  assert.equal(car.lane, 2)
  assert.equal(car.approach, 5)
  assert.equal(car.approachLane, 2)
})

test('a local trip can use just one driveway when its other end is a gateway', () => {
  const c = corridor(),
    sim = new Simulation(c, 0, 1)
  sim.request({
    origin: 1,
    target: 4,
    source: 8,
    destination: -4,
    entry: { edge: 5, x: 130 },
    start: 0,
    purpose: 'Outbound',
  })
  sim.request({
    origin: 4,
    target: 1,
    source: -4,
    destination: 8,
    exit: { edge: -5, x: 90 },
    start: 0,
    purpose: 'Inbound',
  })
  sim.step(0)
  assert.ok(sim.cars.get(1)!.x >= 130)
  assert.equal(sim.cars.get(2)!.exit?.x, 90)
})

function flyover(atGrade = false, bridge = true, diverge = false) {
  const city = corridor()
  city.roads.length = 2
  for (const road of city.roads) Object.assign(road, { kind: 'highway', bridge: true, lanes: 3 })
  const junction = city.nodes[1]
  const ramp = city.nodes[3]
  ramp.x = 275
  ramp.y = -75
  city.roads.push({
    ...city.roads[0],
    id: 7,
    kind: 'ramp',
    bridge,
    a: 4,
    b: 2,
    lanes: 1,
    oneWay: true,
    points: [ramp, junction],
  })
  if (diverge) {
    ramp.x = 525
    Object.assign(city.roads[2], { a: 2, b: 4, points: [junction, ramp] })
  }
  if (atGrade)
    city.roads.push({
      ...city.roads[1],
      id: 10,
      kind: 'street',
      lanes: 1,
      bridge: false,
      points: [junction, city.nodes[2]],
    })
  return new Simulation(city, 0, 42)
}

test('a ramp crossing above the opposing carriageway merges only into the receiving lane', () => {
  const sim = flyover()
  const [on, up, down, opposing, away] = [7, 5, 6, -6, -5].map((id) => sim.graph.edges.get(id)!)
  const rampLane = mergeLane(on, down)!
  assert.equal(rampLane, 2)
  for (let lane = 0; lane < 3; lane++) {
    assert.equal(conflicts(on, down, rampLane, up, down, lane, 0, lane), lane === rampLane)
    assert.equal(conflicts(up, down, lane, on, down, rampLane, lane, 0), lane === rampLane)
    assert.equal(conflicts(on, down, rampLane, opposing, away, lane, 0, lane), false)
    assert.equal(conflicts(opposing, away, lane, on, down, rampLane, lane, 0), false)
  }
  const junction = new RightOfWay()
  const car = { lane: 0, speed: 12, standstill: 0 } as Car
  junction.reserve(sim, opposing, away, 0, car)
  junction.reserve(sim, up, down, 0, car)
  assert.equal(junction.hold(sim, car, on, down, rampLane), 'clear')
  junction.reserve(sim, up, down, 2, { ...car, lane: 2 })
  assert.equal(junction.hold(sim, car, on, down, rampLane), 'conflict')
})

test('a ramp meeting a surface street still uses the crossing test', () => {
  for (const sim of [flyover(true), flyover(false, false)]) {
    const [on, down, opposing, away] = [7, 6, -6, -5].map((id) => sim.graph.edges.get(id)!)
    assert.equal(conflicts(on, down, 2, opposing, away, 0, 0, 0), true)
  }
})

test('a driver already in the exit lane leaves the opposing mainline clear', () => {
  const sim = flyover(false, true, true)
  const [off, up, down, opposing, away] = [7, 5, 6, -6, -5].map((id) => sim.graph.edges.get(id)!)
  assert.equal(conflicts(up, off, 0, opposing, away, 1, 2, 1), false)
  assert.equal(conflicts(up, off, 0, up, down, 1, 2, 1), false)
  assert.equal(conflicts(up, off, 0, up, down, 2, 2, 2), true)
})
