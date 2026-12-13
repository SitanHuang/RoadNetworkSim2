import { develops } from '../city/development.ts'
import type { City, Zone } from '../core/model.ts'

// If a new road splits a block between two plans, group the new fragments
// with the previous block. Already separate blocks retain their own changes.
export function occupancyChanges(past: City, latest: City) {
  const groups = new Map<string, { prior?: Zone; after: Zone[] }>()
  for (const z of past.zones) {
    if (develops(z.use)) groups.set(z.use + z.id, { prior: z, after: [] })
  }
  for (const z of latest.zones) {
    if (!develops(z.use)) continue
    const old =
      groups.get(z.use + z.id) ??
      (z.splitFrom === undefined ? undefined : groups.get(z.use + z.splitFrom))
    if (old) old.after.push(z)
    else groups.set(z.use + z.id, { after: [z] })
  }
  const changes: { zone: Zone; delta: number }[] = []
  for (const { prior, after } of groups.values()) {
    if (!after.length && prior) changes.push({ zone: prior, delta: -prior.occupied })
    const total = after.reduce((n, z) => n + z.occupied, 0)
    const growth = total - (prior?.occupied ?? 0)
    for (const zone of after)
      changes.push({ zone, delta: growth * (total ? zone.occupied / total : 1 / after.length) })
  }
  return changes
}
