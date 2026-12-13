import type { Random, Trip } from './demand.ts'
import type { DistrictMode } from './district-trips.ts'
import type { City } from './model.ts'

const modes = ['car', 'taxi', 'walk', 'transit'] as const
type Mode = (typeof modes)[number]
type Parking = { stop: number; until: number }
type Arrival = { resident?: number; source: number; destination: number; purpose?: string }

export type CommuteMatch = { mode: Mode } | ({ mode: 'park' } & Parking)
export type CommuteCounts = {
  matched: Record<CommuteMatch['mode'], number>
  unmatched: number
  available: number
}

type Pool = Record<Mode, number> & { parked?: number[] }
type Row = [
  home: number,
  office: number,
  car: number,
  taxi: number,
  walk: number,
  transit: number,
  parked?: number[],
]
type Reservation = { home: number; office: number; plan: CommuteMatch }
type Snapshot = Pick<CommuteCounts, 'matched' | 'unmatched'> & {
  day: number
  rows: Row[]
  reserved?: [number, Reservation][]
}

function initial(): CommuteCounts {
  return { matched: { car: 0, taxi: 0, walk: 0, transit: 0, park: 0 }, unmatched: 0, available: 0 }
}

function size(p: Pool) {
  return p.car + p.taxi + p.walk + p.transit + (p.parked?.length ?? 0) / 2
}

function draw(pool: Pool, index: number): CommuteMatch {
  for (const mode of modes) {
    if (index < pool[mode]) {
      pool[mode]--
      return { mode }
    }
    index -= pool[mode]
  }
  // Only station parking needs an individual record. Move the last pair
  // into the selected slot so a draw takes constant time even at a busy lot.
  const parked = pool.parked!
  const i = index * 2
  const stop = parked[i]
  const until = parked[i + 1]
  const tail = parked.length - 2
  parked[i] = parked[tail]
  parked[i + 1] = parked[tail + 1]
  parked.length = tail
  return { mode: 'park', stop, until }
}

export class Commutes {
  counts = initial()
  private day = 0
  private reserved = new Map<number, Reservation>()
  private homes = new Set<number>()
  private offices = new Set<number>()
  private pairs = new Map<number, Map<number, Pool>>()

  constructor(city: City) {
    this.replace(city)
  }

  advance(now: number) {
    const day = Math.floor(now / 86400)
    if (day === this.day) return
    this.day = day
    this.pairs.clear()
    this.reserved.clear()
    this.counts.available = 0
  }

  replace(city: City) {
    this.homes.clear()
    this.offices.clear()
    for (const { id, use } of city.zones) {
      if (id <= 0) continue
      if (use === 'housing') this.homes.add(id)
      if (use === 'office') this.offices.add(id)
    }
    for (const [id, seat] of this.reserved) {
      if (!this.homes.has(seat.home) || !this.offices.has(seat.office)) {
        this.reserved.delete(id)
        this.counts.available--
      }
    }
    for (const [home, row] of this.pairs) {
      for (const [office, pool] of row) {
        if (this.homes.has(home) && this.offices.has(office)) continue
        this.counts.available -= size(pool)
        row.delete(office)
      }
      if (!row.size) this.pairs.delete(home)
    }
  }

  private pool(home: number, office: number) {
    let row = this.pairs.get(home)
    if (!row) {
      row = new Map()
      this.pairs.set(home, row)
    }
    let pool = row.get(office)
    if (!pool) {
      pool = { car: 0, taxi: 0, walk: 0, transit: 0 }
      row.set(office, pool)
    }
    return pool
  }

  arrive(trip: Arrival, mode: DistrictMode, now: number, parking?: Parking) {
    if (trip.purpose !== 'Work') return
    this.advance(now)
    if (!this.homes.has(trip.source) || !this.offices.has(trip.destination)) return
    if (mode === 'truck' || mode === 'service' || mode === 'bus') return
    if (trip.resident) {
      const plan: CommuteMatch = parking
        ? { mode: 'park', ...parking }
        : { mode: mode === 'car' || mode === 'taxi' || mode === 'walk' ? mode : 'transit' }
      this.reserved.set(trip.resident, { home: trip.source, office: trip.destination, plan })
      this.counts.available++
      return
    }
    const pool = this.pool(trip.source, trip.destination)
    if (parking) (pool.parked ??= []).push(parking.stop, parking.until)
    else if (mode === 'car' || mode === 'taxi' || mode === 'walk') pool[mode]++
    else pool.transit++
    this.counts.available++
  }

  take(trip: Trip, rng: Random): CommuteMatch | undefined {
    if (trip.purpose !== 'Work') return
    this.advance(trip.start)
    const { source: office, destination: home } = trip
    if (!this.homes.has(home) || !this.offices.has(office)) return
    if (trip.resident) {
      const seat = this.reserved.get(trip.resident)
      if (!seat || seat.home !== home || seat.office !== office) {
        this.counts.unmatched++
        return
      }
      this.reserved.delete(trip.resident)
      this.counts.available--
      this.counts.matched[seat.plan.mode]++
      return seat.plan
    }
    const row = this.pairs.get(home)
    const pool = row?.get(office)
    if (!row || !pool) {
      this.counts.unmatched++
      return
    }
    const n = size(pool)
    const match = draw(pool, n === 1 ? 0 : Math.floor(rng.draw() * n))
    this.counts.available--
    this.counts.matched[match.mode]++
    if (n === 1) {
      row.delete(office)
      if (!row.size) this.pairs.delete(home)
    }
    return match
  }

  save(): Snapshot {
    const rows: Row[] = []
    for (const [home, offices] of this.pairs) {
      for (const [office, pool] of offices) {
        const row: Row = [home, office, pool.car, pool.taxi, pool.walk, pool.transit]
        if (pool.parked?.length) row.push(pool.parked.slice())
        rows.push(row)
      }
    }
    const { matched, unmatched } = this.counts
    return {
      day: this.day,
      matched: { ...matched },
      unmatched,
      rows,
      ...(this.reserved.size && { reserved: [...this.reserved] }),
    }
  }

  restore(data?: Snapshot) {
    this.pairs.clear()
    this.reserved = new Map(data?.reserved)
    this.day = data?.day ?? 0
    this.counts = initial()
    if (!data) return
    this.counts.available = this.reserved.size
    this.counts.matched = { ...data.matched }
    this.counts.unmatched = data.unmatched
    for (const [home, office, car, taxi, walk, transit, parked] of data.rows) {
      if (!this.homes.has(home) || !this.offices.has(office)) continue
      const pool = this.pool(home, office)
      Object.assign(pool, { car, taxi, walk, transit, parked: parked?.slice() })
      this.counts.available += size(pool)
    }
  }
}
