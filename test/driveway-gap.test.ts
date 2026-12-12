import test from 'node:test'
import assert from 'node:assert/strict'
import { Simulation } from '../src/core/simulation.ts'
import type { Trip } from '../src/core/demand.ts'
import { size } from '../src/core/vehicles.ts'
import { corridor } from './fixture.ts'

function request(x: number, start = 0): Trip {
  return {
    source: 8,
    destination: 9,
    origin: 1,
    target: 4,
    purpose: 'Work',
    start,
    vehicle: 'car',
    entry: { edge: 5, x },
  }
}

function queue() {
  const sim = new Simulation(corridor(), 60, 13)
  for (const x of [125, 104, 80]) sim.request(request(x))
  for (let t = 0; t < 5; t++) sim.step(0)
  const [lead, second, third] = sim.traffic.get(5)!.lanes[0]
  for (const [i, c] of [lead, second, third].entries()) {
    c.speed = 0
    c.x = 124 - 7 * i
    c.gap = 1.7
  }
  return { sim, lead, second, third }
}

test('a waiting driveway gets a usable gap from a slow follower after the queue starts moving', () => {
  const { sim, third } = queue()
  sim.request(request(120))
  sim.step(0)
  assert.equal(sim.pending[0].entryWait?.reason, 'both')
  assert.equal(sim.pending[0].entryWait?.offer?.id, third.id)
  for (let t = 0; t < 30; t++) {
    sim.step(0)
    const lane = sim.traffic.get(5)!.lanes[0]
    for (const [i, c] of lane.entries())
      if (i) assert.ok(lane[i - 1].x - c.x >= size(lane[i - 1].vehicle))
  }
  assert.equal(sim.pending.length, 0)
  const car = sim.cars.get(4)!
  assert.equal(car.entry?.x, 120)
  assert.ok(car.x > third.x)
  assert.equal(car.entryWait, undefined)
  assert.ok(third.x > 110)
})

test('offers expire on a blocked road, without letting a request force entry', () => {
  const { sim } = queue()
  sim.block(5, 0, 126, 300, 'Works')
  sim.request(request(120))
  sim.step(0)
  const first = sim.pending[0].entryWait?.offer
  assert.ok(first)
  for (let i = 0; i < 90; i++) sim.step(0)
  assert.equal(sim.pending.length, 1)
  assert.equal(sim.pending[0].entryWait?.offer, undefined)
  assert.equal(sim.cars.size, 3)
})

test('fast or committed traffic and recently arrived requests use normal gaps', () => {
  for (const kind of ['speed', 'committed', 'fresh']) {
    const { sim, third } = queue()
    if (kind === 'speed') third.speed = 7
    if (kind === 'committed') third.committed = 0
    sim.request(request(120, kind === 'fresh' ? sim.time : 0))
    sim.step(0)
    assert.ok(sim.pending[0].entryWait)
    assert.equal(sim.pending[0].entryWait?.offer, undefined)
  }
})

test('a long vehicle must fit and a later car at the same driveway waits behind it', () => {
  const { sim, lead, second, third } = queue()
  lead.x = 138
  second.x = 127
  third.x = 110
  sim.request({ ...request(118), vehicle: 'truck' })
  sim.request(request(118))
  sim.step(0)
  assert.equal(sim.pending.length, 2)
  assert.equal(sim.pending[0].entryWait?.reason, 'back')
  assert.equal(sim.pending[1].entryWait?.reason, 'line')
  assert.equal(sim.pending[0].entryWait?.offer, undefined)
})

test('a save restores a courtesy stop between admission cycles and an edit clears it', () => {
  const { sim } = queue()
  sim.request(request(120))
  sim.step(0)
  assert.ok(sim.pending[0].entryWait?.offer)
  const copy = new Simulation(corridor())
  copy.restore(JSON.parse(JSON.stringify(sim.save())))
  for (let i = 0; i < 38; i++) {
    sim.step(0)
    copy.step(0)
    assert.deepEqual(copy.pending, sim.pending)
    assert.deepEqual(
      [...copy.cars.values()].map((c) => [c.x, c.speed]),
      [...sim.cars.values()].map((c) => [c.x, c.speed]),
    )
  }
  const other = queue().sim
  other.request(request(120))
  other.step(0)
  other.replace(corridor())
  assert.equal(other.pending[0].entryWait, undefined)
})

test('a driveway cannot insert a vehicle across works or into a blocked lane', () => {
  for (const vehicle of ['car', 'truck'] as const) {
    const sim = new Simulation(corridor(), 60, 11)
    const x = 100
    sim.block(5, 0, x - size(vehicle) + 1, 20, 'Works')
    sim.request({ ...request(x), vehicle })
    sim.step(0)
    assert.equal(sim.cars.size, 0)
    assert.equal(sim.pending[0].entryWait?.reason, 'closure')
    for (let i = 0; i < 50; i++) sim.step(0)
    assert.equal(sim.cars.size, 1)
    assert.equal(sim.pending.length, 0)
  }
})

test('a driver moving up to an offered gap still leaves room when briefly above queue speed', () => {
  const { sim, third } = queue()
  sim.request(request(120))
  sim.step(0)
  const offer = sim.pending[0].entryWait?.offer
  assert.ok(offer)
  for (let i = 0; i < 4; i++) sim.step(0)
  third.speed = 1.6
  sim.step(0)
  assert.deepEqual(sim.pending[0].entryWait?.offer, offer)
})
