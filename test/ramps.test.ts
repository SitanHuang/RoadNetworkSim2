import test from 'node:test'
import assert from 'node:assert/strict'
import { linton } from '../src/city/linton.ts'
import { Graph } from '../src/core/routes.ts'
import { Simulation } from '../src/core/simulation.ts'
import { corridor } from './fixture.ts'
import { mergeLane } from '../src/core/ramps.ts'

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
