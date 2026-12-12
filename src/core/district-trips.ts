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
type Counts = Record<DistrictMode, number>
type Endpoints = { source: number; destination: number; purpose?: string }
type Minute = { time: number; entries: number[] }
type Window = { since: number; until: number; samples: Minute[] }
type Snapshot = Window & { pending: [number, number][] }

export function districtCounts() {
  return Object.fromEntries(districtModes.map((mode) => [mode, 0])) as Counts
}

// Reserve two slots per mode in each district, even for arrivals and odd
// for departures. Negative district ids identify external gateways.
const stride = 32
const day = 24 * 3600

// A sampled minute never changes. Cache its totals outside the save and
// worker frame so a redraw only scans newly received district entries.
const arrivals = new WeakMap<Minute, Counts>()

function cityArrivals(minute: Minute) {
  const cached = arrivals.get(minute)
  if (cached) return cached
  const counts = districtCounts()
  const { entries } = minute
  for (let i = 0; i < entries.length; i += 2) {
    // Masking preserves the slot for negative gateway keys too.
    const slot = entries[i] & (stride - 1)
    if (slot % 2 === 0) counts[districtModes[slot >>> 1]] += entries[i + 1]
  }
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
  private samples: Minute[] = []
  private pending = new Map<number, number>()

  constructor(time: number) {
    this.since = this.until = time
  }

  record({ source, destination, purpose }: Endpoints, mode: DistrictMode) {
    // The regional benchmark uses synthetic node pairs without districts.
    if (purpose === 'Regional') return
    const slot = 2 * districtModes.indexOf(mode)
    if (source) this.increment(source * stride + slot + 1)
    if (destination) this.increment(destination * stride + slot)
  }

  private increment(key: number) {
    this.pending.set(key, (this.pending.get(key) ?? 0) + 1)
  }

  sample(time: number) {
    if (this.pending.size) {
      // Sorted key/count pairs keep long saves sparse and let the inspector
      // read just one district without summing every mode across the map.
      const entries: number[] = []
      const keys = [...this.pending.keys()].sort((a, b) => a - b)
      for (const key of keys) entries.push(key, this.pending.get(key)!)
      this.samples.push({ time, entries })
      this.pending.clear()
    }
    this.until = time
    this.since = Math.max(this.since, time - day)
    this.expire()
  }

  private expire() {
    while (this.samples.length && this.samples[0].time <= this.since) this.samples.shift()
  }

  get recordedMinutes() {
    return (this.until - this.since) / 60
  }

  citywide(minutes: number, intervalMinutes: number) {
    const until = this.until
    const since = Math.max(this.since, until - minutes * 60)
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
      const counts = cityArrivals(sample)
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
    return { since: this.since, until: this.until, samples: this.samples.slice(start) }
  }

  display(data: Window, reset: boolean) {
    this.since = data.since
    this.until = data.until
    if (reset) this.samples = []
    this.samples.push(...data.samples)
    this.expire()
    this.pending.clear()
  }

  save(): Snapshot {
    return {
      since: this.since,
      until: this.until,
      samples: this.samples,
      pending: [...this.pending],
    }
  }

  static restore(time: number, data?: Snapshot) {
    const trips = new DistrictTrips(time)
    if (data) {
      trips.display(data, true)
      trips.pending = new Map(data.pending)
    }
    return trips
  }
}
