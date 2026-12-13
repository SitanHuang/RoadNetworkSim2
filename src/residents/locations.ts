import type { City, Zone } from '../core/model.ts'
import type { Simulation } from '../core/simulation.ts'
import { Random } from '../core/demand.ts'
import { center, distance } from '../core/geometry.ts'
import type { Resident } from './book.ts'

export type Change = {
  time: number
  before: string
  after: string
  reason: 'access' | 'disconnected' | 'closed' | 'moved'
  minutes?: number
}

const day = 86400

function record(person: Resident, change: Change) {
  const list = (person.changes ??= [])
  list.unshift(change)
  if (list.length > 4) list.pop()
}

type Choice = { site: Zone; cost: number; score: number }

function evaluate(sim: Simulation, person: Resident, home: Zone, site: Zone, time: number): Choice {
  const trip = sim.demand.compareSite(home, site, person.routine, time, person.id)
  const cost = sim.transit.destinationCost(sim, trip, home, site)
  return { site, cost, score: cost - 180 * Math.log1p(site.occupied) }
}

// Sampled opportunities limit the number of trip searches. A daily stream
// separate from vehicle demand makes the same alternatives available after
// a save even when a different resident is bookmarked.
export class Locations {
  private groups = new Map<string, Zone[]>()
  constructor(city: City) {
    for (const zone of city.zones) {
      const group = this.groups.get(zone.use) ?? []
      group.push(zone)
      this.groups.set(zone.use, group)
    }
  }

  reassess(
    person: Resident,
    home: Zone,
    previous: Zone | undefined,
    sampled: Zone,
    time: number,
    sim?: Simulation,
  ) {
    const was = previous?.name ?? person.siteName ?? 'Former zone'
    const regular = previous?.use === sampled.use && previous.occupied >= 1 ? previous : undefined
    if (!sim && regular) return regular
    const rng = new Random(Math.imul(person.id, 0x85ebca6b) ^ Math.floor(time / day))
    const candidates = this.groups.get(sampled.use)!
    let site = sampled
    let reason: Change['reason'] = 'closed'
    let minutes: number | undefined
    if (sim) {
      if (regular && candidates.length === 1) return regular
      const current = regular ? evaluate(sim, person, home, regular, time) : undefined
      let best: Choice | undefined
      const choices = new Set<Zone>([sampled])
      // Stratify by position in the use group to avoid drawing all the
      // alternatives from a single row of recently developed parcels.
      const count = Math.min(3, candidates.length)
      for (let i = 0; i < count; i++)
        choices.add(candidates[Math.floor(((i + rng.draw()) * candidates.length) / count)])
      for (const candidate of choices) {
        if (candidate === regular || candidate.occupied < 1) continue
        const alt = evaluate(sim, person, home, candidate, time)
        if (alt.score < (best?.score ?? Infinity)) best = alt
      }
      if (!best && regular) return regular
      if (current && best) {
        if (!Number.isFinite(current.cost)) reason = 'disconnected'
        else {
          const employment = person.routine === 'Work' || person.routine === 'Shift'
          const friction = employment ? 300 : 90
          const gain = current.score - best.score - friction
          if (gain <= 0 || current.cost <= best.cost) return current.site
          const last = person.changes?.find((change) => change.reason === 'access')
          if (employment && last && time - last.time < 3 * day) return current.site
          const chance = ((employment ? 0.18 : 0.55) * gain) / (gain + 900)
          if (rng.draw() >= chance) return current.site
          reason = 'access'
          minutes = Math.max(1, Math.round((current.cost - best.cost) / 60))
        }
      }
      if (best) site = best.site
    }
    const change: Change = { time, reason, before: was, after: site.name }
    if (minutes !== undefined) change.minutes = minutes
    record(person, change)
    return site
  }

  // The sample moves into an occupied home. No new occupants are added.
  move(
    person: Resident,
    previous: Zone | undefined,
    available: (zone: Zone) => boolean,
    time: number,
  ) {
    const origin = previous && center(previous.polygon)
    let result: Zone | undefined,
      shortest = Infinity
    for (const zone of this.groups.get('housing') ?? []) {
      if (zone.id === person.home || zone.occupied < 1 || !available(zone)) continue
      const metres = origin ? distance(origin, center(zone.polygon)) : 0
      if (metres < shortest) {
        shortest = metres
        result = zone
      }
    }
    if (!result) return
    record(person, {
      time,
      reason: 'moved',
      before: previous?.name ?? person.homeName ?? 'Former home',
      after: result.name,
    })
    if (person.at === person.home) person.at = result.id
    person.home = result.id
    person.homeName = result.name
  }
}
