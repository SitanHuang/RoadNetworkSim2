import test from 'node:test'
import assert from 'node:assert/strict'
import { corridor } from './fixture.ts'
import { prepare } from '../src/city/prepare.ts'

test('scenario preparation advances the simulation and reports each simulated minute', () => {
  const minutes: number[] = []
  const game = prepare({ city: corridor(), scale: 0.75, minutes: 3 }, (i) => minutes.push(i))
  assert.deepEqual(minutes, [1, 2, 3])
  assert.equal(game.sim.time, 7.25 * 3600 + 180)
  assert.equal(game.scale, 0.75)
  assert.equal(game.sim.history.samples.length, 3)
})
