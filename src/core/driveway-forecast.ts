import type { Trip } from './demand.ts'
import { admissionSeconds, maxEntryWait } from './entry-queues.ts'
import { drivewayId, type Driveway } from './frontage.ts'

// Only requests actually queued at the curb compete for the next gap.
// A fallback via a nearby junction can retain its original address.
export class DrivewayForecast {
  private lines = new Map<string, { first: number; count: number }>()

  constructor(pending: readonly Trip[]) {
    for (const { entry, entryWait, start } of pending) {
      if (!entry || !entryWait) continue
      const key = drivewayId(entry.edge, entry.x)
      const line = this.lines.get(key)
      if (line) {
        line.first = Math.min(line.first, start)
        line.count++
      } else this.lines.set(key, { first: start, count: 1 })
    }
  }

  estimate(entry: Driveway, time: number) {
    const line = this.lines.get(drivewayId(entry.edge, entry.x))
    if (!line) return 0
    // A sudden burst can have a long line before the first driver has
    // waited very long. Only one can enter per admission interval.
    return Math.min(maxEntryWait, Math.max(time - line.first, line.count * admissionSeconds))
  }
}
