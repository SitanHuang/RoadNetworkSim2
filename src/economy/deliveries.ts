// Accumulate the first two moments in quarter-hour buckets. A rerouted
// shipment still belongs to the factory and market that placed its order.
type Sample = {
  quarter: number
  zone: number
  gateway: number
  count: number
  seconds: number
  squares: number
  failed: number
}
const width = 900
const periods = 8

export class Deliveries {
  private rows = new Map<number, Map<string, Sample>>()
  record(zone: number, gateway: number, time: number, elapsed?: number) {
    const quarter = Math.floor(time / width)
    let bucket = this.rows.get(quarter)
    if (!bucket) {
      bucket = new Map()
      this.rows.set(quarter, bucket)
      for (const key of this.rows.keys()) if (key <= quarter - periods) this.rows.delete(key)
    }
    const key = zone + '/' + gateway
    let sample = bucket.get(key)
    if (!sample) {
      sample = { quarter, zone, gateway, count: 0, seconds: 0, squares: 0, failed: 0 }
      bucket.set(key, sample)
    }
    if (elapsed === undefined) sample.failed++
    else {
      sample.count++
      sample.seconds += elapsed
      sample.squares += elapsed * elapsed
    }
  }
  summary(zone: number, gateway: number, time: number) {
    const key = zone + '/' + gateway
    const end = Math.floor(time / width)
    let count = 0,
      seconds = 0,
      squares = 0,
      failed = 0
    for (const [q, bucket] of this.rows) {
      if (q <= end - periods || q > end) continue
      const row = bucket.get(key)
      if (row) {
        count += row.count
        seconds += row.seconds
        squares += row.squares
        failed += row.failed
      }
    }
    return { count, seconds, squares, failed }
  }
  save() {
    return [...this.rows.values()].flatMap((bucket) => [...bucket.values()])
  }
  restore(rows: Sample[] = []) {
    this.rows.clear()
    for (const row of rows) {
      if (!this.rows.has(row.quarter)) this.rows.set(row.quarter, new Map())
      this.rows.get(row.quarter)!.set(row.zone + '/' + row.gateway, row)
    }
  }
}
