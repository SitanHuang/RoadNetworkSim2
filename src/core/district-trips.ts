import type { Driveway } from './frontage.ts'
import type { Fixture } from '../events/visits.ts'
import type { City } from './model.ts'
import { districtAt, districtOf } from '../districts/model.ts'
import type { BoardingHistory } from '../transit/boarding.ts'

// The order is part of the save format. Bus is a road trip such as a school
// bus. Scheduled bus journeys count passengers after their final walk.
export const districtModes = [
  'car',
  'taxi',
  'truck',
  'service',
  'bus',
  'walk',
  'scheduledBus',
  'metro',
  'rail',
  'mixed',
] as const
export type DistrictMode = (typeof districtModes)[number]
export type JourneyScope = 'all' | 'internal' | 'inbound' | 'outbound' | 'through'
type Counts = Record<DistrictMode, number>
export type Endpoints = {
  resident?: number
  exit?: Driveway
  target?: number
  source: number
  destination: number
  purpose?: string
  fixture?: Fixture
}
export interface JourneyLog {
  record(
    trip: Endpoints,
    mode: DistrictMode,
    parking?: { stop: number; until: number },
    time?: number,
  ): void
}

type Minute = { time: number; entries: number[]; areas?: number[] }
type Window = {
  since: number
  until: number
  scopeSince?: number
  samples: Minute[]
  districtStarts?: [number, number][]
}
type Snapshot = Window & { pending: [number, number][]; areaPending?: [number, number][] }

export function districtCounts() {
  return Object.fromEntries(districtModes.map((mode) => [mode, 0])) as Counts
}

// Reserve two slots per mode in each district, even for arrivals and odd
// for departures. Negative district ids identify external gateways. The
// departure slots for the unused id 0 hold through counts by mode.
const stride = 32
const day = 24 * 3600

// Named districts have a separate set of slots. Record both endpoints
// together at arrival, since zone totals alone cannot identify internal trips.
const directions = ['internal', 'inbound', 'outbound'] as const
const boardingSlot = 30
export type DistrictWindow = Record<(typeof directions)[number], Counts> & {
  since: number
  until: number
  boardings: number
}

function packed(rows: Map<number, number>) {
  const entries: number[] = []
  const keys = [...rows.keys()].sort((a, b) => a - b)
  for (const key of keys) entries.push(key, rows.get(key)!)
  rows.clear()
  return entries
}

// A sampled minute never changes. Cache its totals outside the save and
// worker frame so a redraw only scans newly received district entries.
const arrivals = new WeakMap<Minute, Record<JourneyScope, Counts>>()

function cityArrivals(minute: Minute) {
  const cached = arrivals.get(minute)
  if (cached) return cached
  const all = districtCounts()
  const internal = districtCounts()
  const inbound = districtCounts()
  const outbound = districtCounts()
  const through = districtCounts()
  const { entries } = minute
  for (let i = 0; i < entries.length; i += 2) {
    // Masking preserves the slot for negative gateway keys too.
    const key = entries[i]
    const slot = key & (stride - 1)
    const mode = districtModes[slot >>> 1]
    const n = entries[i + 1]
    if (slot % 2 === 0) {
      all[mode] += n
      if (key < 0) outbound[mode] += n
    } else if (key < 0) inbound[mode] += n
    else if (key < stride) through[mode] += n
  }
  // A through journey appears both as a departure from a gateway and
  // as an arrival at another. Subtract it from both one-way counts.
  for (const mode of districtModes) {
    inbound[mode] -= through[mode]
    outbound[mode] -= through[mode]
    internal[mode] = all[mode] - inbound[mode] - outbound[mode] - through[mode]
  }
  const counts = { all, internal, inbound, outbound, through }
  arrivals.set(minute, counts)
  return counts
}

function firstEntry(entries: number[], key: number) {
  let left = 0,
    right = entries.length / 2
  while (left < right) {
    const mid = (left + right) >>> 1
    if (entries[2 * mid] < key) left = mid + 1
    else right = mid
  }
  return 2 * left
}

export class DistrictTrips {
  private since: number
  private until: number
  private scopeSince: number
  private samples: Minute[] = []
  private pending = new Map<number, number>()
  private membership = new Map<number, number>()
  private stations = new Map<number, number>()
  private districtStarts = new Map<number, number>()
  private suspended = new Map<number, { start: number; lastMinute: number }>()
  private areaPending = new Map<number, number>()

  constructor(time: number) {
    this.since = this.until = this.scopeSince = time
  }

  replace(city: City, time: number) {
    this.membership.clear()
    this.stations.clear()
    const starts = new Map<number, number>()
    if (city.districts?.length) {
      for (const { id } of city.districts) {
        starts.set(id, this.districtStarts.get(id) ?? this.suspended.get(id)?.start ?? time)
        this.suspended.delete(id)
      }
      for (const zone of city.zones) {
        const district = districtOf(city, zone)
        if (district) this.membership.set(zone.id, district.id)
      }
      for (const stop of city.transit?.stops ?? []) {
        const district = districtAt(city, stop.entrance ?? stop)
        if (district) this.stations.set(stop.id, district.id)
      }
    }
    // An edit can be undone after the minute closes. Keep its start time
    // for undo, but omit the district from membership and active reports.
    const lastMinute = Math.ceil(time / 60) * 60
    for (const [id, start] of this.districtStarts)
      if (!starts.has(id)) this.suspended.set(id, { start, lastMinute })
    this.districtStarts = starts
  }

  districtFor(zoneId: number) {
    return this.membership.get(zoneId)
  }

  // Each new batch contains a departure followed by five values per
  // passenger. Count at boarding so station edits preserve earlier totals.
  boardings(history: BoardingHistory, after: number) {
    if (!this.stations.size) return
    const start = history.batches.length - (history.total - after)
    for (let i = start; i < history.batches.length; i++) {
      const batch = history.batches[i]
      const district = this.stations.get(batch[2])
      if (!district) continue
      const slot = district * stride + boardingSlot
      this.areaPending.set(slot, (this.areaPending.get(slot) ?? 0) + (batch.length - 3) / 5)
    }
  }

  record({ source, destination, purpose }: Endpoints, mode: DistrictMode) {
    // The regional benchmark uses synthetic node pairs without districts.
    if (purpose === 'Regional') return
    const index = districtModes.indexOf(mode)
    const slot = 2 * index
    if (source) this.increment(source * stride + slot + 1)
    if (destination) this.increment(destination * stride + slot)
    if (source < 0 && destination < 0) this.increment(slot + 1)
    if (!this.membership.size) return
    const from = this.membership.get(source)
    const to = this.membership.get(destination)
    const base = 3 * index
    if (from && from === to) this.increment(from * stride + base, this.areaPending)
    else {
      if (to) this.increment(to * stride + base + 1, this.areaPending)
      if (from) this.increment(from * stride + base + 2, this.areaPending)
    }
  }

  private increment(key: number, rows = this.pending) {
    rows.set(key, (rows.get(key) ?? 0) + 1)
  }

  sample(time: number) {
    if (this.pending.size || this.areaPending.size) {
      // Sorted key/count pairs keep long saves sparse and let the inspector
      // read just one district without summing every mode across the map.
      const minute: Minute = { time, entries: packed(this.pending) }
      if (this.areaPending.size) minute.areas = packed(this.areaPending)
      this.samples.push(minute)
    }
    this.until = time
    this.since = Math.max(this.since, time - day)
    this.expire()
  }

  private expire() {
    this.scopeSince = Math.max(this.scopeSince, this.since)
    while (this.samples.length && this.samples[0].time <= this.since) this.samples.shift()
    for (const [id, removed] of this.suspended)
      if (removed.lastMinute <= this.since) this.suspended.delete(id)
  }

  get recordedMinutes() {
    return (this.until - this.since) / 60
  }

  get closedAt() {
    return this.until
  }

  // One pass for the whole district list. A new district starts with a
  // partial minute, while subsequent boundary edits affect future arrivals.
  districts(minutes: number) {
    const totals = new Map<number, Int32Array>()
    const since = Math.max(this.since, this.until - minutes * 60)
    for (const id of this.districtStarts.keys()) totals.set(id, new Int32Array(stride))
    for (let i = this.samples.length - 1; i >= 0; i--) {
      const { time, areas } = this.samples[i]
      if (time <= since) break
      if (!areas) continue
      // Slots for one district are contiguous in the sorted minute. Decode
      // the mode names only once, after summing the requested period.
      for (let j = 0; j < areas.length;) {
        const id = Math.floor(areas[j] / stride)
        const base = id * stride
        const counts = totals.get(id)
        const include = counts && time > this.districtStarts.get(id)!
        do {
          if (include) counts[areas[j] - base] += areas[j + 1]
          j += 2
        } while (j < areas.length && areas[j] < base + stride)
      }
    }
    const reports = new Map<number, DistrictWindow>()
    for (const [id, counts] of totals) {
      const row: DistrictWindow = {
        since: Math.min(this.until, Math.max(since, this.districtStarts.get(id)!)),
        until: this.until,
        internal: districtCounts(),
        inbound: districtCounts(),
        outbound: districtCounts(),
        boardings: counts[boardingSlot],
      }
      for (let slot = 0; slot < boardingSlot; slot++)
        row[directions[slot % 3]][districtModes[Math.floor(slot / 3)]] = counts[slot]
      reports.set(id, row)
    }
    return reports
  }

  minutesFor(scope: JourneyScope) {
    return scope === 'all' ? this.recordedMinutes : Math.max(0, this.until - this.scopeSince) / 60
  }

  citywide(minutes: number, intervalMinutes: number, scope: JourneyScope = 'all') {
    const until = this.until
    const start = scope === 'all' ? this.since : Math.min(until, this.scopeSince)
    const since = Math.max(start, until - minutes * 60)
    const interval = intervalMinutes * 60
    const totals = districtCounts()
    const length = Math.ceil((until - since) / interval)
    const bins = Array.from({ length }, (_, i) => {
      const end = until - (length - 1 - i) * interval
      return { since: Math.max(since, end - interval), until: end, counts: districtCounts() }
    })
    for (let i = this.samples.length - 1; i >= 0; i--) {
      const sample = this.samples[i]
      if (sample.time <= since) break
      const bin = bins[length - 1 - Math.floor((until - sample.time) / interval)]
      const counts = cityArrivals(sample)[scope]
      for (const mode of districtModes) {
        bin.counts[mode] += counts[mode]
        totals[mode] += counts[mode]
      }
    }
    return { since, until, bins, totals }
  }

  totals(id: number, minutes: number) {
    const inbound = districtCounts(),
      outbound = districtCounts()
    const since = Math.max(this.since, this.until - minutes * 60)
    if (id === 0) return { inbound, outbound, since, until: this.until }
    const base = id * stride
    for (let i = this.samples.length - 1; i >= 0; i--) {
      const { time, entries } = this.samples[i]
      if (time <= since) break
      for (let j = firstEntry(entries, base); j < entries.length; j += 2) {
        const slot = entries[j] - base
        if (slot >= stride) break
        const direction = slot % 2 ? outbound : inbound
        direction[districtModes[slot >>> 1]] += entries[j + 1]
      }
    }
    return { inbound, outbound, since, until: this.until }
  }

  frame(after: number): Window {
    let start = this.samples.length
    while (start && this.samples[start - 1].time > after) start--
    return {
      since: this.since,
      until: this.until,
      scopeSince: this.scopeSince,
      districtStarts: this.districtStarts.size ? [...this.districtStarts] : undefined,
      samples: this.samples.slice(start),
    }
  }

  display(data: Window, reset: boolean) {
    this.since = data.since
    this.until = data.until
    this.districtStarts = new Map(data.districtStarts)
    // Earlier saves kept the two endpoint totals separately. Use the
    // continuous history after the last minute with an unpaired gateway.
    this.scopeSince =
      data.scopeSince ?? data.samples.findLast((m) => m.entries[0] < 0)?.time ?? data.since
    if (reset) this.samples = []
    this.samples.push(...data.samples)
    this.expire()
    this.pending.clear()
    this.areaPending.clear()
  }

  save(): Snapshot {
    return {
      since: this.since,
      until: this.until,
      scopeSince: this.scopeSince,
      districtStarts: this.districtStarts.size ? [...this.districtStarts] : undefined,
      samples: this.samples,
      pending: [...this.pending],
      areaPending: this.areaPending.size ? [...this.areaPending] : undefined,
    }
  }

  static restore(time: number, data?: Snapshot) {
    const trips = new DistrictTrips(time)
    if (data) {
      trips.display(data, true)
      trips.pending = new Map(data.pending)
      trips.areaPending = new Map(data.areaPending)
      if (data.scopeSince === undefined && data.pending.some(([key]) => key < 0))
        trips.scopeSince = (Math.floor(time / 60) + 1) * 60
    }
    return trips
  }
}
