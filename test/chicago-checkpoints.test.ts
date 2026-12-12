import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { checkpoint } from '../src/city/checkpoint.ts'

test('Friday starts include earlier traffic history and resume from the same running city', async () => {
  let previous = 0
  for (const [id, minutes] of [
    ['noon', 720],
    ['rush', 1110],
    ['match', 1245],
  ] as const) {
    const data = await readFile('src/presets/chicago-' + id + '.json.gz', 'base64')
    const game = await checkpoint(data)
    const { sim } = game
    assert.equal(sim.time, minutes * 60)
    assert.equal(sim.history.samples.at(-1)?.active, sim.cars.size)
    assert.ok(sim.completed > previous)
    assert.ok(sim.transit.state.runs.length > 0)
    assert.equal(sim.transit.network.lines.size, 7)
    assert.ok(sim.transit.state.survey!.requests > sim.completed)
    previous = sim.completed
    for (let i = 0; i < 150; i++) game.step()
    assert.equal(sim.time, minutes * 60 + 60)
    assert.equal(sim.history.samples.at(-1)?.active, sim.cars.size)
  }
})
