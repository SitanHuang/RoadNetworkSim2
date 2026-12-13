import type { City, Zone } from '../core/model.ts'
import type { Trip, Random } from '../core/demand.ts'
import type { Driveway } from '../core/frontage.ts'
import { activeLinks } from './options.ts'
import type { Market, MarketLink } from './model.ts'

function peak(hour: number, at: number, width: number) {
  const sigma = (((hour - at + 36) % 24) - 12) / width
  return Math.exp(-0.5 * sigma * sigma) / (width * Math.sqrt(2 * Math.PI))
}

function profile(market: Market, hour: number, returning: boolean) {
  if (market.profile === 'commuter') return returning ? peak(hour, 17.5, 1.8) : peak(hour, 8, 1.6)
  const first = returning ? 14 : 8
  return (
    0.35 * peak(hour, first, 1.35) +
    0.45 * peak(hour, first + 4, 1.65) +
    0.2 * peak(hour, first + 7, 1.5)
  )
}

function pick<T>(items: T[], rng: Random) {
  return items[Math.floor(rng.draw() * items.length)]
}

export function acceptsVisitors(profile: Market['profile'], use: Zone['use']) {
  return profile === 'commuter'
    ? use === 'office' || use === 'industry'
    : ['retail', 'office', 'leisure', 'stadium'].includes(use)
}

// Occupancy changes with development. Reuse the cumulative weights for
// requests within one minute, as for the local activity profiles.
type Pool = { zone: Zone; total: number }[]
export class RegionalDemand {
  private minute = -1
  private pools = new Map<Market['profile'] | 'housing', Pool>()
  readonly roads = new Set<number>()
  readonly links = new Map<number, MarketLink[]>()
  private city: City
  private gates: Map<number, number[]>
  private doors: Map<number, Driveway[]>
  constructor(city: City, gates: Map<number, number[]>, doors: Map<number, Driveway[]>) {
    this.city = city
    this.gates = gates
    this.doors = doors
    for (const market of city.markets ?? []) {
      const links = activeLinks(city, market)
      this.links.set(market.id, links)
      for (const l of links) if (l.kind === 'road') this.roads.add(l.ref)
    }
  }
  private local(market: Market, visitor: boolean, rng: Random) {
    const key = visitor ? market.profile : 'housing'
    let pool = this.pools.get(key)
    if (!pool) {
      pool = []
      let total = 0
      for (const zone of this.city.zones) {
        if (zone.occupied <= 0) continue
        if (visitor ? !acceptsVisitors(market.profile, zone.use) : zone.use !== 'housing') continue
        total += zone.occupied
        pool.push({ zone, total })
      }
      this.pools.set(key, pool)
    }
    if (!pool.length) return
    const draw = rng.draw() * pool.at(-1)!.total
    let lo = 0,
      hi = pool.length - 1
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      if (draw < pool[mid].total) hi = mid
      else lo = mid + 1
    }
    return pool[lo].zone
  }
  generate(
    trips: Trip[],
    start: number,
    hour: number,
    scale: number,
    rng: Random,
    count: (rate: number) => number,
  ) {
    if (!this.city.markets?.length) return
    const minute = Math.floor(start / 60)
    if (minute !== this.minute) {
      this.minute = minute
      this.pools.clear()
    }
    for (const market of this.city.markets) {
      for (const returning of [false, true]) {
        const rate = (profile(market, hour, returning) * scale) / 3600
        for (const visitor of [true, false]) {
          const flow = rate * (visitor ? market.inbound : market.outbound)
          for (let n = count(flow); n > 0; n--) {
            const zone = this.local(market, visitor, rng)
            if (!zone) break
            const node = pick(this.gates.get(zone.id)!, rng) ?? -1
            const door = pick(this.doors.get(zone.id)!, rng)
            const base = { market: market.id, start }
            trips.push(
              visitor !== returning
                ? {
                    ...base,
                    source: -market.id,
                    destination: zone.id,
                    origin: -1,
                    target: node,
                    exit: door,
                    purpose: 'Inbound',
                  }
                : {
                    ...base,
                    source: zone.id,
                    destination: -market.id,
                    origin: node,
                    target: -1,
                    entry: door,
                    purpose: 'Outbound',
                  },
            )
          }
        }
      }
    }
  }
  // All alternatives share the same local entrance. The outside end is
  // resolved only after the traveller has picked a service.
  candidate(trip: Trip, link: MarketLink, rng: Random): Trip {
    const inbound = trip.source < 0
    const base = { ...trip, marketLink: link.id }
    if (link.kind === 'rail' || link.kind === 'metro')
      return { ...base, boundary: { line: link.ref, stop: link.stop!, inbound } }
    const air = link.kind === 'air'
    const id = air ? link.ref : -link.ref
    const local = inbound ? trip.target : trip.origin
    const node = air
      ? (pick(
          this.gates.get(id)!.filter((n) => n !== local),
          rng,
        ) ?? -1)
      : link.ref
    const door = air ? pick(this.doors.get(id)!, rng) : undefined
    const vehicle = air && inbound ? 'taxi' : 'car'
    return inbound
      ? { ...base, vehicle, source: id, origin: node, entry: door }
      : { ...base, vehicle, destination: id, target: node, exit: door }
  }
}
