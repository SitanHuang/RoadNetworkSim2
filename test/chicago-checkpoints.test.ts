import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { recordedMinutes } from '../src/city/road-history.ts'
import { queueFrequency } from '../src/ui/roads/queue-frequency.ts'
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
    assert.equal(recordedMinutes(game, 1440), minutes - 435)
    assert.equal(game.development.at(-1)!.time, sim.time)
    assert.equal(sim.districtTrips.minutesFor('through'), minutes - 435)
    const ramp = game.city.roads.find((r) => r.id === 4409)!
    assert.equal(queueFrequency(game, ramp, 1440)?.reading.samples, 6 * (minutes - 435))
    const records = sim.matches.save()
    if (id === 'match') assert.equal(records.length, 4)
    for (const { counts, visitors } of records) {
      assert.equal(counts.requested, 0)
      const parked = visitors.filter((v) => v.parked)
      assert.equal(parked.length, counts.byMode.car)
      for (const { parked: car } of parked) {
        if (car!.entry) assert.ok(sim.graph.edges.has(car!.entry.edge))
        else assert.ok(sim.graph.nodes.has(car!.origin))
      }
    }
    if (id === 'rush') assert.ok(sim.commutes.counts.matched.park > 0)
    assert.equal(sim.history.samples.at(-1)?.active, sim.cars.size)
    assert.ok(sim.completed > previous)
    assert.equal(sim.history.period(1440).arrivals, sim.completed)
    assert.ok(sim.transit.state.runs.length > 0)
    assert.equal(sim.transit.network.lines.size, 7)
    assert.ok(sim.transit.state.survey!.requests > sim.completed)
    previous = sim.completed
    for (let i = 0; i < 150; i++) game.step()
    assert.equal(sim.time, minutes * 60 + 60)
    assert.equal(sim.history.samples.at(-1)?.active, sim.cars.size)
  }
})

test('every outstanding Chicago boarding can be traced to an approaching or waiting passenger', async () => {
  const data = await readFile('src/presets/chicago-rush.json.gz', 'base64')
  const game = await checkpoint(data)
  const frame = game.sim.transit.frame()
  assert.equal(frame.totals.lost, 0)
  for (const line of game.city.transit!.lines) {
    const { id } = line
    const pending = frame.approaching[id] ?? { onFoot: 0, driving: 0, transfer: 0 }
    const waiting = frame.waiting[id] ?? 0
    const expected = frame.survey!.lines[id].chosen - frame.counts[id].boarded
    assert.equal(pending.onFoot + pending.driving + pending.transfer + waiting, expected, line.name)
  }
})
