import type { Graph } from '../core/routes.ts'
import { drivewayId, usableDriveway, type Driveway } from '../core/frontage.ts'
import type { Random } from '../core/demand.ts'
import type { CommuteMatch } from '../core/commutes.ts'
import type { DistrictMode, Endpoints } from '../core/district-trips.ts'
import type { City } from '../core/model.ts'

export type Fixture = { venue: number; whistle: number }
type Parking = { stop: number; until: number }
export type Visitor = {
  home: number
  plan: CommuteMatch
  parked?: { origin: number; entry?: Driveway }
}
type Modes = Record<CommuteMatch['mode'], number>

function modes(): Modes {
  return { car: 0, taxi: 0, walk: 0, transit: 0, park: 0 }
}

type ParkingRow = { edge?: number; gate?: number; unavailable?: boolean; count: number }

export interface MatchCounts extends Fixture {
  parking?: ParkingRow[]
  active?: number
  missing: number
  arrived: number
  requested: number
  returned: number
  estimated: number
  byMode: Modes
  leaving: Modes
}
type State = { counts: MatchCounts; visitors: Visitor[] }

function planFor(mode: DistrictMode, parking?: Parking): CommuteMatch {
  if (parking) return { mode: 'park', ...parking }
  if (mode === 'car' || mode === 'taxi' || mode === 'walk') return { mode }
  return { mode: 'transit' }
}

// Count successes in a binomial draw by skipping runs of failures.
// Each gap has a geometric distribution. Work scales with departures
// during the pass, even if thousands of spectators remain at the venue.
function departures(n: number, probability: number, rng: Random) {
  if (!n || probability <= 0) return 0
  if (probability >= 1) return n
  const denominator = Math.log1p(-probability)
  let count = 0
  for (let i = 0; i < n; i++) {
    i += Math.floor(Math.log1p(-rng.draw()) / denominator)
    if (i < n) count++
  }
  return count
}

export class MatchVisits {
  since?: number
  private venues = new Map<number, State>()

  open({ venue, whistle }: Fixture, missing: number) {
    const saved = this.venues.get(venue)
    if (saved?.counts.whistle === whistle) return saved.counts
    const counts = {
      venue,
      whistle,
      missing,
      arrived: 0,
      requested: 0,
      returned: 0,
      estimated: 0,
      byMode: modes(),
      leaving: modes(),
    }
    this.venues.set(venue, { counts, visitors: [] })
    return counts
  }

  arrive(trip: Endpoints, mode: DistrictMode, parking?: Parking) {
    const { fixture, source, destination } = trip
    if (!fixture) return
    const state = this.venues.get(fixture.venue)
    if (!state || state.counts.whistle !== fixture.whistle) return
    if (source === fixture.venue) {
      state.counts.returned++
      return
    }
    if (destination !== fixture.venue) return
    const plan = planFor(mode, parking)
    const visitor: Visitor = { home: source, plan }
    if (mode === 'car') {
      // A car at a known driveway cannot use another district gate.
      if (trip.exit) visitor.parked = { origin: -1, entry: trip.exit }
      else if (trip.target !== undefined) visitor.parked = { origin: trip.target }
    }
    state.visitors.push(visitor)
    state.counts.arrived++
    state.counts.byMode[plan.mode]++
  }

  release(fixture: Fixture, probability: number, rng: Random) {
    const state = this.venues.get(fixture.venue)
    const out: Visitor[] = []
    if (!state || state.counts.whistle !== fixture.whistle) return out
    const { visitors, counts } = state
    const n = departures(visitors.length, probability, rng)
    for (let i = 0; i < n; i++) {
      const index = Math.floor(rng.draw() * visitors.length)
      const visitor = visitors[index]
      visitors[index] = visitors[visitors.length - 1]
      visitors.pop()
      counts.leaving[visitor.plan.mode]++
      out.push(visitor)
    }
    counts.requested += out.length
    return out
  }

  replace(city: City, relocate: (point: Driveway) => Driveway | undefined) {
    if (!this.venues.size) return
    const active = new Set(city.zones.filter((z) => z.use === 'stadium').map((z) => z.id))
    const projected = new Map<string, Driveway | undefined>()
    for (const [id, state] of this.venues) {
      if (!active.has(id)) {
        this.venues.delete(id)
        continue
      }
      state.visitors = state.visitors.map((v) => {
        if (!v.parked?.entry) return v
        const old = v.parked.entry
        const key = drivewayId(old.edge, old.x)
        if (!projected.has(key)) projected.set(key, relocate(old))
        const entry = projected.get(key)
        if (!entry) return v
        return { ...v, parked: { origin: -1, entry } }
      })
    }
  }

  *pending(time: number) {
    for (const { counts, visitors } of this.venues.values())
      if (visitors.length && time >= counts.whistle) yield counts
  }

  summary(venue: number) {
    return this.venues.get(venue)?.counts
  }

  frame(graph: Graph) {
    return Array.from(this.venues.values(), ({ counts, visitors }) => {
      if (counts.byMode.car === counts.leaving.car) return counts
      const groups = new Map<string, ParkingRow>()
      for (const { plan, parked } of visitors) {
        if (plan.mode !== 'car') continue
        const entry = parked?.entry
        const gate = parked && !entry ? parked.origin : undefined
        const unavailable = entry
          ? !usableDriveway(graph, entry)
          : gate !== undefined && !graph.nodes.has(gate)
        const key = unavailable ? 'closed' : entry ? 'edge/' + entry.edge : 'gate/' + gate
        const row = groups.get(key)
        if (row) row.count++
        else groups.set(key, { edge: entry?.edge, gate, unavailable, count: 1 })
      }
      return { ...counts, parking: [...groups.values()].sort((a, b) => b.count - a.count) }
    })
  }

  display(rows: MatchCounts[]) {
    this.venues.clear()
    for (const counts of rows) this.venues.set(counts.venue, { counts, visitors: [] })
  }

  save(): State[] {
    return Array.from(this.venues.values(), ({ counts, visitors }) => ({
      counts: structuredClone(counts),
      visitors: visitors.slice(),
    }))
  }

  static restore(data: State[] = []) {
    const visits = new MatchVisits()
    for (const { counts, visitors } of data)
      visits.venues.set(counts.venue, {
        counts: structuredClone(counts),
        visitors: visitors.slice(),
      })
    return visits
  }
}
