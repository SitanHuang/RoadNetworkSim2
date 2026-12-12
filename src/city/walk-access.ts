import { distance } from '../core/geometry.ts'
import type { Point } from '../core/model.ts'
import { bounds, SpatialIndex } from '../core/space.ts'
import { speed, type WalkNetwork } from '../walk/network.ts'
import type { WalkPlan } from '../walk/model.ts'

type Target = { id: number; point: Point; penalty: number }
const metresPerSecond = speed / 1.7
const limit = 4000
const distances = new WeakMap<WalkNetwork, Map<string, number>>()

// The pedestrian network is replaced on layout edits. Only route lengths
// are cached, so changing occupancy or traffic cannot leave old scores.
export function walkAccess(
  plan: WalkPlan | undefined,
  foot: WalkNetwork,
  centres: Map<number, Point>,
  penalties: Map<number, number>,
  winners?: Map<number, number>,
) {
  if (!plan?.enabled || (plan.share ?? 1) <= 0) return
  const targets = new SpatialIndex<Target>()
  for (const [id, penalty] of penalties) {
    if (id < 0) continue
    const point = centres.get(id)!
    targets.insert({ id, point, penalty }, bounds([point]))
  }
  if (!distances.has(foot)) distances.set(foot, new Map())
  const cache = distances.get(foot)!
  return (id: number, best: number) => {
    const point = centres.get(id)!
    const radius = Math.min(limit, best * metresPerSecond)
    const nearby = targets.within(bounds([point], radius))
    const candidates = []
    for (const target of nearby) {
      const gap = distance(point, target.point)
      const minimum = target.penalty + gap / metresPerSecond
      if (gap <= radius && minimum < best) candidates.push({ target, minimum })
    }
    // A straight line is a lower bound. Stop when no remaining walk can
    // improve on the best available trip, even without a detour.
    candidates.sort((a, b) => a.minimum - b.minimum)
    for (const { target, minimum } of candidates) {
      if (minimum >= best) break
      const key = id < target.id ? id + '/' + target.id : target.id + '/' + id
      let metres = cache.get(key)
      if (metres === undefined) {
        metres = foot.route(point, target.point, limit)?.metres ?? Infinity
        if (cache.size >= 16384) cache.delete(cache.keys().next().value!)
        cache.set(key, metres)
      }
      const cost = target.penalty + metres / metresPerSecond
      if (cost < best) {
        best = cost
        winners?.set(id, target.id)
      }
    }
    return best
  }
}
