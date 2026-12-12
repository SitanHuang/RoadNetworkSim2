// Measure the additional history and verify one complete hour of exits.
import assert from 'node:assert/strict'
import { scenario } from '../src/city/examples.ts'
import { prepare } from '../src/city/prepare.ts'
import { history, recordRoadStats } from '../src/city/road-history.ts'
import { DemandHistory } from '../src/city/demand-history.ts'
import { roadDemand, roadExits } from '../src/ui/roads/history.ts'
import { dt } from '../src/core/simulation.ts'
for (const preset of process.argv.slice(2)) {
  const game = prepare({ ...scenario(preset), minutes: 0 })
  const { sim } = game
  const saved = sim.save()
  saved.seed = 7331
  saved.conditions.frequency = 0
  sim.restore(saved)
  const t = performance.now()
  let peak = 0
  for (let m = 0; m < 60; m++) {
    for (let i = 0; i < 60 / dt; i++) game.step()
    recordRoadStats(game)
    peak = Math.max(peak, sim.cars.size)
  }
  const seconds = (performance.now() - t) / 1000
  const log = history(game).demand
  const start = performance.now()
  const archive = log.save()
  const encoded = performance.now()
  const restored = new DemandHistory()
  restored.restore(JSON.parse(JSON.stringify(archive)))
  const loaded = performance.now()
  let exits = 0,
    max = 0,
    busiest
  for (const id of sim.traffic.keys()) {
    const counts = roadExits(game, id, 60).counts
    const obs = roadDemand(game, id, 60)
    assert.equal(obs.minutes, 60)
    assert.equal(
      obs.total + counts.scheduledBus,
      Object.values(counts).reduce((a, b) => a + b, 0),
    )
    for (const [mode, n] of obs.modes) assert.equal(n, counts[mode])
    if (obs.total > max) {
      max = obs.total
      busiest = id
    }
    exits += obs.total
  }
  assert.deepEqual(restored.report(busiest, 0), log.report(busiest, 0))
  console.log(
    JSON.stringify({
      preset,
      peak,
      seconds,
      speed: 3600 / seconds,
      exits,
      max,
      busiest,
      bytes: log.bytes,
      json: JSON.stringify(archive).length,
      encodeMs: encoded - start,
      restoreMs: loaded - encoded,
    }),
  )
}
