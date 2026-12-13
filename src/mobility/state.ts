import type { City, Zone } from '../core/model.ts'
import { settings, type ChoiceMode } from './model.ts'

export type ChoiceReport = Record<ChoiceMode, number> & {
  total: number
  carAvailable: number
  parkingFull: number
  dependent: number
}

const empty: ChoiceReport = {
  walk: 0,
  car: 0,
  taxi: 0,
  transit: 0,
  parkRide: 0,
  unserved: 0,
  total: 0,
  carAvailable: 0,
  parkingFull: 0,
  dependent: 0,
}

const columns = Object.keys(empty) as (keyof ChoiceReport)[]
const citywide = 0
export type Direction = 'both' | 'origin' | 'destination'

// Positive IDs retain the combined counts from older saves. Negative keys
// share the same expiry and frame protocol without duplicating parking data.
// Both directions have the same city total, excluding undirected history.
function reportKey(id: number, direction: Direction) {
  if (direction === 'both') return id
  if (id === citywide) return -1
  return direction === 'origin' ? -2 * id : -2 * id - 1
}
type Counts = Map<number, ChoiceReport>

export type MobilitySave = {
  time: number
  holds: [number, number][]
  stays: number[][]
  hours: [hour: number, counts: [number, ChoiceReport][]][]
}

function counts(rows: Counts, id: number) {
  let row = rows.get(id)
  if (!row) {
    row = { ...empty }
    rows.set(id, row)
  }
  return row
}

function countChoice(
  row: ChoiceReport,
  mode: ChoiceMode,
  carAvailable: boolean,
  parkingFull: boolean,
) {
  row.total++
  row[mode]++
  if (carAvailable) row.carAvailable++
  else if (mode === 'transit') row.dependent++
  if (parkingFull) row.parkingFull++
}

function decrement(map: Map<number, number>, id: number) {
  const count = map.get(id)
  if (!count) return false
  if (count === 1) map.delete(id)
  else map.set(id, count - 1)
  return true
}

// Each bucket holds pairs of district ID and departure time. Only the
// current five seconds need to be checked during a normal simulation step.
function bucket(seconds: number) {
  return Math.floor(seconds / 5)
}

export class MobilityState {
  private time = 0
  private holds = new Map<number, number>()
  private parked = new Map<number, number>()
  private stays = new Map<number, number[]>()
  private hours = new Map<number, Counts>()
  private totals: Counts = new Map()
  private changed = new Set<number>()

  spaces(city: City, zone: Zone) {
    return zone.parkingSpaces ?? Math.round((zone.occupied * settings(city).parkingRate) / 100)
  }

  occupied(zoneId: number) {
    return (this.parked.get(zoneId) ?? 0) + (this.holds.get(zoneId) ?? 0)
  }

  hold(zoneId: number) {
    this.holds.set(zoneId, (this.holds.get(zoneId) ?? 0) + 1)
    this.changed.add(zoneId)
  }

  release(zoneId: number) {
    if (!decrement(this.holds, zoneId)) return false
    this.changed.add(zoneId)
    return true
  }

  reserve(zoneId: number, until: number) {
    if (until <= this.time) return
    const key = bucket(until)
    let rows = this.stays.get(key)
    if (!rows) {
      rows = []
      this.stays.set(key, rows)
    }
    rows.push(zoneId, until)
    this.parked.set(zoneId, (this.parked.get(zoneId) ?? 0) + 1)
    this.changed.add(zoneId)
  }

  private remove(key: number, rows: number[], index: number) {
    const id = rows[index]
    decrement(this.parked, id)
    this.changed.add(id)
    const tail = rows.length - 2
    rows[index] = rows[tail]
    rows[index + 1] = rows[tail + 1]
    rows.length = tail
    if (!tail) this.stays.delete(key)
  }

  private expire(key: number, now: number) {
    const rows = this.stays.get(key)
    if (!rows) return
    for (let i = rows.length - 2; i >= 0; i -= 2) if (rows[i + 1] <= now) this.remove(key, rows, i)
  }

  step(now: number) {
    const first = bucket(this.time)
    const last = bucket(now)
    if (last - first > this.stays.size) {
      for (const key of this.stays.keys()) if (key <= last) this.expire(key, now)
    } else {
      for (let key = first; key <= last; key++) this.expire(key, now)
    }
    const hour = Math.floor(now / 3600)
    const previous = Math.floor(this.time / 3600)
    this.time = now
    if (hour === previous) return
    for (const [start, rows] of this.hours) {
      if (hour - start < 24) continue
      for (const [id, row] of rows) {
        const total = this.totals.get(id)!
        for (const field of columns) total[field] -= row[field]
        if (!total.total) this.totals.delete(id)
        this.changed.add(id)
      }
      this.hours.delete(start)
    }
  }

  replace(city: City) {
    const keep = new Set(city.zones.map((zone) => zone.id))
    for (const id of this.holds.keys())
      if (!keep.has(id)) {
        this.holds.delete(id)
        this.changed.add(id)
      }
    for (const [key, rows] of this.stays)
      for (let i = rows.length - 2; i >= 0; i -= 2)
        if (!keep.has(rows[i])) this.remove(key, rows, i)
    // A display copy has only the occupancy totals.
    for (const id of this.parked.keys()) if (!keep.has(id)) this.parked.delete(id)
  }

  record(
    origin: number,
    destination: number,
    mode: ChoiceMode,
    carAvailable: boolean,
    parkingFull: boolean,
  ) {
    const hour = Math.floor(this.time / 3600)
    let rows = this.hours.get(hour)
    if (!rows) {
      rows = new Map()
      this.hours.set(hour, rows)
    }
    const add = (id: number) => {
      countChoice(counts(rows, id), mode, carAvailable, parkingFull)
      countChoice(counts(this.totals, id), mode, carAvailable, parkingFull)
      this.changed.add(id)
    }
    add(citywide)
    add(reportKey(citywide, 'origin'))
    if (origin) add(reportKey(origin, 'origin'))
    if (destination) add(reportKey(destination, 'destination'))
    if (origin) add(origin)
    if (destination && destination !== origin) add(destination)
  }

  report(zoneId = citywide, direction: Direction = 'both'): Readonly<ChoiceReport> {
    return this.totals.get(reportKey(zoneId, direction)) ?? empty
  }

  save(): MobilitySave {
    return {
      time: this.time,
      holds: [...this.holds],
      stays: Array.from(this.stays.values(), (rows) => rows.slice()),
      hours: Array.from(this.hours, ([hour, rows]) => [
        hour,
        Array.from(rows, ([id, row]) => [id, { ...row }]),
      ]),
    }
  }

  restore(save?: MobilitySave) {
    this.holds.clear()
    this.parked.clear()
    this.stays.clear()
    this.hours.clear()
    this.totals.clear()
    this.changed.clear()
    if (!save) return
    this.time = save.time
    this.holds = new Map(save.holds)
    for (const rows of save.stays)
      for (let i = 0; i < rows.length; i += 2) this.reserve(rows[i], rows[i + 1])
    for (const [hour, entries] of save.hours) {
      const rows: Counts = new Map()
      this.hours.set(hour, rows)
      for (const [id, row] of entries) {
        rows.set(id, { ...row })
        const total = counts(this.totals, id)
        for (const field of columns) total[field] += row[field]
      }
    }
    this.changed.clear()
  }

  // Send only changed district totals. The expiry times and hourly bins
  // stay in the worker and are included in full saves.
  frame(reset: boolean) {
    if (reset) {
      for (const id of this.totals.keys()) this.changed.add(id)
      for (const id of this.holds.keys()) this.changed.add(id)
      for (const id of this.parked.keys()) this.changed.add(id)
    }
    if (!reset && !this.changed.size) return
    const data = new Int32Array(this.changed.size * (columns.length + 2))
    let index = 0
    for (const id of this.changed) {
      data[index++] = id
      data[index++] = id > 0 ? this.occupied(id) : 0
      const row = this.report(id)
      for (const field of columns) data[index++] = row[field]
    }
    this.changed.clear()
    return data
  }

  display(data: Int32Array, reset: boolean) {
    if (reset) {
      this.totals.clear()
      this.parked.clear()
      this.holds.clear()
    }
    this.hours.clear()
    this.stays.clear()
    let index = 0
    while (index < data.length) {
      const id = data[index++]
      const occupied = data[index++]
      this.holds.delete(id)
      if (occupied) this.parked.set(id, occupied)
      else this.parked.delete(id)
      const row = counts(this.totals, id)
      for (const field of columns) row[field] = data[index++]
      if (!row.total) this.totals.delete(id)
    }
  }
}
