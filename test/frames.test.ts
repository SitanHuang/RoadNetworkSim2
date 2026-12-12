import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/city/game.ts'
import { linton } from '../src/city/linton.ts'
import { FrameWriter, applyFrame } from '../src/runtime/frames.ts'

test('compact frame updates retain route progress and completed trips across multiple steps', () => {
  const game = new Game(linton(), 28800)
  const display = Game.load(structuredClone(game.save()))
  const frames = new FrameWriter()
  for (let i = 0; i < 12; i++) {
    for (let j = 0; j < 115; j++) game.step()
    const frame = structuredClone(frames.write(game))
    applyFrame(display, frame)
    assert.equal(display.sim.tick, game.sim.tick)
    assert.equal(display.sim.completed, game.sim.completed)
    assert.equal(display.sim.cars.size, game.sim.cars.size)
    assert.deepEqual([...display.sim.cars.values()], [...game.sim.cars.values()])
    assert.equal(display.sim.pending.length, game.sim.pending.length)
    assert.deepEqual(display.sim.history.samples, game.sim.history.samples)
  }
})

test('a shared save supplies the initial routes and only new or changed trips are sent', () => {
  const game = new Game(linton(), 28800)
  game.sim.rng.state = 344
  for (let i = 0; i < 375; i++) game.step()
  const display = Game.load(structuredClone(game.save()))
  assert.ok(display.sim.cars.size > 10)
  const writer = new FrameWriter(game)
  const first = writer.write(game)
  assert.equal(first.reset, false)
  assert.equal(first.changed.length, 0)
  applyFrame(display, structuredClone(first))
  for (let i = 0; i < 250; i++) game.step()
  const second = writer.write(game, first.positions.buffer)
  applyFrame(display, structuredClone(second))
  assert.deepEqual([...display.sim.cars.values()], [...game.sim.cars.values()])
  assert.deepEqual(display.sim.history.samples, game.sim.history.samples)
})

test('a growing fleet can reuse the previous buffer without displaying spare capacity', () => {
  const game = new Game(linton(), 28800)
  game.sim.rng.state = 344
  const writer = new FrameWriter()
  for (let i = 0; i < 375; i++) game.step()
  const positions = writer.write(game).positions
  const car = game.sim.cars.values().next().value!
  game.sim.cars.set(game.sim.next, { ...car, id: game.sim.next++ })
  const next = writer.write(game, positions.buffer).positions
  assert.equal(next.buffer, positions.buffer)
  assert.equal(next.length, positions.length + positions.length / (game.sim.cars.size - 1))
})

test('the display receives office return counts without the outstanding pairs', () => {
  const game = new Game(linton(), 0)
  const display = Game.load(structuredClone(game.save()))
  const counts = game.sim.commutes.counts
  counts.matched.transit = 74
  counts.available = 91
  const frame = structuredClone(new FrameWriter().write(game))
  applyFrame(display, frame)
  assert.deepEqual(display.sim.commutes.counts, counts)
  assert.equal(display.sim.commutes.save().rows.length, 0)
})

test('an offer that starts and ends between display frames updates only the yielding driver', () => {
  const game = new Game(linton(), 28800)
  game.sim.rng.state = 344
  for (let i = 0; i < 375; i++) game.step()
  const display = Game.load(structuredClone(game.save()))
  const writer = new FrameWriter(game)
  const driver = game.sim.cars.values().next().value!
  driver.lastCourtesy = game.sim.time
  game.sim.tick += 55
  const frame = structuredClone(writer.write(game))
  applyFrame(display, frame)
  assert.equal(display.sim.cars.get(driver.id)!.lastCourtesy, driver.lastCourtesy)
  assert.deepEqual(
    frame.changed.map((car) => car.id),
    [driver.id],
  )
  game.sim.tick++
  assert.equal(writer.write(game).changed.length, 0)
})
