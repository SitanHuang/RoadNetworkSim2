type Counts = Record<string, number>
type Entry = [string, number]
export type TripTotals = { purposes: Counts; pairs: Counts }

// Each pair of integers records one journey's duration in milliseconds
// and an index into the origin/destination table. Delays need only a sum.
type Batch = {
  time: number
  delay: number
  purposes: Counts
  entries: number[]
  firstPair: number
}

export type ReportFrame = {
  since: number
  until: number
  names: string[]
  batches: Batch[]
  open: Batch
}

export type TripPeriod = {
  since: number
  until: number
  arrivals: number
  mean?: number
  delay?: number
  p90?: number
  purposes: Entry[]
  pairs: Entry[]
}

function batch(firstPair: number): Batch {
  return { time: 0, delay: 0, purposes: {}, entries: [], firstPair }
}

// Keep just the leaders. A regional map can have more than 100,000 pairs.
function rank(top: Entry[], name: string, n: number) {
  if (!n || (top.length === 8 && n <= top[7][1])) return
  let i = top.length
  while (i > 0 && top[i - 1][1] < n) i--
  top.splice(i, 0, [name, n])
  if (top.length > 8) top.pop()
}

// Find the interval containing the requested rank, then count individual
// milliseconds in that interval. Both histograms fit in sqrt(max time) + 1
// counters, even with unusually long trips.
function percentile(batches: Batch[], longest: number, rank: number) {
  const width = Math.floor(Math.sqrt(longest)) + 1
  const counts = new Uint32Array(width)
  for (const { entries } of batches)
    for (let i = 0; i < entries.length; i += 2) counts[Math.floor(entries[i] / width)]++
  let bin = 0
  while (rank > counts[bin]) rank -= counts[bin++]
  const start = bin * width
  counts.fill(0)
  for (const { entries } of batches)
    for (let i = 0; i < entries.length; i += 2) {
      const offset = entries[i] - start
      if (offset >= 0 && offset < width) counts[offset]++
    }
  let offset = 0
  while (rank > counts[offset]) rank -= counts[offset++]
  return (start + offset) / 1000
}

function aggregate(since: number, until: number, batches: Batch[], names: string[]): TripPeriod {
  const counts = new Uint32Array(names.length)
  let longest = 0
  const reasons = new Map<string, number>()
  let elapsed = 0,
    delay = 0,
    arrivals = 0
  for (const item of batches) {
    const { entries, purposes } = item
    delay += item.delay
    arrivals += entries.length / 2
    for (let i = 0; i < entries.length; i += 2) {
      const ms = entries[i]
      elapsed += ms
      longest = Math.max(longest, ms)
      counts[entries[i + 1]]++
    }
    for (const name in purposes) reasons.set(name, (reasons.get(name) ?? 0) + purposes[name])
  }
  const report: TripPeriod = { since, until, arrivals, purposes: [], pairs: [] }
  if (!arrivals) return report
  report.mean = elapsed / 1000 / arrivals
  report.delay = delay / arrivals
  report.p90 = percentile(batches, longest, Math.ceil(arrivals * 0.9))
  for (const [name, n] of reasons) rank(report.purposes, name, n)
  for (let i = 0; i < counts.length; i++) if (counts[i]) rank(report.pairs, names[i], counts[i])
  return report
}

export class TripReport {
  private since: number
  private until: number
  private names: string[] = []
  private indices = new Map<string, number>()
  private batches: Batch[] = []
  private open = batch(0)
  private cache = new Map<number, TripPeriod>()

  constructor(time: number) {
    this.since = this.until = time
  }

  record(elapsed: number, delay: number, purpose: string, pair: string) {
    let id = this.indices.get(pair)
    if (id === undefined) {
      id = this.names.length
      this.indices.set(pair, id)
      this.names.push(pair)
    }
    const { entries, purposes } = this.open
    entries.push(Math.round(elapsed * 1000), id)
    this.open.delay += delay
    purposes[purpose] = (purposes[purpose] ?? 0) + 1
  }

  sample(time: number) {
    if (this.open.entries.length) {
      this.open.time = time
      this.batches.push(this.open)
      this.open = batch(this.names.length)
    }
    this.until = time
    this.since = Math.max(this.since, time - 86400)
    this.expire()
  }

  private expire() {
    while (this.batches.length && this.batches[0].time <= this.since) this.batches.shift()
    this.cache.clear()
  }

  period(minutes: number) {
    let result = this.cache.get(minutes)
    if (!result) {
      const since = Math.max(this.since, this.until - minutes * 60)
      result = aggregate(
        since,
        this.until,
        this.batches.filter((b) => b.time > since),
        this.names,
      )
      this.cache.set(minutes, result)
    }
    return result
  }

  get coverageStart() {
    return this.since
  }

  frame(after: number): ReportFrame {
    let index = this.batches.length
    while (index && this.batches[index - 1].time > after) index--
    const batches = this.batches.slice(index)
    const offset = after < 0 ? 0 : (batches[0] ?? this.open).firstPair
    return {
      since: this.since,
      until: this.until,
      names: this.names.slice(offset),
      batches,
      open: this.open,
    }
  }

  private applyTotals(item: Batch, { pairs, purposes }: TripTotals, delta: number) {
    for (const key in item.purposes)
      purposes[key] = (purposes[key] ?? 0) + item.purposes[key] * delta
    for (let i = 1; i < item.entries.length; i += 2) {
      const pair = this.names[item.entries[i]]
      pairs[pair] = (pairs[pair] ?? 0) + delta
    }
  }

  // A shared save may already contain some arrivals from the open minute.
  // Replace their contribution when the complete minute becomes available.
  display(data: ReportFrame, reset: boolean, totals: TripTotals) {
    if (reset) {
      this.batches = []
      this.indices.clear()
      this.names = []
    } else this.applyTotals(this.open, totals, -1)
    const offset = reset ? 0 : (data.batches[0] ?? data.open).firstPair
    for (let i = 0; i < data.names.length; i++) {
      this.names[offset + i] = data.names[i]
      this.indices.set(data.names[i], offset + i)
    }
    for (const item of data.batches) {
      this.batches.push(item)
      if (!reset) this.applyTotals(item, totals, 1)
    }
    this.open = data.open
    if (!reset) this.applyTotals(this.open, totals, 1)
    this.since = data.since
    this.until = data.until
    this.expire()
  }
}
