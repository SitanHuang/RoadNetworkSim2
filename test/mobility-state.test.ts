import assert from 'node:assert/strict'
import test from 'node:test'
import { Game } from '../src/city/game.ts'
import { MobilityState } from '../src/mobility/state.ts'
import { applyFrame, FrameWriter } from '../src/runtime/frames.ts'
import { corridor } from './fixture.ts'

test('parking scales with occupied units until an explicit supply is set', () => {
  const city = corridor()
  const zone = city.zones[1]
  const state = new MobilityState()
  zone.occupied = 201
  assert.equal(state.spaces(city, zone), 80)
  zone.parkingSpaces = 0
  assert.equal(state.spaces(city, zone), 0)
  zone.parkingSpaces = 10
  zone.occupied = 400
  assert.equal(state.spaces(city, zone), 10)
})

test('parking is released at the end of each stay or on district removal', () => {
  const state = new MobilityState()
  state.step(100)
  state.reserve(8, 320)
  state.reserve(8, 120.8)
  state.reserve(8, 120.8)
  state.reserve(8, 121)
  state.reserve(9, 120.8)
  assert.equal(state.occupied(8), 4)
  state.step(120.7)
  assert.equal(state.occupied(8), 4)
  assert.equal(state.occupied(9), 1)
  state.step(120.8)
  assert.equal(state.occupied(8), 2)
  assert.equal(state.occupied(9), 0)
  state.step(180)
  assert.equal(state.occupied(8), 1)
  state.reserve(9, 300)
  const city = corridor()
  city.zones.shift()
  state.replace(city)
  assert.equal(state.occupied(8), 0)
  assert.equal(state.occupied(9), 1)
  state.step(86400)
  assert.equal(state.occupied(9), 0)
  assert.deepEqual(state.save().stays, [])
})

test('spaces held en route survive a save and remain separate from parked vehicles', () => {
  const state = new MobilityState()
  state.reserve(8, 120)
  state.hold(8)
  state.hold(8)
  assert.equal(state.occupied(8), 3)
  const restored = new MobilityState()
  restored.restore(JSON.parse(JSON.stringify(state.save())))
  restored.release(8)
  assert.equal(restored.occupied(8), 2)
  restored.step(120)
  assert.equal(restored.occupied(8), 1)
  assert.equal(restored.release(8), true)
  assert.equal(restored.occupied(8), 0)
  restored.hold(8)
  const city = corridor()
  city.zones.shift()
  restored.replace(city)
  assert.equal(restored.release(8), false)
})

test('each choice counts once per district and once citywide, including alternative modes when parking fills', () => {
  const state = new MobilityState()
  state.step(11 * 3600)
  state.record(8, 8, 'walk', false, false)
  state.record(9, 8, 'transit', false, false)
  state.record(8, 9, 'transit', true, true)
  state.record(8, 9, 'parkRide', true, false)
  state.record(9, 8, 'taxi', true, true)
  state.record(9, 8, 'car', true, false)
  state.record(9, 8, 'unserved', false, false)
  assert.deepEqual(state.report(), {
    walk: 1,
    transit: 2,
    parkRide: 1,
    taxi: 1,
    car: 1,
    unserved: 1,
    total: 7,
    carAvailable: 4,
    dependent: 1,
    parkingFull: 2,
  })
  assert.deepEqual(state.report(8), state.report())
  assert.equal(state.report(9).total, 6)
  assert.equal(state.report(9).walk, 0)
  assert.equal(state.report(12).total, 0)
})

test('a save preserves the rolling window and active parking without sharing mutable counters', () => {
  const state = new MobilityState()
  const start = 7 * 3600
  state.step(start)
  state.record(8, 9, 'car', true, false)
  state.step(start + 3600)
  state.record(8, 9, 'transit', false, false)
  state.reserve(8, start + 86401)
  const save = state.save()
  state.record(8, 9, 'transit', true, true)
  state.step(start + 86401)
  const restored = new MobilityState()
  restored.restore(JSON.parse(JSON.stringify(save)))
  restored.step(start + 86399)
  assert.equal(restored.report().total, 2)
  restored.step(start + 86400)
  assert.equal(restored.report().total, 1)
  assert.equal(restored.report(9).car, 0)
  assert.equal(restored.report(8).dependent, 1)
  assert.equal(restored.occupied(8), 1)
  restored.step(start + 172800)
  assert.equal(restored.report(8).total, 0)
  assert.equal(restored.report().dependent, 0)
  assert.equal(restored.occupied(8), 0)
  assert.deepEqual(restored.save().hours, [])
})

test('worker frames carry changes to parking and mode counts and recover a missed frame on edit', () => {
  const worker = new Game(corridor(), 0)
  const display = new Game(corridor(), 0)
  const state = worker.sim.mobility
  const mirror = display.sim.mobility
  const writer = new FrameWriter()
  state.reserve(8, 20)
  state.record(8, 9, 'transit', false, false)
  applyFrame(display, structuredClone(writer.write(worker)))
  assert.deepEqual(mirror.report(8), state.report(8))
  assert.equal(mirror.occupied(8), 1)
  worker.sim.tick = 25
  state.step(10)
  state.record(9, 9, 'taxi', true, true)
  writer.write(worker)
  const reset = FrameWriter.afterEdit()
  applyFrame(display, structuredClone(reset.write(worker)))
  assert.deepEqual(mirror.report(), state.report())
  assert.deepEqual(mirror.report(9), state.report(9))
  worker.sim.tick = 50
  state.step(20)
  applyFrame(display, structuredClone(reset.write(worker)))
  assert.equal(mirror.occupied(8), 0)
  assert.deepEqual(mirror.report(8), state.report(8))
  worker.sim.tick = 75
  assert.equal(reset.write(worker).mobility, undefined)
})

test('a worker with a shared save sends only the district with a changed hold', () => {
  const worker = new Game(corridor(), 0)
  const state = worker.sim.mobility
  state.hold(8)
  state.reserve(9, 90)
  state.record(8, 9, 'car', true, false)
  const save = structuredClone(worker.save())
  const display = Game.load(save)
  const mirror = display.sim.mobility
  const restored = Game.load(structuredClone(save))
  const writer = new FrameWriter(restored)
  restored.sim.mobility.release(8)
  restored.sim.tick = 25
  const frame = writer.write(restored)
  assert.equal(frame.mobility!.length, Object.keys(state.report()).length + 2)
  applyFrame(display, structuredClone(frame))
  assert.equal(mirror.occupied(8), 0)
  assert.equal(mirror.occupied(9), 1)
  assert.deepEqual(mirror.report(), state.report())
})

test('endpoint counts survive worker updates and expire separately from older combined history', () => {
  const state = new MobilityState()
  state.record(8, 9, 'taxi', true, false)
  const legacy = state.save()
  for (const [, rows] of legacy.hours)
    rows.splice(0, rows.length, ...rows.filter(([id]) => id >= 0))
  state.restore(legacy)
  assert.equal(state.report(8, 'origin').total, 0)
  assert.equal(state.report(8).total, 1)
  state.step(3600)
  state.record(8, 9, 'car', true, false)
  state.record(9, 8, 'parkRide', true, true)
  state.record(8, 8, 'walk', false, false)
  const mirror = new MobilityState()
  mirror.display(state.frame(true)!, true)
  for (const s of [state, mirror]) {
    assert.equal(s.report(8, 'origin').car, 1)
    assert.equal(s.report(8, 'destination').car, 0)
    assert.equal(s.report(8, 'destination').parkRide, 1)
    assert.equal(s.report(8, 'origin').walk, 1)
    assert.equal(s.report(8, 'destination').walk, 1)
    assert.equal(s.report(8).total, 4)
    assert.equal(s.report(0, 'origin').total, 3)
  }
  state.restore(JSON.parse(JSON.stringify(state.save())))
  state.step(24 * 3600)
  mirror.display(state.frame(false)!, false)
  assert.equal(mirror.report(8).total, 3)
  assert.equal(mirror.report(8, 'destination').total, 2)
  state.step(25 * 3600)
  mirror.display(state.frame(false)!, false)
  assert.equal(mirror.report(8, 'origin').total, 0)
  assert.equal(mirror.report(9, 'destination').total, 0)
})
