import { arrivalWord, readArrivals, type Arrivals } from '../junctions/arrivals.ts'
import { holds } from '../core/driving.ts'
import { forEachSample, type GreenQueues } from '../core/road-samples.ts'
import { Reader, Writer, type RoadArchive } from './road-archive.ts'

export type QueueReport = Arrivals &
  GreenQueues & {
    samples: number
    spillSamples: number
    spillback: number
    blocked: number
    queue: number
    greens: number
    missed: number
    holds: number[]
  }

function empty(): QueueReport {
  return {
    arrivals: 0,
    onGreen: 0,
    expectedGreen: 0,
    samples: 0,
    spillSamples: 0,
    spillback: 0,
    blocked: 0,
    queue: 0,
    greens: 0,
    missed: 0,
    trackedGreens: 0,
    queueAtGreen: 0,
    stillWaiting: 0,
    holds: holds.map(() => 0),
  }
}

type Minute = {
  samples: number
  spillSamples: number
  ids: Int32Array
  offsets: Int32Array
  data: Int32Array
}

const hasArrivals = 1 << 25

// The shared sample count includes quiet directions. Only queues, signal readings and
// directions opened during the minute require a separate entry.
function compress(samples: number, last: Int32Array, spillSamples: number): Minute {
  const ids: number[] = [],
    offsets: number[] = [],
    data: number[] = []
  forEachSample(last, (id, row) => {
    if (!row.arrivals && !row.spillback && !row.greens && !row.blocked && row.samples === samples)
      return
    ids.push(id)
    offsets.push(data.length)
    // Three bits per ten-second counter and eight per signal counter.
    // The top five usable bits count greens with measured queue sizes.
    // Older minutes have no such readings, even when misses were recorded.
    data.push(
      row.blocked |
        (row.samples << 3) |
        ((row.greens ?? 0) << 6) |
        ((row.missed ?? 0) << 14) |
        ((row.spillback ?? 0) << 22) |
        (row.arrivals ? hasArrivals : 0) |
        ((row.trackedGreens ?? 0) << 26),
    )
    if (row.arrivals) data.push(arrivalWord(row as Arrivals), ...row.projections!)
    if (row.trackedGreens) data.push(row.queueAtGreen!, row.stillWaiting!)
    for (let i = 0; i < holds.length; i++)
      if (row.holds[i]) data.push(row.holds[i] * holds.length + i)
  })
  return {
    samples,
    spillSamples,
    ids: Int32Array.from(ids),
    offsets: Int32Array.from(offsets),
    data: Int32Array.from(data),
  }
}

function bytes(m: Minute) {
  return m.ids.byteLength + m.offsets.byteLength + m.data.byteLength
}

function add(t: QueueReport, m: Minute, index: number, sign: number) {
  const start = m.offsets[index],
    end = m.offsets[index + 1] ?? m.data.length
  const header = m.data[start]
  const readings = (header >>> 3) & 7
  t.samples += sign * (readings - m.samples)
  t.spillSamples += sign * (Math.min(readings, m.spillSamples) - m.spillSamples)
  t.spillback += sign * ((header >>> 22) & 7)
  t.blocked += sign * (header & 7)
  t.greens += sign * ((header >>> 6) & 255)
  t.missed += sign * ((header >>> 14) & 255)
  let i = start + 1
  if (header & hasArrivals) {
    const row = readArrivals(m.data[i++])
    i += Math.ceil(row.arrivals / 3)
    t.arrivals += sign * row.arrivals
    t.onGreen += sign * row.onGreen
    t.expectedGreen += sign * row.expectedGreen
  }
  const tracked = header >>> 26
  if (tracked) {
    t.trackedGreens += sign * tracked
    t.queueAtGreen += sign * m.data[i++]
    t.stillWaiting += sign * m.data[i++]
  }
  for (; i < end; i++) {
    const value = m.data[i]
    const count = sign * Math.floor(value / holds.length)
    t.holds[value % holds.length] += count
    t.queue += count
  }
}

class Window {
  first = 0
  last = -1
  samples = 0
  spillSamples = 0
  rows = new Map<number, QueueReport>()

  include(minute: Minute, sign: number) {
    this.samples += sign * minute.samples
    this.spillSamples += sign * minute.spillSamples
    for (let i = 0; i < minute.ids.length; i++) {
      const id = minute.ids[i]
      let row = this.rows.get(id)
      if (!row) {
        row = empty()
        this.rows.set(id, row)
      }
      add(row, minute, i, sign)
      if (!row.arrivals && !row.samples && !row.blocked && !row.greens && !row.spillback)
        this.rows.delete(id)
    }
  }

  report(id: number) {
    const row = this.rows.get(id) ?? empty()
    return {
      ...row,
      samples: this.samples + row.samples,
      spillSamples: this.spillSamples + row.spillSamples,
      holds: row.holds.slice(),
    }
  }
}

// Use binary search for a direction with a shorter observation period,
// such as one added after the start of the map window.
function lookup(m: Minute, id: number) {
  let lo = 0,
    hi = m.ids.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (m.ids[mid] < id) lo = mid + 1
    else hi = mid
  }
  return m.ids[lo] === id ? lo : -1
}

const day = 1440
export class QueueHistory {
  private minutes = new Map<number, Minute>()
  private size = 0
  private limit: number
  private window = new Window()
  private previous?: { first: number; last: number }
  private partial = new Map<number, { first: number; last: number; report: QueueReport }>()

  constructor(limit = 24 * 1024 * 1024) {
    this.limit = limit
  }

  record(minute: number, samples: number, last: Int32Array, spillSamples = samples) {
    this.partial.clear()
    this.store(minute, samples ? compress(samples, last, spillSamples) : undefined)
  }

  private store(minute: number, row?: Minute) {
    const window = this.window
    const remove = (key: number, old: Minute) => {
      if (key >= window.first && key <= window.last) window.include(old, -1)
      this.minutes.delete(key)
      this.size -= bytes(old)
    }
    const old = this.minutes.get(minute)
    if (old) remove(minute, old)
    if (row) {
      this.minutes.set(minute, row)
      this.size += bytes(row)
      if (minute >= window.first && minute <= window.last) window.include(row, 1)
    }
    for (const [key, value] of this.minutes) {
      if (key > minute - day && this.size <= this.limit) break
      remove(key, value)
    }
  }

  report(id: number, first: number, last: number, opened = first): QueueReport {
    if (first > last || opened > last || !this.minutes.size) return empty()
    if (opened > first) {
      const recent = this.partial.get(id)
      if (recent?.first === opened && recent.last === last) return recent.report
      const report = this.oneDirection(id, opened, last)
      this.partial.set(id, { first: opened, last, report })
      return report
    }
    const window = this.window
    if (first === window.first && last === window.last) return window.report(id)
    const repeated = this.previous?.first === first && this.previous.last === last
    this.previous = { first, last }
    // A second request for the same period is usually the map. Maintain
    // its totals by adding and subtracting only the changed minutes.
    if (repeated) {
      for (const [minute, row] of this.minutes) {
        const was = minute >= window.first && minute <= window.last
        const now = minute >= first && minute <= last
        if (was !== now) window.include(row, now ? 1 : -1)
      }
      window.first = first
      window.last = last
      return window.report(id)
    }
    return this.oneDirection(id, first, last)
  }

  private oneDirection(id: number, first: number, last: number) {
    const out = empty()
    for (const [minute, row] of this.minutes) {
      if (minute < first || minute > last) continue
      out.samples += row.samples
      out.spillSamples += row.spillSamples
      const i = lookup(row, id)
      if (i >= 0) add(out, row, i, 1)
    }
    return out
  }

  arrivalTimes(id: number, first: number, last: number) {
    const times: number[] = []
    for (const [minute, row] of this.minutes) {
      if (minute < first || minute > last) continue
      const index = lookup(row, id)
      if (index < 0) continue
      const offset = row.offsets[index]
      if (!(row.data[offset] & hasArrivals)) continue
      const { arrivals } = readArrivals(row.data[offset + 1])
      for (let n = 0; n < arrivals; n++) {
        const word = row.data[offset + 2 + Math.floor(n / 3)]
        const ticks = (word >>> (10 * (n % 3))) & 1023
        times.push((minute - 1) * 60 + ticks / 5)
      }
    }
    return times
  }

  save(): RoadArchive | undefined {
    if (!this.minutes.size) return
    const writer = new Writer()
    writer.put(this.minutes.size)
    let before = 0
    for (const [minute, row] of this.minutes) {
      writer.put(minute - before)
      before = minute
      // In older saves only the low three bits are present.
      writer.put(row.samples | (row.spillSamples << 3))
      writer.put(row.ids.length)
      writer.put(row.data.length)
      let id = 0
      for (let i = 0; i < row.ids.length; i++) {
        writer.signed(row.ids[i] - id)
        id = row.ids[i]
        const start = row.offsets[i],
          end = row.offsets[i + 1] ?? row.data.length
        writer.put(end - start)
        for (let j = start; j < end; j++) writer.put(row.data[j])
      }
    }
    return writer.finish()
  }

  restore(archive?: RoadArchive) {
    const restored = new QueueHistory(this.limit)
    if (archive) restored.read(new Reader(archive))
    this.minutes = restored.minutes
    this.size = restored.size
    this.window = new Window()
    this.previous = undefined
    this.partial.clear()
  }

  private read(input: Reader) {
    let minute = 0
    for (let n = input.get(); n > 0; n--) {
      minute += input.get()
      const coverage = input.get(),
        samples = coverage & 7,
        spillSamples = coverage >>> 3,
        count = input.get(),
        length = input.get()
      if (count * 2 + length > input.remaining) throw new Error('Incomplete queue history.')
      const ids = new Int32Array(count),
        offsets = new Int32Array(count),
        data = new Int32Array(length)
      let id = 0,
        cursor = 0
      for (let i = 0; i < count; i++) {
        id += input.signed()
        ids[i] = id
        offsets[i] = cursor
        for (let j = input.get(); j > 0; j--) data[cursor++] = input.get()
      }
      if (cursor !== length) throw new Error('Invalid queue history length.')
      this.store(minute, { samples, spillSamples, ids, offsets, data })
    }
    if (input.remaining) throw new Error('Unexpected data at the end of the queue history.')
  }
}
