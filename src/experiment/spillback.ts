import { entryBoundary, type Graph } from '../core/routes.ts'
import type { Plan } from './outcomes.ts'

export interface BlockedEntry {
  id: number
  name: string
  from: number
  to: number
  boundaryBefore?: ReturnType<typeof entryBoundary>
  boundaryAfter?: ReturnType<typeof entryBoundary>
  before?: number
  after?: number
}
export interface SpillbackComparison {
  samples: number
  rows: BlockedEntry[]
}

function difference(row: BlockedEntry) {
  if (row.before === undefined || row.after === undefined) return -1
  return Math.abs(row.after - row.before)
}

export class Spillback {
  private readings = { before: new Map<number, number>(), after: new Map<number, number>() }
  private samples = 0

  minute(samples: number) {
    this.samples += samples
  }

  record(plan: Plan, id: number, count: number) {
    const log = this.readings[plan]
    log.set(id, (log.get(id) ?? 0) + count)
  }

  report(before: Graph, after: Graph): SpillbackComparison {
    const rows: BlockedEntry[] = []
    const ids = new Set([...this.readings.before.keys(), ...this.readings.after.keys()])
    // A split can leave the same signed ID attached to a shorter section.
    // Only pair measurements if both endpoints also stayed in place.
    for (const id of ids) {
      const a = before.edges.get(id),
        b = after.edges.get(id)
      const paired = a && b && a.from.id === b.from.id && a.to.id === b.to.id
      for (const edge of paired ? [b] : [a, b]) {
        if (!edge) continue
        const x = paired || edge === a ? (this.readings.before.get(id) ?? 0) : undefined
        const y = paired || edge === b ? (this.readings.after.get(id) ?? 0) : undefined
        if (!x && !y) continue
        rows.push({
          id,
          from: edge.from.id,
          to: edge.to.id,
          name: edge.road.name || 'Road ' + edge.road.id,
          boundaryBefore: x === undefined ? undefined : entryBoundary(before, a!),
          boundaryAfter: y === undefined ? undefined : entryBoundary(after, b!),
          before: x,
          after: y,
        })
      }
    }
    rows.sort(
      (a, b) =>
        difference(b) - difference(a) ||
        (b.after ?? b.before!) - (a.after ?? a.before!) ||
        a.id - b.id,
    )
    return { samples: this.samples, rows }
  }
}
