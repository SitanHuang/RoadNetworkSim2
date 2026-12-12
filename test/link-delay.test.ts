import { observeExit, measureTraffic } from '../src/core/link-delay.ts'
import { advance } from '../src/core/driving.ts'
import assert from 'node:assert/strict'
import test from 'node:test'
import { Simulation, dt } from '../src/core/simulation.ts'
import { corridor } from './fixture.ts'

function stoppedApproach(distance: number) {
  const city = corridor()
  city.nodes[0].x = 400 - distance
  Object.assign(city.nodes[1], { control: 'signal', cycle: 160, split: 0.25, offset: 40 })
  const sim = new Simulation(city, 0, 42)
  sim.request({ source: 8, destination: 9, origin: 1, target: 4, start: 0, purpose: 'Work' })
  sim.step(0)
  Object.assign([...sim.cars.values()][0], { x: distance - 4, speed: 0 })
  return sim
}

function until(sim: Simulation, time: number) {
  while (sim.tick < time / dt) sim.step(0)
}

test('a lone vehicle at a red light cannot imply crawling over the full approach', () => {
  const long = stoppedApproach(1200),
    short = stoppedApproach(80)
  for (const sim of [short, long]) {
    until(sim, 10)
    const t = sim.traffic.get(5)!
    assert.equal(t.queue, 1)
    assert.ok(t.edge.delay <= 10, `one ten-second wait was charged ${t.edge.delay} s`)
  }
  assert.ok(Math.abs(long.traffic.get(5)!.edge.delay - short.traffic.get(5)!.edge.delay) < 0.001)
})

test('a long blockage builds observed delay, and clears after traffic has passed', () => {
  const sim = stoppedApproach(400)
  sim.block(5, 0, 398, 115, 'Works')
  until(sim, 110)
  const road = sim.traffic.get(5)!
  assert.ok(road.edge.delay > 60 && road.edge.delay <= 110)
  until(sim, 125)
  const resumed = stoppedApproach(400)
  const state = structuredClone(sim.save())
  resumed.restore(state)
  until(sim, 160)
  until(resumed, 160)
  assert.deepEqual(resumed.save().traffic, sim.save().traffic)
  assert.ok(road.edge.delay < 45)
  assert.ok(sim.traffic.get(6)!.edge.delay < 12)
})

test('an unrelated network edit is not an extra ten-second observation', () => {
  const sim = stoppedApproach(400)
  until(sim, 40)
  const before = sim.traffic.get(5)!.edge.delay
  const city = corridor()
  Object.assign(city.nodes[1], { control: 'signal', cycle: 160, split: 0.25, offset: 40 })
  city.roads[2].name = 'End'
  sim.replace(city)
  assert.equal(sim.traffic.get(5)!.edge.delay, before)
})

test('the longest red-light wait does not displace the sample of completed crossings', () => {
  const sim = stoppedApproach(400)
  const link = sim.traffic.get(5)!
  until(sim, 100)
  assert.ok(link.edge.delay <= link.edge.controlWait)
  link.edge.delay = 0
  link.departures = 5
  link.loss = 60
  measureTraffic(link, true)
  assert.equal(link.edge.delay, 0.35 * 12)
})

test('a creeping queue stays visible between discharges', () => {
  const sim = stoppedApproach(400)
  const link = sim.traffic.get(5)!
  const car = link.lanes[0][0]
  Object.assign(link.edge, { control: 'free', controlWait: 0 })
  Object.assign(car, { sectionLoss: 90, standstill: 0, speed: 0.8 })
  measureTraffic(link, true)
  assert.ok(link.edge.delay >= 30)
  car.speed = 2
  measureTraffic(link, true)
  assert.ok(link.edge.delay >= 45)
})

test('a driveway trip counts towards volume but does not represent a full traversal', () => {
  const link = stoppedApproach(400).traffic.get(5)!
  const car = link.lanes[0].shift()!
  car.entry = { edge: 5, x: 60 }
  car.sectionLoss = 12
  observeExit(link, car)
  measureTraffic(link, true)
  assert.equal(link.exits, 1)
  assert.equal(link.edge.delay, 0)
  car.approach = 4
  car.sectionLoss = 34
  car.exit = { edge: 5, x: 230 }
  car.path = [5]
  observeExit(link, car)
  measureTraffic(link, true)
  assert.equal(link.exits, 2)
  assert.equal(link.edge.delay, 0)
})

test('a driver at the desired speed in rain adds no measured congestion', () => {
  const car = stoppedApproach(400).traffic.get(5)!.lanes[0][0]
  Object.assign(car, { speed: 10 * 0.9 * 0.88, factor: 0.9, sectionLoss: 0, delay: 0 })
  advance(car, dt, 10, Infinity, 0, 0, 1)
  assert.ok(car.delay > 0)
  assert.ok(car.sectionLoss! < 1e-10)
})
