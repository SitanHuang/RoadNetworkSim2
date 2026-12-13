import type { Zone } from '../core/model.ts'
import { business } from './enterprise.ts'

// One worker-day is the value added by one filled job at reference productivity.
// Regional orders are part of this output.
export function valueAdded(zone: Zone) {
  const firm = business(zone)
  if (firm) return zone.occupied * firm.productivity
}

export function outputSummary(zones: Zone[]) {
  let jobs = 0,
    output = 0
  for (const zone of zones) {
    const added = valueAdded(zone)
    if (added === undefined) continue
    jobs += zone.occupied
    output += added
  }
  return { jobs, output, productivity: jobs ? output / jobs : undefined }
}

type Totals = { jobs: number; value: number }
export type OutputReading = { city: Totals; districts: Record<number, Totals> }

export function outputReading(zones: Zone[], districtFor: (zone: number) => number | undefined) {
  const city = { jobs: 0, value: 0 }
  const districts: Record<number, Totals> = {}
  let active = false
  for (const zone of zones) {
    const added = valueAdded(zone)
    if (added === undefined) continue
    active = true
    city.jobs += zone.occupied
    city.value += added
    const id = districtFor(zone.id)
    if (id === undefined) continue
    const d = (districts[id] ??= { jobs: 0, value: 0 })
    d.jobs += zone.occupied
    d.value += added
  }
  return active ? { city, districts } : undefined
}

export function outputHistory(history: { time: number; output?: OutputReading }[], id?: number) {
  const samples = []
  for (let i = history.length - 1; i >= 0; i--) {
    const { time, output } = history[i]
    const reading = id === undefined ? output?.city : output?.districts[id]
    if (!reading) break
    samples.push({ time, ...reading })
  }
  return samples.reverse()
}

// Splitting the interaction equally gives each term the mean weight of
// the two dates. At zero jobs there is no per-job rate to compare.
export function outputChange(before: Totals, after: Totals) {
  const change = after.value - before.value
  if (!before.jobs || !after.jobs) return { jobs: change, productivity: 0 }
  const average = (before.value / before.jobs + after.value / after.jobs) / 2
  const jobs = (after.jobs - before.jobs) * average
  return { jobs, productivity: change - jobs }
}
