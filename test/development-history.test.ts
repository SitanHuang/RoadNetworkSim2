import test from 'node:test'
import assert from 'node:assert/strict'
import { corridor } from './fixture.ts'
import { Game } from '../src/city/game.ts'
import { prepare } from '../src/city/prepare.ts'
import { FrameWriter, applyFrame } from '../src/runtime/frames.ts'

test('development observations survive day boundaries, workers and old saves', () => {
  const game = new Game(corridor(), 86100)
  const display = Game.load(structuredClone(game.save()))
  const writer = new FrameWriter(game)
  const before = game.development.at(-1)!
  assert.equal(before.residents, 5000)
  assert.equal(before.jobs, 5000)
  game.policy.mode = 'planned'
  game.scale = 0
  for (let i = 0; i < 750; i++) game.step()
  applyFrame(display, structuredClone(writer.write(game)))
  assert.equal(game.development.length, 2)
  assert.ok(game.development.at(-1)!.jobs > before.jobs)
  assert.deepEqual(display.development, game.development)
  const loaded = Game.load(JSON.parse(JSON.stringify(game.save())))
  assert.deepEqual(loaded.development, game.development)
  const legacy = Game.load({ ...game.save(), development: undefined })
  assert.equal(legacy.development.length, 1)
  assert.deepEqual(legacy.development[0], game.development.at(-1))
})

test('a fresh scenario includes the preparation period', () => {
  const game = prepare({ city: corridor(), scale: 0, minutes: 30 })
  assert.equal(game.development.length, 7)
})
