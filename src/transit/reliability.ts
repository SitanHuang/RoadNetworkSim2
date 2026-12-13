import type { City } from '../core/model.ts'
import { settings } from '../mobility/model.ts'
import type { ServiceRun, TransitState } from './model.ts'

export const minimumRuns = 4
export const recentRuns = 12

export function reliabilityWeight(city: City) {
  return city.mobility ? settings(city).reliability : 0
}

// The departure forecast already includes expected road delays. Measure
// variation around the mean error so a constant bias carries no extra cost.
export function observeArrival(state: TransitState, run: ServiceRun, error: number) {
  const lines = (state.runningErrors ??= {})
  const sections = (lines[run.direction * run.line] ??= [])
  const errors = (sections[run.index] ??= [])
  errors.push(error)
  if (errors.length > recentRuns) errors.shift()
  if (errors.length < minimumRuns) return
  const mean = errors.reduce((a, b) => a + b, 0) / errors.length
  const variance = (state.counts[run.line].variance ??= {})
  variance[run.direction * (run.index + 1)] =
    errors.reduce((sum, e) => sum + (e - mean) ** 2, 0) / errors.length
}

// Combine independent section errors across the journey. Charge only
// the increase in the weighted standard deviation at each section.
export function addReliability(
  ride: { cost: number; reliability?: number },
  variance: number,
  weight: number,
) {
  const previous = ride.reliability ?? 0
  ride.reliability = Math.sqrt(previous * previous + weight * weight * variance)
  ride.cost += ride.reliability - previous
}
