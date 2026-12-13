import { scenario } from '../src/city/examples.ts'
import { compare } from '../src/experiment/compare.ts'

const { city: before, scale } = scenario('northmoor')
const after = structuredClone(before)
after.mobility.parkingFee = 5
const report = compare({
  before,
  after,
  scale,
  minutes: 1440,
  start: 0,
  warmup: 0,
  seed: 1729,
  limit: 60,
  multimodal: true,
})

const counts = {}
for (const { from, to, trips } of report.modes) {
  counts[from] ??= { free: 0, paid: 0 }
  counts[to] ??= { free: 0, paid: 0 }
  counts[from].free += trips
  counts[to].paid += trips
}

console.log('Northmoor · daily departures', report.trips)
console.table(counts)
console.table({ free: report.before, paid: report.after })
