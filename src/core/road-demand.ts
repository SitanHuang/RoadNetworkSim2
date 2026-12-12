import type { Trip } from './demand.ts'
import { roadMode, type RoadMode } from './road-mix.ts'

type Kind = [string, RoadMode]
type Snapshot = { pending: [number, number[]][]; kinds: Kind[]; partial: boolean }
export type DemandMinute = { rows: Int16Array | Int32Array; kinds: Kind[] }

// Rows are sorted by signed section. Repeated exits retain their actual
// origin and destination pair. The last column indexes the purpose and mode.
export function compactRows(values: number[]) {
  return values.every((n) => n >= -32768 && n <= 32767)
    ? Int16Array.from(values)
    : Int32Array.from(values)
}

export class RoadDemand {
  private pending = new Map<number, number[]>()
  private kinds: Kind[] = []
  private codes = new Map<string, number>()
  private partial = false
  last?: DemandMinute

  record(id: number, trip: Trip) {
    if (trip.busRun !== undefined || trip.trial) return
    const mode = roadMode(trip)
    const key = mode + '/' + trip.purpose
    let code = this.codes.get(key)
    if (code === undefined) {
      code = this.kinds.push([trip.purpose, mode]) - 1
      this.codes.set(key, code)
    }
    let rows = this.pending.get(id)
    if (!rows) {
      rows = []
      this.pending.set(id, rows)
    }
    rows.push(trip.source, trip.destination, code)
  }

  forget(id: number) {
    this.pending.delete(id)
  }

  sample() {
    const rows: number[] = []
    if (!this.partial) {
      for (const id of Int32Array.from(this.pending.keys()).sort()) {
        const group = this.pending.get(id)!
        for (let i = 0; i < group.length; i += 3)
          rows.push(id, group[i], group[i + 1], group[i + 2])
      }
    }
    this.last = this.partial ? undefined : { rows: compactRows(rows), kinds: this.kinds }
    this.partial = false
    this.pending.clear()
    this.codes.clear()
    this.kinds = []
  }

  save(): Snapshot {
    return {
      pending: Array.from(this.pending, ([id, row]) => [id, row.slice()]),
      kinds: this.kinds.slice(),
      partial: this.partial,
    }
  }

  restore(state: Snapshot | undefined, midMinute: boolean) {
    this.last = undefined
    this.partial = state?.partial ?? midMinute
    this.pending = new Map(state?.pending.map(([id, rows]) => [id, rows.slice()]))
    this.kinds = state?.kinds.slice() ?? []
    this.codes = new Map(this.kinds.map(([purpose, mode], i) => [mode + '/' + purpose, i]))
  }
}
