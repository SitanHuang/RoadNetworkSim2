import { arrivalWord, readArrivals, type Arrivals } from '../junctions/arrivals.ts'
import { holds, stopLineDistance, type Car, type Traffic } from './driving.ts'

export type GreenQueues = {
  trackedGreens: number
  queueAtGreen: number
  stillWaiting: number
}

export type RoadSample = Partial<Arrivals & GreenQueues> & {
  samples: number
  count: number
  speed: number
  queue: number
  blocked: number
  // Three projected times per word in fifths of a second from the start
  // of the detection minute. A projection can fall in the next minute.
  projections?: number[]
  spillback?: number
  greens?: number
  missed?: number
  holds: number[]
}

type Snapshot = { samples: number; spillSamples?: number; rows: [number, RoadSample][] }

const speedScale = 1_000_000
const noHolds = holds.map(() => 0)

// Each direction needs an ID, a speed and a header. The low ten header
// bits hold the sample count (3), blocked count (3) and number of
// extra words (4). Each nonzero constraint takes one positive word.
// Words −1 through −6 count blocked entry readings on the receiving road.
// Signal counts start at −256 since at least one green must have ended.
// Values at or below −2³⁰ carry advance detector readings.
const arrivalTag = 1 << 30
// Two queue counts follow the number of greens with vehicle observations.
const greenQueueTag = 1 << 20

export function packSamples(rows: Map<number, RoadSample>) {
  let words = 3 * rows.size
  for (const row of rows.values()) {
    if (row.arrivals) words += 1 + row.projections!.length
    if (row.greens) words++
    if (row.trackedGreens) words += 3
    if (row.spillback) words++
    if (!row.queue) continue
    for (const n of row.holds) if (n) words++
  }
  const data = new Int32Array(words)
  let offset = 0
  const ids = Int32Array.from(rows.keys()).sort()
  for (const id of ids) {
    const row = rows.get(id)!
    data[offset++] = id
    data[offset++] = Math.round(row.speed * speedScale)
    const header = offset++
    if (row.queue) {
      for (let i = 0; i < holds.length; i++) {
        const n = row.holds[i]
        if (n) data[offset++] = n * holds.length + i
      }
    }
    if (row.spillback) data[offset++] = -row.spillback
    if (row.greens) data[offset++] = -(row.greens * 256 + row.missed!)
    if (row.trackedGreens) {
      data[offset++] = -greenQueueTag - row.trackedGreens
      data[offset++] = row.queueAtGreen!
      data[offset++] = row.stillWaiting!
    }
    const extra = offset - header - 1 + Number(!!row.arrivals)
    // The arrival tag is last. Its count gives the length of the payload
    // after the tagged words, outside the four-bit header length.
    if (row.arrivals) {
      data[offset++] = -arrivalTag - arrivalWord(row as Arrivals)
      for (const word of row.projections!) data[offset++] = word
    }
    data[header] = (row.count << 10) | (row.samples << 7) | (row.blocked << 4) | extra
  }
  return data
}

export function forEachSample(data: Int32Array, fn: (id: number, read: RoadSample) => void) {
  let offset = 0
  while (offset < data.length) {
    const id = data[offset++]
    const speed = data[offset++] / speedScale
    const header = data[offset++]
    const count = header >>> 10
    const samples = (header >>> 7) & 7
    const blocked = (header >>> 4) & 7
    const end = offset + (header & 15)
    const causes = noHolds.slice()
    const row: RoadSample = { samples, count, speed, queue: 0, blocked, holds: causes }
    while (offset < end) {
      const word = data[offset++]
      if (word <= -arrivalTag) {
        const counts = readArrivals(-word - arrivalTag)
        Object.assign(row, counts)
        row.projections = []
        for (let i = 0; i < counts.arrivals; i += 3) row.projections.push(data[offset++])
        continue
      }
      if (word <= -greenQueueTag) {
        row.trackedGreens = -word - greenQueueTag
        row.queueAtGreen = data[offset++]
        row.stillWaiting = data[offset++]
        continue
      }
      if (word < 0 && word > -256) {
        row.spillback = -word
        continue
      }
      if (word < 0) {
        row.greens = -word >>> 8
        row.missed = -word & 255
        continue
      }
      const n = Math.floor(word / holds.length)
      causes[word % holds.length] = n
      row.queue += n
    }
    fn(id, row)
  }
}

function empty(samples: number): RoadSample {
  return { samples, count: 0, speed: 0, queue: 0, blocked: 0, holds: noHolds.slice() }
}

// Only occupied directions need a row, except when an edit shortens the
// observation period. Earlier quiet readings still count towards the mean.
export class RoadSamples {
  private samples = 0
  private spillSamples = 0
  private receiving = new Set<number>()
  lastSpillSamples = 0
  private pending = new Map<number, RoadSample>()
  lastSamples = 0
  last = new Int32Array(0)

  private reading(id: number) {
    let row = this.pending.get(id)
    if (!row) {
      row = empty(this.samples)
      this.pending.set(id, row)
    }
    return row
  }

  arrival(id: number, onGreen: boolean, greenFraction: number, seconds = 0) {
    const row = this.reading(id)
    const projections = (row.projections ??= [])
    const n = row.arrivals ?? 0
    if (n % 3 === 0) projections.push(0)
    projections[projections.length - 1] |= Math.round(seconds * 5) << (10 * (n % 3))
    row.arrivals = n + 1
    row.onGreen = (row.onGreen ?? 0) + Number(onGreen)
    row.expectedGreen = (row.expectedGreen ?? 0) + greenFraction
  }

  greenEnd(id: number, initial: number, remaining: number) {
    const row = this.reading(id)
    row.greens = (row.greens ?? 0) + 1
    row.missed = (row.missed ?? 0) + Number(remaining > 0)
    row.trackedGreens = (row.trackedGreens ?? 0) + 1
    row.queueAtGreen = (row.queueAtGreen ?? 0) + initial
    row.stillWaiting = (row.stillWaiting ?? 0) + remaining
  }

  observe(link: Traffic, cars?: ReadonlyMap<number, Car>) {
    if (!link.count) return
    const row = this.reading(link.edge.id)
    row.speed = (row.speed * row.count + link.speed * link.count) / (row.count + link.count)
    row.count += link.count
    if (!link.queue) return
    row.blocked++
    row.queue += link.queue
    for (const lane of link.lanes) {
      const head = lane[0]
      if (head?.hold === 'storage' && head.speed < 1.4 && head.blockedBy !== undefined) {
        const edge = link.edge
        const tail = cars?.get(head.blockedBy)
        // A storage constraint can be visible well before the stop line.
        // Count a driver only within one standstill gap of the line.
        if (
          tail &&
          tail.speed < 1.4 &&
          tail.path[0] === head.path[1] &&
          edge.length - head.x <= stopLineDistance(edge, head) + 2
        )
          this.receiving.add(head.path[1])
      }
      // Lane order runs from the junction back towards the entry.
      let cause = -1
      for (const car of lane) {
        if (car.speed >= 1.4) continue
        if (cause < 0) cause = holds.indexOf(car.hold ?? 'clear')
        row.holds[cause]++
      }
    }
  }

  endSnapshot() {
    for (const id of this.receiving) {
      const row = this.reading(id)
      row.spillback = (row.spillback ?? 0) + 1
    }
    this.receiving.clear()
    this.spillSamples++
    this.samples++
    for (const row of this.pending.values()) row.samples++
  }

  sample() {
    this.lastSpillSamples = this.spillSamples
    this.spillSamples = 0
    this.lastSamples = this.samples
    this.last = packSamples(this.pending)
    this.samples = 0
    this.pending.clear()
  }

  forget(id: number) {
    this.pending.delete(id)
  }

  start(id: number) {
    if (this.samples) this.pending.set(id, empty(0))
  }

  save(): Snapshot {
    const rows: [number, RoadSample][] = []
    for (const [id, row] of this.pending)
      rows.push([id, { ...row, holds: row.holds.slice(), projections: row.projections?.slice() }])
    return { samples: this.samples, spillSamples: this.spillSamples, rows }
  }

  restore(data?: Snapshot) {
    this.spillSamples = data?.spillSamples ?? 0
    this.lastSpillSamples = 0
    this.receiving.clear()
    this.samples = data?.samples ?? 0
    this.pending = new Map(data?.rows)
    this.lastSamples = 0
    this.last = new Int32Array(0)
  }
}
