import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/city/game.ts'
import { applyFrame, FrameWriter } from '../src/runtime/frames.ts'
import { corridor } from './fixture.ts'
import { districtLand } from '../src/land/summary.ts'

test('land surveys follow worker edits, paused frames and saved games without changing traffic', () => {
  const game = new Game(corridor(), 86100)
  const display = Game.load(structuredClone(game.save()))
  const writer = new FrameWriter(game)
  const snapshot = JSON.stringify(game.sim.save())
  applyFrame(display, structuredClone(writer.write(game)))
  assert.equal(game.land.readings.size, 2)
  assert.deepEqual(display.land.readings, game.land.readings)
  assert.equal(JSON.stringify(game.sim.save()), snapshot)
  assert.equal(writer.write(game).land, undefined)
  game.scale = 0
  for (let i = 0; i < 750; i++) game.step()
  applyFrame(display, structuredClone(writer.write(game)))
  assert.equal(display.land.at, 86400)
  const loaded = Game.load(JSON.parse(JSON.stringify(game.save())))
  assert.deepEqual(loaded.land.readings, game.land.readings)
  assert.deepEqual(loaded.land.history, game.land.history)
  loaded.edit((c) => {
    c.roads[1].closed = true
  })
  assert.equal(loaded.land.readings.size, 0)
  loaded.measureLand()
  assert.equal(loaded.land.readings.get(8)!.jobs, 0)
  assert.equal(loaded.land.history.length, 2)
})

test('district measures distinguish daytime population, occupied jobs and unfilled capacity', () => {
  const game = new Game(corridor())
  game.measureLand()
  const report = districtLand(game.city.zones, game.land.readings)
  assert.equal(report.daytime, 7250)
  assert.equal(report.vacantHomes, 1000)
  assert.equal(report.vacantJobs, 1000)
  assert.ok(Math.abs(report.value! - 100) < 0.001)
  assert.equal(districtLand([], game.land.readings).value, undefined)
})

test('the first study and market changes are independent of display timing', () => {
  const a = new Game(corridor(), 28800)
  const b = Game.load(structuredClone(a.save()))
  const writer = new FrameWriter()
  for (const market of ['local', 'regional'] as const) {
    a.policy.market = b.policy.market = market
    writer.write(a)
    a.step()
    b.step()
    assert.equal(a.land.at, b.land.at)
    assert.deepEqual(a.land.readings, b.land.readings)
  }
})

test('frames send only new history after the first survey and expire old observations', () => {
  const game = new Game(corridor(), 28800)
  const writer = new FrameWriter()
  const view = Game.load(structuredClone(game.save()))
  for (let i = 0; i < 101; i++) {
    game.sim.tick += 2250
    const frame = writer.write(game)
    assert.equal(frame.land!.history.length, 1)
    view.land.restore(structuredClone(frame.land!))
  }
  assert.equal(view.land.history.length, 97)
  assert.deepEqual(view.land.history, game.land.history)
})
