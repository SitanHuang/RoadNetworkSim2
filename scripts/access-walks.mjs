// Usage: node --experimental-strip-types scripts/access-walks.mjs beijing-inner 30 7331
import { scenario } from '../src/city/examples.ts'
import { prepare } from '../src/city/prepare.ts'
import { dt } from '../src/core/simulation.ts'
import { accessBands, periodSurvey } from '../src/transit/survey.ts'

const [preset = 'beijing-inner', minutes = '30', seed = '7331'] = process.argv.slice(2)
const setup = scenario(preset)
const game = prepare({ ...setup, minutes: 0 })
const { sim } = game
const state = sim.save()
state.seed = Number(seed)
state.conditions.frequency = 0
sim.restore(state)
const start = performance.now()
for (let i = 0; i < (Number(minutes) * 60) / dt; i++) game.step()
const elapsed = (performance.now() - start) / 1000
const totals = new Map()
for (const { id, mode } of sim.transit.network.lines.values()) {
  const sample = periodSurvey(sim.transit.state, id, sim.time, Number(minutes) + 1).lines[id]
  if (!sample?.accessWalks) continue
  if (!totals.has(mode)) totals.set(mode, Array(2 * accessBands.length).fill(0))
  const counts = totals.get(mode)
  for (const [i, n] of sample.accessWalks.entries()) counts[i] += n
}
const rows = []
for (const [mode, counts] of totals) {
  const total = counts.reduce((sum, n, i) => (i % 2 ? sum + n : sum), 0)
  for (const [i, limit] of accessBands.entries()) {
    const best = counts[i * 2],
      chosen = counts[i * 2 + 1]
    rows.push({
      mode,
      through: Number.isFinite(limit) ? limit : 'longer',
      best,
      chosen,
      takeUp: best ? ((100 * chosen) / best).toFixed(2) + '%' : '—',
      share: total ? ((100 * chosen) / total).toFixed(2) + '%' : '—',
    })
  }
}
console.log({
  preset,
  minutes,
  seed,
  seconds: elapsed.toFixed(1),
  speed: ((Number(minutes) * 60) / elapsed).toFixed(1),
})
console.table(rows)
