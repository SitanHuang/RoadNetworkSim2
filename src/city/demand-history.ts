import { Reader, Writer, type RoadArchive } from './road-archive.ts'
import { compactRows, type DemandMinute } from '../core/road-demand.ts'
import type { RoadMode } from '../core/road-mix.ts'

type Batch = { minute: number; kinds: DemandMinute['kinds']; exits: RoadArchive }
type Pair = { source: number; destination: number; count: number }
export type DemandFilter = RoadMode | 'all'
export type DemandReport = {
  first?: number
  last?: number
  modes: [RoadMode, number][]
  minutes: number
  total: number
  origins: [number, number][]
  destinations: [number, number][]
  pairs: Pair[]
  purposes: [string, number][]
}

// Consecutive exits often have the same section ID. District IDs are much
// larger than their index among the endpoints used in one minute.
function encode({ rows }: DemandMinute) {
  const out = new Writer()
  const endpoints = new Map<number, number>()
  function place(id: number) {
    const key = endpoints.get(id)
    if (key !== undefined) out.put(key)
    else {
      out.put(0)
      out.signed(id)
      endpoints.set(id, endpoints.size + 1)
    }
  }
  let edge = 0
  for (let i = 0; i < rows.length; i += 4) {
    out.signed(rows[i] - edge)
    edge = rows[i]
    place(rows[i + 1])
    place(rows[i + 2])
    out.put(rows[i + 3])
  }
  return out.finish()
}

function decode(batch: Batch) {
  const input = new Reader(batch.exits)
  const endpoints: number[] = []
  function place() {
    const key = input.get()
    if (!key) {
      const id = input.signed()
      endpoints.push(id)
      return id
    }
    if (key > endpoints.length) throw new Error('Invalid district index in road demand history.')
    return endpoints[key - 1]
  }
  let edge = 0
  const rows: number[] = []
  while (input.remaining) {
    edge += input.signed()
    const source = place(),
      destination = place(),
      code = input.get()
    if (code >= batch.kinds.length) throw new Error('Missing trip purpose in road demand history.')
    rows.push(edge, source, destination, code)
  }
  return { rows: compactRows(rows), kinds: batch.kinds }
}

function lowerBound(rows: DemandMinute['rows'], id: number) {
  let left = 0,
    right = rows.length / 4
  while (left < right) {
    const mid = (left + right) >>> 1
    if (rows[4 * mid] < id) left = mid + 1
    else right = mid
  }
  return 4 * left
}

function count<K>(map: Map<K, number>, key: K) {
  map.set(key, (map.get(key) ?? 0) + 1)
}
function rank<K>(map: Map<K, number>) {
  return [...map].sort((a, b) => b[1] - a[1])
}

export class DemandHistory {
  private minutes = new Map<number, DemandMinute>()
  private encoded = new WeakMap<DemandMinute, Batch>()
  private recent = new Map<string, DemandReport>()
  private capacity: number
  bytes = 0

  constructor(capacity = 32 * 1024 * 1024) {
    this.capacity = capacity
  }

  record(minute: number, data?: DemandMinute) {
    this.recent.clear()
    if (data) {
      this.bytes -= this.minutes.get(minute)?.rows.byteLength ?? 0
      this.minutes.set(minute, data)
      this.bytes += data.rows.byteLength
    }
    for (const [time, old] of this.minutes) {
      if (time > minute - 1440 && this.bytes <= this.capacity) break
      this.minutes.delete(time)
      this.bytes -= old.rows.byteLength
    }
  }

  report(
    id: number,
    first: number,
    filter: DemandFilter = 'all',
    purposeFilter?: string,
  ): DemandReport {
    const key = [id, first, filter, purposeFilter].join('/')
    const previous = this.recent.get(key)
    if (previous) return previous
    const origins = new Map<number, number>(),
      destinations = new Map<number, number>(),
      purposes = new Map<string, number>()
    const pairs = new Map<string, Pair>()
    const modes = new Map<RoadMode, number>()
    let start: number | undefined, end: number | undefined
    let minutes = 0,
      total = 0
    for (const [time, { rows, kinds }] of this.minutes) {
      if (time < first) continue
      start ??= time
      end = time
      minutes++
      for (let i = lowerBound(rows, id); i < rows.length && rows[i] === id; i += 4) {
        const [purpose, mode] = kinds[rows[i + 3]]
        if (purposeFilter !== undefined && purposeFilter !== purpose) continue
        count(modes, mode)
        if (filter !== 'all' && filter !== mode) continue
        const source = rows[i + 1],
          destination = rows[i + 2]
        total++
        count(origins, source)
        count(destinations, destination)
        count(purposes, purpose)
        const pairKey = source + '/' + destination
        const pair = pairs.get(pairKey)
        if (pair) pair.count++
        else pairs.set(pairKey, { source, destination, count: 1 })
      }
    }
    const report = {
      first: start,
      last: end,
      minutes,
      total,
      modes: rank(modes),
      origins: rank(origins),
      destinations: rank(destinations),
      purposes: rank(purposes),
      pairs: [...pairs.values()].sort((a, b) => b.count - a.count),
    }
    if (this.recent.size >= 8) this.recent.clear()
    this.recent.set(key, report)
    return report
  }

  save() {
    if (!this.minutes.size) return
    return Array.from(this.minutes, ([minute, data]) => {
      let row = this.encoded.get(data)
      if (!row) {
        row = { minute, kinds: data.kinds, exits: encode(data) }
        this.encoded.set(data, row)
      }
      return row
    })
  }

  restore(archive?: Batch[]) {
    this.minutes.clear()
    this.recent.clear()
    this.bytes = 0
    for (const batch of archive ?? []) {
      const data = decode(batch)
      this.record(batch.minute, data)
      this.encoded.set(data, batch)
    }
  }
}
