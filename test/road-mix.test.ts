import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/city/game.ts'
import { RoadMix, roadMode } from '../src/core/road-mix.ts'
import { recordRoadStats, roadExits } from '../src/ui/roads/history.ts'
import { FrameWriter, applyFrame } from '../src/runtime/frames.ts'
import { corridor } from './fixture.ts'

test('vehicle classes distinguish line buses, other buses and the parking leg', () => {
  assert.equal(roadMode({ vehicle: 'bus', busRun: 1 }), 'scheduledBus')
  assert.equal(roadMode({ vehicle: 'bus' }), 'bus')
  assert.equal(roadMode({ parkRide: 2 }), 'parking')
  assert.equal(roadMode({}), 'car')
})

test('directional exit counts cross a save and a worker frame once and expire during quiet periods', () => {
  const game = new Game(corridor(), 0)
  const { sim } = game
  const trip = { origin: 1, target: 4, source: 8, destination: 9, start: 0, purpose: 'Work' }
  sim.request({ ...trip, vehicle: 'car' })
  sim.request({ ...trip, vehicle: 'truck' })
  sim.request({ ...trip, origin: 4, target: 1, vehicle: 'taxi' })
  while (sim.time < 55) sim.step(0)
  assert.ok(sim.traffic.get(5)!.exits > 0)
  const restored = Game.load(JSON.parse(JSON.stringify(game.save())))
  const frames = new FrameWriter(game)
  recordRoadStats(game)
  for (let m = 1; m <= 18; m++) {
    while (restored.sim.time < m * 60) restored.sim.step(0)
    applyFrame(game, structuredClone(frames.write(restored)))
    recordRoadStats(game)
    recordRoadStats(game)
  }
  assert.equal(roadExits(game, 5, 60).counts.truck, 1)
  assert.equal(roadExits(game, 5, 60).counts.car, 1)
  assert.equal(roadExits(game, -5, 60).counts.truck, 0)
  assert.equal(roadExits(game, -5, 1440).counts.taxi, 1)
  assert.equal(roadExits(game, -5, 15).counts.taxi, 0)
  const next = corridor()
  next.roads[0].b = 3
  game.sim.replace(next)
  assert.equal(game.sim.traffic.get(5)!.flow, 0)
  assert.equal(roadExits(game, 5, 60).samples, 0)
  assert.equal(roadExits(game, 5, 60).counts.truck, 0)
})

test('sparse counts discard the part of a minute from a replaced road', () => {
  const mix = new RoadMix()
  mix.record(8, { vehicle: 'taxi' })
  mix.record(-8, { vehicle: 'service' })
  mix.forget(8)
  mix.sample()
  assert.equal(mix.last.length, 2)
})

test('class totals include the initial partial quarter after three hours', () => {
  const game = new Game(corridor(), 8 * 60)
  recordRoadStats(game)
  game.sim.request({
    origin: 1,
    target: 4,
    source: 8,
    destination: 9,
    start: game.sim.time,
    purpose: 'Work',
    vehicle: 'service',
  })
  for (let i = 1; i <= 181; i++) {
    while (game.sim.time < (i + 8) * 60) game.sim.step(0)
    recordRoadStats(game)
  }
  const totals = roadExits(game, 5, 360)
  assert.equal(totals.samples, 181)
  assert.equal(totals.counts.service, 1)
})
