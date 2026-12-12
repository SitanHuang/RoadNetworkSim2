import { green, type Edge } from '../core/routes.ts'
import type { RoadSamples } from '../core/road-samples.ts'
import { greenWindow } from './progression.ts'

export type Arrivals = {
  arrivals: number
  onGreen: number
  expectedGreen: number
}

// On a short approach the detector sits at the entry. In a step that
// crosses the upstream junction, before is negative in these coordinates.
export function detectArrival(
  samples: RoadSamples,
  edge: Edge,
  before: number,
  after: number,
  time: number,
  dt: number,
) {
  if (edge.to.actuated) return
  const line = edge.length - edge.setback
  const detector = Math.max(0, line - 120)
  if (before > detector || after <= detector) return
  const crossing = time + (dt * (detector - before)) / (after - before)
  const projected = crossing + (line - detector) / edge.limit
  samples.arrival(
    edge.id,
    green(edge, projected),
    greenWindow(edge).duration / edge.to.cycle,
    projected - 60 * Math.floor(time / 60),
  )
}

// Each count has 11 bits. The upper eight bits store the mean green
// share at detection times in half percentage points.
const scale = 200
export function arrivalWord(row: Arrivals) {
  const fraction = Math.round((scale * row.expectedGreen) / row.arrivals)
  return (fraction << 22) | (row.arrivals << 11) | row.onGreen
}

export function readArrivals(word: number): Arrivals {
  const arrivals = (word >>> 11) & 2047
  return { arrivals, onGreen: word & 2047, expectedGreen: (arrivals * (word >>> 22)) / scale }
}
