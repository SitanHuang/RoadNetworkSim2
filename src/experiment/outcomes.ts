import type { JunctionComparison } from './approaches.ts'
import type { City } from '../core/model.ts'

// A measured request can arrive in time, fail outright (null) or still be
// unresolved at its own deadline (undefined).
type Result = number | null | undefined
export type Sample = { source: number; before?: Result; after?: Result }
export type Outcome = {
  completed: number
  failed: number
  unfinished: number
  mean: number | null
  p90: number | null
  capped: number | null
}
export type Origin = { id: number; name: string; trips: number; before: Outcome; after: Outcome }
export type Comparison = {
  trips: number
  limit: number
  before: Outcome
  after: Outcome
  matched: number
  pairedDelta: number | null
  gained: number
  lost: number
  origins: Origin[]
  junctions: JunctionComparison[]
}

function summarize(samples: Sample[], scenario: 'before' | 'after', deadline: number): Outcome {
  const times: number[] = []
  let failed = 0,
    sum = 0
  for (const sample of samples) {
    const result = sample[scenario]
    if (result === null) failed++
    else if (typeof result === 'number') {
      times.push(result)
      sum += result
    }
  }
  times.sort((a, b) => a - b)
  const completed = times.length,
    unserved = samples.length - completed
  return {
    completed,
    failed,
    unfinished: unserved - failed,
    mean: completed ? sum / completed : null,
    p90: completed ? times[Math.ceil(0.9 * completed) - 1] : null,
    capped: samples.length ? (sum + deadline * unserved) / samples.length : null,
  }
}

function burden(origin: Origin) {
  return (origin.after.capped! - origin.before.capped!) * origin.trips
}

export function report(city: City, samples: Sample[], limit: number): Comparison {
  const groups = new Map<number, Sample[]>()
  let matched = 0,
    change = 0,
    gained = 0,
    lost = 0
  for (const sample of samples) {
    const { source, before, after } = sample
    if (typeof before === 'number' && typeof after === 'number') {
      matched++
      change += after - before
    } else if (typeof before === 'number') lost++
    else if (typeof after === 'number') gained++
    if (!groups.has(source)) groups.set(source, [])
    groups.get(source)!.push(sample)
  }
  const names = new Map<number, string>()
  for (const zone of city.zones) names.set(zone.id, zone.name)
  for (const n of city.nodes)
    if (groups.has(-n.id)) names.set(-n.id, n.gateway?.name || n.name || 'Junction ' + n.id)
  function metrics(rows: Sample[]) {
    return {
      trips: rows.length,
      before: summarize(rows, 'before', limit * 60),
      after: summarize(rows, 'after', limit * 60),
    }
  }
  const origins = Array.from(groups, ([id, rows]) => ({
    id,
    name: names.get(id) || 'District ' + id,
    ...metrics(rows),
  }))
  origins.sort((a, b) => burden(b) - burden(a) || a.id - b.id)
  return {
    ...metrics(samples),
    limit,
    matched,
    gained,
    lost,
    pairedDelta: matched ? change / matched : null,
    origins,
    junctions: [],
  }
}
