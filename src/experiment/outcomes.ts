import type { LineComparison } from './lines.ts'
import type { DistrictImpact } from './districts.ts'
import type { SpillbackComparison } from './spillback.ts'
import type { JunctionComparison } from './approaches.ts'
import type { TravelMode } from '../core/demand.ts'
import type { City } from '../core/model.ts'

// A measured request can arrive in time, fail outright (null) or still be
// unresolved at its own deadline (undefined).
type Result = number | null | undefined
export type Plan = 'before' | 'after'
export type Sample = {
  source: number
  before?: Result
  after?: Result
  modes?: Record<Plan, TravelMode>
}
export type Outcome = {
  completed: number
  failed: number
  unfinished: number
  mean: number | null
  p90: number | null
  capped: number | null
}
export type ModeChange = {
  from: TravelMode
  to: TravelMode
  trips: number
  before: Outcome
  after: Outcome
}
export type Origin = {
  id: number
  name: string
  trips: number
  before: Outcome
  after: Outcome
  modes?: ModeChange[]
}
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
  modes?: ModeChange[]
  lines?: LineComparison[]
  districts?: DistrictImpact[]
  junctions: JunctionComparison[]
  spillback?: SpillbackComparison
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
  for (const market of city.markets ?? []) names.set(-market.id, market.name)
  function metrics(rows: Sample[]) {
    return {
      trips: rows.length,
      before: summarize(rows, 'before', limit * 60),
      after: summarize(rows, 'after', limit * 60),
    }
  }
  function breakdown(rows: Sample[]) {
    if (!rows[0]?.modes) return
    const pairs = new Map<string, Sample[]>()
    for (const row of rows) {
      const { before, after } = row.modes!
      const key = before + '/' + after
      if (!pairs.has(key)) pairs.set(key, [])
      pairs.get(key)!.push(row)
    }
    return Array.from(pairs.values(), (pair) => ({
      from: pair[0].modes!.before,
      to: pair[0].modes!.after,
      ...metrics(pair),
    })).sort((a, b) => b.trips - a.trips)
  }
  const origins = Array.from(groups, ([id, rows]) => ({
    id,
    name: names.get(id) || 'Zone ' + id,
    ...metrics(rows),
    modes: breakdown(rows),
  }))
  origins.sort((a, b) => burden(b) - burden(a) || a.id - b.id)
  return {
    ...metrics(samples),
    modes: breakdown(samples),
    limit,
    matched,
    gained,
    lost,
    pairedDelta: matched ? change / matched : null,
    origins,
    junctions: [],
  }
}
