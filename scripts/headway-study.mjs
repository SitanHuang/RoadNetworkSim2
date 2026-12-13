// node --experimental-strip-types scripts/headway-study.mjs [seed] [warm-up minutes]
import { scenario } from '../src/city/examples.ts'
import { compare } from '../src/experiment/compare.ts'

const { city: before, scale } = scenario('beijing-inner')
const after = structuredClone(before)
const line = after.transit.lines.find((l) => l.name === '2号线')
line.headway = 120
const trial = {
  before,
  after,
  scale,
  start: 7 * 3600 + 45 * 60,
  minutes: 15,
  warmup: Number(process.argv[3] ?? 45),
  limit: 30,
  seed: Number(process.argv[2] ?? 1729),
}
const { trips, lines, modes, before: a, after: b } = compare(trial)
const service = lines.find((l) => l.id === line.id)
console.log(
  JSON.stringify({ seed: trial.seed, warmup: trial.warmup, trips, a, b, service, modes }, null, 2),
)
