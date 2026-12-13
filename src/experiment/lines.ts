import type { City } from '../core/model.ts'
import type { Line, Mode, TransitPlan } from '../transit/model.ts'
import type { TransitSystem } from '../transit/system.ts'
import { beginSurvey } from '../transit/survey.ts'

type Reading = {
  name: string
  mode: Mode
  status: 'On' | 'Off' | 'Suspended'
  headway: number
  capacity: number
  coverage: number
  departures: number
  requests: number
  boarded: number
  denied: number
  wait: number | null
  calls: number
  load: number | null
  peak: number | null
}

export type LineComparison = {
  id: number
  changes: string[]
  before?: Reading
  after?: Reading
}

function stopLayout(plan?: TransitPlan) {
  const stops = new Map(plan?.stops.map((s) => [s.id, s]))
  return (line: Line) =>
    line.stops.map((id) => {
      const s = stops.get(id)!
      return [id, s.x, s.y, s.entrance, s.parking]
    })
}

// Names and colours can be changed without a new layout revision.
export function linePlans(a: City, b: City) {
  const reference = new Map(a.transit?.lines.map((l) => [l.id, l]))
  const candidate = new Map(b.transit?.lines.map((l) => [l.id, l]))
  const first = stopLayout(a.transit),
    second = stopLayout(b.transit)
  const ids = new Set([...reference.keys(), ...candidate.keys()])
  return Array.from(ids, (id) => {
    const before = reference.get(id),
      after = candidate.get(id)
    const changes: string[] = []
    if (!before) changes.push('Added')
    else if (!after) changes.push('Removed')
    else {
      if (before.enabled !== after.enabled) changes.push(after.enabled ? 'Enabled' : 'Disabled')
      if (before.headway !== after.headway)
        changes.push(before.headway / 60 + ' min → ' + after.headway / 60 + ' min')
      if (before.capacity !== after.capacity)
        changes.push('Capacity ' + before.capacity + ' → ' + after.capacity)
      if (before.first !== after.first || before.last !== after.last) changes.push('Hours')
      if (before.dwell !== after.dwell) changes.push('Dwell')
      if (!!before.hold !== !!after.hold) changes.push('Holding')
      if (
        before.mode !== after.mode ||
        !!before.loop !== !!after.loop ||
        JSON.stringify(before.guides) !== JSON.stringify(after.guides) ||
        JSON.stringify(first(before)) !== JSON.stringify(second(after))
      )
        changes.push('Route or stops')
    }
    return { id, before, after, changes }
  }).sort((a, b) => Number(!!b.changes.length) - Number(!!a.changes.length))
}

// Preserve queues, running vehicles and the regularity history from warm-up.
// Only the reporting survey is restarted. Subtract the initial counters at
// the end of the window, before later boardings can affect the results.
function measure(system: TransitSystem, start: number) {
  const { state } = system
  const warmup = state.survey
  const baseline = new Map(Object.entries(state.counts).map(([key, c]) => [+key, { ...c }]))
  state.survey = beginSurvey(start)
  return (line: Line): Reading => {
    const previous = baseline.get(line.id)!
    const current = state.counts[line.id]
    const boarded = current.boarded - previous.boarded
    const sample = state.survey!.lines[line.id]
    let passengers = 0,
      capacity = 0,
      calls = 0,
      peak = 0
    for (const section of Object.values(sample?.sections ?? {})) {
      calls += section.departures
      passengers += section.passengers
      capacity += section.capacity
      peak = Math.max(peak, section.peak)
    }
    return {
      name: line.name,
      mode: line.mode,
      status: !line.enabled ? 'Off' : system.network.patterns.has(line.id) ? 'On' : 'Suspended',
      headway: line.headway,
      capacity: line.capacity,
      coverage:
        Object.keys(warmup?.lines[line.id]?.sections ?? {}).length /
        (2 * (line.stops.length - (line.loop ? 0 : 1))),
      requests: sample?.chosen ?? 0,
      departures: current.departures - previous.departures,
      boarded,
      denied: current.denied - previous.denied,
      wait: boarded ? (current.wait - previous.wait) / boarded : null,
      calls,
      load: capacity ? passengers / capacity : null,
      peak: calls ? peak : null,
    }
  }
}

export function measureLines(a: TransitSystem, b: TransitSystem, start: number) {
  const before = measure(a, start),
    after = measure(b, start)
  return () =>
    linePlans(a.network.city, b.network.city).map((line): LineComparison => ({
      id: line.id,
      changes: line.changes,
      before: line.before && before(line.before),
      after: line.after && after(line.after),
    }))
}
