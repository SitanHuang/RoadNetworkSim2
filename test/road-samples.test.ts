import assert from 'node:assert/strict'
import test from 'node:test'
import { Game } from '../src/city/game.ts'
import { holds, type Car } from '../src/core/driving.ts'
import { measureTraffic } from '../src/core/link-delay.ts'
import {
  RoadSamples,
  forEachSample,
  packSamples,
  type RoadSample,
} from '../src/core/road-samples.ts'
import { Simulation } from '../src/core/simulation.ts'
import { FrameWriter, applyFrame } from '../src/runtime/frames.ts'
import { corridor } from './fixture.ts'

function rows(samples: RoadSamples) {
  const rows = new Map<number, RoadSample>()
  forEachSample(samples.last, (id, row) => rows.set(id, row))
  return rows
}

test('queues use the constraint at the first slow vehicle in each lane and include quiet samples', () => {
  const sim = new Simulation(corridor(), 0, 19)
  const link = sim.traffic.get(5)!
  const samples = sim.roadSamples
  const observe = (lanes: Partial<Car>[][]) => {
    link.lanes = lanes as Car[][]
    measureTraffic(link, false)
    samples.observe(link)
    samples.endSnapshot()
  }
  observe([[]])
  observe([
    [{ speed: 4 }, { speed: 0, hold: 'signal' }, { speed: 1, hold: 'leader' }],
    [{ speed: 1.4 }, { speed: 0, hold: 'storage' }],
  ])
  observe([[{ speed: 11.6 }]])
  observe([[]])
  samples.sample()
  const row = rows(samples).get(5)!
  assert.equal(samples.lastSamples, 4)
  assert.equal(row.samples, 4)
  assert.equal(row.count, 6)
  assert.equal(row.speed, 3)
  assert.equal(row.queue, 3)
  assert.equal(row.blocked, 1)
  assert.equal(row.holds[holds.indexOf('signal')], 2)
  assert.equal(row.holds[holds.indexOf('storage')], 1)
  assert.equal(
    row.holds.reduce((sum, n) => sum + n, 0),
    row.queue,
  )
})

test('partial measurements survive save and restore and arrive on the first frame of the next minute', () => {
  const game = new Game(corridor(), 0)
  const { sim } = game
  sim.rng.state = 53
  const trip = { source: 8, destination: 9, origin: 1, target: 4, purpose: 'Work', start: 0 }
  sim.request(trip)
  sim.request({ ...trip, origin: 4, target: 1 })
  while (sim.time < 33) sim.step(0)
  const restored = Game.load(JSON.parse(JSON.stringify(game.save())))
  const display = Game.load(JSON.parse(JSON.stringify(game.save())))
  const writer = new FrameWriter(display)
  assert.equal(writer.write(restored).roadSamples, undefined)
  while (sim.time < 60) {
    sim.step(0)
    restored.sim.step(0)
  }
  applyFrame(display, structuredClone(writer.write(restored)))
  assert.equal(display.sim.roadSamples.lastSamples, 6)
  assert.deepEqual(display.sim.roadSamples.last, sim.roadSamples.last)
  const minute = rows(display.sim.roadSamples)
  assert.deepEqual([...minute.keys()], [-7, -6, 5, 6])
  assert.equal(minute.get(5)!.samples, 6)
  assert.ok(minute.get(5)!.count > 0)
  assert.equal(writer.write(restored).roadSamples, undefined)
})

test('edits restart replaced directions only and do not count as measurements', () => {
  const sim = new Simulation(corridor(), 0, 53)
  sim.request({ source: 8, destination: 9, origin: 1, target: 4, purpose: 'Work', start: 0 })
  while (sim.time < 32) sim.step(0)
  const city = corridor()
  city.roads[0].b = 3
  city.roads[0].points = [city.nodes[0], city.nodes[2]]
  sim.replace(city)
  sim.replace(city)
  while (sim.time < 60) sim.step(0)
  const minute = rows(sim.roadSamples)
  assert.equal(sim.roadSamples.lastSamples, 6)
  assert.equal(minute.get(5)!.samples, 3)
  assert.equal(minute.get(-5)!.samples, 3)
  assert.equal(minute.get(-5)!.count, 0)
})

test('a partial quiet minute contains no road rows and an old save begins at its next sample', () => {
  const sim = new Simulation(corridor(), 25, 8)
  while (sim.time < 60) sim.step(0)
  assert.equal(sim.roadSamples.lastSamples, 4)
  assert.equal(sim.roadSamples.last.length, 0)
  while (sim.time < 90) sim.step(0)
  const state = sim.save()
  Reflect.deleteProperty(state, 'roadSamples')
  sim.restore(state)
  while (sim.time < 120) sim.step(0)
  assert.equal(sim.roadSamples.lastSamples, 3)
  assert.equal(sim.roadSamples.last.length, 0)
})

test('sparse frames retain all hold reasons and omit empty counters', () => {
  const queued = {
    samples: 6,
    count: 36600,
    speed: 8.125,
    queue: 36,
    blocked: 5,
    holds: holds.map((_, i) => i + 1),
  }
  const moving = {
    samples: 4,
    count: 28,
    speed: 13,
    queue: 0,
    blocked: 0,
    holds: holds.map(() => 0),
  }
  const packed = packSamples(
    new Map([
      [550, queued],
      [-8, moving],
      [137, moving],
    ]),
  )
  const decoded = new RoadSamples()
  decoded.last = packed
  assert.deepEqual(
    [...rows(decoded)],
    [
      [-8, moving],
      [137, moving],
      [550, queued],
    ],
  )
  assert.ok(packed.length <= 3 * 4 + holds.length)
})
