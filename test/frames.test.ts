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
