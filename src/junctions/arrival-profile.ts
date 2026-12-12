import type { Edge } from '../core/routes.ts'
import { greenWindow } from './progression.ts'

// Use the same clock for both plans so moving a draft offset leaves the
// arrivals in place. Reserve a quarter cycle before the current green.
export function arrivalProfile(edge: Edge, times: number[], offsets: ReadonlyMap<number, number>) {
  const { cycle } = edge.to
  const { start, duration } = greenWindow(edge)
  const currentStart = Math.floor(cycle / 4)
  const origin = start - currentStart
  const wrap = (seconds: number) => ((seconds % cycle) + cycle) % cycle
  const draftStart = wrap(greenWindow(edge, offsets).start - origin)
  const bins = new Uint32Array(cycle)
  let current = 0,
    draft = 0
  for (const time of times) {
    const t = wrap(time - origin)
    bins[Math.floor(t)]++
    if (wrap(t - currentStart) < duration) current++
    if (wrap(t - draftStart) < duration) draft++
  }
  return { bins, currentStart, draftStart, duration, current, draft }
}
